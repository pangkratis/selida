-- Book embeddings, step 1: storage + background job (2026-11-07).
--
-- After the pilot (Gemini preferred 16–8 over Voyage; user chose text-only
-- vectors so genre/themes/moods/author stay separate, tunable signals) every
-- book gets one vector made from its own text:
--   title + subtitle + description (first 1000 characters)
-- with gemini-embedding-001, 768 dimensions, task SEMANTIC_SIMILARITY, stored
-- as halfvec (2 bytes per number, ~1.5 KB per book, ~300 MB for the catalog).
--
-- The Edge Function `embed-books` (pg_cron every 5 minutes; 1,000 books per run,
-- ~18 s, so the catalog takes ~16 hours) takes the next books, embeds them in batches of 100 and saves them.
-- Order: books in someone's list first, then everything else by id (keyset
-- cursor that stops at the last book taken, so each call stays fast and no
-- book is skipped). When the cursor
-- reaches the end it starts over, which also picks up new books from the
-- monthly ingestion and books whose text changed (text_hash differs).
--
-- The similarity index (HNSW) is created in step 2, after the backfill: building
-- it once on full data is much faster than updating it on every insert.
--
-- One-off setup NOT in this file (it holds a secret):
--   supabase secrets set EMBED_CRON_SECRET=<random>
--   select vault.create_secret('<same random>', 'embed_cron_secret');
--   supabase functions deploy embed-books --no-verify-jwt
-- Pause: update embed_state set enabled = false;

create extension if not exists vector with schema extensions;

create table if not exists public.book_embeddings (
  book_id      text primary key references public.books(id) on delete cascade,
  embedding    extensions.halfvec(768) not null,
  model        text not null,
  text_hash    text not null,
  embedded_at  timestamptz not null default now()
);

alter table public.book_embeddings enable row level security;
revoke all on public.book_embeddings from anon, authenticated;

create table if not exists public.embed_state (
  id             int primary key default 1 check (id = 1),
  enabled        boolean     not null default true,
  model          text        not null default 'gemini-embedding-001',
  per_run        int         not null default 1000,   -- the API returns at most 1000 rows per call
  cursor_id      text        not null default '',
  running_since  timestamptz,
  last_run_at    timestamptz,
  last_result    text,
  total_embedded bigint      not null default 0
);
insert into public.embed_state (id) values (1) on conflict (id) do nothing;
alter table public.embed_state enable row level security;
revoke all on public.embed_state from anon, authenticated;

-- The exact text that is embedded. The Edge Function receives this text from
-- fn_embed_next_batch and never builds its own, so this is the only definition.
create or replace function public.fn_embed_text(b public.books)
returns text
language sql
immutable
as $$
  select concat_ws('. ',
    nullif(trim(b.title), ''),
    nullif(trim(b.subtitle), ''),
    nullif(trim(left(b.description, 1000)), ''));
$$;

-- Claims a run and returns the next books to embed (0 rows = nothing to do).
create or replace function public.fn_embed_next_batch(p_limit int default null)
returns table (book_id text, input text, text_hash text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_state  embed_state;
  v_left   int;
  v_got    int;
  v_ids    text[];
  v_scan_max text;
  v_scanned  int;
begin
  select * into v_state from embed_state where id = 1;
  if not v_state.enabled
     or (v_state.running_since is not null and v_state.running_since > now() - interval '8 minutes') then
    return;
  end if;
  update embed_state set running_since = now() where id = 1;
  v_left := least(greatest(coalesce(p_limit, v_state.per_run), 1), 2000);

  -- 1. Books in someone's reading list that have no (current) vector.
  return query
    select b.id, fn_embed_text(b), md5(fn_embed_text(b))
    from (select distinct r."bookId" as id from "readingList" r) l
    join books b on b.id = l.id
    left join book_embeddings e on e.book_id = b.id
    where b."isActive" is distinct from false
      and length(coalesce(b.description, '')) >= 50
      and (e.book_id is null or e.text_hash <> md5(fn_embed_text(b)))
    limit v_left;
  get diagnostics v_got = row_count;
  v_left := v_left - v_got;
  if v_left <= 0 then return; end if;

  -- 2. Everything else, walking the ids with a cursor. The cursor moves to the
  --    last book taken when the batch is full, otherwise past everything scanned;
  --    at the end of the table it starts over (new and changed books).
  select max(s.id), count(*) into v_scan_max, v_scanned
  from (select b.id from books b where b.id > v_state.cursor_id order by b.id limit 4000) s;

  select array_agg(id order by id) into v_ids
  from (
    select s.id
    from (select b.* from books b where b.id > v_state.cursor_id order by b.id limit 4000) s
    left join book_embeddings e on e.book_id = s.id
    where s."isActive" is distinct from false
      and length(coalesce(s.description, '')) >= 50
      and (e.book_id is null or e.text_hash <> md5(fn_embed_text(s)))
    order by s.id
    limit v_left
  ) t;

  update embed_state
     set cursor_id = case
           when coalesce(cardinality(v_ids), 0) >= v_left then v_ids[cardinality(v_ids)]
           when v_scanned < 4000 then ''
           else v_scan_max
         end
   where id = 1;

  return query
    select b.id, fn_embed_text(b), md5(fn_embed_text(b))
    from books b
    where b.id = any (coalesce(v_ids, '{}'))
    order by b.id;
end;
$$;

-- Saves vectors: items = [{ id, v: number[768], hash }].
create or replace function public.fn_embed_save(p_items jsonb, p_model text)
returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_n int;
begin
  insert into book_embeddings (book_id, embedding, model, text_hash, embedded_at)
  select x->>'id', ((x->'v')::text)::halfvec(768), p_model, x->>'hash', now()
  from jsonb_array_elements(p_items) x
  where exists (select 1 from books b where b.id = x->>'id')
  on conflict (book_id) do update
     set embedding = excluded.embedding, model = excluded.model,
         text_hash = excluded.text_hash, embedded_at = excluded.embedded_at;
  get diagnostics v_n = row_count;
  update embed_state set total_embedded = total_embedded + v_n where id = 1;
  return v_n;
end;
$$;

create or replace function public.fn_embed_end(p_note text)
returns void
language sql
security definer
set search_path = public
as $$
  update embed_state set running_since = null, last_run_at = now(), last_result = left(p_note, 300) where id = 1;
$$;

-- Cheap check for the cron job: enabled and not already running.
create or replace function public.fn_embed_should_run()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select s.enabled and (s.running_since is null or s.running_since < now() - interval '8 minutes')
  from embed_state s where s.id = 1;
$$;

do $$
declare f text;
begin
  foreach f in array array['fn_embed_next_batch(int)', 'fn_embed_save(jsonb,text)', 'fn_embed_end(text)', 'fn_embed_should_run()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- ── Schedule ────────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from cron.job where jobname = 'embed-run') then
    perform cron.unschedule('embed-run');
  end if;
end $$;

select cron.schedule('embed-run', '*/5 * * * *', $cron$
  select net.http_post(
    url := 'https://rxovzritmmnpodojhfuj.supabase.co/functions/v1/embed-books',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'embed_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  )
  where public.fn_embed_should_run();
$cron$);
