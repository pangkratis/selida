-- OPTIONAL — NOT RUN. Reader type clay icon keys in the database (2026-12-15).
--
-- The app does NOT need this: it maps reader types to their clay icons in code
-- (constants/reader-type-icons.ts → assets/images/icons/reader-types/<key>.png),
-- keyed by type.mood ('mood-<slug>') or type.genre (the genre slug).
-- Run this only if the icon choice should later become editable in the
-- dashboard; the app would then still need a change to read icon_image.
-- Additive: one nullable column per table, no function changes.

alter table public.reader_archetypes add column if not exists icon_image text;
alter table public.reader_mood_nouns add column if not exists icon_image text;

comment on column public.reader_archetypes.icon_image is
  'Clay icon key: assets/images/icons/reader-types/<icon_image>.png (genre slug).';
comment on column public.reader_mood_nouns.icon_image is
  'Clay icon key: assets/images/icons/reader-types/<icon_image>.png (mood-<mood_slug>).';

update public.reader_archetypes set icon_image = genre_slug where icon_image is null;
update public.reader_mood_nouns set icon_image = 'mood-' || mood_slug where icon_image is null;
