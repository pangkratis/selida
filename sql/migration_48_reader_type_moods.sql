-- Reader type for Literature-only readers (2026-11-21).
--
-- Literature is a catch-all genre (most of the catalog; the fiction genres that
-- would split it are nearly empty), so most readers came out "Bookworm of ...".
--  1. Name: when the type's genre is literature, the noun/tagline/icon come from
--     the reader's most distinctive MOOD (>= 2 books, rarity-weighted like the
--     theme flavour) via the new reader_mood_nouns table (editable in the
--     dashboard). users."readerGenre" stays 'literature' — recommendations use it
--     as a genre — and the mood is only returned as type.mood.
--  2. Bar: get_reader_profile also returns 'themes' (all theme tags with scores);
--     the card shows them instead of the genre mix when Literature is >= 70%.
-- Additive for the current app: new table, new json keys, same function signature.

create table if not exists public.reader_mood_nouns (
  mood_slug  text primary key,
  noun_en    text not null,
  noun_el    text not null,
  tagline_en text not null,
  tagline_el text not null,
  icon       text not null
);
alter table public.reader_mood_nouns enable row level security;
drop policy if exists reader_mood_nouns_read on public.reader_mood_nouns;
create policy reader_mood_nouns_read on public.reader_mood_nouns for select to anon, authenticated using (true);

insert into public.reader_mood_nouns (mood_slug, noun_en, noun_el, tagline_en, tagline_el, icon) values
  ('adventurous',  'Explorer',       'Εξερευνητής',         'You read to go somewhere new.',          'Διαβάζεις για να πας κάπου αλλού.',          'compass'),
  ('dark',         'Raven',          'Κοράκι',              'The darker the story, the better.',      'Όσο πιο σκοτεινή η ιστορία, τόσο καλύτερα.', 'moon'),
  ('funny',        'Jester',         'Γελωτοποιός',         'A good book makes you laugh out loud.',  'Ένα καλό βιβλίο σε κάνει να γελάς δυνατά.',   'happy'),
  ('heartwarming', 'Warm Soul',      'Ζεστή Ψυχή',          'Stories that feel like a hug.',          'Ιστορίες που μοιάζουν με αγκαλιά.',           'sunny'),
  ('hopeful',      'Lighthouse',     'Φάρος',               'You always look for the light.',         'Ψάχνεις πάντα το φως.',                       'bonfire'),
  ('inspiring',    'Spark',          'Σπίθα',               'Books that light a fire in you.',        'Βιβλία που ανάβουν φωτιά μέσα σου.',          'flash'),
  ('intimate',     'Kindred Spirit', 'Αδελφή Ψυχή',         'Close stories, quiet voices.',           'Κοντινές ιστορίες, χαμηλές φωνές.',           'people'),
  ('ironic',       'Sharp Mind',     'Κοφτερό Μυαλό',       'You read between the lines.',            'Διαβάζεις ανάμεσα στις γραμμές.',             'glasses'),
  ('melancholic',  'Autumn Soul',    'Φθινοπωρινή Ψυχή',    'A beautiful sadness is your season.',    'Η όμορφη θλίψη είναι η εποχή σου.',           'rainy'),
  ('mysterious',   'Seeker',         'Αναζητητής',          'Every book hides a secret.',             'Κάθε βιβλίο κρύβει ένα μυστικό.',             'key'),
  ('nostalgic',    'Memory Keeper',  'Φύλακας Αναμνήσεων',  'The past always calls you back.',        'Το παρελθόν πάντα σε καλεί πίσω.',            'time'),
  ('raw',          'Brave Heart',    'Γενναία Καρδιά',      'You don''t look away.',                  'Δεν γυρνάς το βλέμμα αλλού.',                 'shield'),
  ('reflective',   'Thinker',        'Στοχαστής',           'You pause and think after every chapter.', 'Σταματάς και σκέφτεσαι μετά από κάθε κεφάλαιο.', 'cafe'),
  ('romantic',     'Romantic Soul',  'Ρομαντική Ψυχή',      'You believe in love stories.',           'Πιστεύεις στις ιστορίες αγάπης.',             'rose'),
  ('satirical',    'Satirist',       'Σατιρικό Πνεύμα',     'Nothing is too serious to laugh at.',    'Τίποτα δεν είναι τόσο σοβαρό που να μη γελάς.', 'chatbubbles'),
  ('tense',        'Thrill Seeker',  'Κυνηγός Συγκινήσεων', 'You can''t put it down.',                'Δεν μπορείς να το αφήσεις από τα χέρια σου.', 'pulse'),
  ('unsettling',   'Sleepwalker',    'Υπνοβάτης',           'Stories that stay with you at night.',   'Ιστορίες που σε ακολουθούν τη νύχτα.',        'cloudy-night'),
  ('whimsical',    'Free Spirit',    'Ελεύθερο Πνεύμα',     'A little magic on every page.',          'Λίγη μαγεία σε κάθε σελίδα.',                 'color-wand')
