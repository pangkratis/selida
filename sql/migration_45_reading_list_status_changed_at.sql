-- When did a book enter its current list? (2026-11-16)
--
-- The profile shows newly added books first in every shelf. addedAt is only the
-- date a book was first saved, so a book saved to the wishlist months ago and
-- started today would sit far down "Currently reading". statusChangedAt is set
-- by a trigger whenever a book is added or moves to another list (any way:
-- book page, profile menu, direct insert), like completedAt (migration 40).
-- Back-fill: completedAt for finished books, otherwise addedAt.

alter table public."readingList" add column if not exists "statusChangedAt" timestamptz;

create or replace function public.fn_reading_list_status_changed_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    new."statusChangedAt" := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_reading_list_status_changed_at on public."readingList";
create trigger trg_reading_list_status_changed_at
  before insert or update of status on public."readingList"
  for each row execute function public.fn_reading_list_status_changed_at();

-- Back-fill (an UPDATE of statusChangedAt only, so the trigger above doesn't fire).
update public."readingList"
   set "statusChangedAt" = coalesce("completedAt", "addedAt"::timestamptz, now())
 where "statusChangedAt" is null;

create index if not exists reading_list_user_status_changed_idx
  on public."readingList" ("userId", status, "statusChangedAt" desc);
