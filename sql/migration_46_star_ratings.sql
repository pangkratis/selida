-- Star ratings (2026-11-16).
--
-- A reader rates a book 1–5 when they finish it (optional, changeable later).
--   readingList.rating      the reader's own rating (null = not rated)
--   bookStats.ratingCount / ratingSum   kept by trigger trg_reading_list_rating_stats
--   get_book_rating(book)   average over ALL editions of the work (same title and
--                           first author, as tags are shared) + the caller's own
--                           rating; the app shows the average from 3 ratings up
--
-- As recommendation signals (fn_rating_factor):
--   5★ ×2.0   4★ ×1.5   3★ / not rated ×1.0   2★ −0.5   1★ −1.0
-- applied to the book's weight in the user's taste (genres, themes/moods,
-- authors). 1–2★ books count AGAINST their genres, themes and author, and are
-- left out of the taste vector and the reader type. Readers' ratings also give
-- well-rated books a small quality boost in Recommended (shrunk average).

alter table public."readingList" add column if not exists rating smallint
  check (rating between 1 and 5);
alter table public."bookStats" add column if not exists "ratingCount" int not null default 0;
alter table public."bookStats" add column if not exists "ratingSum"   int not null default 0;

create or replace function public.fn_rating_factor(p_rating smallint)
returns double precision
language sql
immutable
as $$
  select case p_rating when 5 then 2.0 when 4 then 1.5 when 2 then -0.5 when 1 then -1.0 else 1.0 end;
$$;

create or replace function public.fn_reading_list_rating_stats()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old smallint := case when tg_op in ('UPDATE', 'DELETE') then old.rating end;
  v_new smallint := case when tg_op in ('INSERT', 'UPDATE') then new.rating end;
  v_book text    := coalesce(case when tg_op = 'DELETE' then old."bookId" else new."bookId" end, '');
begin
  if v_old is not distinct from v_new then
    return coalesce(new, old);
  end if;
  insert into "bookStats" ("bookId", "lastActivityAt") values (v_book, now())
  on conflict ("bookId") do nothing;
  update "bookStats"
     set "ratingCount" = greatest(0, "ratingCount" - (v_old is not null)::int + (v_new is not null)::int),
         "ratingSum"   = greatest(0, "ratingSum" - coalesce(v_old, 0) + coalesce(v_new, 0)),
         "lastActivityAt" = now()
   where "bookId" = v_book;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_reading_list_rating_stats on public."readingList";
create trigger trg_reading_list_rating_stats
  after insert or update of rating or delete on public."readingList"
  for each row execute function public.fn_reading_list_rating_stats();