on conflict (mood_slug) do nothing;

create or replace function public.get_reader_profile()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  v_themes       jsonb;
  v_mood_noun    text;   -- mood slug naming a Literature-only reader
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

      -- Theme mix for the card's bar, used when Literature swamps the genre mix.
      select coalesce(jsonb_agg(jsonb_build_object('slug', slug, 'label_en', label_en, 'label_el', label_el,
                                                  'score', round(score::numeric, 2)) order by score desc), '[]'::jsonb)
      into v_themes
      from (
        select t.slug, t.label_en, t.label_el,
               sum(case r.status when 'completed' then 3 when 'reading' then 2 else 1 end
                   * greatest(fn_rating_factor(r.rating), 0)
                   * case when bt.strength = 'clear' then 1 else 0.6 end) as score
        from "readingList" r
        join book_tags bt on bt.book_id = r."bookId"
        join tags t on t.id = bt.tag_id and t.facet = 'theme'
        where r."userId" = v_uid
        group by t.slug, t.label_en, t.label_el
        order by score desc
      ) th;

      -- Literature is a catch-all (most of the catalog), so a Literature
      -- reader is named after their most distinctive mood instead (migration 48).
      if v_noun = 'literature' then
        select tw.slug into v_mood_noun
        from (
          select t.slug,
                 sum(case r.status when 'completed' then 3 when 'reading' then 2 else 1 end
                     * case when bt.strength = 'clear' then 1 else 0.6 end) as score,
                 count(distinct r."bookId") as books,
                 (select count(*) from book_tags x where x.tag_id = t.id)::numeric as catalog_n
          from "readingList" r
          join book_tags bt on bt.book_id = r."bookId"
          join tags t on t.id = bt.tag_id and t.facet = 'mood'
          where r."userId" = v_uid
          group by t.id, t.slug
        ) tw
        where tw.books >= 2 and exists (select 1 from reader_mood_nouns m where m.mood_slug = tw.slug)
        order by tw.score * power(greatest(tw.catalog_n, 1) / greatest((select count(*) from book_tags), 1), -0.35) desc
        limit 1;
      end if;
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
             'mood', mn.mood_slug,
             'noun_en', coalesce(mn.noun_en, a.noun_en), 'noun_el', coalesce(mn.noun_el, a.noun_el),
             'of_en', coalesce(f.of_en, fg.of_en, a.of_en),
             'of_el', coalesce(f.of_el, fg.of_el, a.of_el),
             'tagline_en', coalesce(mn.tagline_en, a.tagline_en), 'tagline_el', coalesce(mn.tagline_el, a.tagline_el),
             'icon', coalesce(mn.icon, a.icon),
             'flavour', v_flavour)
    into v_type
    from reader_archetypes a
    left join reader_flavours  f  on v_flavour = 'tag:'   || f.tag_slug
    left join reader_archetypes fg on v_flavour = 'genre:' || fg.genre_slug
    left join reader_mood_nouns mn on mn.mood_slug = v_mood_noun
    where a.genre_slug = v_noun;

    update users
       set "readerGenre" = v_noun, "readerFlavour" = v_flavour, "readerTypeAt" = now()
     where id = v_uid
       and ("readerGenre" is distinct from v_noun or "readerFlavour" is distinct from v_flavour);
  end if;

  return v_base || jsonb_build_object(
    'type', v_type,
    'source', v_source,
    'moods', coalesce(v_moods, '[]'::jsonb),
    'themes', coalesce(v_themes, '[]'::jsonb)
  );
end;
$function$;
