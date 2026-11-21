-- Book embeddings, step 2a: the similarity index (2026-11-08).
--
-- HNSW over the 768-dim halfvec vectors with cosine distance, built once on the
-- full backfill (~190k books). Building it can take several minutes — longer
-- than the API's statement limit — so it runs as a one-off pg_cron job that
-- removes itself first, with statement_timeout = 0 (the database's default
-- 2-minute limit cancelled the first attempts and cron kept retrying). Plain CREATE INDEX (not CONCURRENTLY: cron runs the
-- command as one transaction); it only blocks the embedding job's inserts
-- while it builds.
-- Check progress: select * from pg_stat_progress_create_index;
-- Done when:      select indexname from pg_indexes where indexname = 'book_embeddings_hnsw';

select cron.schedule('build-embed-index', '* * * * *', $job$
  select cron.unschedule('build-embed-index');
  set statement_timeout = 0;
  set maintenance_work_mem = '256MB';
  create index if not exists book_embeddings_hnsw
    on public.book_embeddings using hnsw (embedding extensions.halfvec_cosine_ops)
    with (m = 16, ef_construction = 64);
$job$);