-- Average across the work's editions + the caller's own rating.
create or replace function public.get_book_rating(p_book_id text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with me as (select b.title, b.authors[1] as author from books b where b.id = p_book_id),
  editions as (
    select b.id from books b, me
    where lower(b.title) = lower(me.title)
      and lower(coalesce(b.authors[1], '')) = lower(coalesce(me.author, ''))
      and coalesce(me.author, '') <> ''
    union select p_book_id
  ),
  agg as (
    select coalesce(sum(st."ratingCount"), 0) as n, coalesce(sum(st."ratingSum"), 0) as total
    from editions e join "bookStats" st on st."bookId" = e.id
  )
  select jsonb_build_object(
    'count', agg.n,
    'average', case when agg.n > 0 then round(agg.total::numeric / agg.n, 1) end,
    'mine', (select r.rating from "readingList" r where r."userId" = auth.uid() and r."bookId" = p_book_id)
  )
  from agg;
$$;
revoke execute on function public.get_book_rating(text) from public, anon;
grant  execute on function public.get_book_rating(text) to authenticated;

-- ── Taste with ratings ──
create or replace function public.fn_user_taste(p_uid uuid)
returns table (kind text, key text, w double precision)
language sql
stable
security definer
set search_path = public
as $$
  with
  mine as (
    select r."bookId" as book_id,
           (case r.status when 'completed' then 3 when 'reading' then 2 else 1 end)
           * greatest(0.6, exp(-greatest(0, extract(epoch from now() - r."addedAt") / 86400.0) / 120.0))
           * fn_rating_factor(r.rating) as w
    from "readingList" r
    where r."userId" = p_uid
  ),
  me as (
    select coalesce(u."preferredGenres", '{}') as picks, u."readerGenre", u."readerFlavour"
    from users u where u.id = p_uid
  ),
  genre_total as (select greatest(coalesce(sum(book_count), 1), 1)::numeric as t from genre_book_counts),
  genre_raw as (
    select g.slug as key, m.w * coalesce(bg.confidence, 1) as w
    from mine m
    join book_genres bg on bg.book_id = m.book_id
    join genres g on g.id = bg.genre_id
    union all
    select p.slug, 1.0 from me cross join unnest(me.picks) as p(slug)
    union all
    select me."readerGenre", 2.0 from me where me."readerGenre" is not null
  ),
  genre_w as (
    select x.key,
           sum(x.w) * power(greatest(coalesce(max(c.book_count), 1000)::numeric / (select t from genre_total), 0.0001), -0.35) as w
    from genre_raw x
    left join genre_book_counts c on c.slug = x.key
    group by x.key
  ),
  tag_total as (select tag_id, count(*)::numeric as n from book_tags group by tag_id),
  tag_all as (select greatest(sum(n), 1) as t from tag_total),
  tag_raw as (
    select t.slug as key, t.id as tag_id, m.w * case when bt.strength = 'clear' then 1 else 0.6 end as w
    from mine m
    join book_tags bt on bt.book_id = m.book_id
    join tags t on t.id = bt.tag_id and t.facet in ('theme', 'mood')
    union all
    select t.slug, t.id, 2.0
    from me join tags t on me."readerFlavour" = 'tag:' || t.slug
  ),
  tag_w as (
    select x.key,
           sum(x.w) * power(greatest(coalesce(max(tt.n), 1)::numeric / (select t from tag_all), 0.00001), -0.35) as w
    from tag_raw x
    left join tag_total tt on tt.tag_id = x.tag_id
    group by x.key
  ),
  author_w as (
    select a as key, sum(m.w) as w
    from mine m join books b on b.id = m.book_id
    cross join lateral unnest(b.authors) as a
    where coalesce(trim(a), '') not in ('', 'Unknown Author')
    group by a
  ),
  lang as (
    select b.language as key, sum(m.w) as w
    from mine m join books b on b.id = m.book_id
    where coalesce(b.language, '') <> ''
    group by b.language
    order by sum(m.w) desc
    limit 1
  ),
  feats as (
    select 'genre'::text as kind, key, w from (select * from genre_w order by w desc limit 8) g
    union all
    select 'tag', key, w from (select * from tag_w order by w desc limit 12) t
    union all
    select 'author', key, w from (select * from author_w order by w desc limit 6) a
    union all
    -- Dislikes (net negative from 1–2★ books) are kept as negative weights, so
    -- books sharing them score lower.
    select 'genre', key, w from (select * from genre_w where w < 0 order by w limit 4) gn
    union all
    select 'tag', key, w from (select * from tag_w where w < 0 order by w limit 6) tn
    union all
    select 'author', key, w from (select * from author_w where w < 0 order by w limit 4) an
    union all
    select 'language', key, 1.0 from lang
  )
  select f.kind, f.key,
         (f.w / nullif(max(greatest(f.w, 0)) over (partition by f.kind), 0))::double precision as w
  from feats f
  where f.key is not null;
$$;

create or replace function public.fn_user_taste_vector(p_uid uuid)
returns extensions.vector
language sql
stable
security definer
set search_path = public, extensions
as $$
  select avg(e.embedding::vector)
  from "readingList" r
  join book_embeddings e on e.book_id = r."bookId"
  cross join lateral generate_series(1,
    case r.status
      when 'completed' then case r.rating when 5 then 5 when 4 then 4 when 2 then 0 when 1 then 0 else 3 end
      when 'reading' then 2
      else 1 end)
  where r."userId" = p_uid;
$$;

create or replace function public.fn_recommend_ids(
  p_user_id     uuid,
  p_exclude_ids text[] default '{}',
  p_limit       int    default 250
)
returns table (book_id text, score double precision, match_reason text)
language sql
stable
security definer
set search_path = public, extensions
as $$
  with
  mine as (
    select r."bookId" as book_id, r.status, r."addedAt", r.rating
    from "readingList" r
    where r."userId" = p_user_id
  ),
  -- Most recent 30 saves, weighted by status and recency.
  rl as (
    select m.book_id,
           (case m.status when 'completed' then 3 when 'reading' then 2 else 1 end)
           * greatest(0.6, exp(-greatest(0, extract(epoch from now() - m."addedAt") / 86400.0) / 120.0))
           * fn_rating_factor(m.rating) as w
    from mine m
    order by m."addedAt" desc nulls last
    limit 30
  ),
  rl_books as (
    select b.authors, b.subcategories, b.publisher, b.language, rl.w
    from rl join books b on b.id = rl.book_id
  ),
  prefs as (
    select coalesce(u."preferredGenres", '{}')        as genres,
           coalesce(u."preferredSubcategories", '{}') as subjects,
           u."readerGenre"                            as reader_genre
    from users u
    where u.id = p_user_id
  ),
  -- Shared taste profile (migration 42): theme/mood tags for candidates + scoring.
  taste as (select * from fn_user_taste(p_user_id)),
  pref_tags as (
    select t.key from taste t where t.kind = 'tag' order by t.w desc limit 4
  ),
  tv as (select fn_user_taste_vector(p_user_id) as v),
  -- Onboarding picks count like one wishlist save each, so they carry a new
  -- user and fade as real history accumulates.
  genre_weights as (
    select x.genre_id, sum(x.w) as w
    from (
      select bg.genre_id, rl.w * bg.confidence as w
      from rl join book_genres bg on bg.book_id = rl.book_id
      union all
      select g.id, 1.0
      from prefs p cross join unnest(p.genres) as picked(slug)
      join genres g on g.slug = picked.slug
      union all
      -- The saved reader type's genre counts like two saves.
      select g.id, 2.0
      from prefs p join genres g on g.slug = p.reader_genre
    ) x
    group by x.genre_id
  ),
  genre_profile as (
    select gw.genre_id, gw.w / max(gw.w) over () as fit
    from genre_weights gw
    order by gw.w desc
    limit 6
  ),
  pref_authors as (
    select a as name
    from rl_books rb cross join unnest(rb.authors) as a
    where a <> 'Unknown Author'
    group by a
    order by sum(rb.w) desc
    limit 5
  ),
  pref_subjects as (
    select x.name
    from (
      select s as name, rb.w from rl_books rb cross join unnest(rb.subcategories) as s
      union all
      select s, 1.0 from prefs p cross join unnest(p.subjects) as s
    ) x
    group by x.name
    order by sum(x.w) desc
    limit 8
  ),
  pref_publishers as (
    select rb.publisher as name
    from rl_books rb
    where coalesce(rb.publisher, '') not in ('', 'Unknown Publisher')
    group by rb.publisher
    order by sum(rb.w) desc
    limit 3
  ),
  pref_language as (
    select rb.language as name
    from rl_books rb
    where coalesce(rb.language, '') <> ''
    group by rb.language
    order by sum(rb.w) desc
    limit 1
  ),
  arr as (
    select coalesce((select array_agg(name) from pref_authors),    '{}') as authors,
           coalesce((select array_agg(name) from pref_subjects),   '{}') as subjects,
           coalesce((select array_agg(name) from pref_publishers), '{}') as publishers,
           (select name from pref_language)                              as language
  ),

  -- ── Candidates ────────────────────────────────────────────────────────────
  cand_author as (
    select b.id as book_id
    from books b, arr
    where b.authors && arr.authors
    limit 500
  ),
  cand_subject as (
    select bs.book_id, count(*) as n
    from book_subcategories bs
    join subcategories s on s.id = bs.subcategory_id
    cross join arr
    where s.name = any (arr.subjects)
    group by bs.book_id
    order by count(*) desc, md5(bs.book_id::text || p_user_id::text || current_date::text)
    limit 1000
  ),
  -- A slice of each preferred genre, larger for better-fitting genres. book
  -- ids are random uuids, so a range starting at a per-user, per-day key is a
  -- random sample that rotates daily and wraps around at the end.
  cand_genre as (
    select s.book_id
    from genre_profile gp
    cross join lateral (
      select md5(p_user_id::text || current_date::text || gp.genre_id::text) as start_key,
             ceil(500 * gp.fit)::int as n
    ) k
    cross join lateral (
      (select bg.book_id from book_genres bg
        where bg.genre_id = gp.genre_id and bg.book_id >= k.start_key
        order by bg.book_id limit k.n)
      union all
      (select bg.book_id from book_genres bg
        where bg.genre_id = gp.genre_id and bg.book_id < k.start_key
        order by bg.book_id limit k.n)
      limit k.n
    ) s
  ),
  -- The books readers are actually engaging with in the preferred genres.
  cand_popular as (
    select bg.book_id
    from "bookStats" st
    join book_genres bg on bg.book_id = st."bookId"
    join genre_profile gp on gp.genre_id = bg.genre_id
    order by (st.completed * 4 + st.reading * 3 + st.wishlist * 2 + st.views) desc
    limit 300
  ),
  -- Books that share the user's strongest themes/moods.
  cand_tag as (
    select bt.book_id
    from book_tags bt
    join tags t on t.id = bt.tag_id
    join pref_tags p on p.key = t.slug
    group by bt.book_id
    order by count(*) desc, md5(bt.book_id || p_user_id::text || current_date::text)
    limit 600
  ),
  -- The books whose story is closest to the user's taste vector.
  cand_vector as (
    select n.book_id from tv cross join lateral fn_vector_neighbours(tv.v, 400) n
  ),
  cand as (
    select c.book_id
    from (
      select book_id from cand_vector
      union select book_id from cand_author
      union select book_id from cand_subject
      union select book_id from cand_genre
      union select book_id from cand_popular
      union select book_id from cand_tag
    ) c
    where not exists (select 1 from mine m where m.book_id = c.book_id)
      and not (c.book_id = any (coalesce(p_exclude_ids, '{}')))
  ),

  -- ── Scoring ───────────────────────────────────────────────────────────────
  -- First pass uses only narrow tables, so the wide books rows are read for
  -- the shortlist alone.
  pre as (
    select
      c.book_id,
      coalesce((
        select max(gp.fit * bg.confidence)
        from book_genres bg join genre_profile gp on gp.genre_id = bg.genre_id
        where bg.book_id = c.book_id
      ), 0) as genre_fit,
      (ca.book_id is not null) as auth_match,
      coalesce((
        select least(1.0, sum(t.w * case when bt.strength = 'clear' then 1 else 0.6 end) / 2.0)
        from book_tags bt join tags tg on tg.id = bt.tag_id
        join taste t on t.kind = 'tag' and t.key = tg.slug
        where bt.book_id = c.book_id
      ), 0) as tag_fit,
      exists (
        select 1 from book_genres bg join genres g on g.id = bg.genre_id
        join prefs pr on g.slug = pr.reader_genre
        where bg.book_id = c.book_id
      ) as reader_genre_match,
      coalesce(cs.n, 0) as subject_n,
      least(
        (
          ln(1 + coalesce(st.views, 0))     * 0.5 +
          ln(1 + coalesce(st.wishlist, 0))  * 1.0 +
          ln(1 + coalesce(st.reading, 0))   * 1.5 +
          ln(1 + coalesce(st.completed, 0)) * 2.0
        )
        * (
          case
            when st."lastActivityAt" is null then 1.0
            else 0.65 + 0.35 * exp(
              -greatest(0, extract(epoch from (now() - st."lastActivityAt")) / 86400.0) / 45.0
            )
          end
        ),
        10.0
      )
      -- Quality: readers' ratings, shrunk toward 3.5 with 3 imaginary votes so one
      -- 5★ can't beat thirty 4★s; up to +6 for a book rated ~5.
      + greatest(0, ((coalesce(st."ratingSum", 0) + 3 * 3.5) / (coalesce(st."ratingCount", 0) + 3) - 3.5) * 4)
      as popularity
    from cand c
    left join cand_author ca  on ca.book_id = c.book_id
    left join cand_subject cs on cs.book_id = c.book_id
    left join "bookStats" st  on st."bookId" = c.book_id
  ),
  -- Story similarity to the taste vector, rescaled 0..1 within the candidates.
  vs as (
    select p.book_id, 1 - (e.embedding::vector <=> tv.v) as s
    from pre p cross join tv
    cross join lateral (select be.embedding from book_embeddings be where be.book_id = p.book_id) e
    where tv.v is not null
  ),
  vfit as (
    select book_id,
           case when max(s) over () > min(s) over ()
                then (s - min(s) over ()) / (max(s) over () - min(s) over ()) else 0.5 end as v
    from vs
  ),
  shortlist as (
    select p.*,
           (100 * (select vector from reco_weights where id = 1) * coalesce(vf.v, 0)
            + 30 * p.genre_fit
            + (case when p.auth_match then 25 else 0 end)
            + least(18, 6 * p.subject_n)
            + 20 * p.tag_fit
            + (case when p.reader_genre_match then 5 else 0 end)
            + p.popularity) as base_score
    from pre p
    left join vfit vf on vf.book_id = p.book_id
    order by base_score desc, md5(p.book_id || p_user_id::text || current_date::text)
    limit greatest(p_limit * 2, 100)
  ),
  ranked as (
    select
      b.id, b.title, b.authors,
      (
        s.base_score
        + (case when b.publisher = any (arr.publishers) then 4 else 0 end)
        - (case when arr.language is not null and coalesce(b.language, '') <> ''
                 and b.language <> arr.language then 15 else 0 end)
      )::double precision as score,
      case
        when s.auth_match    then 'author'
        when s.subject_n > 0 then 'subject'
        when s.tag_fit >= 0.5 then 'theme'
        when s.genre_fit > 0 then 'genre'
        else 'popular'
      end as match_reason
    from shortlist s
    join books b on b.id = s.book_id
    cross join arr
    where b."isActive" is distinct from false
  ),
  -- One entry per work: editions share a title and first author.
  deduped as (
    select distinct on (lower(r.title), lower(coalesce(r.authors[1], '')))
           r.id, r.score, r.match_reason
    from ranked r
    order by lower(r.title), lower(coalesce(r.authors[1], '')), r.score desc
  )
  select d.id, d.score, d.match_reason
  from deduped d
  order by d.score desc, d.id
  limit p_limit;
$$;

create or replace function public.get_reader_profile()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid          uuid := auth.uid();
  v_total_books  numeric;
  v_genre_books  int;
  v_tagged_books int;
  v_source       text;
  v_noun         text;
  v_flavour      text;   -- 'tag:<slug>' | 'genre:<slug>'
  v_picks        text[];
  v_base         jsonb;
  v_type         jsonb;
  v_moods        jsonb;
begin
  if v_uid is null then
    return null;
  end if;

  v_base := (
    with rl as (
      select r."bookId", r.status, r."progressPercentage", r."totalReadingTimeSeconds", r.rating
      from "readingList" r where r."userId" = v_uid
    ),
    w as (
      select rl."bookId",
             (case rl.status when 'completed' then 3 when 'reading' then 2 else 1 end)
             * greatest(fn_rating_factor(rl.rating), 0) as wt
      from rl
    ),
    gw as (
      select g.slug, g.name_en, g.name_el, g.is_fiction,
             sum(w.wt * coalesce(bg.confidence, 1) * case when bg.is_primary then 1.5 else 1 end) as score,
             count(distinct w."bookId") as books
      from w
      join book_genres bg on bg.book_id = w."bookId"
      join genres g on g.id = bg.genre_id
      group by g.slug, g.name_en, g.name_el, g.is_fiction
    ),
    authors as (
      select a.name, count(*) as n
      from rl join books b on b.id = rl."bookId"
      cross join lateral unnest(b.authors) as a(name)
      where coalesce(trim(a.name), '') <> ''
      group by a.name having count(*) >= 2
    )
    select jsonb_build_object(
      'genres', coalesce((
        select jsonb_agg(jsonb_build_object('slug', slug, 'name_en', name_en, 'name_el', name_el, 'is_fiction', is_fiction,
                                           'score', round(score::numeric, 2), 'books', books) order by score desc)
        from (select * from gw order by score desc limit 5) top
      ), '[]'::jsonb),
      'genre_count', (select count(*) from gw),
      'genre_books', (select count(distinct w."bookId") from w join book_genres bg on bg.book_id = w."bookId"),
      'preferred_genres', coalesce((
        select jsonb_agg(jsonb_build_object('slug', g.slug, 'name_en', g.name_en, 'name_el', g.name_el) order by p.ord)
        from users u
        cross join lateral unnest(u."preferredGenres") with ordinality as p(slug, ord)
        join genres g on g.slug = p.slug
        where u.id = v_uid
      ), '[]'::jsonb),
      'finished', (select count(*) from rl where status = 'completed'),
      'reading',  (select count(*) from rl where status = 'reading'),
      'wishlist', (select count(*) from rl where status = 'wishlist'),
      'pages_read', (
        select coalesce(round(sum(
          case when rl.status = 'completed' then b."pageCount"
               when rl.status = 'reading' then b."pageCount" * least(greatest(coalesce(rl."progressPercentage", 0), 0), 100) / 100.0
               else 0 end)), 0)::int
        from rl join books b on b.id = rl."bookId"
      ),
      'seconds_read', greatest(
        (select coalesce(sum(s."durationSeconds"), 0) from "readingSessions" s where s."userId" = v_uid),
        (select coalesce(sum(rl."totalReadingTimeSeconds"), 0) from rl)
      )::bigint,
      'top_author', (select name from authors order by n desc, name limit 1)
    )
  );

  v_genre_books := (v_base->>'genre_books')::int;

  -- Catalog shares for the rarity weighting.
  select sum(book_count) into v_total_books from genre_book_counts;

  if v_genre_books >= 3 then
    v_source := 'books';

    -- Noun: most distinctive genre with ≥ 2 books (else simply the top one).
    with gw as (
      select g.slug,
             sum(case r.status when 'completed' then 3 when 'reading' then 2 else 1 end
                 * greatest(fn_rating_factor(r.rating), 0)
                 * coalesce(bg.confidence, 1) * case when bg.is_primary then 1.5 else 1 end) as score,
             count(distinct r."bookId") as books
      from "readingList" r
      join book_genres bg on bg.book_id = r."bookId"
      join genres g on g.id = bg.genre_id
      where r."userId" = v_uid
      group by g.slug
    ),
    ranked as (
      select gw.slug, gw.books,
             gw.score * power(greatest(coalesce(c.book_count, 1000)::numeric / nullif(v_total_books, 0), 0.0001), -0.35) as distinct_score,
             gw.score
      from gw left join genre_book_counts c on c.slug = gw.slug
      where exists (select 1 from reader_archetypes a where a.genre_slug = gw.slug)
    )
    select
      coalesce(
        (select slug from ranked where books >= 2 order by distinct_score desc, score desc limit 1),
        (select slug from ranked order by score desc limit 1)),
      (select 'genre:' || slug from ranked
        where slug is distinct from coalesce(
          (select slug from ranked where books >= 2 order by distinct_score desc, score desc limit 1),
          (select slug from ranked order by score desc limit 1))
        order by distinct_score desc, score desc limit 1)
    into v_noun, v_flavour;

    -- Flavour: strongest distinctive theme, when there are enough tagged books.
    select count(distinct r."bookId") into v_tagged_books
    from "readingList" r join book_tags bt on bt.book_id = r."bookId"
    where r."userId" = v_uid;

    if v_tagged_books >= 3 then
      select coalesce(
        (with tag_totals as (
           select bt.tag_id, count(*)::numeric as n from book_tags bt group by bt.tag_id
         ),
         tw as (
           select t.slug,
                  sum(case r.status when 'completed' then 3 when 'reading' then 2 else 1 end
                      * case when bt.strength = 'clear' then 1 else 0.6 end) as score,
                  count(distinct r."bookId") as books,
                  max(tt.n) as catalog_n
           from "readingList" r
           join book_tags bt on bt.book_id = r."bookId"
           join tags t on t.id = bt.tag_id and t.facet = 'theme'
           join tag_totals tt on tt.tag_id = bt.tag_id
           where r."userId" = v_uid
           group by t.slug
         )
         select 'tag:' || tw.slug
         from tw
         where tw.books >= 2 and exists (select 1 from reader_flavours f where f.tag_slug = tw.slug)
         order by tw.score * power(tw.catalog_n / (select sum(n) from tag_totals), -0.35) desc
         limit 1),
        v_flavour)
      into v_flavour;

      select coalesce(jsonb_agg(jsonb_build_object('slug', slug, 'label_en', label_en, 'label_el', label_el) order by score desc), '[]'::jsonb)
      into v_moods
      from (
        select t.slug, t.label_en, t.label_el,
               sum(case r.status when 'completed' then 3 when 'reading' then 2 else 1 end
                   * case when bt.strength = 'clear' then 1 else 0.6 end) as score
        from "readingList" r
        join book_tags bt on bt.book_id = r."bookId"
        join tags t on t.id = bt.tag_id and t.facet = 'mood'
        where r."userId" = v_uid
        group by t.slug, t.label_en, t.label_el
        having count(distinct r."bookId") >= 2
        order by score desc
        limit 3
      ) m;
    end if;
  else
    -- Too few books: use the onboarding picks.
    select coalesce(u."preferredGenres", '{}') into v_picks from users u where u.id = v_uid;
    v_picks := array(select p from unnest(v_picks) p where exists (select 1 from reader_archetypes a where a.genre_slug = p));
    if array_length(v_picks, 1) >= 1 then
      v_source := 'picks';
      v_noun := v_picks[1];
      v_flavour := case when array_length(v_picks, 1) >= 2 then 'genre:' || v_picks[2] end;
    elsif v_genre_books >= 1 then
      v_source := 'books';
      v_noun := v_base->'genres'->0->>'slug';
    end if;
  end if;

  if v_noun is not null then
    v_flavour := coalesce(v_flavour, 'genre:' || v_noun);
    select jsonb_build_object(
             'genre', a.genre_slug,
             'noun_en', a.noun_en, 'noun_el', a.noun_el,
             'of_en', coalesce(f.of_en, fg.of_en, a.of_en),
             'of_el', coalesce(f.of_el, fg.of_el, a.of_el),
             'tagline_en', a.tagline_en, 'tagline_el', a.tagline_el,
             'icon', a.icon,
             'flavour', v_flavour)
    into v_type
    from reader_archetypes a
    left join reader_flavours  f  on v_flavour = 'tag:'   || f.tag_slug
    left join reader_archetypes fg on v_flavour = 'genre:' || fg.genre_slug
    where a.genre_slug = v_noun;

    update users
       set "readerGenre" = v_noun, "readerFlavour" = v_flavour, "readerTypeAt" = now()
     where id = v_uid
       and ("readerGenre" is distinct from v_noun or "readerFlavour" is distinct from v_flavour);
  end if;

  return v_base || jsonb_build_object(
    'type', v_type,
    'source', v_source,
    'moods', coalesce(v_moods, '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.fn_user_taste(uuid) from public, anon, authenticated;
revoke execute on function public.fn_user_taste_vector(uuid) from public, anon, authenticated;
revoke execute on function public.fn_recommend_ids(uuid, text[], int) from public, anon, authenticated;
revoke execute on function public.get_reader_profile() from public, anon;
grant  execute on function public.get_reader_profile() to authenticated;
