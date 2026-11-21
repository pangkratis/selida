-- Ratings for a list of books at once (2026-11-21), for the Home / Explore shelves.
--
-- get_book_rating (migration 46) answers for one book; a shelf page has 24, so this
-- takes an array. Same edition merging: a book's average covers every edition with
-- the same lower(title) + lower(first author). Only books with at least p_min
-- ratings come back (the app shows an average from 3 up), so the reply stays tiny.
--
-- Starts from the RATED books (bookStats.ratingCount > 0, a small set, partial
-- index below) rather than looking up every requested book's editions, so it does
-- not need an index on lower(title).
--
-- Additive only: new function + index; nothing existing changes.

create index if not exists bookstats_rated_idx
  on public."bookStats" ("bookId")
  where "ratingCount" > 0;

create or replace function public.get_book_ratings(p_book_ids text[], p_min int default 3)
returns table (book_id text, rating_count int, average numeric)
language sql
stable
security definer
set search_path = public
as $$
  with req as (
    select b.id, lower(b.title) as t, lower(coalesce(b.authors[1], '')) as a
    from books b
    where b.id = any(p_book_ids)
  ),
  rated as (
    select b.id, lower(b.title) as t, lower(coalesce(b.authors[1], '')) as a,
           st."ratingCount" as n, st."ratingSum" as s
    from "bookStats" st
    join books b on b.id = st."bookId"
    where st."ratingCount" > 0
  )
  select r.id,
         sum(x.n)::int,
         round(sum(x.s)::numeric / sum(x.n), 1)
  from req r
  join rated x
    on x.id = r.id
    or (r.a <> '' and x.t = r.t and x.a = r.a)
  group by r.id
  having sum(x.n) >= greatest(p_min, 1);
$$;

revoke execute on function public.get_book_ratings(text[], int) from public, anon;
grant  execute on function public.get_book_ratings(text[], int) to authenticated;
