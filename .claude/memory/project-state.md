# Selida — Project State

## Screens (app/(tabs)/)

### Home (index.tsx) — Complete & Polished
- **Mobbin redesign pass (2026-12-11, uncommitted at time of writing)**: header = one `title1`
  "<greeting>, <first name>" (first word of displayName; numberOfLines 2 so it wraps, never
  truncates — the full name truncated on medium phones). No emoji, no display-size name, no subtitle
  (`homeSubtitle` deleted). 🔥 removed from `homeTrending`. Tried and dropped the same day at the
  owner's request: a "Continue reading" row (Selida is not a reading app) and a search pill on Home
  ("overkill, we have a search page"). Owner: take references from any discovery app with
  recommendation rows (Netflix, Disney+, Apple TV, Hulu…), not only book apps.
- **Endless shelves (2026-10-15)**: Home is meant to be browsed by scrolling the shelves; "See all" →
  book-list is the fallback. Every shelf except Recently Viewed is one `PagedShelfSection`
  (index.tsx) → `usePagedShelf` (hooks/use-paged-shelf.ts: pages of 24, loads the next page when
  within 2 screens of the end, module-level 10-min cache, `clearPagedShelfCache()` on pull-to-
  refresh) → `HorizontalBookShelf` (`onEndReached`, `loadingMore` footer spinner).
  Sources: Recommended = `getRecommendationPage` (slices of one jittered, author-capped pool of
  ≤250, so pages are stable); Trending = `fetchShelfPage('trending')` (bookStats by views, ends when
  bookStats runs out — only ~112 rows pre-launch); Because-you-read / Popular-in / More-from-
  author / Quick reads / New arrivals = `fetchShelfPage` (services/shelves.ts) → RPC
  `get_shelf_books(kind, key, offset, limit, exclude_id)` (sql/migration_23_shelf_pages.sql).
- **Why an RPC**: paging straight off `books` took 3.5–16 s at 186k rows (8 s authenticated
  timeout). The RPC picks ids from narrow tables (`book_categories`, index-only `pageCount`
  scan, `createdAt` index), orders by bookStats engagement then a per-user per-day md5 shuffle
  (stable while paging, rotates daily), excludes the caller's reading list server-side, and
  reads `books` for the page only. Author kind collapses editions by title. 20–400 ms warm.
- **Skeletons + shelf icons (2026-12-11)**: `ShelfSkeleton` (index.tsx) replaces the shelf spinners —
  grey `theme.border` blocks in the shelf's footprint (header bar + 4 covers, or header + featured
  card), opacity pulse 0.55↔1 / 700 ms. Every shelf header has one small icon (now 3D, see "3D icons"; was a palette Ionicon)
  (`SHELF_ICONS`: recommended sparkles/yellow, trending flame/pink, because-you-read book/blue,
  author person/purple, popular star/yellow, quick timer/green, recent eye/blue, new leaf/green) —
  the owner's "neutral screen, small colourful details" feel (Notion, Instacart).
- **2026-12-11 (owner): Home no longer uses the carousel.** Shelves are plain `HorizontalBookShelf`
  with `cardWidth={SHELF_COVER_WIDTH}` (112 dp, ~3 covers + a peek) and free scrolling
  (`decelerationRate` 'normal' for every non-carousel shelf, Explore/onboarding included).
  Recommended is now `variant="featured"` → `FeaturedBookRow` in index.tsx: wide surface cards
  (≤360 dp, 100×150 cover, serif title3, author + rating, 4-line description), one card per swipe
  (`snapToInterval` + `disableIntervalMomentum`). References: Peacock, Disney+, Tubi heroes; Netflix,
  HBO Max, Hulu rows. `snapCenter` code stays in the component, unused by Home.
- (historical) **One swipe = one book, centred (2026-10-21, replaces the earlier snap-to-start)**: Home shelves
  pass `snapCenter` to `HorizontalBookShelf`. The first book rests at the left margin (20 dp); every
  later book snaps to the screen centre with the margin included in the maths
  (`offset_i = left + 156·i + 70 − viewport/2`, `buildSnapOffsets`; right padding `(viewport−140)/2`
  so the last book can centre too; on screens wider than ~490 dp the first few books share offset 0).
  Native snapping is NOT used: `decelerationRate={0}` kills native momentum, and `onScrollBeginDrag`
  / `onScrollEndDrag` pick `start ± 1` (drag > 24 dp, or > 8 dp with a quick flick) and call
  `scrollToOffset({animated:true})`, so short, medium, long and hard swipes all end identically.
  **Android reports the release velocity of the finger, iOS that of the content — the sign is flipped
  on Android**; direction comes from the drag distance first (a velocity-only direction made backward
  swipes go forward). Opt-in: Explore/onboarding use the same shelf in padded containers.
  Measured 2026-10-21 (adb swipes, Pixel emulators, density overridden to emulate widths, app
  restarted each time): 360/411/448/601/768 dp wide → every swipe 67–383 dp long moves exactly one
  book, forward and backward, and lands within 0.3 dp of the screen centre; 28 swipes in a row
  keep centring while more pages load; tapping the centred book opens details; vertical page scroll
  from over a shelf still works.
  **Tried and dropped**: `snapToInterval` (left-aligned, long swipes carried 2–3 books, and its
  rounded px step drifted on fractional densities); `snapToOffsets` with all offsets (long swipes
  skip books) or a 3-offset window (a drag past the window rests anywhere); symmetric padding
  `(width−140)/2` at the start (big empty gap before the first book).
  **Untested**: iOS (momentum/velocity semantics differ), real fingers, real small/large hardware.
  Testing gotchas: Fast Refresh keeps a shelf's native scroll offset (cold-start Expo Go to test),
  and changing density at runtime leaves stale px conversions (restart the app after each change).
- **Topic shelves no longer use `books.categories` (2026-10-17)**: "Because you read" and
  "Popular in" are seeded from a genre or a subject heading. `computeDynamicPlan` (index.tsx) picks,
  per sampled reading-list book, the most specific subject heading that has ≥ `MIN_TOPIC_BOOKS`
  (40) books (counts via `subcategories(book_subcategories(count))`), else its best genre that has
  ≥ 40 books (`get_browsable_genres(p_min_books: 40)` + `book_genres(genres(...))` embed). Seeds are
  unique per topic; the Popular-in shelf takes a topic not already used and is **omitted** when
  there is none (the old fallback repeated a Because-you-read topic). Shelf kinds in
  `get_shelf_books` are now `genre | subcategory | author | quick | new` (`category` removed,
  sql/migration_24_shelf_genre_subject.sql). Only 38 of 1,016 subject headings have ≥ 40 books
  (subcategory sync ~2% done), so most shelves are genre shelves for now.
- **Saved books and their editions are hidden (migration_25)**: `fn_saved_work_ids(user)` (internal,
  execute revoked from clients) returns the user's saved ids plus other editions matched by
  lower(title) + lower(first author), using index `books_title_lower_idx`. `fn_recommend_ids` and
  `get_shelf_books` (all kinds, incl. new `trending`) exclude that set while picking ids, so pages
  stay full. The CTE is `materialized` — without it recommendations took 2 s instead of ~90 ms.
- Recently Viewed is unchanged (≤30, personal history, hides by id only).
- Recent Activity: placeholder — empty state only, not implemented
- Pull-to-refresh via RefreshControl; useRef for interval management

### Explore (explore.tsx) — Complete & Refined
- **Mobbin pass (2026-12-11, uncommitted at time of writing)**: '?' watermarks removed; display
  headline "Find your next read" replaced by a `title1` screen title (`tabExplore`) at
  `insets.top + Spacing.md`, same as Home's header, so the search field sits near the top
  (`exploreHeadline` key deleted). Gutter 24 → `Spacing.screen` (20). Recently viewed covers 112 dp
  like Home. References: Blinkist / The Atlantic search tabs (title + field at top), eBay, Substack,
  OpenSea (field first, plain background). Notes below about watermarks are historical.
  **Genre grid (same day)**: under the field (after recent searches) a "Είδη"/"Genres" two-column
  grid of plain surface tiles from `get_browsable_genres(40)` sorted by `sort_order` (25 genres on
  2026-12-11). Tap → `/book-list` `{type:'genre', key:<slug>, title:<localized name>}`; book-list
  pages it with `fetchShelfPage('genre', slug, offset, 30)` (same RPC as Home shelves). The
  `exploreHint` line (it repeated the placeholder) was deleted. References: Prime Video, Google TV,
  Roku, Tubi, Goodreads search tabs.
  Revised same day (owner: "all genres dumped", "boring", app is playful like the logo): only 6
  tiles, "Όλα"/"Λιγότερα" toggles the rest in place (`GENRES_COLLAPSED`); grid now sits AFTER the
  Recently viewed shelf so that shelf is visible without scrolling; tiles are tinted with
  `AccentPalette[i % 5]` and carry a big rotated per-genre Ionicon in the corner (`GENRE_ICONS`).
  References: Spotify / Particle / Roku coloured genre tiles with corner art.
  Revised again (owner): genres back ABOVE Recently viewed, as a horizontal three-row strip of all
  genres (columns of `GENRE_ROWS`=3, tile ≈42% of screen width so the next column peeks); the
  See-all toggle was dropped. Strip and Recently viewed shelf both bleed to the screen edges
  (`edgeBleed` negative margin + gutter as content padding).
  Toned down (owner: "subtle, not screaming FUN", pointed at Instacart home): tiles are plain
  `theme.surface` + card elevation, 64 dp, label left, upright 26 dp Ionicon right — the icon is the
  ONLY coloured part (AccentPalette cycle). No tinted backgrounds, no big rotated corner glyphs.
- Tab switch animation (app/(tabs)/_layout.tsx `transitionSpec`) 650 → 400 ms (owner: too slow).
- **Accent is purple (2026-11-21)**: `accent = AccentPalette[4]` (#C07ED6, the Explore tab color) for the search card's focus border/glow, magnifier and search button — was blue [1]. The background '?' watermarks were mixed palette colors; since the style system (2026-12-11, one accent per screen) they are all the purple accent.
- **Top fade (2026-11-21)**: content scrolled up ran under the status bar. Absolute `LinearGradient` at the top: solid `theme.background` for `insets.top`, then fades out over `TOP_FADE` (28 dp); mirrors the existing bottom fade. Verified on the emulator. Profile got a 28 dp top fade too (its SafeAreaView has edges top, so content stops below the status bar with a hard edge; the fade sits at the top of the inner View). Home not checked.
- Layout: decorative "?" watermarks behind everything (`pointerEvents:'none'`), inside one
  `ScrollView` (`style={{flex:1}}`, `contentContainerStyle={styles.stage}`): a headline, a search
  card, then either the recent-searches list or a hint line, then a "Recently viewed"
  `HorizontalBookShelf` as the last item in scroll flow (bottom fade via `LinearGradient`,
  absolutely positioned as a sibling AFTER the `ScrollView` — unaffected by this restructure).
  Results on submit → `books-grid` with `mode:'search'`.
  - **Restructured 2026-09-17 (was a non-scrolling `flex:1` layout) — recent searches overlapped
    "Recently viewed"**: previously `stage` was a plain `View` with `flex:1`, and "Recently
    viewed" was a separate sibling `View` rendered after it (no `flex`) — Yoga sizes non-flex
    siblings first, then gives the `flex:1` sibling exactly the REMAINING space as a hard box, not
    a suggestion. With several recent searches (up to `MAX_VISIBLE`=5), `stage`'s actual content
    height could exceed that remaining box, and since a plain `View` doesn't clip by default, the
    overflow rendered straight through/over "Recently viewed" below it instead of pushing it down
    — a classic Yoga trap for "flex:1 + pinned-to-bottom sibling" layouts with variable-height
    content above. **Fixed by making `stage` a real `ScrollView`** (content flows and scrolls
    instead of overflowing a fixed box) with "Recently viewed" moved INSIDE it as just the next
    item in scroll flow, not a separately-pinned sibling. Knock-on changes: `stage`'s own `flex:1`
    was removed (wrong for a `contentContainerStyle` — can collapse short content) and its
    `paddingBottom` now carries `TAB_BAR_CONTENT_CLEARANCE` unconditionally (previously that lived
    on `recentlyViewedSection`, which doesn't render at all when there's no recently-viewed
    history, silently losing the tab-bar clearance in that case — moving it to `stage` fixes that
    edge case too); `recentlyViewedSection`'s own `paddingHorizontal:24`-equivalent duplication
    (`recentlyViewedLabel`'s `paddingHorizontal:24` + the shelf's `contentPaddingHorizontal={24}`)
    was removed since the section is now genuinely nested inside `stage`'s own
    `paddingHorizontal:24` and would otherwise be double-inset — the shelf now passes
    `contentPaddingHorizontal={0}`. **General rule for this codebase: don't pin a variable-height
    section to the bottom of a screen via a `flex:1` sibling above it** — if the flex sibling's
    content can grow (a list, search results, anything user-driven), wrap the whole screen in a
    real `ScrollView` instead, or the content will silently overflow into whatever's pinned below
    it rather than pushing it down.
- **Fixed 2026-09-17 — typing caused layout shift**: two elements used to appear/disappear as the
  user typed, shoving everything below them up/down: (1) a big circular "search icon orb" above
  the headline, shown only while the recent-searches list was visible (i.e. hidden as soon as
  `searchText` became non-empty) — removed entirely, along with the now-dead
  `showRecent`/`hideOrb` vars; (2) a full-width "Search →" pill button that appeared below the
  search card only when `searchText.length > 0` — removed. The search-trigger action it provided
  moved INSIDE the search card itself: the trailing clear (`close-circle`) button was replaced
  with a small circular arrow button (`styles.inlineSearchButton`, same
  `searchText.length > 0` visibility) that calls `saveAndNavigate(searchText)` directly — tapping
  it (or the keyboard's `returnKeyType="search"` key, unchanged) submits the search. The
  recent-searches-list-vs-hint block right below the search card is now keyed only on
  `recentSearches.length > 0`, not on `searchText` too, so it no longer toggles based on typing
  either. Net effect: nothing above or below the search card changes shape while typing — only
  the trailing icon inside the search card itself swaps. **Clearing the search text via a
  dedicated button was intentionally removed** per this request; backspace/keyboard clear still
  works.

### Star ratings (2026-11-16, migration 46)
- Decisions (user OK'd defaults): whole stars 1–5, no review text, finished books only, show
  the average only from 3 ratings up (`MIN_RATINGS_TO_SHOW`).
- DB: `readingList.rating` smallint 1–5; `bookStats."ratingCount"/"ratingSum"` kept by trigger
  `trg_reading_list_rating_stats` (insert/update of rating/delete); `get_book_rating(book_id)`
  → {count, average, mine} over ALL editions (same lower(title)+lower(first author)).
- Signals: `fn_rating_factor` 5★ 2.0 · 4★ 1.5 · 3★/none 1.0 · 2★ −0.5 · 1★ −1.0 applied in
  fn_user_taste (dislikes kept as negative genre/tag/author weights; normalised by the max
  POSITIVE weight), fn_recommend_ids (rl weights) and get_reader_profile (clipped at 0, so
  disliked books don't shape the reader type). fn_user_taste_vector repeats 5★ ×5, 4★ ×4,
  3★/none ×3, 1–2★ ×0. Quality boost in Recommended: shrunk average
  ((sum + 3×3.5)/(count + 3) − 3.5) × 4, up to +6. Tested: a 2★ on Σφαγείο 5 made Vonnegut and
  its themes (survival, war, funny) negative.
- App: `services/ratings.ts`, `components/star-rating.tsx` (STAR_COLOR #F2B01E),
  `components/rating-prompt.tsx` ("How was it?", skippable). Book page: average under the
  author (★ 4.3 · 12 ratings, ≥3 only) and "Your rating" stars above the CTA for finished books
  (tap to change). Prompt opens after "Mark as finished" on the book page and from the profile
  menu. Verified on the emulator: stars render, tapping 4 saved rating 4 + bookStats 1/4 (test
  rating reset afterwards). The prompt itself was NOT exercised on the emulator (would change
  the test account's lists). Gotcha again: emptyColor must mix from theme.surface, not
  theme.background (8-digit hex).
- **Ratings on shelves (2026-11-21, migration 47, applied live)**: `get_book_ratings(ids text[],
  p_min int default 3)` → rows (book_id, rating_count, average) only for books with ≥ p_min
  ratings, editions merged like get_book_rating; starts from rated bookStats rows (partial index
  `bookstats_rated_idx` where ratingCount > 0), 3 ms for 24 ids. App: `useShelfRatings(ids)` in
  services/ratings.ts — ids from all shelves collected for one tick → one RPC (chunks of 200),
  10-min module cache incl. "no average"; the hook returns `useSyncExternalStore(...)` of an
  immutable `ratingSnapshot` Map REPLACED on every change. (First version used
  `useMemo(..., [key, version])` with `void version` inside — React Compiler dropped the dead
  read, so the Map was built once, empty, and stars never appeared.) `clearShelfRatingCache()`
  (Home pull-to-refresh, after `setMyRating`) expires entries and re-requests every known id —
  just clearing would never refetch, since the shelves' id lists don't change. HorizontalBookShelf
  author line = row: author (flexShrink, 1 line, …) + Ionicons `star` in STAR_COLOR #F2B01E
  (14 carousel / 13 Explore; was 12/11) + `average.toFixed(1)`. A rounded SVG star + yellower
  #FFC21A was tried 2026-11-21 and reverted by the user — keep the Ionicons star and amber.
  carousel centres the pair, non-carousel (Explore) puts the rating at the right edge;
  `extraData={ratings}` so FlatList re-renders. On 2026-11-21 only 2 ratings existed (no book
  ≥ 3), so nothing shows yet. Verified on the emulator with MIN temporarily 1: Recommended
  "Σφαγείο 5" → "Kurt Vonnegut ★ 4.0" centred.

### Profile shelves newest first (2026-11-16, migration 45)
- All three profile shelves and the see-all lists (book-list user-reading/wishlist/completed) sort
  by when the book entered its current list: `statusChangedAt ?? completedAt ?? addedAt`, desc,
  client-side. Queries use `select('*')` so they work before AND after migration_45.
- migration_45: `readingList."statusChangedAt"` + trigger `trg_reading_list_status_changed_at`
  (set on insert or status change), back-fill completedAt/addedAt, index (userId, status,
  statusChangedAt desc). Applied 2026-11-16; all 78 rows back-filled.

### Home shelves are a centred carousel (2026-11-16)
- `HorizontalBookShelf` with `snapCenter` (all Home shelves): card width = clamp(160, 42% of
  screen, 220) (≈173 on a 411-dp phone, was a fixed 140; 50% was tried first and felt too big), cover ratio 200/140. Padding and
  snapping changed 2026-11-21, see "Neutral start" below.
  Neighbours peek in and shrink/fade (scale 0.88, opacity 0.55) via an Animated scroll value
  (native driver). Title/author centred and slightly larger. Non-snap uses (Explore, onboarding)
  unchanged (140 wide).
- Snapping is NATIVE since 2026-11-16 (user: "transition a bit harsh"): `snapToInterval = card +
  gap`, `snapToAlignment start`, `decelerationRate fast`, `disableIntervalMomentum false`. The old
  hand-made snap (momentum off + scrollToOffset on release) felt abrupt. With
  disableIntervalMomentum=true, Android snapped short swipes/flicks BACK — so it stays false;
  measured: short flicks advance one book, a long fast flick also moved one.
- **Neutral start (2026-11-21, replaces the centred-first-book start)**: user disliked the empty
  gap before book 1. Now left padding = margin, right padding stays (screen − card)/2. Rest 0 = a
  plain row with every book full size (nothing highlighted); rest k≥1 centres book k
  (`firstCentre = margin + step + card/2 − screen/2`, then + step each). Native `snapToOffsets`
  (replaces snapToInterval); per-book opacity/scale interpolate over [0, rest 1, rest i−1, i, i+1]
  with rest 0 = full for all. First swipe is shorter (~85 dp on a 411-dp phone vs ~190 later).
  Emulator check (411 dp) only got as far as: neutral row correct, short flick landed book 2
  within 0.5 px of centre, two more swipes centred within 0.5 px. Then test swipes from the screen
  edge triggered Android's back gesture and Expo Go lost the bundle. NOT yet verified: long fast
  flicks skipping books (snapToOffsets skipped books in 2026-10 under different settings), going
  back to rest 0, other widths, iOS. User is testing manually. User confirmed long swipes
  SKIPPED books with plain snapToOffsets → added `disableIntervalMomentum` (flick stops at the next
  rest after the release point) + a JS fix-up in onScrollEndDrag (start = nearest rest at drag
  begin; target = start ± 1): scrollToOffset(target) ONLY when the finger dragged past the target
  (native would go one further) or the release velocity toward it is < 0.3 dp/ms (native would snap
  to nearest = back). Drags < 12 dp left to native. Ordinary swipes stay fully native. Awaiting the
  user's manual test of this version. Test tip: keep adb swipes between
  x≈150 and 930 px or the system edge gesture fires.
- Lesson: an apparent "ghost copies of books" bug was a MONTAGE ARTIFACT — screenshots joined
  side by side made the edge of one look like a split card in the next. Workarounds tried for it
  (veil instead of opacity, no elevation, JS driver, off-screen compositing, no clipped subviews)
  were all removed. Check single screenshots before chasing rendering bugs.

### Profile — Wishlist shows titles (2026-11-16)
- My Wishlist now uses the same `ReadingCard` (cover + title + author) as Currently Reading and
  Completed; the cover-only `CoverOnlyCard` was removed. All three profile shelves now match.

### Profile — Completed shelf is horizontal, newest first (2026-11-05, migration 40)
- Finished books now use the same horizontal `ReadingCard` shelf as Currently Reading (the old
  vertical `FinishedRow` list and `EmptyDashedRow` were removed), sorted by `completedAt` desc,
  with see-all dots → `/book-list?type=user-completed` (book-list orders user lists by
  completedAt/addedAt desc).
- `readingList."completedAt"` is set by trigger `trg_reading_list_completed_at`
  (status → completed sets now(), leaving completed clears it); back-filled from the latest
  `userActivity.mark_completed`, else addedAt. **The app selects completedAt — migration_40
  MUST be applied before this app code runs anywhere, or the profile list query fails.**
  Applied 2026-11-05; all 27 existing finished rows back-filled. Verified on the emulator.

### Terms of Use + legal line on auth screens (2026-11-05)
- New `docs/terms.html` (selida.me/terms.html), same style as privacy.html, effective
  5 Nov 2026, 12 sections (13+ age, personal use, no scraping, book info belongs to rights
  holders, AI labels may be off, as-is, Greek law + EU consumer rights). DRAFT written by Claude —
  user should have it reviewed. Linked from the home page footer.
- `components/legal-notice.tsx`: "By continuing, you agree to our Terms of Use and acknowledge
  that you have read our Privacy Policy." — both names tappable (expo-web-browser). On login and
  signup it is the LAST element, below the "Don't have an account? / Already have one?" link
  (user's call). Replaced the old plain `signupLegal` string.
- Known gap: privacy.html still says "no social-login data sharing" although Google sign-in
  exists (Google shares name + email) — needs an update.

### Settings + catalog ingestion clean-up (2026-11-05)
- Settings: "Delete account" is no longer a red row next to Sign out — it's a small grey
  underlined link below the Session card (still confirms; spinner while deleting).
- Catalog ingestion admin: the "Clear database" button, its handler, styles and
  `clearBookDatabase()` / `deleteAllInTable*` in services/catalog-ingestion.ts are DELETED (it
  wiped books, stats, activity, sessions and reading lists; no use, too dangerous). Older notes
  mentioning it are historical.

### Book embeddings, step 2 — LIVE (2026-11-08, migration 44b)
- User upgraded compute Micro → **Small** (shared_buffers 512 MB, effective_cache_size 1.5 GB).
  After that + fixes, every shelf 0.04–0.43 s (tested with only the new version applied; a
  before+after-in-one-transaction test showed a misleading 6 s — artifact).
- 44b applied: reco_weights row (vector 0.30, genre 0.50, tag 0.35, author 0.15 — edit in the
  dashboard), fn_user_taste_vector, fn_vector_neighbours (sets hnsw.ef_search at run time),
  vector share in fn_taste_affinity, cand_vector (400) + 100×w.vector points in fn_recommend_ids,
  get_shelf_books kind 'similar' (ready for a "More like this" UI) and "Because you read" =
  seed's neighbours (rescaled sim 85% / affinity 15%, same-author near-duplicates ≥0.93 dropped
  as translations). Cron `embed-prewarm` hourly (:07) pg_prewarm of the vector table, PK and
  HNSW index (pg_prewarm extension enabled).
- Verified on the emulator: "Because you read «Η αγέλη»" (crime) → Έρωτας φονιάς, Βεντέτα.
- Next: "More like this" shelf on book-details (app release; call get_shelf_books('similar',
  bookId)).
- Clean-up done 2026-11-08: embed-pilot Edge Function deleted (and its source/config entry),
  secrets EMBED_PILOT_SECRET and VOYAGE_API_KEY unset. GEMINI_API_KEY stays (embed-books).
  Voyage account billing is the user's to remove.

### Book embeddings, step 2 — history: blocked on memory (2026-11-08)
- Backfill DONE: 189,838 vectors (371 MB). HNSW index `book_embeddings_hnsw` built (356 MB,
  migration_44a) via a one-off pg_cron job — needed `set statement_timeout = 0` (the default
  2-min limit kept cancelling it and cron retried every 2 min). DB now ~1.5 GB.
- migration_44b written and tested ONLY in rolled-back transactions (NOT applied): reco_weights
  (vector 0.30 / genre 0.50 / tag 0.35 / author 0.15, editable row), fn_user_taste_vector
  (status-weighted avg), fn_vector_neighbours(vec, k) (sets hnsw.ef_search at run time —
  Supabase refuses it as a function-level SET), vector share in fn_taste_affinity (MATERIALIZED
  CTEs — without them 2,000 books took ~9 s), cand_vector in fn_recommend_ids, kind 'similar'
  in get_shelf_books + "Because you read" from the seed's neighbours (similarity rescaled within
  the set, 85% sim / 15% affinity — raw 75/25 let taste swamp similarity).
- Quality: More-like-this good (Slaughterhouse-Five → Timequake; Zorba → Ο θάνατος του Ζορμπά,
  Σκλάβος της ελευθερίας); Norwegian Wood / Jacaranda weak (blurbs read as romance); Little
  Prince returns its EN/DE/FR editions (edition dedupe is by title only).
- BLOCKER: compute is Micro (shared_buffers 256 MB, effective_cache_size 768 MB) but books 566 MB
  + vectors 371 MB + index 356 MB ≈ 1.3 GB → cold reads. 100 neighbours: ~1.5 s cold vs 4 ms
  warm; Recommended 4–5 s, New arrivals up to 6.8 s (API limit 8 s). Options put to the user:
  256-dim vectors derived from the 768 (MRL, no re-embed) and/or a compute upgrade.

### Book embeddings, step 1 — backfill running (2026-11-07, migration 43)
- Decision (user, after round 2): **text-only vectors** (title + subtitle + description[:1000])
  with gemini-embedding-001, 768 dims, SEMANTIC_SIMILARITY — genre/themes/moods/author stay
  separate tunable signals. Round 2 had favoured rich vectors (user 17–8, Claude 14–2) but they
  cluster tagged books together (68% vs 49%); can be revisited later (~$18 to re-embed all).
- `book_embeddings` (book_id PK → books ON DELETE CASCADE, halfvec(768), model, text_hash,
  embedded_at), RLS on, no API access. `embed_state` (enabled, per_run 1000, cursor_id,
  running_since, last_result, total_embedded). `fn_embed_text(books)` is the ONLY definition of
  the embedded text. `fn_embed_next_batch` = list books first, then a keyset cursor over books.id
  (stops at the last book taken; wraps to '' at the end → picks up new/changed books by
  text_hash). `fn_embed_save(items, model)`, `fn_embed_end(note)`, `fn_embed_should_run()`.
- Edge Function `embed-books` (secrets EMBED_CRON_SECRET, GEMINI_API_KEY; vault
  `embed_cron_secret`), cron `embed-run` every 5 min. 1,000 books per run in ~18 s (the API caps
  RPC results at 1,000 rows) → ~290k/day → full catalog (~190k with descriptions) in ~16 h,
  ≈ 120M tokens ≈ $18 on Gemini.
- First bug caught in testing: the cursor jumped 4,000 ids per run while taking only 600 → fixed
  (cursor reset to '' once). HNSW index deliberately NOT created yet — step 2, after backfill.

### Embeddings pilot (2026-11-07) — Gemini preferred
- Edge Function `embed-pilot` (proxy) — deleted 2026-11-08 after the pilot. Local files in the
  session scratchpad `pilot/` (pool.json 6,000 books incl. 30 test books, *_A/_B.jsonl vectors,
  key.json, compare.json). Text = title + subtitle + description[:1000]; variant B adds subject
  headings for short descriptions (183 books).
- Models: voyage-3.5 (1024 dims, 3.85M tokens for 6,000 Greek books ≈ 640 tokens/book) and
  gemini-embedding-001 (768 dims, SEMANTIC_SIMILARITY). Free tiers were far too slow (Voyage
  3 RPM/10K TPM without a card); user added billing to both.
- Blind test artifact https://claude.ai/artifact/NxpqjvjHgPGSpNLKmb624Q (votes collection).
  User: Gemini 16, Voyage 8, both 5, neither 1. Claude (content-only): Gemini 9, Voyage 7,
  both 11, neither 3. Auto checks: same-genre neighbours Gemini 49% / Voyage 46%; short
  descriptions Voyage 40% / Gemini 30%. Both fail on subtle contemporary fiction (Jacaranda,
  Norwegian Wood, Zorba).
- Full-catalog estimate: ~180k books × ~640 tokens ≈ 115M tokens → Gemini ≈ $17, Voyage ≈ $7
  one-off; storage 768-dim halfvec ≈ 280 MB + index (512 dims ≈ 185 MB).
- Round 2 (2026-11-07): Gemini text-only vs "rich" (text + Greek labels: Είδος, Θέματα, Θεματικές,
  Διάθεση, Τόπος/Χώρος/Εποχή, Αφήγηση, Ανάγνωση, Μορφή). 2,488/6,000 sample books tagged (41%),
  18/30 test books. Same-genre neighbours: text 49% → rich 58% (partly circular). Clustering
  confirmed: tagged books' neighbours are 68% tagged with rich vs 49% text (base 41%); untagged
  queries unchanged (36→34). Blind page https://claude.ai/artifact/JqQgxXdMeMbt42xwNDfWMv —
  waiting for the user's picks (files compare2.json / key2.json / metrics2.json).

### Taste on every Home shelf (2026-11-05, migration 42)
- `fn_user_taste(uid)` → (kind, key, w 0..1): genre (rarity-weighted ^-0.35 + picks + readerGenre
  ×2), tag (theme/mood, rarity-weighted + readerFlavour theme ×2), author (top 6), language.
  `fn_taste_affinity(uid, ids[])` → 0..1: tagged books 50% genre + 35% tag + 15% author;
  untagged books 80% genre + 20% author (not punished for missing tags); −0.3 other language.
- `get_shelf_books` (same signature, so the live app gets it without a release):
  new = last 120 days pool (≤2000), only affinity ≥0.3 unless <12 match, score 0.8 aff + 0.2
  recency; trending = top 500 by activity, 50/50 popularity/affinity; quick = top 1500 pool,
  70/30; genre/subcategory = first 600 re-ranked 60/40, deeper pages old order; author
  unchanged. No genre/tag taste → old ordering everywhere.
- `fn_recommend_ids`: + cand_tag (books with the user's top 4 themes/moods, 600), + 20×tag_fit,
  + 5 if in readerGenre, readerGenre ×2 in genre profile, match_reason 'theme'.
- Tested in a rolled-back transaction 2026-11-05: 30–1850 ms per shelf (new is the slowest,
  cold). Applied 2026-11-05, live for the current app. Seen on emulator: Recommended and Trending
  both lead with the same Vonnegut books for Test User 1 (author affinity + those books are the
  most-viewed among only ~5 users) — cross-shelf dedupe is an open follow-up.

### Reader types v3 — Literature readers named by mood, theme bar (2026-11-21, migration 48, applied live)
- Problem: Literature is a catch-all (59k books; crime/fantasy/sci-fi/horror/romance < 100 each),
  so nearly everyone was "Bookworm of …" and the bar read "Literature 91%".
- Name: when v_noun = 'literature' (≥ 3 tagged books), noun/tagline/icon come from the most
  distinctive MOOD (≥ 2 books, score × catalog share^-0.35) via new table `reader_mood_nouns`
  (mood_slug PK, noun/tagline en+el, Ionicons icon; 18 rows; RLS read anon+auth; editable in the
  dashboard). Returned as `type.mood`. `users."readerGenre"` STAYS 'literature' on purpose —
  recommendations use it as a genre (×2 genre weight, +5). Flavour ("of Mortality") unchanged.
- Bar: RPC also returns `themes` (all theme tags with scores, rating-weighted). Card
  (`reader-profile-card.tsx`) shows them instead of genres when top genre is literature with
  ≥ 70% (`LITERATURE_DOMINANT`) and ≥ 2 themes; caption above the bar: "Genres"/"Είδη" or
  "What you read about"/"Τι διαβάζεις" (`readerMixGenres`/`readerMixThemes`).
- Verified (rolled-back dry run + emulator): Test User 1 → "Satirist of Mortality" /
  "Σατιρικό Πνεύμα της θνητότητας"; bar Identity 17%, Meaning of life 12%, War 11%, Other 60%
  (themes are spread out, so "Other" is big — possible tweak: 4 slices or shares of top 5).
- **Planned: "kind of fiction" AI facet (agreed 2026-11-21, NOT built; enrichment paused).**
  Must be in the enrichment prompt BEFORE enrichment resumes (else a 2nd paid pass). Facts
  checked: `fn_resolve_book_genres` deletes only `method='mapping'` rows, so AI rows
  (`method='llm'`, allowed, 0 rows today) survive subject sync; its upsert converts a matching
  row to 'mapping' (catalogue wins). AI rows must be `is_primary=false` (resolver only manages
  primary among mapping rows → else two primaries). `genre_book_counts` is a MATERIALIZED VIEW —
  refresh after backfill. Free ground truth for the pilot: 2,635 synced Literature books that
  already got a fiction genre from subjects. Open user decisions: kind list (literary/classic?),
  which kinds become genres (6 map to existing; rest tags-only suggested), show AI genres on book
  page?, max 2 per book clear/possible, scope (fiction/YA/children's?), accuracy bar (~85% vs
  ground truth + 50-book spot check). Technical defaults proposed: confidence 0.8 clear / 0.5
  possible, never override catalogue genres, prompt-version marker per book, kind-only re-pass of
  the ~13k already-tagged books (reading-list books first), cost estimate first.

### Reader types v2 — distinctive genre + theme flavour, in the DB (2026-11-05, migration 41)
- **Supersedes the v1 naming below.** `constants/reader-types.ts` is DELETED; names live in
  `reader_archetypes` (genre_slug PK: noun/of/tagline en+el, Ionicons icon — 25 rows seeded
  from v1) and `reader_flavours` (theme tag_slug PK: of en+el — 30 rows). Editable in the
  dashboard, no release. RLS: read for anon/authenticated.
- `get_reader_profile()` is now plpgsql VOLATILE and returns v1's fields + `type` (genre,
  noun/of/tagline en+el, icon, flavour), `source` ('books'|'picks'), `moods` (top 3).
  Noun = most distinctive genre with ≥2 books: score × (catalog share from genre_book_counts)^-0.35
  (Literature is 81% of list books — v1 made everyone "Bookworm"). Flavour = strongest theme tag
  (weighted by status × strength, also rarity-weighted) when ≥3 tagged books and theme in ≥2;
  else next distinctive genre's phrase; else noun's own. <3 genre-tagged books → onboarding picks.
- Saves the result on `users."readerGenre"`, `"readerFlavour"` ('tag:x'|'genre:x'),
  `"readerTypeAt"` — only when it changed (users row has a realtime subscription in ctx.tsx).
- Data that motivated it (2026-11-05): 57 list books, 46 Literature, 35 Literature-only; 47/57
  have AI tags; Literature subcategories are just form + country ("Μυθιστόρημα", "Αμερικανική
  πεζογραφία") — not used for the type.
- Card shows mood chips under the title. Applied 2026-11-05. First results: "Bookworm of Big
  Questions" (Pangkratis), "Bookworm of Battlefields" (Test User 1), "Bookworm of New
  Beginnings", "Bookworm of Inner Worlds" (picks), "Team Spirit of Fairy Tales". Still mostly
  Bookworm because these users' lists really are Literature-only (no 2nd genre with ≥2 books) —
  variety comes from the theme flavour.

### Profile — no avatar, no icons on coloured circles (2026-12-15)
- Owner request: removed the initial-avatar circle beside the name (no photo upload, so it was
  noise). Header = name (title1) + "My Library" subhead, then two bare muted icons on the right:
  feedback (chatbubble-outline) and settings.
- Feedback is no longer a floating yellow circle: `FeedbackButton` (only used on Profile) now
  renders a plain `IconButton`, placed in the header row; the modal is unchanged.
- Reader type card: the blue circle with an Ionicon is gone; shows the type's bare clay MASCOT at
  52 pt (2026-12-15): `readerTypeIcon(type)` in `constants/reader-type-icons.ts` → mood mascot when
  `type.mood` is set, else the genre's; fallback `GENRE_ICONS_3D[type.genre]`, then books. 43 PNGs
  (25 genre slugs = reader_archetypes rows, 18 `mood-<slug>` = reader_mood_nouns rows), 128 px,
  ~1.1 MB, in `assets/images/icons/reader-types/` (Higgsfield; 512 px in the zip). Current set = v2
  (2026-12-15 evening): hand-made-clay chibi ANIMALS with calm grown-up faces, less detail (owner
  rejected: v1 detailed toy-like animals — too much detail/"too AI", kid-like faces; and people).
  v1 kept in `_removed-2026-12-15/reader-types-animals-v1/`.
  The DB `icon` (Ionicons) field is unused now. A NEW row in either table needs a new PNG + map
  entry, or it silently falls back to the genre clay icon. Optional, NOT run:
  `sql/migration_49_reader_type_icon_images.sql` (nullable `icon_image` column on both tables).
- Long-press status menu: rows have a thin border instead of tinted fills; wishlist/reading/
  finished use the clay heart/open-book/check (same as the counts card), Remove is a bare red
  trash glyph. `ListRow` gained `image` (bare clay icon) and `bareIcon` props; default unchanged.

### Profile — Reader type + stats card (2026-11-05, migration 39)
- `components/reader-profile-card.tsx` — white surface card with the same radius/shadow as the
  counts card (was blue-tinted; changed on request 2026-11-05), placed right under the hero (before Currently Reading),
  refreshes whenever the reading list reloads (`refreshKey={readingList}`).
- Data: RPC `get_reader_profile()` (security definer, auth.uid() only, granted to authenticated):
  top-5 genres weighted finished×3 / reading×2 / wishlist×1 × book_genres.confidence ×1.5 if
  primary, with names; genre_count, genre_books, preferred_genres (onboarding picks, with
  names), finished/reading/wishlist, pages_read (finished pageCount + progress share of reading),
  seconds_read (max of readingSessions sum vs readingList totals), top_author (≥2 books).
- Reader type (`constants/reader-types.ts`): noun from the top genre + "of …" genitive phrase
  from the second ("Bookworm of Verses" / "Βιβλιοφάγος των στίχων"), tagline + icon from the top
  genre. Greek nouns are gender-neutral or fixed-gender so nothing agrees with the user's gender.
  Under 3 genre-tagged books → uses onboarding picks, with a "based on the topics you picked"
  note; nothing at all → empty prompt.
- Literature dominates almost everyone (catalog is 44k literature), so the second genre is what
  makes types differ. Genre-mix bar = top 3 + Other. Stat tiles (pages, time, genres, favourite
  author) were built then REMOVED the same day at the user's request (too much space, not
  important) — the RPC still returns those fields if they're wanted again.
- Shared `caps()` (accent-free uppercase) now lives in `constants/text.ts`.

### Profile (profile.tsx) — Rebuilt as hero + per-status shelves (2026-09-02, iterated same day)
Adapted from a Claude Design HTML mock ("Library / Profile — design reference (3b)", option 3b)
— structural layout only, NOT the mock's literal colors/fonts (Quicksand/Fraunces, hardcoded
hex). Uses the app's own theme tokens throughout.
- **Hero**: title text `t('profileYourLibrary')` = "My Library" / "Η Βιβλιοθήκη μου" (changed
  from "Your"/"σου" — this is the user's own page, "my" reads more natural; same change applied
  to `profileYourWishlist` = "My Wishlist"). Both keys are ONLY used in this file — safe to
  reword without checking other screens. Settings is a bare icon button (Ionicons
  `settings-outline`, size 24, `theme.secondary`, `padding:8` hit target, no background/shadow
  container — two earlier passes had it in a colored badge, then as white-on-badge; both were
  reverted on request) that navigates to `/settings`. No greeting/display-name in the hero —
  intentionally removed since Home already greets the user; `getGreeting()`/`getInitials()`
  helpers from the first pass are gone entirely, not just unused.
  Hero background is `mixHex(theme.background, AccentPalette[1], ...)`, matching the existing
  header-tint pattern used elsewhere. Counts-card icon size **20** / count fontSize 27 (icon was
  24 through an earlier "a little bigger" pass from 19/22, then reduced back down to 20 on
  2026-09-19 — "too big" + visibly cutting into the top of the number below it). **The count
  `ThemedText` needed an explicit `lineHeight: 32`** (fixed same day) — fontSize 27 with no
  `lineHeight` let the glyph box render taller than the `marginTop: 9` spacing accounted for, so it
  visually crept up under the icon above it. Same root-cause pattern as the Home-screen
  header-overlap bug and the empty-state emoji clipping — see those notes; **large/bold text
  without an explicit `lineHeight` is the first thing to check for any "icon/text overlapping
  something above it" report in this codebase**, it keeps recurring. Icon colors use
  `theme.tabReading`/`tabWishlist`/`tabFinished` (semantic tokens in theme.ts, previously unused
  before this screen). The vertical dividers between the 3 columns were `width:1` with
  `marginVertical:14`, relying on the row's implicit `alignItems:'stretch'` to make them span the
  full row height minus that margin (~78px tall, spanning nearly the whole card) — shortened
  2026-09-19 to an explicit `height:36, alignSelf:'center'` instead, which is both shorter (per
  "reduce the height of the separator" feedback) and more predictable than margin-subtracted
  stretch if the row's content height ever changes again.
- **Counts card is tappable**: each column scrolls the page to its shelf via a `ScrollView` ref
  + per-section `onLayout` y-offset capture (`sectionY.current[key]`).
- **Currently reading**: horizontal rail, 108px cards (cover 2:3 + title + author). No "+ Add a
  book" tile anymore (removed on request) — empty state is a dashed tile instead.
- **Wishlist**: horizontal rail, 108px covers only (no caption) — matches Currently Reading's
  card width exactly, on request (was 70px, then 88px, now 108px). Empty state is a dashed tile.
- **Finished**: vertical list of compact rows, 52×78 thumb (bumped up from 40×60), title 14.5px,
  meta 12.5px ("author · finished date").
- **Reading and Wishlist headers have the 3-colored-dot "see all" affordance** (same
  `AccentPalette[0,1,2]` dot component as Home's `SeeAllDots`, reimplemented locally in this
  file since it isn't exported from index.tsx) → pushes `/book-list` with a NEW `type` value
  (`'user-reading'` / `'user-wishlist'`, see book-list.tsx below). Finished's header
  deliberately has NO dots/see-all — it's already a full vertical list, not a rail.
- **No tabs** — removed the old pill-tab selector; all three collections are always visible as
  stacked shelves.
- **Status-change interaction**: rail cards (reading/wishlist) have no visible menu button (no
  room at 88-108px) — long-press opens the same status-change Modal that used to be triggered by
  a visible ellipsis icon. Finished rows keep a visible ellipsis button since they have room.
  Preserves all existing status-menu functionality (move to reading/wishlist, mark finished,
  remove), just changes the affordance on 2 of 3 shelves.
- **Removed from the pre-2026-09-02 version**: the bouncing-emoji Reanimated empty states, the
  Reanimated press-scale on cards (`AnimatedBookCard`), the reading-time/motivation-banner cards
  mentioned in older notes here (that older description was already stale before the rewrite —
  the actual pre-rewrite code was a tabs + single vertical list layout).
- **Data fetching changed 2026-09-02**: was `useFocusEffect` — reloaded readingList (1 query +
  N per-book queries) every time this screen regained focus, including every close of
  book-details. Now a plain `useEffect` (loads once on mount / when `user.uid` becomes
  available); ongoing sync relies entirely on the existing realtime `postgres_changes`
  subscription. This only works because `sql/migration_09_readinglist_replica_identity.sql`
  sets `REPLICA IDENTITY FULL` on `readingList` — without it, Postgres only replicates PK
  columns on DELETE, and since readingList has no single-column PK (unique on
  `(userId, bookId)` via constraint, not a PK), Realtime couldn't identify deleted rows and
  they'd go stale until a full reload. **If that migration hasn't been run, deletes will not
  reflect live and this regresses** — check `sql/migration_09...` was applied before assuming
  this data-freshness fix is actually in effect on a given environment.
- `handleStatusChange`/`navigateToBook`/timestamp-sanitization logic are UNCHANGED from before.

### Settings (settings.tsx)
- Reached from Profile's bare gear icon → `/settings`. Sections: Account (display name, country),
  Preferences (language), Admin (conditional on `user.isAdmin`).
- Generic `Row` component (icon + `flex:1` label + `rightSlot` or `value`/chevron) is used for
  most single-line settings rows — it's a single `flexDirection:'row'`, so `rightSlot` content
  needs to stay narrow or the label (which has `numberOfLines={1}` + `flex:1`) gets squeezed.
- **Display name row fixed 2026-11-21** (long names truncated the label; Greek label
  "Εμφανιζόμενο όνομα" is long): `Row` has a `subtitle` slot rendered under the label. The name
  (2 lines max) and the edit TextInput (full width) now sit there; `rightSlot` holds only the
  chevron / save check / spinner. Email and Country use the same layout (consistency; value via
  the shared `RowSubtitle` text, country = flag + name). Use `subtitle` for any other long value.
- **Language row fixed 2026-09-17 — label truncated to a single letter on iPhone 16**: the
  Preferences section's Language row used the generic single-line `Row` with
  `LanguageSegmentedControl` (flag + full language name, e.g. "🇬🇷 Ελληνικά", for 2 languages) as
  `rightSlot`. That control's intrinsic width left almost nothing for the label, truncating
  "Language" down to "L". Fixed by giving Language its own stacked two-line block instead of
  `Row`/`rightSlot`: label+icon on one line, `LanguageSegmentedControl` full-width on the line
  below (its two option buttons now use `flex:1` each to fill that width evenly, rather than
  hugging their own content). **General rule for this codebase: don't put a multi-word/flag
  segmented control in a `Row`'s `rightSlot`** — the label has no minimum-width protection against
  it; stack it below instead if the control needs more than ~80-100px.

### Onboarding (onboarding.tsx) — Step flow (redesigned 2026-11-05)
- **Current structure** (supersedes the single-page description below): 4 screens in one route,
  `step` state 0–3. Top bar: Back (steps 1–3; Android hardware back also steps back via
  BackHandler) + "Step N of 3" label + 4-segment progress bar coloured with the step accent.
  Sticky bottom button per step. Each progress segment keeps its own step colour (blue, yellow,
  purple, green). Copy kept deliberately short (user: long texts won't be read).
  0 Welcome — logo (no background), one short paragraph, 3 compact cards previewing the steps,
  "Takes about a minute", "Let's start".
  1 Topics — same genres+subcategories data, now a wrapped chip grid (not horizontal rows),
  counter pill "N of 3 chosen" + Clear; button disabled "Choose N more" until 3 picks.
  2 Books (optional) — numbered how-to (search → tap → "Save to Wishlist"), search, your books,
  popular shelf; button "Next" or "Skip this step".
  3 Recap — topics + book count with Change/Add links back to those steps, "After this" list,
  "Go to my home screen" → completeOnboarding (unchanged write + analytics).
- Strings: `ob*` keys in locales (old onboardingTitle/Subtitle/Finish/... removed). There is NO
  screen to edit preferredGenres after onboarding — copy deliberately doesn't promise one.
- Text on filled accents (chips, buttons) is always white, incl. yellow — user's choice
  (2026-11-05). Next buttons are descriptive: "Next: add your books" / "Next: review your choices".
  Books how-to is two numbered lines with no box.
- Labels in caps use `caps()` (strips accents before uppercasing — Greek capitals drop the
  tonos; `textTransform: 'uppercase'` leaves ΒΉΜΑ). Verified dark mode + Greek on emulator
  2026-11-05.
- Colour helpers in the file: `inkOf()` (darkened accent for
  small text), `track` (empty segment / disabled). **Gotcha**: light `theme.background` is
  8-digit `#fefbf8ff`, which `mixHex` can't parse (returns the base unchanged) — mix from
  `theme.surface` instead.
- Tested on the Android emulator through all 4 steps (redirect temporarily disabled locally,
  then restored); finish not pressed on the real account.

### Onboarding — previous single-page version (2026-06-25, historical)
- PageHeader + subtitle + "What do you enjoy reading?" chip strip
- Subcategory chips: horizontal ScrollView, sizes vary by popularity (font 12–17px) from `get_popular_subcategories` RPC
- Selected chips: filled AccentPalette[0]; unselected: outlined with AccentPalette[0]+'15'
- "Popular right now" HorizontalBookShelf from getTrendingBooksByViews — shown when search bar is empty
- Book search bar (400ms debounce → searchBiblionetBooks); results in 3-col grid
- Added books shelf: real-time readingList subscription shows user's already-added books
- completeOnboarding writes `onboardingComplete: true`, `preferredGenres: string[]` (slugs) and
  `preferredSubcategories: string[]` to users table, and clears the recommendation cache.
- **2026-10-04 rework (migration_18, commit 7d6bf7b)**: one tag list — genres with ≥20 books
  (`get_browsable_genres(p_min_books: 20)`) first, then subcategories from
  `get_onboarding_subcategories` (only `subcategories.onboarding_visible` rows, skipping any
  heading a genre already covers). Selection keys are `g:<slug>` / `s:<name>`. Gate is 3 picks
  across both kinds.
- **Previously**: onboarding showed raw subject headings, and `preferredSubcategories` was never
  read by the recommender — onboarding picks had no effect. Cold start now uses picks via
  `getOnboardingPool` in services/recommendations.ts (genres expand through
  `get_genre_subject_headings`), falling back to trending only with no picks.
- Continue button text: "Continue" if any personalization selected, "Skip" otherwise

### Mascot cast — first moment in the app (2026-12-16, uncommitted, awaiting device check)
- Cast ("Selida friends", art made in Higgsfield, all poses in project files mascot/mascots/): smooth matte clay basic shapes, dot eyes + blush, no nose, no accessories, one per logo colour: yellow circle (big, warm host), blue square, purple blob (dreamy), green tall one (shy), red triangle (smallest, curious).
- First use: `components/mascot-cheer.tsx` (red triangle) sits on the top edge of `components/rating-prompt.tsx`, so it shows whenever a book is marked finished (book details + Profile menu). Takes `rating`. Enters with a hop, breathes the whole time. Unrated: points at the stars after ~1s, then random gestures every 2-3.4s (please with bounces, point, tilt, wiggle). Rated: 5 double hop + success haptic, 4 hop + light haptic, 3 nod, 1-2 sympathetic slump ("aww"); then rarer idle gestures. Springs for tilts/leans, squash on landings, all pivoting at the feet. Reduce motion: pose swaps only, slower.
- Images: `assets/images/mascots/triangle-{idle,hop,point,please,aww}.png` (360px, same body scale, bottom-aligned so poses swap without jumping), mapped in `constants/mascots.ts` (`TrianglePose`).
- New copy: `ratingPromptFinished` (EN "Book finished", EL «Το βιβλίο ολοκληρώθηκε») above "How was it?".
- **Round 2 (2026-12-16, uncommitted): the friends spread through the app.** All poses now bundled: `assets/images/mascots/{circle-idle,circle-welcome,circle-sleepy,square-idle,square-proud,tall-idle,tall-wave,blob-idle,blob-sleepy,triangle-*}.png`; `constants/mascots.ts` has `Friend`, `MascotPick` (friend + its own pose), `FriendColors` (logo colours) and `ShelfFriends` (reading = tall wave, wishlist = circle welcome, completed = blob sleepy).
  - `components/mascot.tsx`: `Mascot` (one friend; idle 'breathe'|'bob'|'none', enter 'pop'|'peek'|'none', `hopKey` to hop, `onPress` makes it tappable with a hop + light haptic; reduce motion = fade only) and `Sparkles` (12 logo-colour dots burst from the centre, ~0.8s, replays on `playKey`, nothing with reduce motion).
  - Finished celebration (`rating-prompt.tsx`): sparkle burst as the triangle lands and again on 5 stars; green line on top is now "That's N books finished" (N ≥ 2, `ratingFinishedCount_one/_other`), "Your first finished book in Selida" (N = 1) or "Book finished" (unknown). New prop `finishedCount`: book-details fetches a head count of completed rows when finishing; Profile counts finishedBooks + this one. Skip/Save pair replaced by one full-width button: grey "Done" (closes, no rating; `ratingDone`) until rated, then green "Save". Tapping outside still skips. `ratingSkip` key now unused.
  - Home greeting (`app/(tabs)/index.tsx`): clay weather icon replaced by the yellow circle at 52pt (`GREETING_MASCOT`): welcome/wave before noon, idle afternoon/evening, sleepy 22:00–05:00 (pose from `getGreeting()`). Breathes, hops when tapped and on pull to refresh (`hopKey={refreshKey}`). Icons3D sun/sunCloud/moon no longer used on Home.
  - Empty states: `EmptyState` takes `mascot` instead of `icon` (96pt). Search no-results (books-grid mode 'search'): blue square, "Nothing found for “q”", tip line, "Search again" (router.back). Personal lists in book-list: shelf friend + profileNoX title/hint + "Find a book" (router.navigate('/explore')). Other empty lists: blob + "Check back a little later." Profile empty shelves: bordered row with the shelf friend (64pt), hint and a secondary "Find a book" button (old dashed tile removed).
  - Small touches: `status-reward.tsx` now pops the shelf's friend (40pt) beside the icon on wishlist/reading saves (~1.1s, reduce motion = fade). Loading in books-grid / book-list: a bobbing friend (square for search, shelf friend or circle for lists) above "Finding books…" instead of ActivityIndicator.

### Book Details (book-details.tsx) — Complete
- Form sheet modal (`sheetAllowedDetents: [0.72, 1.0]`, native `presentation:'formSheet'` via
  `app/_layout.tsx`'s `Stack.Screen`, react-native-screens ~4.16)
- **Hero cover sized via `clamp()`, not a bare fixed size (2026-09-19)**: `coverWidth = clamp(120,
  width * 0.38, 160)` (`width` from `useWindowDimensions()`, already destructured here for the
  lightbox), `coverHeight = coverWidth * 1.5` to preserve the original 140×210 (2:3) aspect ratio.
  Was a flat `width:140/height:210` in `styles.cover` — at that fixed size the cover is ~44% of a
  ~320pt phone's width but only ~33% of a ~430pt phone's, so it visibly shrinks/grows in
  prominence at the screen-size extremes even though centered layout means it never clips or
  crowds the edges. See the "Responsive sizing" note under Navigation Structure for the general
  reasoning (`clamp()` is for elements whose visual prominence/proportion matters, not general
  spacing).
- **CTA button + chips slimmed down 2026-09-19** ("too chunky" feedback): `ctaButton`
  (Save to Wishlist/Remove) was `height:54`, full-width (stretched edge-to-edge via `ctaRow`'s
  `paddingHorizontal` with no own width/alignSelf), heavy shadow (`shadowOpacity:0.28,
  shadowRadius:14, shadowOffset.height:8, elevation:6`). Now `height:46`, content-sized
  (`paddingHorizontal:26` instead of a width) and centered via `ctaRow: { alignItems:'center' }`
  (no longer stretching full-width), lighter shadow (`shadowOpacity:0.15, shadowRadius:8,
  shadowOffset.height:4, elevation:3`). The genre/subcategory `chip` style had an even heavier
  shadow for its size (`shadowOpacity:0.35, elevation:4`) — toned down to match
  (`shadowOpacity:0.15, shadowRadius:4, shadowOffset.height:2, elevation:2`). If another "chunky
  button" report comes in elsewhere, check for this same combination (tall + full-width +
  strong shadow) rather than assuming it's a new problem shape.
- Status cycling: None → Wishlist → Reading → Completed → Remove (cyclic)
- Book persistence: saves to Supabase 'books' on first open, upserted by id
- search_text column populated automatically by DB trigger fn_books_search_text
- **Genre taxonomy wired into the chip row (2026-09-19)**: a `useEffect` fetches
  `book_genres.select('is_primary, confidence, genres(slug, name_en, name_el)')` for `book.id`
  (ordered primary-first, then by confidence), stored in local `genres` state — one-shot fetch, no
  realtime subscription (not needed for a rarely-changing, non-critical classification). The chip
  row that used to render `[...book.categories, ...book.subcategories]` now renders
  `[...genres (localized via i18n.language), ...book.subcategories]` — **`book.categories` is no
  longer shown here at all**, deliberately, since it's ~81% junk "Γενικά βιβλία" (see
  issues-opportunities.md #6) and genre is meant to replace it for exactly this kind of display.
  User-confirmed decision (asked via 3 options — add genre as a separate badge / replace
  categories with genre / genre-with-categories-fallback — "replace" was chosen). **Caveat: only
  ~29% of books have a genre row** (see the Genre taxonomy section below), so plenty of book
  detail pages will show ONLY subcategory chips (if any) or no chip row at all, where they
  previously always showed at least the (junk) category chip — this part is the accepted
  tradeoff, not a bug. (A SEPARATE real bug was found and fixed the same day, initially
  mistaken for a consequence of this one: books opened via search were losing their
  `subcategories` entirely regardless of genre, due to `books-grid.tsx`'s `mapDocToBook` never
  copying that field — see the Books Grid section below. Don't re-attribute a missing-subcategory
  report to genre coverage without first checking whether the book actually has subcategories in
  the DB.)
  **NOTE: this only changed DISPLAY on this one screen** — `book.categories` is still used
  elsewhere for actual filtering (`books-grid.tsx`'s `mode:'category'` still does
  `array-contains` on `books.categories`) and that underlying data-quality problem is untouched by
  this change; don't assume issue #6 is resolved.
- **Publisher shown in the hero, below the author (2026-09-19)**: first added as a labeled row in
  the About card next to ISBN, then moved same-day per "let's have publisher more visible" — now a
  plain, unlabeled `ThemedText` (`styles.publisher`: 13px, `opacity:0.75`, centered,
  `numberOfLines={1}`) directly below the author name in the hero zone, matching how the author
  itself has no "Author:" label either. `author.marginBottom` was reduced from 14→4 and the new
  14px bottom margin moved onto `publisher` itself, so spacing before the meta-badge row stays the
  same when a publisher exists; **books with no publisher get slightly tighter spacing there
  (4px instead of 14px)** — a minor, accepted inconsistency rather than adding a conditional
  fallback margin for it. The `bookPublisher` locale key (added when this was still an About-card
  row) was removed again since the hero version has no label to translate — only `bookIsbn`
  (`'ISBN'`/`'ISBN'`) survived from that first pass, fixing the previously-hardcoded/untranslated
  ISBN label. `isbnRow`/`isbnValue` still carry the `flex:1, textAlign:'right'`, `gap:12` robustness
  changes made during the brief publisher-in-About-card version — harmless to keep even though only
  ISBN uses that row now.
- Reading stopwatch: only shown when origin='readingList' AND status='reading'
  - Animated progress bar, start/stop, HH:MM:SS display
  - Crash recovery: resumes from lastSessionStartMs
  - Shows total time + estimated pages (1 min/page)
- Logs user activity; bookStats incremented automatically by Postgres trigger fn_activity_sync_views
- **iOS scroll bug fixed 2026-09-17 — three attempts, real root cause was #3:**
  1. The sheet's `ScrollView` had `contentContainerStyle` but no `style={{flex:1}}` on the
     `ScrollView` itself. Added a `scrollView: { flex: 1 }` style passed via `style=`, alongside
     the existing `scroll` `contentContainerStyle` (padding only) — still good practice (**any
     `ScrollView` needs both**), but did NOT fix the actual bug.
  2. Tried `sheetExpandsWhenScrolledToEdge: false` on book-details' `Stack.Screen` options in
     `app/_layout.tsx`, theorizing the native sheet's scroll-to-expand-detent gesture was
     intercepting the scroll. Also did not fix it (left in place — harmless, arguably still
     correct for a sheet with sub-1.0 detents, just wasn't the actual cause here).
  3. **Actual root cause**: `react-native-screens`' iOS form sheet finds its "tracking" scroll
     view via `RNSScrollViewFinder.mm`'s `findScrollViewInFirstDescendantChainFrom`, which walks
     **only the first child at each level** of the native view tree — not a full subtree search.
     `book-details.tsx` rendered a small grabber `View` as a sibling BEFORE the `ScrollView`
     (`<SafeAreaView><View grabber /><ScrollView>...`), so the first-child walk dead-ended on the
     grabber (a non-scrolling `View` with no further children) and never found the `ScrollView` at
     all — the sheet had no tracking scroll view, so it never handed scroll gestures to it
     ("doesn't scroll"/"scrolls a bit then bounces back" were really the same underlying failure,
     not fixed by either of the above). **Fix: `ScrollView` must be the sheet's literal first
     child.** Reordered so `ScrollView` renders first; the grabber now renders AFTER it as a
     `position: 'absolute', pointerEvents: 'none'` overlay (top:0, `alignItems:'center'`) so it
     still visually sits on top without occupying the first-child slot — `scroll`'s
     `contentContainerStyle` got a matching `paddingTop: 16` so hero content doesn't render under
     the floating grabber. **This is the pattern to check first for ANY future "ScrollView won't
     scroll" report inside a `formSheet` route in this codebase**: is the `ScrollView` genuinely
     the first child in the JSX render tree (not preceded by any sibling `View`, even a tiny
     decorative one)? If not, react-native-screens silently fails to link it and no other fix
     (flex sizing, `sheetExpandsWhenScrolledToEdge`) will help.

### Books Grid (books-grid.tsx) — Complete
- mode='search': calls search_books RPC (pg_trgm + unaccent on search_text column)
- mode='category': array-contains on books.categories
- Deduplication via Set; limit 200 results; no pagination yet
- mapDocToBook utility normalizes Supabase rows to Book type — **hand-picks fields one by one from
  the raw row rather than spreading it**, which is exactly how it silently dropped `subcategories`
  (fixed 2026-09-19, see below). This is the ONLY hand-built `Book` object literal anywhere in the
  app (`book-list.tsx` and other screens just spread/cast the full Supabase row) — if a `Book`
  field is ever added to the type and books opened via search seem to be missing it, check here
  first; nowhere else has this failure mode.
- **Fixed 2026-09-19 — subcategory chips silently missing on book-details for books with no
  genre**: not actually related to genre at all — coincidence of two independent things having low
  coverage. Root cause: `mapDocToBook` (used only by this screen's `mode:'search'`/`mode:'all'`
  paths) never copied `data.subcategories` into the returned `Book`, even though the Supabase row
  has it (`syncedSub: true`, populated array — verified directly against the DB). Any book opened
  via a search result lost its subcategories for display purposes, regardless of whether it also
  had a genre — it just READ as genre-correlated because genre coverage (~29%) is also low, so a
  no-genre book showing no subcategories either looked like a pattern rather than two unrelated
  gaps. Fixed by adding `subcategories: data.subcategories || []` to `mapDocToBook`.
- **Fixed 2026-09-17**: the 📚 emoji in the "No books found" empty state was visually clipped on
  iOS — `emptyEmoji` style had `fontSize: 36` with no `lineHeight`. Same root cause as the
  Home-screen header-overlap bug noted elsewhere in this file (large glyphs need an explicit
  `lineHeight` on iOS or RN renders the glyph box shorter than the glyph actually needs, clipping
  it). Fixed with `lineHeight: 44`. `book-list.tsx`'s equivalent empty-state emoji (`fontSize: 40`,
  inline style) had the identical bug — fixed there too with `lineHeight: 48`. **Check for this
  first on any report of an emoji/large-glyph being visually cut off on iOS** — it's almost always
  a missing `lineHeight`, not a layout/clipping-container issue.
- **Tried, then reverted, 2026-09-17**: swapped the "Finding books..." `ActivityIndicator` for
  `<AnimatedLogo size={72} showWordmark={false} />` (the splash-screen brand-mark component from
  `components/animated-logo.tsx`) to use the app's own animated mark instead of a platform-default
  spinner. **Reverted same day** — search results load fast enough here that the animation barely
  gets time to play before the loading state disappears, so it wasn't worth it; back to plain
  `ActivityIndicator`. **Don't re-suggest `AnimatedLogo` as a loading indicator for a short-lived
  loading state** — it only reads well somewhere the loading state reliably lasts long enough to
  see the animation (the actual splash screen, e.g.), not a fast Supabase query like this one.

### Book List (book-list.tsx) — Simple, now 4 list types (added 2026-09-02)
- `type` param: `'recommendations' | 'trending' | 'user-reading' | 'user-wishlist'`
- The two new `user-*` types (added for Profile's "see all" dots) bypass the
  recommendations/trending catalog-pagination path entirely: `USER_LIST_STATUS` maps them to a
  status, fetches the user's `readingList` rows for that status, then fetches each book by id
  (same 2-step pattern as profile.tsx's own `getBookDetails` — no FK exists from
  `readingList.bookId` to `books.id`, so PostgREST embedded-resource joins are NOT available;
  don't try `.select('bookId, books(*)')`, it will not auto-join).
- `isUserList` (`type in USER_LIST_STATUS`) short-circuits `loadMore` (a bounded personal list
  has no "next page") and suppresses the "You've seen it all" footer for these two types.
- `user-reading` passes `origin: 'readingList'` to book-details on tap, matching what
  profile.tsx's own `navigateToBook` does, so the reading stopwatch still shows correctly.
- Uses CompactBookGrid; has loading + empty states

---

## Services (services/)

### recommendations.ts — v2, profile + scoring fully server-side (rewritten 2026-10-12)
- Client calls `supabase.rpc('get_recommendations', { p_exclude_ids, p_limit })` — nothing else.
  The function uses `auth.uid()`; `authenticated` only (anon gets 401). `userId` on
  `getRecommendationsForUser(userId, limitCount)` only keys the local cache. The old
  `source`/`preloadedList` params are gone.
- SQL in `sql/migration_22_recommendations_v2.sql`: internal `fn_recommend_ids(p_user_id, ...)`
  (execute revoked from clients; call it from the SQL console to test any user) + the public
  wrapper that joins `books`.
- Profile: last 30 `readingList` rows, weight = status (wishlist 1 / reading 2 / completed 3) ×
  recency decay (floor 0.6). Onboarding `preferredGenres` / `preferredSubcategories` are added at
  weight 1 each, so they carry a new user and fade as history grows (no separate cold-start path).
- Candidates (narrow tables first — this is what fixed the timeout): author GIN match (≤500),
  `book_subcategories` matches (≤1000), a slice of each of the top 6 genres from `book_genres`
  (≤500 × fit, sampled by book_id range from a per-user per-day key, so it rotates daily; needs
  index `book_genres_genre_book`), and the most-engaged `bookStats` books in those genres (≤300).
- Score: 30 × genre fit (0..1) + 25 author + 6 per shared subject (max 18) + 4 publisher
  − 15 language mismatch (empty language = unknown, no penalty) + popularity (max 10, same formula
  as v1). Two passes: base score from narrow tables, then `books` is read only for the top
  `2 × p_limit`. Editions deduped on lower(title) + first author. `match_reason` is a code
  (author / subject / genre / popular) — not shown anywhere in the UI yet.
- Client keeps: 10-min pool cache, seen list (max 50, in memory), trending fallback on error/empty.
- **RANDOM ORDER since 2026-11-21 (user decision)**: relevance order with same-author books side
  by side "felt too curated"; user: "I don't care about relevance order". `pickFromPool` now: top
  `TASTE_MATCH_SIZE` (150) of the 250 by score = "matches the taste" → Fisher-Yates shuffle →
  `spreadAuthors` (no two neighbours by the same author). NO per-author cap (user removed the
  3-per-author limit the same day: "keeping the list random makes stacking unlikely"). New
  shuffle on every pool rebuild (10-min cache expiry, Home pull-to-refresh via
  invalidateRecommendationsCache, app reload). The score now only gates membership — don't
  reintroduce score ordering for Recommended without asking. The old 0..5 jitter is gone.
  Verified (with the cap, before removal): simulation (3 runs, 0 same-author neighbours) + two emulator
  reloads showed different first books. Applies to book-list "see all" recommendations too.
  Not changed: Trending etc. still lead with Vonnegut side by side (server order).
- Measured live: ~75 ms warm, 0.6–1.0 s cold, vs 8.8 s for v1 on the same user.
- v1 `get_book_recommendations` is still deployed (older builds call it; it times out and they
  fall back to trending). `get_genre_subject_headings` is no longer called by the client.
- Any build made before 2026-10-12 does not contain this change.
- getTrendingBooksByViews(limit): unchanged — bookStats ordered by views DESC (2 queries)

### readingSessions.ts — Core Feature, Complete
- startReadingSession: writes lastSessionStart timestamp
- stopReadingSession: calculates elapsed, updates totalReadingTimeSeconds, creates session history doc
- getReadingProgress: returns totalSeconds, progressPercentage, isReading, lastSessionStartMs
- 1 min/page assumption for page progress

### bookStats.ts — No-op stubs (2026-06-25)
- Both exports are now empty no-op stubs: `incrementBookView` and `updateBookStatusStats`
- All stat updates handled by Postgres triggers: fn_activity_sync_views, fn_reading_list_sync_stats, fn_sync_book_popularity
- The old debug log ("pangkratis: ") is gone since the function body is empty

### userActivity.ts — Book events only (2026-09-21)
- `logUserActivity(userId, bookId, action, context, metadata?)` — book-attached events only.
  `BookAction` union: view_details, add_to_reading, add_to_wishlist, mark_completed,
  remove_from_list (previously a plain `string` — the union was a tracked tech-debt item, now done)
- **App-level events are NOT here** — they're in `services/analytics.ts` → `appEvents`. A brief
  intermediate version (migration_15) put app_open/onboarding_complete/search_performed in this
  table with a null bookId; migration_16 moved them out. Don't add non-book events back here.
- Contexts: home_recommendations, explore_recommendations, continue_reading, search_results,
  category_results, book_details, list_recommendations, list_trending
- `metadata` jsonb column (migration_15) is available for book events, currently unused by any
  call site.
- Errors logged but not thrown

### analytics.ts + deviceId.ts — App-level funnel events (added 2026-09-21, second pass)
- **Why a separate table from `userActivity`**: `userActivity."userId"` is `not null references
  users(id)` and its RLS is `using (auth.uid() = "userId")`, so it can only ever describe
  signed-in users. That made the biggest MVP funnel question unanswerable — people who open the
  app, hit signup, and leave. Loosening that table was rejected: it would give up the security
  property verified in the 2026-09-19 RLS audit, on a table that also carries the `bookStats`
  trigger and feeds recommendations. So app events moved to their own `appEvents` table.
  **migration_15's three app events were moved out of `userActivity` by migration_16** —
  `userActivity` is book-only again.
- `services/deviceId.ts` — `getDeviceId()`, a random UUID (expo-crypto) persisted in SecureStore,
  localStorage on web (follows the same platform split as `hooks/use-storage-state.ts`).
  **NOT a device fingerprint** — nothing about the hardware is read; it dies on uninstall.
  Caches the *promise*, not the value, so concurrent startup callers can't race and mint two ids.
  Returns null if storage is unavailable (private browsing, locked keychain) and callers skip.
- `services/analytics.ts` — `logEvent(event, context?, metadata?)`, `logSearch(query, count)`,
  `logScreenView(path)`. `userId` is resolved internally from the cached session, never passed
  in, so a caller can't misattribute an event and pre-auth events correctly record null.
  `logScreenView` drops consecutive duplicate paths (expo-router re-reports on param changes).
- **Event taxonomy**: app_open (context `cold_launch`|`resume`), screen_view,
  signup_started/completed/failed, login_started/completed/failed, onboarding_started,
  onboarding_gate_reached, onboarding_complete, search_performed.
- **`app_open` fires on resume, not just launch** — an `AppState` listener in `_layout.tsx` with
  a 30-min session gap. The first version (migration_15) fired once per cold launch only, which
  **undercounted DAU**, since mobile users resume far more often than they relaunch. Don't
  regress this.
- **The onboarding gate is the key funnel**: the finish button only renders at
  `selectedSubcategories.length >= 3`. `onboarding_started` → `onboarding_gate_reached` measures
  people stuck below 3 chips; `gate_reached` → `complete` measures people who saw the button and
  didn't press it.

### errorLog.ts — Self-hosted crash/error reporting (added 2026-09-21)
- `logError(error, context, { fatal })` and `reportError(context)` (curried, for `.catch(...)`)
- Writes to the `errorLogs` table in our OWN Supabase — deliberately NOT Sentry/Bugsnag, so
  `docs/privacy.html`'s "no crash-reporting trackers" claim stays literally true and no new data
  processor / App Store privacy label is introduced. **This was an explicit user decision
  (2026-09-21), not a default — don't swap in a third-party SDK without revisiting it.**
- Never throws (a throwing error-reporter would mask the error it was reporting)
- Reads userId from `supabase.auth.getSession()` (local cache, no network round-trip — the error
  being reported may itself be a network failure)
- **Flood protection**: same context+message deduped within 60s, hard cap 25 reports per app
  launch. A render-loop error would otherwise write thousands of rows.
- Truncates to match the DB check constraints (message 2000 / stack 10000 / context 200)

### biblionet-api.ts / catalog-ingestion.ts — Biblionet calls go through an Edge Function proxy (2026-09-19)
- **Root issue this fixed**: both files (plus an inline block in `app/catalog-ingestion.tsx`) used
  to have the real Biblionet account username/password hardcoded as client-side constants — shipped
  in the JS bundle to every install, regardless of `__DEV__` guards (those only gate the function
  bodies at runtime, not whether the module/constant is bundled at all). Found during an app-store
  readiness review; full writeup in `issues-opportunities.md` #0.
- **Architecture now**: `supabase/functions/biblionet-proxy/index.ts` is a Supabase Edge Function
  (Deno) that reads `BIBLIONET_USERNAME`/`BIBLIONET_PASSWORD` from `Deno.env` (set via
  `supabase secrets set`, never in the repo), and forwards `{ endpoint, params }` to
  `https://biblionet.gr/webservice/{endpoint}` with those credentials attached server-side. It
  only allows 4 endpoints (`search_titles`, `get_title`, `get_month_titles`,
  `get_title_subject`) — the exact set this app uses — as light defense against being used as an
  open relay.
- **Client side**: `biblionet-api.ts`'s `postToWebservice()`, `catalog-ingestion.ts`'s
  `fetchTitles()` and the subject-fetch inside `syncSubcategories()`, and
  `app/catalog-ingestion.tsx`'s `handleBookLookup()` all now call
  `supabase.functions.invoke('biblionet-proxy', { body: { endpoint, params } })` instead of
  building the request with a hardcoded credential. `params` values must be strings (the function
  builds a `URLSearchParams` server-side) — e.g. `catalog-ingestion.ts`'s subject-sync explicitly
  does `String(book.biblionetId)` since that column can come back as a number from Supabase.
- **`tsconfig.json` excludes `supabase/functions`** — it's Deno code (global `Deno.serve`,
  `Deno.env`, different runtime), not part of the RN/Expo TypeScript project; including it caused
  `Cannot find name 'Deno'` errors against the app's tsconfig.
- **Deploy gotcha** (see issues-opportunities.md #0 for full detail): needs `supabase init` run
  once (creates `supabase/config.toml`, which the CLI needs to anchor path resolution for
  `functions deploy` — without it, deploy fails with a confusing "entrypoint path does not exist"
  error even though the file is right there) and `supabase functions deploy biblionet-proxy
  --use-api` (this machine has no Docker installed, so the Docker-based default bundling doesn't
  work; `--use-api` bundles server-side instead).
- **Still outstanding, not fixable in code**: the OLD password (now unused by the app, but still
  valid on Biblionet's side) should be rotated by whoever administers that account — it was
  exposed in git history and past local builds regardless of this fix. Not the app's call to make;
  flagged to the user.

### Automatic subcategory sync (added 2026-10-23)
- Replaces pressing "Sync subcategories" every day. `pg_cron` job `subsync-run` (`*/4 * * * *`) does
  `net.http_post` to Edge Function `sync-subcategories` (deployed `--no-verify-jwt`; pinned in
  `supabase/config.toml`) **only when `fn_subsync_should_run()` is true**, so an idle day costs no calls.
- Function (`supabase/functions/sync-subcategories/index.ts`): auth = `x-cron-secret` header vs secret
  `SUBSYNC_CRON_SECRET` (same value stored in Vault as `subsync_cron_secret`). Claims a run with
  `fn_subsync_begin(60)`, takes books from `fn_subsync_next_batch` (same order as the button: triage sync
  list oldest-first, then untriaged by popularity; skip/review never), calls Biblionet
  `get_title_subject` directly with `BIBLIONET_USERNAME/PASSWORD`, parses exactly like the app
  (split on " - "), writes `subcategories` + `syncedSub=true` (existing triggers then build links/genres).
  100 s time budget, 2 attempts per book, stops after 3 consecutive failures and pauses 4 h. Returns 202
  at once and works in `EdgeRuntime.waitUntil`; `{"wait":true,"maxBooks":N}` runs synchronously (testing).
  Measured: ~5.7 s per book, 19 books in one automatic run, so ~900/day takes ~3 h of 4-minute ticks.
- State: table `subsync_state` (single row; RLS on, no policies — service role / owner only): `enabled`,
  `daily_limit` (900), UTC `day`, `requests_today`, `synced_today`, `paused_until`, `running_since`
  (6-min stale lock), `last_result`, `total_synced`. **Pause:** `update subsync_state set enabled=false;`
  **Remove:** `select cron.unschedule('subsync-run');` Check: `select * from subsync_state;`
- `get_subsync_batch` (the button) now just wraps `fn_subsync_next_batch` after `fn_require_admin()`.
  New functions are service_role-only. SQL: `sql/migration_30_subsync_automation.sql` (enables `pg_net`;
  the secret setup steps are in its header, not in the file).
- Caveats: counts only its own requests against the 900/day — the manual button, catalogue ingestion and
  contributor sync share Biblionet's real quota, so pressing the button as well can trigger the 4 h pause.
  The day rolls at UTC midnight (03:00 Athens), not at Biblionet's own reset (unknown); the failure pause
  covers the mismatch.

### Android release build: R8 minify + shrink on (2026-10-21)
- Why: Play Console warned "DEX code optimization is below our threshold — Obfuscation (2%)": release
  builds had R8 off (`android.enableMinifyInReleaseBuilds` defaulted to false).
- What: `expo-build-properties` (~1.0.10) added to `app.json` plugins with
  `android: { enableMinifyInReleaseBuilds: true, enableShrinkResourcesInReleaseBuilds: true }`.
  `android/` is gitignored and generated by EAS, so this is the only place to set it. A local
  `expo prebuild` confirmed `gradle.properties` gets both flags.
- Measured (preview APK build ff78f5de vs 978e4a39 from 2026-10-12): APK 92.3 → 86.9 MB; classes.dex
  23.4 → 8.2 MB; classes 23,451 → 12,864; classes under readable library packages 15,238 → 3,396.
- Tested the minified APK on the emulator (sign-in, Home, shelf swipe, book details + chips, all tabs,
  Settings, Appearance switch, sign-out dialog, admin Book triage with a saved swipe): no
  ClassNotFound / NoSuchMethod / NoClassDefFound, no new crashes. The Play warning itself clears only
  after a production build with this setting is uploaded and processed.
- **Pre-existing launch crash (NOT caused by R8) — root cause found 2026-10-21**: ~3 in 10 cold starts of
  the release app, when signed out, crashed with `IndexOutOfBoundsException: getChildDrawingOrder()
  returned invalid index 2 (child count is 2)` ~0.4 s after launch (same rate in the minified build and
  the unminified 2026-10-12 build). Cause is the upstream react-native-screens bug
  (software-mansion/react-native-screens #4564 / #4519 / backport #4642): `Screen.startTransitionRecursive`
  inserts a filler `View` *at the index of* the `CircleImageView` inside any AndroidX `SwipeRefreshLayout`
  on the outgoing screen; `SwipeRefreshLayout` caches that inflated index in `onMeasure`, and when Fabric then
  unmounts the screen's content the next draw returns an out-of-range index. Our Home `ScrollView` has a
  `RefreshControl` (= SwipeRefreshLayout), and a signed-out launch starts on `(tabs)` then
  `router.replace`s to login within ~0.4 s, so the transition away from Home hits the race; it only
  happens when a layout pass lands inside the window, hence sporadic. Signed-in launches have no such
  transition (0 crashes in 15 with a stale session). Also affects sign-out, so a likely first-launch
  crash for brand-new users. Android 16 / API 36 emulator; unknown on real devices.
- **Fix**: `patches/react-native-screens+4.16.0.patch` (via `patch-package`, `postinstall` script) appends
  the filler instead of inserting it: `it.addView(View(context))` in `Screen.kt` (the upstream change).
  **Verified 2026-10-21** on build 0591502a (patched, minified preview APK): 0 crashes in 20 cold starts signed
  out (baseline 3/10 on both the minified and unminified builds without the patch; chance of 0/20 at a 30%
  rate is ~0.1%).
  Kept at Expo's pinned 4.16.0 rather than upgrading the library. Generated with
  `npx patch-package react-native-screens --exclude 'android/(\.cxx|build)/'` (the library folder holds stray
  build output that must not go into the patch). Re-check the patch when Expo bumps react-native-screens.
- Testing note: `adb install -r -d` can swap builds on the userdebug emulator for A/B tests. Preview
  builds can queue in EAS for ~40 min before starting.

### Cold start stuck on "Reader" with no content — FIXED (2026-10-21)
- **Symptom**: cold start opens Home with the fallback name "Reader" and no content, never recovering.
  State was `session` set but `user` null: `_layout` just logs "Session exists but user doc not yet
  loaded, waiting..." and the shelves (all keyed on `user.uid`) render nothing.
- **Cause**: `app/ctx.tsx` awaited `fetchUserProfile` (a `supabase.from('users')` call) INSIDE the
  `onAuthStateChange` callback. When the saved access token has expired (app idle > ~1 h), supabase-js
  refreshes it during initialisation and awaits the callback; the callback's request waits for that same
  initialisation → deadlock. Only the 8 s failsafe ended the splash, with `user` still null.
- **Reproduced** on the emulator by moving its clock +2 h (`adb root`, `adb shell cmd alarm set-time
  <ms>`): old code hung 2 of 2 cold starts; fixed code loads Home in 6–12 s; fresh-session cold starts
  were fine (6 of 6) both before and after, which is why it only showed up intermittently.
- **Fix**: the callback is now synchronous (`setSession`, and clears `user`/loading when there is no
  session). The profile loads in an effect on `session.user.id` (`loadProfile`), which also clears the
  failsafe timer, sets `isLoading=false`, and updates `lastLoginAt`. Failures are now logged to
  `errorLogs` (`auth/fetchUserProfile`), and a profile that failed to load is retried when the app comes
  back to the foreground. Stale fetches for a previous user are discarded (`activeUserId` ref).
- Rule: never `await` a Supabase call inside `onAuthStateChange`.
- Not the cause / not fixed: with the backend unreachable at launch the app shows the login screen
  (the library reports no session when the refresh fails) — the session itself stays stored.
- Unrelated finding: `book-triage/counts` times out (57014) in `errorLogs` ~22×/day on the admin deck.

### Themed dialogs — sign out / delete account confirmations (2026-10-21)
- `components/app-dialog.tsx`: `DialogProvider` (mounted in `app/_layout.tsx` around `<Root/>`) +
  `useDialog()` → `confirm({title,message,icon,confirmLabel,cancelLabel,destructive})` →
  `Promise<boolean>` and `alert({title,message,icon,okLabel})` → `Promise<void>`. One themed dialog at
  a time (queued), RN `Modal` (so it also works on web, unlike `Alert.alert`), card on a dimmed
  backdrop, icon circle, rounded title/message, stacked pill buttons (confirm on top, accent or red when
  `destructive`; cancel below). Backdrop tap / Android back / Cancel all resolve `false`.
  Strings: `dialogOk`, `settingsSignOutConfirm*` (en + el).
- Settings: **Sign out** asks first; **Delete account** (already confirmed before) and its failure
  message now use the same dialogs. Verified on Android in dark, light and Greek; cancelled every
  dialog (nothing signed out or deleted); confirming buttons themselves not pressed.
- **Still using the generic `Alert.alert`** (8 call sites): login.tsx (reset-password + login-failed),
  book-triage.tsx, book-triage-list.tsx, catalog-ingestion.tsx (clear-database confirm + done). Swap to
  `useDialog()` when wanted.

### Book details fixes (2026-10-21)
- **Dark gap at the top of the sheet**: the hero tint now starts at the very top — `SafeAreaView`
  edges are `['bottom']` only and the hero carries `paddingTop: insets.top + 16` (the old 16 pt of
  `ScrollView` padding and the top safe-area both used to sit above it in the plain background).
- **Chip text cut to its first word** (e.g. "Αμερικανική πεζογραφία" → "Αμερικανική" on a wide
  pill): reproduced on Android; the data was clean. `numberOfLines` + `ellipsizeMode="clip"` does NOT fix it
  (single-line text still breaks at the space and drops the rest). Fix: labels ≤ `CHIP_NO_WRAP_MAX`
  (40 chars) use non-breaking spaces; longer ones (12 real headings, max 54) keep normal spaces and
  wrap onto two lines. Same risk may exist in other text-sized pills (onboarding genre chips,
  triage chips) — not checked.
- Testing gotcha: Fast Refresh did not update a running Expo Go session reliably here; cold-start
  the app after each edit. Deep links with a long JSON `book` param get truncated — open books by tapping.

### Appearance setting — light / dark / device (added 2026-10-21)
- **Default changed to Light (2026-11-21, user request)**: `DEFAULT_PREFERENCE = 'light'` in
  theme-preference.ts. Only applies when nothing is saved — anyone who already picked Device/Dark
  keeps it. `app.json` `userInterfaceStyle` is still "automatic" (native splash can still follow
  the OS before JS loads).
- Settings → Preferences → **Appearance**: Device / Light (default) / Dark, a `SegmentedControl`
  (generalised from the old language-only control; both use `StackedSetting`). Strings:
  `settingsAppearance`, `settingsThemeSystem|Light|Dark` (en + el).
- Store: `services/theme-preference.ts` — `ThemePreference` ('system'|'light'|'dark') in AsyncStorage
  key `selida.themePreference` (device-local, NOT in `users`, unlike language), `useThemePreference()`
  via `useSyncExternalStore`, `setThemePreference()`. On native it also calls
  `Appearance.setColorScheme(null|'light'|'dark')` so the status bar, alerts and keyboard follow.
- `hooks/use-color-scheme.ts` (+ `.web.ts`) now returns the user's choice, else the system scheme —
  every screen already used this hook, so nothing else changed. `app/_layout.tsx` `RootLayout` loads
  the preference before the first render (holds the splash) to avoid a wrong-theme flash.
- Verified on the emulator: switches instantly; Home/Explore/Profile/Settings/book details look right
  in dark; saved choice survives an app restart; Device follows the OS (toggled with
  `adb shell cmd uimode night yes|no`), Light/Dark ignore it; Greek labels fit.
- Known: the native Android splash screen follows the OS setting, not this choice (a brief mismatch on
  launch if they differ). Not tested on iOS or web.

### Book triage — admin swipe deck that orders the subcategory sync (added 2026-10-17)
- Screen `app/book-triage.tsx` (Settings → Admin → "Book triage"; route registered in
  `app/_layout.tsx` with `fullScreenGestureEnabled: false` so the back swipe can't steal card
  swipes). Shows unsynced books (`syncedSub=false`, has `biblionetId`) one card at a time.
  Swipe right / ♥ = `priority` (sync first), swipe left / ✕ = `skip` ("not yet"), 🔖 = `review`
  (decide later), plus Undo (last 20). Vertical drag scrolls the card into a details view
  (description, categories, ISBN) — the pan uses `activeOffsetX` + `failOffsetY` so it doesn't
  conflict. Counters: books without subcategories, in sync list, to review. Since 2026-11-05 the
  first counter shows unsynced − sync list − not yet (books still to decide), computed in the app,
  so it drops live with each ♥ / ✕ swipe; "to review" books are still counted in it.
- Data: `book_triage` (one row per book: decision, decided_by, decided_at), admin-only RLS.
  RPCs (all check `fn_require_admin()`): `get_triage_deck(limit, exclude_ids)` (newest `publishedYear`
  first, then popularity, then newest added — migration_29, index `books_subsync_year_idx`;
  user's choice 2026-10-16), `get_triage_counts()`, `get_subsync_batch(limit)`.
  Trigger `trg_triage_clear_on_sync` deletes priority/skip rows when `syncedSub` turns true; review
  rows stay. Service: `services/book-triage.ts`. SQL: `sql/migration_26_book_triage.sql`.
- `syncSubcategories()` takes its batch from `get_subsync_batch`: priority list (oldest first),
  then untriaged books by popularity — **skip and review books are never synced automatically**
  (migration_27, user's call 2026-10-17: "not yet" means don't fetch until moved). Result reports
  `fromList`, shown in the admin ingestion screen. The deck never shows a triaged book again.
- Cards show genre chips (from `book_genres`, primary first, localized) and category chips, plus a
  details table (genres, category, publisher, series, edition, language, ISBN). Genres are
  attached client-side in `services/book-triage.ts` (`withGenres`).
- **Lists screen** `app/book-triage-list.tsx?decision=skip|review` (opened from the "not yet" /
  "to review" counter chips): paged list (`get_triage_list`, newest decision first) with genre,
  category and a description excerpt per row; tap to select, "Select all", then "Add N to sync list"
  (`moveToSyncList` upserts `priority`). Triage screen refetches counters on focus.
- Verified on the emulator 2026-10-17 (swipe, buttons, undo, in-card scroll, DB rows, batch order,
  trigger in a rolled-back transaction); test decisions were deleted afterwards.
- Known: the unsynced counter takes 1–3.5 s (index-only scan with many heap fetches until
  autovacuum catches up); it loads after the cards. Review books can be moved to the sync list
  from the same list screen; no other review action exists yet. Admin/global by design —
  releasing it to normal users would need per-user data.
- Data observation: some catalogue books carry wrong Biblionet categories (e.g. Ocean Vuong's
  novel "Στη Γη είμαστε πρόσκαιρα υπέροχοι" is categorised "Πληροφορική & υπολογιστές", so its
  genre is Technology) — the triage cards make this visible.

### syncSubcategories() batch query was timing out (fixed 2026-10-09)
`books` grew to ~187,500 rows (10x its size when `syncSubcategories()`'s `ORDER BY
"popularityCount" DESC` ordering was added) with no index backing
`WHERE "syncedSub" = false AND "biblionetId" IS NOT NULL ORDER BY "popularityCount" DESC` — the
full scan + sort started exceeding Postgres's statement timeout (`57014`), surfaced in the admin
UI as "Sync subcategories" erroring. Fixed via `sql/migration_21_subsync_queue_index.sql`, a
partial index matching the query shape exactly (`books_subsync_queue_idx`), applied live via
`supabase db query --linked -f ...`. Full diagnosis (confirmed live via direct REST calls,
current 0.8% sync-completion figure) in `issues-opportunities.md` → 7c; don't re-diagnose this
from scratch if it resurfaces — check whether the index still exists first.

### Biblionet API shape, confirmed 2026-09-19 (investigating subcategory-sync speed)
Discussed speeding up subcategory sync (1 request per book, 1000 req/day account limit, resets
daily). Investigated whether a bulk/reverse lookup exists (subject→books instead of book→subject)
— confirmed via the official docs at `https://biblionet.gr/webservice/` that it does NOT: **8
total endpoints** (`get_month_titles`, `get_title`, `get_contributors`, `get_title_subject`,
`get_person`, `get_company`, `get_subject`, `get_language`), every one single-ID-per-request, no
batch param support anywhere, no rate limit documented publicly (the 1000/day figure must come
from account-specific terms, not the public docs). `get_subject` returns metadata about ONE
subject (name/DDC code), not which books have it. **1 request per book for subcategories is a
real, unavoidable constraint of this API** — don't re-investigate this without new information.
- **Confirmed empirically**: `get_title` and `get_month_titles` return the exact same field
  shape (`TitlesID`, `Title`, `Category`/`CategoryID`, etc.) — neither includes subject/subcategory
  data inline; `get_title_subject` is genuinely the only source for it.
- **Real bug found and left unfixed by request**: `get_title` needs its ID parameter named
  `title`, not `titleid` — confirmed by testing both directly (`{"title":"..."}` returns a full
  record; `{"titleid":"..."}` returns an empty HTTP 500). Two call sites use the wrong name:
  `biblionet-api.ts`'s `getBiblionetBookById()` (dead code — nothing calls it) and
  `app/catalog-ingestion.tsx`'s `handleBookLookup()` (the admin "Book Lookup" text box — wired to
  real UI, but **user confirmed they don't use this feature**, so left broken rather than fixed;
  don't "fix" this unprompted later without checking this note first).

### Ingestion cursor moved to the database (2026-09-19)
The catalog crawl position (year/month/page) used to live only in `expo-secure-store` on
whichever device last ran ingestion — invisible unless you opened the app on that exact device.
Moved to a new single-row table, `public.ingestion_cursor` (migration_11), keyed by a fixed
`id='catalog'`. `updatedAt` on that row doubles as "when did ingestion last make progress."
`services/catalog-ingestion.ts`'s `getCursor()`/`saveCursor()`/`clearCursor()` now read/write this
table instead of SecureStore; `readCursor()`/`resetCursor()` (called from
`app/catalog-ingestion.tsx`) kept their exact signatures, so the admin UI needed zero changes.
RLS: readable/writable by any `authenticated` client (same informal security posture as
`books`/`bookStats` — not gated to real admins at the DB level, only the UI path to it is gated by
`isAdmin` client-side) — verified anon access is blocked, authenticated read/write both work.
`expo-secure-store` import removed from this file (still used elsewhere, e.g. auth session
storage — untouched).

**Correction, same day**: the verification test for this migration inserted a row using
`START_CURSOR` (`year:2026, month:4, page:1`) to check read/write mechanics worked — this
overwrote the real, already-progressed position, which had only ever existed in the now-migrated-
away-from local SecureStore and couldn't be recovered directly. **Recovered by inference from the
data itself**: grouped `books` by `publishedYear` (where `biblionetId is not null`, i.e. actually
crawled, not search-added) — 2024/2025/early-2026 all show ~full-year volume (~7,500 books/year,
2026 partial-year-adjusted), 2023 shows only 1,414 (~19% of a full year), 2022-and-earlier show
essentially zero. Since the crawl walks backward month-by-month from April 2026 toward
`STOP_YEAR=2015`, this is exactly the signature of a crawl currently stuck partway through 2023.
Cursor manually reset to **`year:2023, month:11, page:1`** — a deliberate 1-month safety buffer
before the point volume drops off, favoring a small amount of harmless re-crawling (upserts
dedupe on `biblionetId`, so no bad data results, just a few wasted requests re-confirming
already-known books) over the alternative risk of silently skipping months forever. **This is an
estimate, not a recovered exact value** — the true month/page this reached before is permanently
lost. If ingestion ever seems to be re-covering suspiciously many already-known books once it
resumes, that's expected here, not a new bug.

### New-vs-already-known book counts during ingestion (2026-09-19)
Two things checked: (1) duplicate prevention — **confirmed real, not just assumed**: `books` has
an actual `UNIQUE` constraint (`books_biblionet_id_unique`) on `biblionetId`, verified directly
against the live schema (`pg_constraint`), and `runCatalogIngestion()` upserts with
`onConflict:'biblionetId'` — so a re-fetched book updates its existing row rather than
duplicating. (2) **New-vs-updated split, added same day**: previously `runCatalogIngestion()`
only logged "Saved N books," which was really "attempted to save N via upsert" — no way to tell
how many were genuinely brand-new rows versus already-known books just being refreshed. Added a
pre-upsert check: `SELECT biblionetId FROM books WHERE biblionetId IN (...)` for the batch's ids
(a plain Postgres query — costs nothing against the Biblionet daily quota, unlike everything else
in this file) — the set difference gives an exact `newCount`/`updatedCount` split.
`IngestionResult` gained both fields; console logs and the admin UI ("Saved N books (X new, Y
already known)") both show the breakdown now. Two other places in `app/catalog-ingestion.tsx`
construct placeholder `IngestionResult`-shaped objects before any real run has happened
(`useEffect` on mount, `handleReset`) — both updated to include `newCount:0, updatedCount:0` too,
or TypeScript would (rightly) reject them as incomplete.

### STOP_YEAR removed — crawl now stops on actual data exhaustion (2026-09-19)
The backward crawl (April 2026 → older) used to hard-stop at a hardcoded `STOP_YEAR = 2015`,
regardless of whether Biblionet still had books further back — undocumented, unexplained in code,
origin unknown. Per explicit request ("go as far behind as there are still books fetched"),
replaced with a real signal: `Cursor` gained a `consecutiveEmptyMonths` field (persisted in
`ingestion_cursor` via migration_12), incremented only when a month's FIRST page (`page===1`)
comes back with zero titles — **a trailing empty page after a month that DID have books doesn't
count** (that's just pagination ending normally, distinguished via `c.page === 1` at the moment of
the empty result). Crawl stops (`advance()` returns `null`) once `MAX_CONSECUTIVE_EMPTY_MONTHS`
(6) months in a row are genuinely empty — treated as "walked past the start of Biblionet's
catalog," not one unusually quiet month. If this number ever needs tuning (false-stops too early,
or runs too long through genuinely empty history), it's the one constant to adjust — no other
logic changed.

### Pre-launch data audit → contributors table added (2026-09-19)
Cross-checked the live schema (`information_schema.columns`, `pg_indexes`, `pg_constraint` —
NOT just the static `sql/*.sql` files, which can drift from what's actually live) against the full
Biblionet API surface, testing all 4 previously-unused endpoints (`get_contributors`, `get_person`,
`get_company`, `get_language`) live. Findings:
- **Indexing was already solid** — GIN indexes on `authors`/`categories`/`subcategories`/
  `searchTags`, trigram index on `search_text`. No performance gap.
- **`get_language` is a dead end** for the known ISO-language-code issue (#8 in
  issues-opportunities.md) — it returns the same Greek word Biblionet already stores, not an ISO
  code. That fix still needs a local static lookup table; nothing from the API helps.
- **`get_company`** (publisher contact info — address/phone/email) — confirmed low value for a
  reading app, not pursued.
- **`get_contributors` was the real find**: a book can have MULTIPLE people in DIFFERENT ROLES
  (e.g. author + translator), each with a stable `ContributorID` — completely unlike
  `books.authors` (a flat `text[]`, no stable identity, no roles, no non-author contributors
  captured at all). This is the same class of problem the genre taxonomy already fixed for
  categories (unreliable string matching vs. stable IDs) — left unfixed for authors until now.
- **Built**: `contributors` (id uuid PK, `biblionetId` unique, `fullName`) +
  `book_contributors` (book_id/contributor_id/`contributorTypeId`/`contributorType`/
  `presentOrder`, unique on book+contributor+type) — see migration_13. RLS mirrors `books` exactly
  (public read, any `authenticated` client can write — NOT the stricter `genres`-style
  select-only-then-RPC pattern, since this gets populated by the same client-side ingestion tool
  that already writes `books` directly). `contributorTypeId` is coalesced to `0` rather than left
  `null` when missing — Postgres treats `NULL` as distinct from itself in unique constraints, which
  would otherwise let a re-sync create duplicate links for a contributor with an unlisted role.
- **`role` is stored RAW** (Biblionet's own numeric `ContributorTypeID` + Greek `ContributorType`
  label, e.g. 1/"Συγγραφέας" for author, 2/"Μετάφραση" for translator) — NOT normalized into an
  enum. Only one book's worth of role samples has been observed (author, translator); build a
  proper normalized vocabulary once more role values actually show up in real data, the same way
  `genre_mappings` grew from observed data rather than a guessed-upfront taxonomy.
- **New `syncContributors()`** in `catalog-ingestion.ts` mirrors `syncSubcategories()`'s design
  exactly: batched (`CONTRIBUTOR_SYNC_BATCH=900`), ordered by `popularityCount DESC`, stops after
  `MAX_CONSECUTIVE_FAILURES` (shared constant with subcategory sync) consecutive failures. New
  `books.syncedContributors` boolean tracks progress, mirroring `syncedSub`. Wired into
  `app/catalog-ingestion.tsx` as a new "Sync contributors" button (`AccentPalette[4]`), identical
  pattern to "Sync subcategories."
- **Shares the same 1000/day Biblionet quota** as subcategory sync and catalog ingestion — no
  cross-feature budget tracker exists or was built; running "Sync contributors" the same day as
  "Sync subcategories" will compete for the same budget. Left as a manual judgment call, same as
  ingestion + subcategory sync already coexist today without one.
- `get_contributors` added PERMANENTLY to the proxy's `ALLOWED_ENDPOINTS` (now actually used).
  `get_person`/`get_company`/`get_language` were temporarily allowed during the audit itself, then
  reverted — not added, since nothing uses them (verified via `git diff` showing no changes before
  the final permanent edit).
- **Verified end-to-end against live data before considering this done**: contributor upsert,
  book_contributors upsert (including confirming a re-upsert merges instead of duplicating, via
  the correct `on_conflict` query param — matches what `supabase-js`'s `.upsert(..., {onConflict})`
  sends automatically), then cleaned up all test rows.
- **Not done, deliberately out of scope for this pass**: no book-details UI displays contributor/
  role data yet (data layer only, per what was actually asked); `get_person` author-bio
  integration (flagged as lower-priority "nice to have" during the audit, not built).

---

## Components (components/)

| Component           | Purpose                              | Used In                        |
|---------------------|--------------------------------------|--------------------------------|
| PageHeader          | Eyebrow + title + rightSlot          | All main screens               |
| HorizontalBookShelf | FlatList horizontal, 140px cards     | Home, Explore                  |
| CompactBookGrid     | 3-col FlatList, portrait covers      | Book List, Books Grid          |
| CircularProgress    | SVG animated ring, % in center       | Home continue-reading, Profile |
| ThemedText/View     | Theme-aware wrappers                 | Throughout                     |
| HapticTab           | Custom tab button with haptics       | Tab navigator                  |
| AnimatedLogo        | SVG fan-mark + wordmark, Reanimated  | SplashOverlay (login uses static PNG instead) |
| SplashOverlay       | Fullscreen brand intro, gates on intro+session | _layout.tsx Root() |
| ErrorBoundary       | Class component (no hook equivalent for `componentDidCatch`); themed fallback + "Try again" that remounts the subtree via a bumped key. Reports to `errorLogs` with `fatal: true`, appending React's component stack to the JS stack. Mounted OUTSIDE SessionProvider in _layout.tsx so provider crashes are caught too | _layout.tsx RootLayout() |
| AuthBackgroundCircles | 8 absolutely-positioned pastel circles, `mixHex(theme.background, AccentPalette[i], 0.14)` | login, signup |
| FloatingField / FloatingFieldShell | Label-inside-field input with focus ring + optional eye toggle; Shell is the bare visual container reused for non-TextInput fields (signup's country trigger) | login, signup |

---

## Google Sign-In (added 2026-10-03)
`services/socialAuth.ts` → `signInWithGoogle()`, wired into both login.tsx and signup.tsx as a
"Continue with Google" button below a divider under the main submit button (locale strings
`authGoogleButton`/`authGoogleLoading`/`authOr` already existed, unused, before this).
- **Browser-based (expo-auth-session + expo-web-browser), deliberately NOT the native Google
  Sign-In SDK** — there was a dead, abandoned `withGoogleSignInAndroid` config plugin (commented
  out, zero call sites) found during the pre-build security audit; this doesn't revive that
  approach, it's a clean OAuth-via-in-app-browser flow instead. No native module, works
  identically in Expo Go and a standalone build.
- **This client uses Supabase's IMPLICIT flow, not PKCE** — `services/supabaseConfig.ts` never
  sets `flowType: 'pkce'`. That means the OAuth callback carries `access_token`/`refresh_token`
  in the URL **fragment**, not a `?code=` to exchange. `signInWithGoogle()` uses
  `expo-auth-session`'s `QueryParams.getQueryParams()` (confirmed it merges query AND hash
  params) + `supabase.auth.setSession()` — NOT `exchangeCodeForSession()`. **If `flowType` is
  ever changed to `'pkce'`, this function needs to change too.**
- **Handles a real gap, not just the button**: email signup creates the `public.users` profile
  via an explicit `create_user_profile` RPC call right after `auth.signUp()` — OAuth has no
  equivalent signal (Supabase silently creates the `auth.users` row on first login, no way to
  tell "new account" from "returning user" from the client). Without a profile row,
  `_layout.tsx` waits forever for a `user` that never arrives — a first-time Google sign-in would
  auth successfully then hang permanently. `signInWithGoogle()` checks for an existing profile
  after `setSession()` and creates one via the same RPC if missing, deriving defaults the way
  signup.tsx's form does (device region → country, `resolveLanguage('device')` → language, same
  greek/international split) since there's no manual form to collect them from on this path.
- `GoogleSignInCancelledError` — thrown when the user closes the browser without finishing;
  both screens treat this as a silent no-op (no error shown, nothing logged), not a failure.
- **Supabase config**: `additional_redirect_urls = ["selida://**"]` is LIVE (pushed 2026-10-03 —
  without it the OAuth callback is rejected outright). `[auth.external.google]` is scaffolded in
  `supabase/config.toml` but **deliberately left `enabled = false`** with an empty `client_id`
  and an `env()`-referenced secret, matching the existing disabled Apple placeholder's shape.
- **NOT done, requires the user's own Google Cloud Console access — can't be done from here**:
  create an OAuth 2.0 Client ID (type **"Web application"**, not Android/iOS — Supabase's flow
  is web-based redirect even for a mobile app), with authorized redirect URI
  `https://rxovzritmmnpodojhfuj.supabase.co/auth/v1/callback` (Supabase's own callback, NOT the
  app's `selida://` scheme — that's already handled via `additional_redirect_urls`). Then:
  paste `client_id` into config.toml (not sensitive), `supabase secrets set
  SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=...`, flip `enabled = true`, `supabase config push`.
  **This entire feature does nothing end-to-end until that's done** — the button will open a
  browser to an error page until Google's provider is actually enabled on the Supabase side.

## Auth screens (login.tsx, signup.tsx) — Rebuilt 2026-09-02
Adapted from a Claude Design HTML mock ("Selida — Auth screens (6a + 7a)") — structural layout
only, NOT the mock's Quicksand/Fraunces fonts or literal hex (uses `roundedFont`/theme tokens
throughout, same convention as the Profile and Onboarding rewrites this session).
- **Wordmark color changed again same day, on request**: mock's intent was yellow wordmark /
  blue button. Shipped that way first, then the user asked for the wordmark in "black letters"
  instead — now `theme.text` (near-black light / near-white dark, NOT literal `#000`, which
  would be invisible in dark mode). The PRIMARY BUTTON still uses `AccentPalette[1]` (blue) —
  that reassignment from the mock stands; only the wordmark's own color was reverted from
  accent-yellow to neutral ink.
- **Logo/wordmark layout changed same day**: was a small INLINE mark+text row at the top-left
  (30-46px mark). Now a bigger (76px) mark with "Selida" CENTERED below it (stacked, not
  inline), and the whole screen's content is vertically centered (`ScrollView` content
  `justifyContent:'center'`, footer link merged into the same centered block rather than pinned
  to the bottom via `space-between`) — both changed because the first version read as "tiny and
  squeezed" per user feedback. Signup's back button was pulled out of that row into its own
  `position:'absolute', top:0, left:0` element (relative to the ScrollView's padded content box
  — do NOT add extra top/left offset on top of the container's own `padding`, that double-insets
  it) so the centered wordmark block isn't sharing a row with it.
- `loginTitle` changed from "Welcome back" → "Welcome" (English only — the Greek `'Καλώς ήρθες'`
  already meant plain "Welcome" with no "back" connotation, so only English was inconsistent).
  Reason: "Welcome back" reads oddly if this is someone's first time landing on the login
  screen, which can happen (e.g. mistakenly navigating there before ever signing up).
- **Dropped from the mock**: the "or continue with" divider + Google/Magic-link social row.
  Neither is wired up in this codebase — Google Sign-In's config plugin is commented out in
  app.json (`withGoogleSignInAndroid`), and there is no `signInWithOtp`/magic-link call anywhere.
  Shipping non-functional buttons would be worse than omitting them; the README's own fallback
  guidance explicitly permits dropping unsupported buttons. If Google/magic-link auth is added
  later, this is where the row goes back in.
- **"Forgot password?" is real, not decorative**: opens a small Modal (email pre-filled from the
  login field) and calls `supabase.auth.resetPasswordForEmail(email)`. This uses Supabase's
  DEFAULT redirect behavior — no `redirectTo` deep link was configured, so the reset email leads
  to a Supabase-hosted web page, not back into the app. Revisit if a proper deep-linked
  in-app reset screen is wanted later.
- **Password strength meter** (signup only): `getPasswordStrength()` in signup.tsx, a simple
  4-point heuristic (length≥8, upper+lower case, digit, symbol) mapped to
  weak/medium/strong via `theme.error`/`theme.warning`/`theme.success`. Purely client-side UX
  hint, does not block submission.
- **Auth failures moved from `Alert.alert` to an inline error banner** above the primary button
  on both screens (`authError` state), per the mock's explicit spec. The "missing fields"
  validation also uses this same banner now instead of `Alert.alert`, for consistency — not
  mixing alert-based and inline-based error presentation on the same screen.
- **Legal line on signup ("Terms & Privacy Policy") is plain, non-interactive text** — no
  Terms-of-Service or Privacy Policy page exists anywhere in this codebase to link to. Flagged,
  not fabricated; add real links (or make them tappable) once those pages exist.
- `signupTitle`/`loginTitle`/taglines were NOT reworded to match the mock's exact copy
  ("Create your shelf", "Your shelves are waiting.") — existing translated strings were judged
  good enough already; changing copy felt like scope beyond a structural redesign. Revisit if
  the user wants the copy to match more closely.
- CountryPicker (existing component, unchanged) is now triggered from a `FloatingFieldShell`
  instead of a plain bordered row, for visual consistency with the other fields.

---

## Auth & Session (ctx.tsx)
- useSession() hook: exposes session token, AppUser data, signIn/signOut
- **Session persistence is Supabase's own** (`storage: AsyncStorage` in `services/
  supabaseConfig.ts`) — **NOT** `hooks/use-storage-state.ts`/SecureStore, despite what CLAUDE.md's
  "Auth & Session" section says. Confirmed 2026-09-21 while fixing the cold-start hang below:
  `useStorageState`/`setStorageItemAsync` have zero import sites anywhere in the app — fully dead
  code. CLAUDE.md is stale on this point; flagged to the user, not changed unilaterally (it's a
  project-level instructions file, not something to silently edit).
- Supabase Realtime channel on users table → real-time AppUser updates
- AppUser: uid, email, displayName, language, country, catalogPreference, preferredSubcategories, onboardingComplete, isAdmin
- Updates lastLoginAt on login

### Cold-start splash hang — FIXED (2026-09-21)
Reported: app opens, shows splash, hangs forever loading; force-close + reopen logs in fine. That
"works on retry" shape pointed at a cold-start-only race, not a deterministic bug.
- **Root cause, verified by reading `@supabase/auth-js`'s GoTrueClient source directly**: the old
  `SessionProvider` called BOTH an explicit `supabase.auth.getSession()` on mount AND registered
  `onAuthStateChange` — but `onAuthStateChange` already fires its own `INITIAL_SESSION` event with
  the restored session immediately (`GoTrueClient.js` → `onAuthStateChange` → `_emitInitialSession`
  → `_acquireLock`). Both calls route through the SAME internal `_acquireLock` mutex, so they
  contended for one lock at the exact moment of mount, every cold start.
- `SplashOverlay` gates on `!isLoading` from this context, and NOTHING in the chain had a timeout
  — so if that contention (or any other awaited call) ever stalled, `isLoading` could never become
  `false` and the splash could never dismiss. A full restart = fresh JS engine = fresh lock state,
  which is why closing and reopening "fixed" it.
- **Fixed**: removed the redundant `getSession()` call — `onAuthStateChange`'s `INITIAL_SESSION`
  event already goes through the same generic handler used for every other event, so this also
  stopped `fetchUserProfile()` and the `lastLoginAt` update from silently running TWICE on every
  cold start (once per path) even when nothing hung. Added an 8s failsafe `setTimeout` as a safety
  net independent of the root cause, so the splash can never hang forever regardless of cause.
- **Honest confidence note**: this is a real, source-verified mechanism, but a cold-start device
  race isn't reproducible from this environment — no physical device access. The timeout guarantees
  the SYMPTOM (permanent hang) can't recur even if this wasn't the only contributing factor. Ask
  the user to confirm on a real device before considering this fully closed.
- Pure JS/TS change, no native code — but the bug is a real-device cold-process race, so a fresh
  EAS build is the faithful way to verify, not just `expo start`/Expo Go.

### Account deletion (added 2026-09-19) — App Store/Play Store compliance requirement
Apps with account creation must let users delete their account+data in-app (Apple guideline
5.1.1(v); Google Play has an equivalent). Didn't exist before this — was the one confirmed hard
blocker found during pre-launch review, everything else being either already-done or
administrative/non-code (privacy policy, EAS signing, store listings).
- **`supabase/functions/delete-account/index.ts`** — new Edge Function. Verifies the caller's
  identity from their OWN JWT via a client built with the `anon` key + the incoming Authorization
  header (`callerClient.auth.getUser()`) — **never trusts a client-supplied user id**, so a user
  can only ever delete themselves. Actually deleting the auth user needs
  `adminClient.auth.admin.deleteUser(user.id)` with the **service_role** key — unlike
  `biblionet-proxy`, no manual `supabase secrets set` was needed for this, since
  `SUPABASE_URL`/`SUPABASE_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY` are auto-injected into every Edge
  Function's environment.
- **No manual per-table cleanup needed** — confirmed via `pg_constraint`/`information_schema`
  before writing any code that `auth.users → public.users → readingList/readingSessions/
  userActivity` are ALL `ON DELETE CASCADE` (all three of those tables' `userId` FK, plus
  `public.users.id`'s own FK to `auth.users`). Deleting the auth user alone fully cleans up
  everything. `feedback` has no `userId` column at all, so nothing to clean up there.
  **If a new user-owned table is ever added without a cascading FK to `users`, this silently stops
  fully cleaning up on deletion** — worth checking this function's assumption still holds whenever
  a new per-user table is introduced.
- **UI**: `app/settings.tsx`, Session section, a destructive Row below Sign Out
  (`settingsDeleteAccount`), gated behind an `Alert.alert` confirmation
  (`settingsDeleteAccountConfirmTitle`/`Message`) before calling
  `supabase.functions.invoke('delete-account')`, then `signOut()` on success (clears local
  session, triggers `_layout.tsx`'s normal auth-redirect to login). New EN/EL locale keys added
  for all of this.
- **Verified end-to-end with a real throwaway account** before considering this done: created a
  profile + a `readingList` row, called the function, confirmed both were gone and the account
  could no longer log in (`invalid_credentials`) — not just that the function returned success.

---

## App icon (fixed 2026-09-21)
`icon.png` and all three Android adaptive-icon layers were, until this date, the **unmodified
Expo scaffold template assets** (generic blue chevron with visible construction guidelines) —
never replaced when the rest of the branding below was built out. This is what a user saw as "the
Expo icon" on a real device install; it was never a caching issue, the files on disk genuinely
were the placeholder.

Fixed by rebuilding the fan-mark glyph as a **fresh SVG from exact geometry**, not by upscaling
`selida-mark.png` — that file bakes in the "Selida" wordmark (wrong composition for an icon, and
1040×600 source would've needed lossy upscaling to 1024×1024 anyway). The geometry itself was
lifted directly from `components/animated-logo.tsx`'s `REF_*` constants and `COLORED_PETALS`/
`DARK_ANGLES` arrays (7 trapezoid petals — 2 dark "book cover" petals at ±85°, 5 colored ones
fanning between them — rotated around one shared pivot). The glyph's bounding box was computed
analytically (Python, not eyeballed) so it centers correctly without iterating renders.

Generated with `rsvg-convert` + ImageMagick (both already present at `/opt/homebrew/bin` on this
machine) at the exact sizes `app.json` declares:
- `icon.png` (1024×1024) — glyph on `#fefbf8` (the app's real soft background — same color as the
  splash screen and light theme background), **flattened to fully opaque** (`-alpha off`) since
  iOS icons can't carry an alpha channel.
- `android-icon-foreground.png` (512×512) — glyph only, transparent, deliberately scaled SMALLER
  relative to canvas than icon.png's glyph, because Android's adaptive-icon system further masks
  this layer down to a centered safe-zone circle (~66% diameter) — undersizing it is what keeps a
  petal tip from being clipped by whichever mask shape (circle/squircle/teardrop) the launcher
  applies.
- `android-icon-monochrome.png` (432×432) — same safe-zone-aware scale, but a plain WHITE
  silhouette on transparent (Android 13+ tints this layer itself; verified it rendered correctly
  by compositing onto black temporarily, since a white-on-transparent PNG is invisible against a
  white preview background).
- `android-icon-background.png` (512×512) — flat `#fefbf8` fill, no glyph.
- `favicon.png` (48×48) — same composition downscaled; checked legible at that size before
  committing.
- `adaptiveIcon.backgroundColor` in `app.json` updated from `#E6F4FE` (the same leftover
  Expo-default blue) to `#fefbf8`, so it agrees with the new background image.
- **Requires a fresh `eas build`** to actually show up on a device, same as any native asset.

## Branding & Splash (added 2026-09-02)
- Source of truth for the fan-mark logo + splash animation: user-designed in Claude Design,
  exported as "Selida Exports.dc.html" (#export-mark = static mark, #export-lockup = mark +
  wordmark, #export-splash = the CSS keyframe animation this was ported from). If the design
  changes, re-derive constants from a fresh export rather than eyeballing the app.
- `assets/images/selida-mark.png` — static mark-only PNG (1040×600, transparent bg), the
  "closed"/settled state. Used on the login screen header (`app/(auth)/login.tsx`) via a
  RELATIVE require path (`../../assets/images/...`), not the `@/` alias — there was no existing
  precedent for `@/` inside `require()` in this codebase and it couldn't be verified against
  Metro without running the bundler, so the always-safe relative path was used instead.
- `assets/images/selida-splash-{light,dark}.png` (480×360, transparent bg, added 2026-09-02) —
  composite "mark + Selida wordmark" lockups for the NATIVE splash specifically (the native
  splash config takes exactly one static image, no separate text field, so mark+name-below-it
  had to be pre-baked into one PNG). Generated with ImageMagick + the real bundled font at
  `node_modules/@expo-google-fonts/nunito/800ExtraBold/Nunito_800ExtraBold.ttf` (package removed
  2026-11-05). **Re-rendered 2026-11-05 with `assets/fonts/open-runde-bold.otf`**: kept the mark
  (rows 0–254), redrew the word at height 61px centred at y=271 — same box as before, text color
  exactly `Colors.light.text` (`#2D3A2D`) / `Colors.dark.text` (`#F2F9F3`). Mark trimmed to
  420px working width, text scaled to ~230px (≈55% of mark width) for visual balance — if
  regenerating, re-derive that ratio rather than guessing a new pointsize. Both variants were
  visually verified by compositing over their real target background colors before wiring in.
  **Known unresolved issue**: the 2 dark petals (`#3A403C`) are nearly invisible against the
  `#1F1C18` dark background — low contrast, verified in the composite preview. This is a
  pre-existing brand-color problem shared with `components/animated-logo.tsx` (same hardcoded
  petal colors, not theme-aware), not something introduced by the composite generation. Flagged
  to the user, not fixed — recoloring the mark for dark mode is a design decision, not made
  unilaterally.
- **Too big on a small phone, fixed 2026-09-19 (reported on iPhone SE) — TWO separate fixed-size
  spots, both needed fixing:**
  1. `app.json`'s `expo-splash-screen` plugin config had `imageWidth: 240` (the NATIVE splash,
     shown before any JS runs) — on a 375pt iPhone SE that's ~64% of the screen. Reduced to `190`.
     **This is the one the user most likely actually saw**, since it's the first frame and stays
     up longest. **Requires a native rebuild to take effect** — per the existing note above
     ("editing app.json alone does nothing until [prebuild]"), changing `imageWidth` needs
     `expo prebuild` + `expo run:ios`/`run:android` (or a new EAS build) before it's visible; a
     plain Metro/JS reload will NOT show this change. Flag this to the user if they report "I
     changed it but it still looks the same" after just reloading.
  2. `components/splash-overlay.tsx` passed `<AnimatedLogo size={220} .../>` — the JS-rendered
     animated mark shown right after the native splash hands off (see the component's own doc
     comment for why they must match visually). Fixed the same way as the tab-bar pill/hero cover
     (see "Responsive sizing" note under Navigation Structure): `logoSize = clamp(170, screenWidth
     * 0.52, 220)` via `useWindowDimensions()`. This one IS pure JS — takes effect on a normal
     reload, no rebuild needed, unlike #1.
  Both were sized against one device and neither auto-scales on its own (`resizeMode:"contain"`
  on the native splash only prevents the image from being cropped/overflowing — it does NOT scale
  `imageWidth` down for a smaller screen, a common misconception). `app/(auth)/login.tsx`'s static
  `selida-mark.png` header logo was NOT touched — not reported as oversized, and it's a different,
  simpler `<Image>` usage rather than the `AnimatedLogo` component, out of scope unless raised.
- `app.json` `expo-splash-screen` plugin (previously fully commented out, briefly pointed at
  the bare mark) now points `image` at `selida-splash-light.png` and `dark.image` at
  `selida-splash-dark.png`, `imageWidth: 240`, background `#fefbf8` light / `#1F1C18` dark
  (matches `Colors.light/dark.background`). This is the OS-level static splash shown at cold
  start, before any JS runs — it can only ever be static, see the "Known limitation" note
  further below. `ios/` and `android/` are both gitignored and untracked — android/ exists
  locally as a prebuild artifact; this config needs a fresh `expo prebuild` (or
  `expo run:android`/`run:ios`) to take effect, was NOT run as part of this change (still true
  as of the 2026-09-02 composite-image update — nothing here changes that requirement).
- `components/animated-logo.tsx` — Reanimated + `react-native-svg`, NOT a literal port of the
  HTML/CSS anymore (was originally, revised 2026-09-02 — see below). 7 petals (5 colored + 2
  dark) as absolutely-positioned `Animated.View`s sized so each container's own center sits
  exactly on the shared pivot point (RN has no CSS-style arbitrary `transform-origin`, so the
  pivot is achieved by construction instead). Colors, angles, and the infinite ambient
  "shimmer" loop's stagger/curve are still taken directly from the original keyframes.
  **Deliberately changed from the original**: the HTML unfolds petals from a collapsed
  scale-0.45 "bud" over ~1.8s. The app's native OS splash (unavoidably) shows the fully
  assembled static mark BEFORE this component ever mounts, so starting from a collapsed bud
  made the JS overlay look like a second, unrelated splash screen jumping backward in shape.
  Petals now render at final angle/scale/opacity from frame one (matches
  `assets/images/selida-mark.png` and the native splash exactly), with a single ~480ms
  whole-mark "arrival" scale-pulse standing in for the reveal. `INTRO_END_MS` (exported from
  the file, currently 800ms — wordmark delay + duration) replaces the old hardcoded 2400ms.
  If a future HTML export changes the shimmer timing, update those constants only — the entry
  choreography is intentionally no longer keyframe-matched to the HTML and shouldn't be
  reverted to be "more faithful" without re-litigating the native-splash seam problem above.
- `components/splash-overlay.tsx` — fullscreen wrapper: renders `AnimatedLogo` over
  `theme.background`, cross-fades out (350ms) only once BOTH the intro has finished AND the
  `ready` prop (passed as `!isLoading` from session state) is true, then unmounts. Minimum
  guaranteed splash duration is now `INTRO_END_MS` (~800ms) rather than the original 2.4s —
  shortened when the entry animation was redesigned (see above).
- `app/_layout.tsx` — `SplashScreen.hideAsync()` moved to fire on `Root()` mount (fonts already
  loaded by then) instead of waiting on `!isLoading`; the `<Stack>` now always mounts (previously
  `Root()` returned `null` while `isLoading`), with `SplashOverlay` layered on top until ready.
  Screens underneath were already written to guard on `!user`/loading, so mounting the Stack
  earlier (hidden behind the opaque overlay) is safe — verified via `tsc --noEmit` (clean) and
  `expo lint` (zero new warnings) but NOT yet run on-device.

**Known limitation, not a bug**: the true native OS splash (before JS runtime starts) can only
ever show a static image — no engineering fix makes it run this animation. On 2026-09-02 the
user's local `android/` was found to be stale from 2026-06-04 (predates the splash plugin even
existing in app.json), background `#ffffff`, so what they were seeing was a generic unbranded
splash, not our design at all. Fixing that requires a native rebuild
(`npx expo prebuild --clean` then `expo run:android`/`run:ios`) — cannot be run from an agent
sandbox, needs the user's own device/toolchain. If this comes up again, check `android/`'s
mtime against `app.json`'s before assuming the config is wrong.

---

## Multi-Country Book API Architecture
(Moved here from top-level MEMORY.md 2026-09-17 during an index compaction — no content change.)
- **Country**: stored on user profile for informational purposes only — does NOT drive catalog anymore
- **CatalogPreference type**: `'greek' | 'international' | 'both'` — defined in `constants/types.ts`
- **Catalog toggle**: 3-option pill on profile screen (Greek / Intl / Both), writes to `users.catalogPreference` column
- **Signup default**: GR country → `'greek'`, all others → `'international'`
- **BookSource type**: `'biblionet' | 'google_books'` — still used internally and on `Book.source`
- **`getSourceForCountry` REMOVED** from `constants/countries.ts` — no longer exists
- **Service layer**:
  - `services/book-provider.ts` — `searchBooksFromApi(query, CatalogPreference)`, `getBooksByCategoryFromApi(cat, CatalogPreference)`, `sourceFromPreference(pref)` helper
  - When preference is `'both'`: both APIs queried in parallel, Biblionet results first, deduplicated by id
  - `services/recommendations.ts` — `resolveRecommendationSource(pref, readingList)` returns a single `BookSource` for recs; when `'both'`, derives dominant source from reading history via `getDominantSource()`
- **Greek users**: Bookshark API (`https://bookshark.bibliography.gr/api/v1/`) wrapping Biblionet data
- **International users**: Google Books API — dual-query: `inauthor:"query"` + `q=query` in parallel, author results first
- **Countries list**: `constants/countries.ts` — 32 countries, Greece first
- **Supabase indexes needed**: composite indexes on `source` + `categories`, `source` + `searchTags`, `source` + `popularityCount` — create via `CREATE INDEX` in SQL editor if queries are slow

## Gradient fade bug (toTransparent) — fixed 2026-09-17
`constants/theme.ts` exports `toTransparent(hex)`. Use it for every LinearGradient fade endpoint
instead of the literal string `'transparent'`. `'transparent'` is `rgba(0,0,0,0)` — fading an
opaque theme color toward it also interpolates the RGB channels toward black, producing a
visible gray/muddy band partway through the fade instead of a clean fade in the original hue.
Reported by the user as "weird" scroll fades on a real iOS device (screenshot showed a gray
stripe under the status bar on Home) — not actually iOS-specific, just more visible there due to
larger safe-area insets; Android had the same underlying bug. Fixed in all 7 places the app had
this pattern: `app/(tabs)/index.tsx` (top+bottom fade), `app/(tabs)/_layout.tsx` (tab bar),
`app/(tabs)/explore.tsx`, `app/(tabs)/profile.tsx`, `app/book-list.tsx`, `app/books-grid.tsx`.
Any new fade-to-background gradient must use `toTransparent(theme.background)`, never the bare
string.

## Navigation Structure
```
_layout.tsx (Stack, SessionProvider)
├── (auth)/login.tsx
├── (auth)/signup.tsx
├── (tabs)/_layout.tsx (Tab Navigator)
│   ├── index.tsx (Home)
│   ├── explore.tsx
│   └── profile.tsx
├── book-details.tsx (formSheet modal)
├── book-list.tsx (card presentation)
└── books-grid.tsx (card presentation)
```
- **`book-list.tsx`, `books-grid.tsx`, `settings.tsx`, `catalog-ingestion.tsx`** (all `presentation:
  'card'`, `headerShown: false`, custom in-page back button) have `gestureEnabled: true` +
  `fullScreenGestureEnabled: true` in their `Stack.Screen` options (added 2026-09-17, per request
  "add a gesture to go back"). Native-stack's default swipe-back on iOS only recognizes a swipe
  starting right at the screen's left edge; `fullScreenGestureEnabled` widens that to anywhere on
  screen. **Note the prop name**: react-native-screens' own docs/types call the underlying native
  prop `fullScreenSwipeEnabled`, but the version of `@react-navigation/native-stack` this project
  uses (which is what expo-router's `Stack.Screen options` actually type-checks against) exposes
  it as `fullScreenGestureEnabled` — using the react-native-screens name here is a TS error
  (`does not exist in type ExtendedStackNavigationOptions`). `onboarding.tsx` intentionally keeps
  `gestureEnabled: false` (unchanged) since users shouldn't be able to swipe away from onboarding.
  `book-details.tsx` (formSheet) wasn't touched — sheet dismissal already has its own native
  swipe-down gesture, unrelated to this stack-screen option.

### Responsive sizing across phone screen sizes (decided 2026-09-19)
Discussed at length before any code changed — deliberately NOT adopting a blanket
"scale-everything-by-screen-width" system (rejected a `theme.spacing = width * 0.04`-style
approach and a `react-native-responsive-fontsize`/NativeWind rewrite that had been suggested).
Reasoning, for future reference so this doesn't get re-litigated from scratch:
- RN points are already device-density-independent — a `fontSize: 16` is already the same
  physical size on every phone. Scaling `Spacing`/font tokens by screen width would REINTRODUCE
  inconsistency, not fix one, and blows up badly outside the narrow phone-width band (~320-430pt)
  if ever reused for tablet/web-width layouts.
- The ONLY things worth `clamp()`-ing (see `clamp()` in `constants/theme.ts`) are elements whose
  SIZE is deliberately not full-width/flex-driven AND whose visual prominence/proportion-to-screen
  genuinely matters — tested with: does this look meaningfully more/less "right" at 320pt vs
  430pt, not just "does it clip." Two confirmed cases so far: the tab-bar island width (
  `getTabBarIslandWidth()` in `constants/tab-bar.ts`) and book-details' hero cover width (inline in
  `book-details.tsx`, see the Book Details section above) — both because their job is partly about
  looking balanced against the screen, not just fitting their own content.
- Explicitly NOT clamped, and shouldn't be without a fresh reason: `Spacing`/`BorderRadius`/font
  size tokens in `theme.ts` (no visible problem across the phone range), and the fixed-width rail
  cards in `HorizontalBookShelf`/Home/Profile/onboarding's horizontal shelves (uniform card width
  across a scrollable rail is the actual design intent, not a bug — same logic that keeps corner
  radii static: some sizes shouldn't respond to screen width at all).
- An audit (`Agent`/Explore pass across `app/**` and `components/**`) found no other
  "sized-against-one-device" hardcodes beyond those two — don't re-run a full audit without a
  specific new suspect; check `git log`/this file for what's already been covered first.
- Platform (iOS vs Android) differences are handled separately, per-bug, via `Platform.select`/
  `Platform.OS` checks (e.g. the tab-icon `boxShadow` Android bug above) — this section is only
  about screen SIZE, not OS. The user has committed to testing both platforms manually, so this
  isn't something to try to solve generically in code.

### Tab bar — floating "island" (added 2026-09-17, resized + fixed 2026-09-17)
Per-tab active color mapping in `_layout.tsx` (`tabBarActiveTintColor` on each `Tabs.Screen`,
passed into that tab's `TabIcon` too): Home → `AccentPalette[1]` (blue, `#2D8FD5`), Explore →
`AccentPalette[4]` (purple, `#C07ED6`), Profile → `AccentPalette[3]` (green, `#34C759`, unchanged
from the original mapping). This is scoped to the tab bar's own active-icon color only — it does
NOT touch each screen's internal accent usage, which follows its own convention (e.g.
`explore.tsx`/`profile.tsx`/auth screens all independently use `AccentPalette[1]` as "the" accent
for their own headers/buttons) and was intentionally left alone.

`app/(tabs)/_layout.tsx` renders a **fully custom `tabBar`** (via `<Tabs tabBar={(props) =>
<FloatingTabBar {...props} />}>`), not a `tabBarStyle` override. **This was a hard-won fix — do
not go back to `tabBarStyle` for positioning.** Three attempts at centering a fixed-width
`position:'absolute'` bar via `tabBarStyle` all failed, each rendering the island pinned near the
left edge instead of centered: (1) `left:'50%'` + negative `marginLeft`, (2) `left:'50%'` +
`transform:[{translateX}]`, (3) a pixel `left` computed from `useWindowDimensions()`. Root cause:
react-navigation's `BottomTabBar` does not guarantee `tabBarStyle` is positioned/sized directly
against the full screen width, so any left-offset math against "the screen" is unreliable —
including the two textbook CSS centering tricks that would work for a plain absolutely-positioned
`View` outside react-navigation's layout. **The fix: stop fighting react-navigation's
positioning — render your own tab bar.** `FloatingTabBar` (local component in `_layout.tsx`) is a
full-width `position:'absolute', left:0, right:0` wrapper with `alignItems:'center'`
(`pointerEvents="box-none"` so empty space beside the pill doesn't block touches to screen content
below), containing one `flexDirection:'row'` pill `View` that IS the visible island — flexbox
centers it correctly regardless of what width react-navigation's own container resolves to, since
we no longer depend on that container's width at all. The pill's own width is
`getTabBarIslandWidth(screenWidth)` from `constants/tab-bar.ts` (via `useWindowDimensions()`) —
**changed 2026-09-19 from a bare fixed `TAB_BAR_ISLAND_WIDTH = 216` constant** to a `clamp(190,
screenWidth * 0.55, 236)` formula (margin-based full-width sizing was tried even earlier and read
as "too wide" on larger phones — see the "Responsive sizing" note above for why this is clamped
rather than either a bare fixed number or scaled without bounds). Inside the pill, each route is
manually mapped from `state.routes` to a `HapticTab`
(`flex:1`, manually wired `onPress`/`onLongPress` via `navigation.emit`/`navigation.navigate`,
replicating what `options.tabBarButton` used to do automatically) rendering
`options.tabBarIcon?.({ focused, color, size })`. `screenOptions` on `<Tabs>` now only carries
`tabBarActiveTintColor`/`tabBarInactiveTintColor`/`headerShown` — `tabBarShowLabel`,
`tabBarButton`, `tabBarItemStyle`, `tabBarStyle` are gone; the custom `FloatingTabBar` owns all of
that visually. Each `HapticTab` item is just `{ flex:1, alignItems:'center',
justifyContent:'center' }` — **do not add `paddingTop` here for "breathing room above the
icon"**: with a fixed pill height (60) and a fixed icon capsule size (44, see `TabIcon` below),
plain `justifyContent:'center'` already splits the 16px of slack evenly (8 top / 8 bottom); adding
`paddingTop` on top of that shifts the centered content down, producing MORE space above the icon
and less below — this was tried and had to be reverted for exactly that visible misalignment.
Floats `TAB_BAR_ISLAND_GAP` (10) above the
safe-area bottom edge, height `TAB_BAR_ISLAND_HEIGHT` (60), fully rounded (`borderRadius:
height/2`), opaque `theme.surface` background with its own shadow. All dimension constants live in
`constants/tab-bar.ts` — change them there, not inline, since 3 screens depend on them staying in
sync (see below). Dropped entirely: the old `tabBarBackground` custom render (gradient fade +
hairline dividers) — not needed once the bar is an opaque floating card instead of an edge-to-edge
bar blending into the page.
- Each tab's `tabBarIcon` still renders a `TabIcon` wrapper (local to `_layout.tsx`, 44×44, radius
  22) behind the icon when focused, and switches to the SF-Symbol/Ionicons `.fill` variant on
  focus (`house`→`house.fill`, etc.) — the `.fill` mapping already existed in `icon-symbol.tsx`'s
  Android/web fallback but was previously unused; now wired up on both platforms.
  - **Focused-state capsule styled as "pressed in", not a colored highlight** (changed
    2026-09-17): a flat neutral dark-grey `backgroundColor` (`rgba(0,0,0,0.09)` light /
    `rgba(0,0,0,0.32)` dark — NOT `color + '20'`, which was the original accent-tinted version and
    read as "raised highlight" rather than "pressed button") PLUS a real **inset shadow via the
    `boxShadow` style prop** (two entries: a darker shadow (`offsetY: 1.5, blurRadius: 5`) — the
    generous blur relative to the small offset spreads it around most (~60-70%) of the ring rather
    than reading as a thin one-sided crescent, but a fully centered `offsetX:0, offsetY:0` version
    was also tried and read as "too even/full circle" per feedback — plus a faint lighter one
    (`offsetY: -1, blurRadius: 1.5`) offset up for a thin bottom "lip" highlight on the remaining
    rim — both `inset: true`). An
    `expo-linear-gradient` overlay was tried first to fake the inset look (RN's
    `shadow*`/`elevation` props only render outer/raised shadows, so there's no way to fake an
    inset via those), but the user found the gradient "looked weird" and asked for a real inline
    shadow instead. `boxShadow` (CSS-style, array-of-objects form: `{ offsetX, offsetY,
    blurRadius, color, inset }`) is supported here because the project runs **RN 0.81 with New
    Architecture enabled** (`newArchEnabled: true` in `app.json`) — it renders true inset shadows,
    unlike the legacy `shadow*` props. **If `newArchEnabled` is ever turned off, this capsule
    shadow needs revisiting** (fall back to the gradient trick or similar) since `boxShadow` inset
    support depends on it. **Android square-shadow bug, 2026-09-17 — two attempts:**
    (1) added `overflow: 'hidden'` to the capsule `View`, theorizing the inset shadow just needed
    clipping to the `borderRadius`. **Did not fix it** — still rendered as a square on Android.
    (2) Root cause is deeper: Android's `boxShadow`/`inset` rendering has known upstream bugs where
    it ignores the view's `borderRadius` entirely — the shadow paints as part of the view's own
    border/background layer during its own draw step, not as clippable child content, so
    `overflow:'hidden'` (which only clips children) can't touch it. See
    react-native-screens#2669 and react-native#48874 for the same class of bug. First fix attempt
    gated just the `boxShadow` block to `Platform.OS === 'ios'`, keeping the flat grey
    `backgroundColor` capsule on Android without any shadow. **User then asked to go further: on
    Android, drop the capsule background entirely too — focused state there is just the
    accent-colored icon, no circle at all** (`backgroundColor` is now also gated to
    `focused && Platform.OS === 'ios'`, same condition as the `boxShadow` block). iOS is
    unchanged/kept exactly as it was (grey fill + inset shadow). `overflow: 'hidden'` was left in
    place (harmless) but is NOT what fixes the square-shadow bug — don't waste time re-trying it if
    this resurfaces; the fix is platform-gating both `backgroundColor` and `boxShadow` together.
    The icon glyph itself keeps its accent color
    (unchanged `color` prop) on both platforms so tab identity doesn't disappear — only the capsule
    behind it went neutral grey.
- **Because the bar is `position:'absolute'`, it no longer reserves layout space** — screen
  content scrolls underneath it and must supply its own bottom clearance, or the island visually
  covers the last row of content. `constants/tab-bar.ts` exports `TAB_BAR_CONTENT_CLEARANCE`
  (island gap + height + a buffer) for exactly this. All 3 tab screens already reserve
  `insets.bottom` via their own `SafeAreaView`, so this clearance value must NOT also include
  `insets.bottom` — it only covers the island itself. Applied to:
  - `index.tsx` — `scrollContent.paddingBottom`
  - `profile.tsx` — the main ScrollView's `contentContainerStyle.paddingBottom`
  - `explore.tsx` — **was** NOT a scrolling screen (a `flex:1` `stage` View pushing
    `recentlyViewedSection` to the bottom); restructured 2026-09-17 into a real `ScrollView` (see
    the Explore section above — the old flex-push layout let a long recent-searches list overflow
    into "Recently viewed" instead of pushing it down) — clearance now lives on `stage`'s own
    `contentContainerStyle.paddingBottom`, same pattern as `index.tsx`/`profile.tsx` now.
  - If a 4th tab screen is ever added, or any of these three screens' bottom-content structure
    changes, re-check this clearance is still applied somewhere reachable.
- `components/feedback-button.tsx` (profile-only floating action button) sits at
  `bottom: insets.bottom + 80`, its own top edge lands ~10px above the island's top edge — no
  overlap, checked, but it's a narrow-ish gap; revisit if the island's height/gap constants change.

---

## Supabase Schema

### books
id text (UUID default), title, authors[], categories[], coverUrl, searchTags[], pageCount, description,
isbn, language, publisher, edition, isActive, createdAt, biblionetId (unique), syncedSub boolean, subcategories[]

### bookStats
bookId text (PK), views, reading, completed, wishlist, lastActivityAt

### users
id uuid, displayName, email, language, country, catalogPreference, onboardingComplete, preferredSubcategories text[], lastLoginAt, isAdmin boolean
(stats jsonb DROPPED — was never populated)
**Changed 2026-10-17 (migration_28)**: the trigger now only blocks the API roles `anon`/`authenticated` (SECURITY INVOKER, checks `current_user`), so the user can edit `isAdmin` from the Supabase dashboard / SQL editor (postgres) or with service_role — user's rule: manual changes by the database administrators must always be allowed. Verified: an app user still cannot grant themselves admin. `isAdmin` is protected by a `BEFORE UPDATE` trigger (`migration_10_protect_admin_flag.sql`, added
2026-09-19) — a client can send `isAdmin` in a self-PATCH and it will be silently ignored/reset
unless the request is made with the service_role key. See "RLS audit (2026-09-19)" below for why.

### readingList
userId, bookId, status (wishlist|reading|completed), progressPercentage, totalReadingTimeSeconds,
lastSessionStart timestamptz, isReading, addedAt

### readingSessions
userId, bookId, durationSeconds, createdAt

### userActivity
userId, bookId, action, context, metadata (jsonb, added migration_15), createdAt
- Book events only. RLS `for all using (auth.uid() = "userId")` — signed-in users, own rows.

### appEvents (added migration_16, 2026-09-21)
id, deviceId (not null), userId (nullable), event, context, metadata (jsonb), platform,
appVersion, createdAt
- App-level funnel/retention events. **Keyed by an anonymous deviceId so pre-signup behaviour is
  visible** — `userId` fills in once known, and the two stitch together on deviceId (the standard
  anonymous → identified pattern).
- Insert-only, no SELECT policy; `anon` CAN insert (that's the point). With-check
  `"userId" is null or "userId" = auth.uid()` prevents misattribution. Length caps on
  deviceId/event/context because anon can write here.
- **Verified live 2026-09-21** via curl with the real anon key: anon insert (no userId) → 201;
  anon select → `[]`; forged userId → 42501; 100-char event name → 23514.

### errorLogs (added migration_15, 2026-09-21)
id, userId (nullable, `on delete set null` — pre-auth crashes have no user, and a report should
outlive the account), message, stack, context, fatal, platform, appVersion, createdAt
- **Insert-only from the client, no SELECT policy at all** — same shape as `feedback`. Read it via
  the Supabase dashboard / service_role, never through the app.
- `anon` CAN insert (deliberate — pre-auth crashes on the login screen are exactly the ones you
  most need). The with-check `"userId" is null or "userId" = auth.uid()` stops report forgery.
- Check constraints cap message/stack/context length — these exist *because* anon can insert, so
  the public key in the bundle can't be used to write unbounded text into the table.
- **Verified live 2026-09-21** with the real anon key via curl: anon insert → 201; anon select →
  `[]`; forged userId → 42501 RLS rejection; 2500-char message → 23514 check-constraint rejection.

### feedback
message, platform, createdAt

### Genre taxonomy (migration_06_genres.sql — written 2026-06-29, **confirmed RUN as of 2026-09-19**)
Source-independent genre layer so Biblionet (Greek) and Google Books (international) land in
the same buckets. Replaces books.categories for all browsing/recommendation purposes.
**Correction 2026-09-19**: this section previously said "NOT YET RUN" — that was stale. Verified
directly against the live DB via the anon key (`services/supabaseConfig.ts`) + PostgREST: `genres`
has all 25 seeded rows, and `book_genres` has a working FK join to `genres` (PostgREST embedded
resource `select=...,genres(slug,name_en,name_el)` works directly, unlike `readingList.bookId`
which needs a manual 2-step lookup). **Coverage is partial, though: only 5,418 of 18,753 books
(~29%) have a `book_genres` row.** Any UI reading genres must handle "no genre yet" gracefully
(most books currently have none) — don't assume coverage without re-checking if this matters again
later, since the backfill function only assigns genres to books matching a `genre_mappings` rule.

- **genres** — id uuid, slug (stable key), name_en, name_el, is_fiction (NULL = audience
  bucket), is_browsable, sort_order. **25 rows seeded.**
- **book_genres** — book_id, genre_id, confidence real, method ('mapping'|'llm'|'manual'),
  is_primary. The ONLY table the app should read for genre browsing.
- **genre_mappings** — source, signal_type ('category'|'subject'|'bisac'), raw_value, genre_id,
  weight. 34 Biblionet category rules + 172 subject-heading rules seeded.

The 25 genres (slug — name_el):
literature Λογοτεχνία · crime-thriller Αστυνομικά & Θρίλερ · science-fiction Επιστημονική
Φαντασία · fantasy Φαντασίας · horror Τρόμου · romance Αισθηματικά · historical-fiction
Ιστορικό Μυθιστόρημα · poetry Ποίηση · drama Θέατρο · comics Κόμικς · childrens Παιδικά ·
young-adult Εφηβικά · biography-memoir Βιογραφίες & Μαρτυρίες · history Ιστορία · philosophy
Φιλοσοφία · psychology-self-help Ψυχολογία & Αυτοβελτίωση · religion-spirituality Θρησκεία &
Πνευματικότητα · science-nature Επιστήμες & Φύση · technology Τεχνολογία & Πληροφορική ·
business-economics Επιχειρήσεις & Οικονομία · politics-society Πολιτική & Κοινωνία ·
health-wellbeing Υγεία & Ευεξία · art-culture Τέχνες & Πολιτισμός · food-travel Γαστρονομία &
Ταξίδια · sports Αθλητισμός

Design decisions (user-confirmed 2026-06-29):
- "Literature" not "Literary Fiction" (Λογοτεχνία)
- Sports included; ancient literature (Αρχαία γραμματεία) folds into `literature`, no own genre
- Children's and Young Adult kept as SEPARATE genres
- Reference material (Εκπαιδευτικά βοηθήματα, Εγκυκλοπαίδειες & λεξικά, Γλώσσα, Εκπαίδευση)
  gets NO genre — stays searchable, never a browse tile
- Thema qualifiers (place/language/period/audience) deliberately excluded from mapping

Functions:
- `fn_resolve_book_genres(book_id)` — applies mappings, sets is_primary on top-weighted genre
- `fn_resolve_all_book_genres()` — single-pass set-based backfill, idempotent, run ONCE
  (migration_07 replaced migration_06's batched loop, which was non-terminating: books matching
   no rule never get a book_genres row, so they were re-selected on every run)
- `trg_sync_book_genres` — AFTER INSERT/UPDATE OF categories, subcategories ON books
- `get_browsable_genres(min_books)` — RPC for Explore grid + onboarding chips; replaces
  `get_popular_subcategories`
- `get_unmapped_subjects(limit)` — (migration_08) subject headings with no rule, ranked by how
  many books each would unlock. NOT every row deserves a rule — qualifiers (place/language/
  period/education) must stay unmapped or genre quality degrades.
- `get_genre_coverage()` — (migration_08) one-row health check: total/classified/pct, split by
  method, `unclassified_with_subjects` (= rule gaps, fixable without an LLM), sync progress.

**LLM classification is NOT built** — only the `method='llm'` slot exists. Note that
`book_genres` has SELECT-only RLS policies, so any external classification script needs the
**service_role** key; the anon key cannot write genres.

Live state (2026-06-29, after migration_07 backfill): 4,864 / 18,753 books classified (25.9%),
5,295 assignments, all 25 genres populated. 14,891 books (79.4%) are "Γενικά βιβλία".
Recommended order of work: finish subcategory sync → add rules for new high-frequency
headings → LLM pass for the residue.

Measured coverage: **31.9%** from mappings alone (24.0% category + 9.4% subject).
68.1% needs LLM classification or a completed subcategory sync. Only `romance` gets zero books
from rules. books.categories / books.subcategories are KEPT as provenance — never delete.

**Not yet done:** run the migration; switch Explore + onboarding to `get_browsable_genres`;
LLM batch classification for the 68%; ISO language codes; cross-source book identity.

## Security audits (2026-09-19)

### App-store readiness review — found hardcoded Biblionet credentials
Triggered by "what do we need before app stores" — found the real Biblionet account
username/password hardcoded client-side in 3 places. Full detail and fix in
`issues-opportunities.md` #0. Net result: credential moved to a Supabase Edge Function
(`supabase/functions/biblionet-proxy/`), verified working live.

### Git history reset (2026-09-19)
Since the Biblionet credential had been committed to git history (though the repo was always
private, and no real app build was ever produced from this code — confirmed with the user,
so the actual exposure surface was narrow), the user chose to drop history entirely rather than
rewrite it in place (didn't care about keeping old commit log). Process used:
1. `mv .git .git.bak-<timestamp>` (rename, not delete — reversible safety net)
2. Moved that backup OUTSIDE the project directory entirely: `../Selida-old-git-history-backup-<date>`
   (sibling to the project folder) — critical, since leaving it inside the repo risks it getting
   swept into a future `git add -A`.
3. `git init -b main`, `git add -A`, single "Initial commit" with the current (already-fixed)
   codebase.
4. User manually deleted the old GitHub repo and created a fresh empty one (same name,
   `pangkratis/selida`) via the GitHub web UI — this tool has no `gh` CLI access, cannot create/
   delete GitHub repos itself, only push to an already-existing remote.
5. `git remote add origin https://github.com/pangkratis/selida.git`, `git push -u origin main`.
**If this ever needs to be referenced**: the pre-reset history (44 commits) lives at
`../Selida-old-git-history-backup-<date>` on the same machine it was done on — nowhere else.
**Caveat inherent to this approach**: only cleans up what's on this machine / this GitHub repo.
Any other clone of the old repo (another machine, a synced backup) would still have the old
history — not something either the user or this tool could verify from here.

### RLS audit (2026-09-19)
Manual, hands-on audit — not just reading policy definitions, actually attempted the accesses
that should be blocked, using real Supabase auth accounts. Two passes:

**Pass 1 — anonymous access** (anon key, no login) against every table found in `sql/*.sql`
(`grep -ihE "^\s*create table"`): `users`, `readingList`, `readingSessions`, `userActivity`,
`feedback` all correctly return `[]` for `SELECT *` with no auth. `books`, `categories`,
`subcategories`, `book_categories`, `book_subcategories`, `genres`, `genre_mappings`,
`book_genres` are all openly readable — correct, these are catalog/taxonomy data with nothing
personal in them. **One low-severity looseness noted, not fixed**: `bookStats` (per-book
aggregate counts, no personal data) is also openly anon-readable — probably fine, but wasn't a
deliberate decision, just how RLS happens to be configured; revisit if it ever matters.

**Pass 2 — authenticated cross-user access** (the more common real bug class, invisible to
anon-only testing). Created two real throwaway accounts via `/auth/v1/signup` (not just
`auth.users` — also had to call the app's own `create_user_profile` RPC to populate
`public.users`, since that row isn't auto-created by a trigger; found this by hitting a foreign-key
violation on the first attempt and tracing it to `app/(auth)/signup.tsx`'s post-signup RPC call).
User B created real `readingList`/`userActivity` rows; User A then attempted, live, against the
real API:
- SELECT another user's `readingList`/`userActivity`/`users` row → blocked (`[]`) in all cases.
- UPDATE / DELETE another user's `readingList` row → both silently matched zero rows (RLS-filtered
  before the write), verified by re-checking as the actual owner that nothing changed.
- INSERT into `readingList` with someone else's `userId` (impersonation) → explicitly rejected,
  403, "new row violates row-level security policy."
- UPDATE another user's `users` profile row → blocked (`[]`).
- **UPDATE OWN `users` row setting `isAdmin: true`` → SUCCEEDED.** This was the one real bug —
  see `issues-opportunities.md` #0b for the fix (`migration_10_protect_admin_flag.sql`, a
  `BEFORE UPDATE` trigger). Re-tested after the fix: identical request now correctly leaves
  `isAdmin` at `false`; normal self-edits (displayName etc.) still work.

All test accounts/rows were cleaned up (deleted) after testing, including reverting the `isAdmin`
escalation before deleting the row. **Not cleaned up**: the two `auth.users` entries themselves
(`selida.rls.test.a@mailinator.com` / `...b@mailinator.com`) — deleting an auth user needs the
service_role key, which this tool doesn't have; flagged to the user to remove via Dashboard →
Authentication → Users whenever convenient. Harmless either way — no real data attached.

**Follow-up — ran `supabase db advisors --linked --type security`** (Supabase's own linter) after
the manual audit, since manual testing can't see everything a static analysis catches. Full triage
in `issues-opportunities.md` #0c — short version: one free dashboard-toggle fix (leaked password
protection), a batch of internal-looking `SECURITY DEFINER` functions that are exposed as public
RPC endpoints and probably shouldn't be, and `create_user_profile` accepting an arbitrary `p_id`
from even anonymous callers. None of #0c is fixed yet, unlike #0b — read that section before
assuming the whole security pass is complete.
**Update 2026-09-19, later same day**: #0c WAS fixed (`migration_14_lock_down_internal_functions.sql`)
except the leaked-password-protection toggle, which turned out to be Pro-plan-gated. See
`issues-opportunities.md` #0c for the current, accurate status — this paragraph is left as-written
to show the audit's original findings; don't take "None of #0c is fixed yet" above at face value.

---

## Play Store Deployment (started 2026-09-21)
- **Optional portrait feature (2026-11-21)**: Play Console blocked review — "Required hardware
  feature declarations… android.hardware.screen.portrait affects Phone, Tablet, Desktop, and
  Android XR users". Cause: `"orientation": "portrait"` (unchanged since the initial commit) makes
  Android imply that feature as required; Google started enforcing it. Fix: config plugin
  `plugins/with-optional-portrait.js` (listed in app.json plugins) adds
  `<uses-feature android:name="android.hardware.screen.portrait" android:required="false"/>`;
  checked with `npx expo config --type introspect`. App stays portrait-locked on phones. Needs a
  new EAS build (versionCode auto-increments: appVersionSource remote + autoIncrement).

### First preview build crashed on launch — NoSuchMethodError (fixed 2026-09-21)
Root cause: `expo-localization` was declared `"^56.0.6"` in package.json — a real, published,
completely unrelated-to-SDK version that npm happily resolved, vs. the `~17.0.9` Expo SDK 54
actually expects (per `expo-doctor`, which is authoritative here). A native module compiled
against that mismatched surface throws `NoSuchMethodError` at registration time on boot.
**This is invisible in `expo start`/Expo Go dev** — Expo Go ships its own precompiled native
modules and only reads the JS side from `node_modules`, so a broken native package version never
actually gets compiled until a real EAS/prebuild happens. First time this app's real native code
ran was this preview build, so first time this could have surfaced.
Also found + fixed same pass: `expo-web-browser` had two different versions in the dependency
tree (expo-doctor explicitly warns this causes native build errors), deduped via `npx expo install
--fix` along with several other Expo-managed packages that had drifted a patch/two behind SDK 54.
**Lesson for next time a crash-on-launch-only-in-a-real-build is reported**: run
`npx expo-doctor` first — it directly diffs installed vs. SDK-expected native package versions and
would have caught this before ever needing a device/logcat. Don't hand-edit Expo-managed package
versions; use `npx expo install --fix`, which won't touch anything outside Expo's own
compatibility table.
One remaining expo-doctor flag (`@types/react-native` installed directly) is types-only, zero
native code, cannot cause a runtime crash — left as optional cleanup, not mixed into this fix.
**A fresh `eas build` is required** — this fix cannot take effect on an already-built APK.

### Pre-build exposure audit (2026-09-21) — found & fixed a catalog-wipe vulnerability
Asked to cross-check before running `eas build`. Found something unrelated to build config: the
`books` and `ingestion_cursor` RLS policies let ANY signed-up user modify/delete ANY row via a
plain REST call — confirmed live with two disposable throwaway accounts (not just read from
policy text). Fixed in `sql/migration_17_lock_down_books_and_cursor.sql` + an `isAdmin` gate added
to `app/catalog-ingestion.tsx`. Full detail, what's fixed vs. deliberately left open (books
INSERT/UPDATE, the biblionet-proxy quota-exhaustion vector), in `issues-opportunities.md` → 0k.
**Read that before touching `books` RLS or the catalog-ingestion screen again.**

### Current state, verified live (not assumed)
- **Website on own domain (2026-11-03)**: `https://selida.me/` (home), `/privacy.html`,
  `/delete-account.html` — GitHub Pages from `docs/` (deploy from branch, `docs/CNAME` =
  selida.me). Domain bought at Papaki; DNS: 4 × A @ → 185.199.108–111.153, `www` CNAME →
  pangkratis.github.io, TXT @ google-site-verification (Search Console Domain property); Papaki
  mail records (MX, imap/pop/smtp/autoconfig, SPF, DMARC) left untouched. Old
  `pangkratis.github.io/selida/...` URLs 301-redirect to selida.me. Own domain was needed because
  Google OAuth brand verification rejects github.io home pages. Separate repo
  `pangkratis/pangkratis.github.io` exists only for the earlier Search Console attempt (can be
  deleted). Pending: Enforce HTTPS in repo Settings → Pages once the cert is issued; update
  Google Branding (home/privacy URLs, authorized domain selida.me) and Play Console privacy /
  account-deletion URLs to selida.me.
- **App icons**: all present and correctly sized — `icon.png` 1024×1024, Android adaptive icon
  layers (foreground/background/monochrome) at 512×512/512×512/432×432, favicon 48×48.
- **Package identity**: `com.selida.app`, consistent iOS/Android, set in `app.json`.
- **No Google Sign-In complication**: `plugins` has a commented-out `withGoogleSignInAndroid`
  entry with zero live call sites (grepped `app/`, `services/`, `components/` — nothing). Dead,
  not integrated. No OAuth consent screen / SHA fingerprint step needed unless this gets revived.
- **No explicit `android.permissions`** in app.json — matches the privacy policy's claim of no
  camera/location/contacts access. Don't add permissions without updating that policy to match.
- **Managed workflow**: `android/` and `ios/` folders exist locally (from a prior `expo prebuild`)
  but are gitignored — not committed, regenerated on demand. Not bare workflow.
- **`eas.json` added 2026-09-21** — `preview` profile (internal APK) + `production` profile
  (app-bundle/AAB, required format for Play Store, `autoIncrement: true` for versionCode via
  `appVersionSource: "remote"` rather than hand-tracking it in app.json). No `development`
  profile — deliberately, since this project runs via plain Expo Go, not `expo-dev-client`
  (`MEMORY.md` note); adding a dev-client profile would need that package installed first.
- **EAS CLI logged in** as `pangkratis` (confirmed via `eas whoami`).
- **`eas init` DONE (2026-09-21)** — run by the user in their own terminal (needed an interactive
  y/n this sandbox couldn't answer). Created `@pangkratis/selida` on EAS, ID
  `af95d387-1b99-419d-b344-16a2bc746230`. Wrote `extra.eas.projectId` + `owner: "pangkratis"` into
  `app.json` automatically — verified against `eas project:info`, matches. `eas build`/
  `eas submit` are now unblocked.
- **Found + fixed while running `eas init`**: `app.json` was NOT actually strict JSON — it had
  two trailing commas (after `ios.bundleIdentifier` and `android.package`) and two `//` comment
  lines in `plugins`. `npx expo config` tolerated this silently (its loader is more permissive),
  which is why the earlier deployment-readiness check missed it — only `eas init`'s stricter
  `JSON.parse` surfaced it ("Expected double-quoted property name in JSON"). Fixed by removing
  the trailing commas and dropping the two comment lines (both inert — no live
  `withGoogleSignInAndroid` call sites, and `expo-router` is auto-detected from the entry point
  in SDK 54, doesn't need listing). **Lesson: `npx expo config` resolving cleanly does NOT mean
  `app.json` is valid JSON — check both if this file is hand-edited again.**

### What's still Play-Console-side (needs the user directly, not code)
- Google Play Console developer account ($25 one-time, their payment/identity — can't be done
  from here).
- **Data safety form** — must match `docs/privacy.html` exactly (account info, reading activity,
  search terms + result counts, anonymous usage/diagnostics data added 2026-09-21). Draft this
  together once the console is open; getting it wrong is a common rejection reason.
- Store listing assets: feature graphic (1024×500), phone screenshots, short/full description,
  IARC content rating questionnaire.
- **Google's closed-testing requirement**: new apps need ≥12 testers for 14 days in closed
  testing before production release is allowed — confirmed current policy, not optional. Adds
  ~2 weeks to the timeline regardless of code readiness; plan around this, don't discover it late.

### Order of operations from here
1. `eas build --profile production --platform android` (or `preview` first for a sideload-test
   APK before committing to a store-bound AAB) — unblocked now that `eas init` is done
2. Play Console: create app, fill data safety form + listing content, start closed testing
3. After 14 days + 12 testers: promote to production, or `eas submit --platform android` if a
   Play Console API service-account key is set up for automated submission

## Genre rules round 2 (2026-10-23)
- migration_08 applied; `get_unmapped_subjects` / `get_genre_coverage` are owner-only (revoked from API roles).
- migration_31 applied: 167 new subject rules (339 total) and category signals count x0.5 when the book has any subject-derived genre. Resolvers `fn_resolve_book_genres` / `fn_resolve_all_book_genres` replaced.
- Re-resolved all 11,795 books with subject headings, then `refresh_genre_book_counts()`.
- Before -> after: classified 153,684 -> 154,231; headings_no_genre 889 -> 596; kids books primary philosophy 564 -> 0; dino book primary philosophy -> childrens; tied_books 3,039 -> 3,199 (rose slightly, not yet investigated).
- Re-resolve procedure lesson: do NOT page with `offset N` (books has ~186k dead tuples; deep offsets exceed the ~120s Management API limit even for one row). Page by keyset: `where id > '<last>' order by id limit 1000` (~5s per 1000).
- Bloat: books (186k dead / 21k live) and book_genres (161k dead / 15k live); `vacuum` via the API did not reduce it; worth a look in the dashboard.

## Book tags / AI enrichment (2026-10-31, migration_32)
- Tables: `tag_facets` (9 facets, max_picks, fiction_only), `tags` (95 slugs, el/en labels, hint for the model), `book_tags(book_id, tag_id, source ai|reader|manual, rank, strength clear|implied)`, `book_enrichment` (one row per book: pending/done/skipped/failed, evidence rich|thin, raw answer, copied_from for editions), `enrich_state` (job switches; `enabled=false` until an Anthropic API key exists).
- Read: anon/authenticated can SELECT facets/tags/book_tags; writes only owner/service role. book_enrichment + enrich_state: no API access.
- Functions (service_role only): `fn_enrich_next_batch(limit)` (synced books, desc >= 80 chars, one edition per work, by popularity; marks short ones skipped), `fn_enrich_mark_pending`, `fn_enrich_save(items jsonb, model)` (validates slugs, per-facet max, fiction-only facets, copies to editions = same lower(title)+first author, books without author not matched), `fn_enrich_fail`, `fn_enrich_should_run`.
- Partial indexes `books_enrich_queue_idx` / `books_enrich_short_idx` keep the queue under the 8 s API timeout (0.2 s warm, ~7 s cold; the Edge Function retries once on 57014).
- Edge Function `enrich-books` (deployed, `--no-verify-jwt`, secret ENRICH_CRON_SECRET + vault `enrich_cron_secret`): every 30 min via pg_cron `enrich-run`; submits one Message Batch per day (daily_limit 1000, Haiku 4.5, forced tool call with enum slugs), collects results next run. Needs `supabase secrets set ANTHROPIC_API_KEY=...` then `update enrich_state set enabled = true`.
- Model input: title, author, pages, genres, subject headings, description (<= 3000 chars). Categories and publication year deliberately NOT sent.
- Pilot (2026-10-31): 300 most popular queued books tagged in-session by Claude Code (model = 'claude-code-pilot'), +284 editions via copy. 28 thin. Pace never picked (blurbs don't show it), style only 68/300 (74% implied), form 35/300. Vocabulary gap found: no 18th-century period.
- Vocabulary v2 (same day, after the pilot): dropped `pace` and `style` facets, added period `early-modern` (17th-18th c., outside Greece). Pilot pace/style rows were deleted with them.
- Not built yet: any UI showing tags, recommendations using tags, reader tag picks (`user_book_tags`).
- Live since 2026-10-31 (enrich_state.enabled = true, daily_limit 50 while testing). Real cost: ~$0.0018/book (50 books = $0.09) with Haiku 4.5 + Batch, so the 17k backlog is ~$31, 1,000/day ~$1.80/day. Per request ~1,070 input + ~220 output tokens. Batch token totals are written to enrich_state.last_result; per-book usage in book_enrichment.raw.usage.
- Prompt caching does NOT pay off here: adding worked examples pushed the prompt over Haiku's cache minimum, but all 50 batch requests wrote the cache in parallel (cache_read 0, cache_write 307k) — ~$0.36 for 50 books. Reverted the same day; don't retry without a warm-up request and a measured hit rate.
- true_story rule tightened after batch 1: narrative real lives/events only, not history books or essays.
- Compact answer format (["dark","tense?"], no enum) tried and reverted the same day: ~20% cheaper but 4.5 tags/book vs 6.6, 6% implied vs 30%, 13 invented slugs in 50 books. Those 50 books were re-queued. Keep objects + enum.
- Worked examples (batch 2) gave the best tags (9.0/book, 42% implied) — the quality lever if cost allows; a short 1–2 example version (under the cache minimum, no cache_control) is untested.
- UI (2026-10-31): book-details shows a "Mood & themes" card (between the CTA and About) via `services/book-tags.ts` → `fetchBookTags` (direct select on book_tags + tags, all sources, deduped); hidden when a book has no tags. Setting tags render as one line (region · period · place), true-story as a badge, `fiction` flag never shown.
- Admin screen `app/book-tags-admin.tsx` (Settings → Admin → "Book tags", route registered in `_layout.tsx` + modal list): job card (on/paused, daily limit, open batch, last run + last_result, counts done/editions/waiting/thin/failed) with Pause/Resume; search by title; filters All/Thin/Failed; tap a row to expand → tap a tag to remove it (confirm), "Open book", "Tag again" (re-queues). Backed by migration_33 admin RPCs: get_enrich_overview, get_enriched_books, set_enrich_enabled, requeue_book_enrichment, remove_book_tag (all fn_require_admin). Not visually verified on a device yet.
- Skip rules (migration_34, user decision 2026-10-31): fn_enrich_next_batch marks as 'skipped' (reason in `error`) practical/academic books (primary genre technology, business-economics, science-nature, health-wellbeing, food-travel, sports, or a subject heading matching law/teaching/textbooks/dictionaries/puzzles/maths/computing/economics) and short children's books (childrens genre, 1–48 pages). Poetry and no-genre books are kept on purpose. 1,972 skipped at the first run (726 children's, 1,246 practical). New status 'queued' = admin "Tag again": goes first and bypasses the rules. Admin screen has a Skipped filter + stat. 31 books tagged before the rules existed fall in the skip groups; left as they are.

### Sheet + tab bar adjustments (2026-10-31)
- book-details sheet: `sheetAllowedDetents: [0.92]` (was `[0.72, 1.0]` — a swipe down from full only dropped to 72%, a second swipe closed it). Verified on the Android emulator: a short flick on the grabber or on the cover closes it. Hero `paddingTop` is now a fixed 20 (the sheet no longer reaches the status bar, so the `insets.top` padding from the 2026-10-21 dark-gap fix was removed). Gotcha: a sheet restored by an Expo Go reload did not respond to drags at all — open a fresh one when testing.
- **Tab switch animation (2026-11-21)**: full-page slide (pager-like) via custom `sceneStyleInterpolator` (translateX = progress × screen width, progress −1/0/1) + `transitionSpec` timing 280 ms `Easing.out(cubic)` in the Tabs screenOptions. The built-in `animation: 'shift'` (fade + 50 px nudge) was tried first — user: "looks broken". bottom-tabs only animates the previous and new screen, so a skipped middle tab doesn't sweep across.
- **Tab bar inactive icons (2026-11-21, user request)**: unselected tabs are now BOLD outlines: light = `theme.icon` grey #6B7A6B (`theme.text` near-black was tried first and felt too harsh in bold); dark = `mixHex(theme.icon, theme.text, 0.6)` ≈ #C9D3C9 off-white (user wanted whiter than #8B9A8B), not muted accents — focused tab unchanged (accent circle + white filled glyph). iOS: SF Symbols `weight="semibold"`; Android/web: `components/ui/tab-outline-icon.tsx` (own SVG house/compass/person, stroke 1.8 on a 24 grid; 2.2 / bold was tried first and felt harsh) because Ionicons' outline font has a fixed thin stroke. Verified on the Android emulator (light). The line below is the older state.
- Tab bar: every tab always shows its own accent (Home blue [1], Explore purple [4], Profile green [3]); inactive = outline glyph in `mixHex(surface, accent, 0.78 dark / 0.7 light)`, focused = solid accent circle (44) with a white filled glyph (22). Replaces the grey `tabIconDefault` inactive icons (nearly invisible in dark mode) and the iOS-only inset-shadow capsule. The circle is a separate child View mounted only while focused: on Android, toggling an existing view's backgroundColor from transparent to a color dropped its borderRadius and drew a square.
- Confirmed with the user 2026-11-01: only synced books (syncedSub = true) are ever sent to the AI; an empty queue = "nothing to enrich", no cost. Tags ARE copied to other editions of the same work even if those editions aren't synced yet (561 such copies on that date) — user chose to keep this.

### Greek/Latin search — search_latin (2026-11-01, migrations 36–37)
- `fn_greeklish(text)` converts Greek and Latin text to one loose "Greeklish" spelling (η/ι/υ/ει/οι→i, ω/ο→o, αι→e, ου→u, θ→th/8, χ→h/ch/kh, ξ/x→ks, β/μπ/b→v, γκ/gk→g, ευ/eu→ev, double letters collapsed). `books.search_latin` = fn_greeklish(title + authors), set by the existing `fn_books_search_text` trigger; GIN trigram index `books_search_latin_trgm`.
- `search_books` now matches search_text ILIKE (as typed) OR search_latin ILIKE greeklish(query) OR word-similarity ≥ 0.5 (queries ≥ 4 chars), ranked by the best of both, then popularity; limit capped at 200. Verified: "kazantzakis", "triantafillou", "evgenia fakinou", "bukowski", "mikri patrida" find the right books first. Greek spellings of foreign names (βόννεγκατ) only match if phonetically close.
- **Incident:** the one-shot backfill (UPDATE of every book) wrote ~90k new row versions plus a lot of WAL in minutes and Supabase made the DB read-only for a while (app could read but not save; CLI couldn't log in). The project is on the **Pro plan** (so not the free 500 MB quota) — most likely the disk filled faster than Supabase's disk autoscaling, which can only grow every few hours. DB ~700 MB afterwards. **Never mass-update `books` in one go** — batch + VACUUM between batches.
- Remaining ~95k rows are filled by pg_cron: `latin-backfill` (:00/:30, `fn_backfill_search_latin(1000)`, skips while DB > 760 MB) and `latin-backfill-vacuum` (:15/:45, `vacuum public.books`); both unschedule themselves when done (~2 days of running). Paused 2026-11-01 10:30 UTC at the user's request; one-shot cron job `latin-backfill-resume` re-activates both at 13:30 UTC the same day and unschedules itself. Partial index `books_search_latin_missing_idx` can be dropped afterwards. **Finished by 2026-11-03** (both jobs gone from cron.job); the index can be dropped now.

### Monthly catalog ingestion — ingest-month (2026-11-03, migration 38)
- Adds new Biblionet books automatically, month by month; the manual backward crawl and
  `ingestion_cursor` (was at 2026/03 p3, last moved 2026-10-09) are untouched.
- `ingest_months` (year, month PK; status queued|done, next_page, pages, found, added,
  already_had, skipped, queued_at, done_at) — one row per month. `ingest_state` (single row:
  enabled, daily_limit 80, requests_today, paused_until, running_since, last_result,
  total_added). RLS on, no policies (service role only).
- Cron `ingest-queue-monthly` ('0 3 1 * *') → `fn_ingest_queue_recent()` queues the month that
  just ended AND re-queues the month before (Biblionet keeps adding a month's books for weeks;
  re-check is cheap). Cron `ingest-run` ('*/10 * * * *', only when `fn_ingest_should_run()`) →
  Edge Function `ingest-month` (vault `ingest_cron_secret` / secret INGEST_CRON_SECRET,
  --no-verify-jwt): newest queued month first, ≤10 pages/run, 110 s budget, page of 100 ≈ 8 s;
  a page with <100 items finishes the month. Inserts via upsert `ignoreDuplicates` on
  biblionetId — existing books never touched. Same saveable rule (cover + TitlesID + Summary)
  and mapping as `services/catalog-ingestion.ts` mapItem — keep both in sync. Both also skip Biblionet's blank placeholder cover (`/assets/images/placeholders/blank_page_cover.jpg`, matched on `/placeholders/`); `biblionet-api.ts` search results map it to `coverUrl: null` (app fallback cover). Biblionet failure
  → pause 4 h.
- Budget: subcategory sync uses 900/day of Biblionet's 1,000; this job keeps to 80.
- Catch-up: Jan–Oct 2026 queued at creation (~10 pages/month → ~1–2 days). First test page
  (Oct p1): 91 new, 6 already had, 3 skipped. New books have no genre until the subcategory sync
  reaches them (popularity-ordered, so new books with 0 popularity come late).
- Redo a month: `select fn_ingest_queue_month(2026, 5);` Pause: `update ingest_state set enabled=false;`
  No admin screen yet — check progress with `select * from ingest_months order by year desc, month desc`.


## UI skills + style system (2026-12-11)
- **Light background is pure white `#FFFFFF` (owner, 2026-12-15)**, was `#FEFBF8` ("pale", owner disliked it). Cards
  (`surface` #FFFFFF) now match the screen and stand out only by the `Elevation.outline` hairline (`#E6EDE6`) —
  every surface container must keep that border. Native splash / Android icon background in app.json + icon PNGs
  are still `#fefbf8` (needs new images + prebuild to change; difference is invisible). Dark mode unchanged.
- **Skills vendored into `.claude/skills/`** (copied, pinned, reviewed; provenance in `.claude/skills/SOURCES.md`):
  draftbit mobile-taste suite (mobile-taste, mobile-design-system, mobile-design-review, mobile-nav-plan,
  mobile-redesign-screen, mobile-redesign-app + `_shared/`), Expo's expo-design-system, expo-native-ui,
  expo-animation, expo-router, and 12 raintree hig-* skills. Not installed as plugins on purpose (plugins
  auto-update unreviewed content; the Expo plugin also adds a remote MCP server). The HIG skills tell the agent
  to run `npx hig-doctor .` — unpinned npm code, only with the owner's OK. Skills load in new sessions.
- **Audit (2026-12-11, 10,340 lines in app/ + components/), escapes per 100 lines:** fontSize 2.3 (233 raw,
  31 distinct sizes incl. half-points), spacing 2.0 (208 off-scale; 10/12/14/6/20 most common), shadows 1.3
  (130 legacy lines), radius 0.9 (98 raw, 26 distinct), colors 0.8 (72 hex, mostly #000/#fff). Primary CTA
  exists in ≥5 shapes; no shared Button/Card/Chip; 25 unused `Colors` keys; ThemedText presets are the Expo
  template's; 19/24 files with tappables have no accessibilityRole/Label; no maxFontSizeMultiplier anywhere.
  Contrast: white on #4CA55A is 3.1:1, textMuted #6B7A6B on bg 4.4:1, error #E85555 3.5:1, white on yellow 1.6:1.
- **Approved 2026-12-11 (all tokens + all 3 risks) and being built — source of truth is now `MOBILE-DESIGN.md`
  at the repo root.** Done: theme.ts tokens (semantic colors, Spacing/BorderRadius steps, `Typography`,
  `Elevation`, `onAccent`, `contrastRatio`, `serifFont`, `FONT_FILES`), `ThemedText` `type` steps + `font="serif"`
  + `muted` + maxFontSizeMultiplier (default 1.5 for every ThemedText), `hooks/use-theme.ts`, 7 components in
  `components/ui/` (+ NavHeader = 8), Book details converted as the reference screen; then Profile, Home, Explore,
  HorizontalBookShelf, ReaderProfileCard, book-list, books-grid, CompactBookGrid, Settings, login, signup,
  FloatingField and Onboarding (all 2026-12-11, uncommitted at the time). Onboarding now uses one accent
  (AccentPalette[1], same as the auth screens) instead of a colour per step. Admin screens and small shared
  components are not converted yet. Remaining screens tracked in MOBILE-DESIGN.md → Migration status. Light `background` is now 6-digit, so
  `mixHex(theme.background, …)` tints (settings header, profile, auth circles) now actually apply in light
  mode. `secondary`/`error` light values darkened (they alias textMuted/destructive). Literata via
  `@expo-google-fonts/literata` 0.4.3 (Greek incl. tonos verified with fontkit). Not visually checked by
  Claude (no emulator, app needs a login) — owner checks on phone.
- **Original proposal:** Claude Doc "Selida style system proposal"
  https://claude.ai/artifact/JwsfjSZcHHPstpkisXgAm6 — extend theme.ts (no renames), semantic colors incl.
  `primaryStrong` #378544 for white-text buttons, 9-step ThemedText type scale, spacing adds 2/12/20/40 +
  `screen` 20, radius adds 4/12/28 and retires `pill`, 3 boxShadow elevation tokens, 7 components in
  `components/ui/` (Button, IconButton, Card, Chip, SectionHeader, ListRow, EmptyState). Risks offered: one
  accent per screen, all controls as pills, serif book titles. Rollout: tokens → components → Book details as
  reference → user screens one per commit → admin → clean-up. After approval write `MOBILE-DESIGN.md`.

### Icons: clay set (2026-12-15, replaced the Fluent 3D emoji)
`assets/images/icons/*.png`: 34 custom "clay" icons generated with Higgsfield for Selida (owner
picked the style 2026-12-15), kebab-case names, 128 px transparent (~650 KB) resized with `sips -Z 128`
from the 512 px exports. Source originals (1024 px, plus light/dark contact sheets) are in the
Higgsfield zip, not in the repo. Mapped in `constants/icons3d.ts` (`Icons3D`, `GENRE_ICONS_3D`; keys
unchanged, file renames: ballot→ballot-box, performingArts→theater-masks, soccer→soccer-ball,
thinking→thinking-face). Used on Explore genre tiles (34 px), Home/Profile shelf headers via
`SectionHeader image` (24 px), Profile counts (26 px), Book details genre chip (26 px).
No Fluent emoji left: the clay checkmark (`check.png`, Profile "finished") was added the same day
and `assets/emoji3d/` removed. All 34 Fluent PNGs were moved to `_removed-2026-12-15/emoji3d-fluent/`
(untracked, safe to delete once the owner is happy).
**Brightened (2026-12-15 evening):** owner found the clay icons "a bit dark, even though they are
coloured"; all 34 in `assets/images/icons/` were replaced by a lifted version of the same art
(shadows lifted, slight saturation boost; no regeneration, same file names). Pre-lift files in
`_removed-2026-12-15/clay-icons-v1-before-lift/`. Reader-type mascots (`reader-types/`) untouched.
**Icon updates (2026-12-16):** `check.png` is now a plain green tick with no badge (owner: no icons
with a background); `open-book.png` replaced by `closed-book.png`, key `Icons3D.openBook` renamed
`Icons3D.closedBook` (Profile "reading" count/shelf + long-press "Move to reading", Home
"because you read" shelf). Check = Profile "finished" count/shelf + long-press "Mark finished".
Old files in `_removed-2026-12-16/`. Settings: `SETTINGS_ICONS_3D` (icons3d.ts, folder
`assets/images/icons/settings/`) — display name, email, country, language, appearance, sign out
show a bare 28 pt clay icon in a 34 pt slot (`IconSquare image`, no tinted tile). Admin rows keep
the tinted square + Ionicon. `delete.png` is shipped in the folder but unused: Delete account is a
deliberately quiet underlined text link with no icon.
**Light clay redo (2026-12-16 afternoon):** owner found the set "a bit childish"; after style rounds
they picked a grown-up "light clay" look (true-to-life proportions, no faces, simple shapes in the logo
colours, soft finger-pressed edges, faint texture). All 38 icons in `assets/images/icons/` and the 7 in
`settings/` regenerated with the SAME file names (no code change needed). Faces replaced by objects,
so some names are historical: `teddy-bear.png` = kite, `thinking-face.png` = Greek oil lamp,
`eyes.png` = reading glasses, `ghost.png` = lantern, `collision.png` = speech bubble + burst,
`writing-hand.png` = fountain pen. 13 new book-type icons in `assets/images/icons/book-types/`,
exported as `BOOK_TYPE_ICONS_3D` (icons3d.ts), not used on any screen yet (planned: small icon +
subject label on the Home Recommended card, mapping subject -> category -> genre to ~40 book types).
Previous files in `_removed-2026-12-16/clay-icons-v1/`. Reader-type mascots untouched.
Profile "Reading" (count/shelf + long-press "Move to reading") now uses `Icons3D.books` (the literature icon, blue book); `closed-book-blue.png` is unused.
**Book type on Home Recommended card (2026-12-16):** `constants/book-types.ts` `getBookType(book)` maps a book to one of ~40 types (regex rules on `subcategories`, then `categories`; first match wins, specific kinds before novel/children's), each with a clay icon and en/el label. `FeaturedBookRow` shows an 18 pt icon + muted caption label above the description (description drops to 3 lines when shown). No match (e.g. only "Γενικά βιβλία", ~6%) = nothing shown. No extra queries: uses fields already on the Book.
**Clay flags (2026-12-16):** 32 clay flag tiles in `assets/images/flags/<code>.png` (96 px), `constants/flag-images.ts` `FLAG_IMAGES` keyed by ISO code. Country picker (30 pt), Settings Country row (20 pt beside the name) and signup country field (26 pt) show the image; emoji `Country.flag` stays as fallback for codes without an image. Settings language segmented control (English / Ελληνικά) also shows the GB / GR clay tiles at 18 pt via a new `SegmentOption.image` field (emoji kept as fallback).
**"See all" = muted chevron (2026-12-15):** `SectionHeader` shows no "See all" text; with
`actionLabel` + `onAction` it renders Ionicons `chevron-forward`, 20 pt, `colors.textMuted`, at the right
end of the row, hitSlop 12 (44 pt target), role button, label = `t('seeAll')`. Shelf icons stay beside
the titles. Tried first the same day and rejected by the owner: a green clay arrow button ("too much"),
then a white one with a green arrow (wanted something subtler) — both in `_removed-2026-12-15/arrow-*/`.
Affects Home (Recommendations, Trending) and Profile (3 shelves); row is `alignItems: 'center'`.
History: 3dicons.co (CC0) tried first — "too dark"; then Fluent emoji (2026-12-11); avoid dark/white icons.

### Profile Mobbin pass (2026-12-11)
Tinted blue hero ("Your library" title) replaced by an identity header: 56 dp initial avatar in
AccentPalette[1] + display name (title1) + "Your library" subhead + settings icon (Cosmos, Shelf,
Beli). Counts card kept but each count shows its list's icon (clay set since 2026-12-15) (📖 reading, ❤️ wishlist,
✅ check = finished) instead of tab-colour Ionicons; the three shelf headers use the same emoji via
`SectionHeader image`. Loading spinner → `ShelvesSkeleton` (2 grey shelves, pulse). ReaderProfileCard,
shelves, long-press status sheet unchanged.

### Notion-style outline cards + expandable reader card (2026-12-11)
New `Elevation[scheme].outline` (light: 1 px #E6EDE6 border + 0/1/2 shadow at 4%; dark = card).
`Card` now defaults to `outline` (was `card`), so every Card in the app got the thin border. Also
switched: Explore genre tiles + search field (idle), Home featured card, Profile counts card. Book
covers keep `card` (shadow) — a border would frame the cover. ReaderProfileCard is collapsed by
default (eyebrow + chevron, icon, title, 1-line tagline); tap expands (LayoutAnimation) to full
tagline, moods, genre/theme mix and the "from picks" note.

### Tab bar selection (2026-12-11)
Floating pill bar kept. Selected tab = neutral 56×44 capsule (island min width 190 → ~63 per slot) (`mixHex(surface, text, .07 light /
.14 dark)`) + filled glyph in `theme.text`; the per-tab accent circle (blue/purple/green) is gone.
Bar got a 1 px `theme.border` edge and a softer shadow (0.1). Refs: Goodreads, Notion, Hypelist.

### Book details Mobbin pass (2026-12-11)
Owner approved: (1) stats row — rating (★ avg, only ≥ MIN_RATINGS_TO_SHOW) · pages · year, language
fills in if <3 stats — replaces the rating line + grey badges (Deepstash, Fable); (4) bottom shelves
"More from <author>" (`fetchShelfPage('author', authors[0], 0, 12, id)`) and "You may also like"
(first subcategory else primary genre, excluding same author), each opens another /book-details;
(5) primary genre's Fluent emoji before the genre chips. Owner REJECTED "collapse description +
drop card boxes" (keep About/Mood cards). The status button (Save → Start reading → Mark finished →
Remove) is still the old one; owner wants other ideas for changing lists — options proposed
2026-12-11: save-sheet with list rows + checkmark (Etsy, Google Maps, Infatuation, AllTrails);
one-tap save + "Saved to Wishlist · Change" (Instagram, Etsy); inline 3-list segmented control.

## Flat surfaces, no container borders (2026-12-15)
Owner-approved: light bg + cards are pure white, so containers carry no border. `Elevation.outline` = `{}`
(light + dark); `Card` header divider removed; borders removed from settings group, Home featured cards (+skeleton),
profile counts, error-boundary icon, catalog-ingestion cursor card. Borders kept only on controls: inputs, search
fields, chips, Explore genre tiles, reader type card, profile long-press menu rows, floating tab bar, dialogs,
admin tappable rows, triage deck card. Dark mode: surface (#2C2820) vs background (#1F1C18) separates cards unaided.

### 2026-12-16 icon trim (uncommitted)
- Home: clay icon beside shelf title only on Recommended (sparkles) and Trending (fire); `icon` is optional on PagedShelfSection, SHELF_ICONS holds just those two. Other shelves and Recently viewed have plain titles.
- Profile: shelf section headers (Reading / Wishlist / Finished) have no icon; the clay icons stay in the stats row and the move-to sheet.
- Explore: genre tiles show the clay icon on the left, label on the right (thin-border tiles unchanged).

### 2026-12-16 UI tweaks (uncommitted)
- Home: greeting = 46pt clay weather icon (sun <12h, sun-cloud <17h, moon) on the left, beside a two-line block: muted title3 'Good morning,' over the first name in title1. Header scrolls with the page under the top fade (tried a fixed header 2026-12-16; owner preferred scrolling) (`getGreeting()` in app/(tabs)/index.tsx). Owner disliked icon+greeting+name on one line.
- Profile: Reading shelf + 'move to reading' use Icons3D.closedBookBlue (blue clay book) so the 3 status icons are blue/pink/green; coral closedBook stays elsewhere.
- Profile: "Your reader type" eyebrow in reader-profile-card uses theme.text (was a blue accent mix).
- Settings: no purple header tint (plain background); language/appearance SegmentedControl uses a neutral grey track and grey selected pill with theme.text, in both schemes.
- Home shelf-title clay icons (Recommended sparkles, Trending fire) removed as an experiment 2026-12-16; restore by adding icon="recommended" / icon="trending" back on those PagedShelfSection calls (SHELF_ICONS map kept).

### 2026-12-16 typography + copy pass (uncommitted)
Guided by jakubkrehel/skills (better-typography, better-writing), adapted to RN. Locales: sentence case
for section titles/actions in EN and EL ("Trending now", "Η λίστα μου"), `…` not `...`, curly quotes in EN
and «» in EL, no "Please"/formal "εισάγετε", profile actions reuse book-details verbs ("Start reading",
"Mark as finished"). New keys `feedback*`, `countryPickerTitle`, `countrySearchPlaceholder`: the feedback
modal and country picker were hardcoded English. "Unknown title/author" fallbacks now go through t().
Uppercase labels in settings sections, book-details tag rows and FloatingField use `caps()` instead of
`textTransform: 'uppercase'` (keeps Greek capitals without tonos). Wrapping footnote/caption text got
lineHeight ≥1.4 (home featured description, profile empty hint).
Round 2 (same day): EN Log in/Log out; "Finished" everywhere, EL «Ολοκληρωμένα». Typography: display/title1
weight 800 -> 700 (Open Runde has no 800, so Android already drew Bold; iOS now matches). New `Overline`
(theme.ts: 700, letterSpacing 0.6) used for every small uppercase label (settings sections, book-details tags,
FloatingField, onboarding eyebrows/step label/recap, reader card). legal-notice 11.5 -> 12; rating-prompt on the scale.
Round 3 (same day): ThemedText `muted` + subhead/footnote/caption defaults to weight 400 (calmer secondary text).
display/title1 lineHeight 43/35. Feedback modal + country picker on ThemedText; feedback shows an error on failure.
Countries have Greek names (countryName(c, lang)) in picker, signup and settings.

### Book details redesign (2026-12-16, uncommitted)
Owner disliked the tinted hero, the per-book accent and the chips. Now one white page (theme.background), no
accent colour, no Card/Chip. Order: plain grey close button; cover; serif title; author; book-type line
(getBookType 18pt clay icon + caption, like the Home Recommended card; falls back to the primary genre icon/name);
stats row (rating/pages/year/language, hairline dividers); three status tiles (Wishlist/Reading/Finished with clay
heart/books/check, thin border, selected = primary border + bold label, others dimmed) replacing the single
next-step button: any tile calls setListStatus directly, so a finished book can now move back to Reading/Wishlist;
"Remove from list" ghost link under the tiles whenever saved; your-rating stars for finished books. Flat sections
(SectionHeader + clay icon, 32pt gap): About (closedBook), Mood & themes (sunCloud; tags as "a · b · c" text under
Overline labels, grey ribbon/location Ionicons), Details (eyes; label/value rows with hairlines: Genre, Subjects,
Publisher, Language if not in stats, ISBN selectable). Publisher moved from hero to Details. Shelves unchanged.
New locale keys: bookDetails, bookGenre, bookSubjects, bookPublisher.
Round 2 (same day): Mood & themes moved back ABOVE About. Status tiles replaced by a split button: main part
= next step (Save to wishlist → Start reading → Mark as finished, primaryStrong fill, light haptic), chevron
part opens a bottom sheet (same look as the Profile long-press menu: ListRow with clay heart/books/check, check
on the current list, "Remove from list" row, Cancel). A finished book shows an outlined "Change list" pill
instead. A footnote line with the 18pt clay icon above the button says where the book is ("In your wishlist",
"Reading now", "You've finished this book"). New keys bookChangeList, bookInWishlist, bookInReading, bookInFinished.
Novel book type now uses its own clay icon BOOK_TYPE_ICONS_3D.novel (open purple book, yellow ribbon,
assets/images/icons/book-types/novel.png); books.png stays for Reading. GENRE_ICONS_3D.literature still books.png.
Round 3: split button softened (owner: solid green too strong): fill mixHex(surface, primary, .16 light / .24 dark), text primaryDark (light) / primaryLight (dark). Owner OK with drifting away from emoji-like icons toward more creative sculptural clay objects.
Round 4: section icons now BOOK_DETAILS_ICONS_3D (assets/images/icons/book-details/: mood-jar, door-book, library-card); Novel icon = open book becoming a winding road (old open purple book in _removed-2026-12-16/book-types-novel-v1/).

## Motion pass (2026-12-16, uncommitted, Emil Kowalski's animate-expo guidance)
- Tokens in `constants/motion.ts`: EASE_OUT bezier(0.23,1,0.32,1), EASE_IN_OUT, EASE_SHEET bezier(0.32,0.72,0,1); Duration press 120 / fade 220 / sheet 300; PRESS_SCALE 0.97. Never ease-in, only transform/opacity, reduce motion drops movement but keeps fades.
- `components/ui/pressable-scale.tsx`: Reanimated press scale (UI thread, press-in feedback, ReduceMotion.System, pressRetentionOffset 20). Replaces the old opacity dim on: Explore genre tiles, Home Recommended (featured) cards, HorizontalBookShelf covers, CompactBookGrid cards, book-details split button (0.98 main / 0.94 chevron) and "Change list" pill, and the shared `Button` (0.98, was an instant scale + 0.85 opacity). This brings back the card press-scale removed in the 2026-09-02 Profile rewrite.
- Home shelves (PagedShelfSection, Recently viewed) fade in (220ms ease-out) where the skeleton was.
- Home and Profile skeleton pulses stop when reduce motion is on (static grey).
- Book-details list sheet: panel rises with SlideInDown 300ms EASE_SHEET while the Modal backdrop fades; selection haptic when picking a different list.
- Not changed: tab switch slide (owner tuned to 400ms; skill says tabs shouldn't slide, see issues file).
- Round 2 (2026-12-16, owner asked to apply the follow-ups):
  - Tabs: 150ms opacity crossfade (EASE_OUT) replaces the 400ms pager slide in app/(tabs)/_layout.tsx.
  - Profile shelves: covers wrapped in Reanimated.View with POP_IN entering, FadeOut 150 exiting, LinearTransition 250 EASE_IN_OUT layout, inside LayoutAnimationConfig skipEntering (no pop on first paint). Skeleton now shows on the first load only (loadedOnce ref), so realtime reloads keep shelves on screen and a moved book glides between them.
  - Profile status menu: SlideInDown sheet, same as book-details.
  - RatingPrompt card pops in (POP_IN keyframe, 200ms from 95%). AppDialog: exit no longer ease-in, scale 0.92 -> 0.95.
  - StarRating (tappable): selection haptic per change, newly filled stars pop 1 -> 1.22 -> 1.
  - Book details save rewards (`components/status-reward.tsx`, ~600ms, played over the status line's small clay icon): Wishlist heart pops and floats off; Reading books drop in, tilt and settle; Finished check grows with a ring of 8 accent dots. Haptic moved from button press to save success (Light impact; Success notification for Finished). Rating prompt opens after the reward (600ms; 300ms with reduce motion). Reduce motion: icon fade only.

### Rendered mascot clips trial (2026-12-16, uncommitted)
- `components/mascot-clip.tsx` → `SquarePeek`: the blue square as Blender-rendered clips (24 fps), played from
  sprite sheets (`assets/images/mascots/clips/square-{peek,sleep}-sheet.webp`, 10 cols, 213x171 frames + 2px gutter)
  with Reanimated stepping a frame shared value on the UI thread. Works in Expo Go (expo-image + Reanimated only).
- Segments: peek 0-59 (rises from behind the edge, waves), wave 21-59, doze 0-19, snore 20-42 (loops, floating z),
  wake 43-71 (startled hop, wiggle). Flow: peek → awake 5 s → dozes and snores; tap = wake (asleep) or wave (awake),
  light haptic. Reduce motion: static `square-rest.png`.
- Frames' bottom edge is a straight cut through the body: place the clip directly above a card, card drawn after it
  with -1 margin overlap, so the friend peeks from behind the card.
- Used in ONE place: `app/books-grid.tsx` search "nothing found" state (EmptyState now sits inside a hairline
  bordered card with SquarePeek above it). Loading state still uses the PNG `Mascot`.
- 3D model is procedural (Blender script in Claude project files mascot/clips/square-blender.py): beveled cube,
  sphere eyes/blush/arms/feet, curve mouth; separate parts = rig by construction. Re-render with bpy 5.3 (pip `bpy`).
- Also on book details (same day, person asked): `SquarePeek` (72dp, non-interactive) peeks over the main half of
  the "Save to wishlist" split button, only after the list status loaded and the book is on no list, once per visit
  (`peekFriend` state off/on/leaving). Saving → `away`: happy hop (wake clip) then sinks (peek frames 20→0) and
  unmounts. Snoring stops after 4 loops (lies still asleep). statusBlock marginTop lg → xl to give it headroom.

### Friends as guides / nudges (2026-12-16, uncommitted)
- All five friends now exist as procedural Blender models (Claude project files mascot/clips/friends.py,
  FRIEND=square|circle|triangle|tall|blob). New clip `point` (56 f, full body, points right; mirror for left):
  0-19 reach, 20-35 two taps (loopable), 36-55 back to rest. Peek/sleep rendered for all five too, but only the
  sheets a screen uses are bundled (`constants/friend-clips.ts` is the registry; sheets in assets/images/mascots/clips).
- `components/friend-guide.tsx` → `FriendGuide`: plays point twice (3.5 s apart) then stands; pointerEvents none;
  reduce motion = still frame (pointing if the nudge is on). `services/nudges.ts` → `claimNudge(key, maxTimes)`:
  once per app session per key and maxTimes ever (AsyncStorage `nudge:<key>`); `retireNudge` when it did its job.
- Nudge 1, book details: finished book with no own rating → red triangle stands right of the stars pointing at them
  (`rate-<bookId>`, max 2, waits for RatingPrompt to close, fades out once rated).
- Nudge 2, Profile empty shelves: the shelf friend (tall / circle / blob) points at "Find a book" (`shelf-<status>`,
  max 3, then just stands there). Replaced the PNG Mascot there.
- `SheetLayer` (mascot-clip.tsx) is the shared sprite primitive.
- More nudges (same day, person approved): (3) book details, reading 14+ days (userActivity add_to_reading or
  readingList.addedAt) → tall friend stands on the split button's right end pointing at "Mark as finished"
  (`finish-<bookId>`, max 2). (4) Explore: square stands on the search pill pointing at it, fades on focus/typing
  (`explore-search`, max 2). (5) Home: `components/stale-reading-nudge.tsx` card under the greeting for a Reading
  book not opened (view_details/add_to_reading) in 7 days, tall friend pointing at it (`stale-<bookId>`, max 2);
  strings staleNudgeTitle/Body. FriendGuide's nudgeKey is optional when the caller already claimed the nudge.

### Friend director + ambient scenes (2026-12-16, uncommitted)
- `constants/friend-scenes.ts`: scene library (id, friend, sheet, mood, places, beats; a beat can `slide` in/out).
  First scene `blob-reads` (blob-read-sheet.webp, 120 f): walks in, pulls out a book, reads, closes it, walks off (~6 s).
- `services/friend-director.ts`: `requestScene(place)` rules: Reduce Motion off, no keyboard, no `setQuiet` reasons
  (RatingPrompt sets 'rating-prompt'), 1 scene per launch, one at a time, not within 60 s of a nudge
  (`lastNudgeAt` from nudges.ts), 6 h global + 3 day per-scene cooldown (skipped in __DEV__ so a reload replays).
- `components/friend-stage.tsx` → `<FriendStage place=... />`: asks on screen focus (+2.5 s), plays beats, slides
  90 dp + fades, aborts on interrupt, pointerEvents none. Test spot: Home greeting row right end ('home-greeting').

## Mascot system (2026-12-17, plan: Claude Doc "Selida friends: mascot system plan")
Supersedes the component names in the three sections above (SquarePeek, FriendGuide, FriendStage,
friend-director, friend-clips/scenes are gone). Behaviour of every moment kept the same.
- Flow: screen emits event → `services/mascot/events.ts` bus → `services/mascot/scheduler.ts` checks rules,
  setting, Reduce Motion, personalities → a `MascotSlot` (in a screen) or `MascotOverlay` (global) plays.
- `constants/mascot-manifest.ts`: every bundled sheet (`Clips.<friend>.<kind>`, kinds peek/sleep/point/read) with
  cols, frame size, edge (bottom-cut / feet), faces, named segments, rest frame, still PNG; plus `Scenes`
  (ambient scenes, list the slot ids they fit). `clipFor`, `friendsWith`. Still PNGs: `*-point-rest.png`,
  `square-peek-rest.png` (cropped from frame 0 / 59 of the sheets).
- `components/mascot/clip-player.tsx`: `useClipPlayer` (step queue: seg / repeat / hold, across sheets via
  pos = sheet*1000 + frame, end callback via scheduleOnRN, no JS timers), `SheetLayer`, `ClipView` (holds sheets in
  `services/mascot/sheet-cache.ts`, budget 3 decoded sheets, LRU evicts idle views to their still PNG).
- Behaviours: `peek-friend.tsx` (any friend with peek+sleep), `nudge-friend.tsx` (point twice, then releases the
  sheet and shows the still), `scene-friend.tsx` (ambient scene with slide/fade, interrupt prop).
- `components/mascot/mascot-slot.tsx` `<MascotSlot id role=ambient|nudge|peek|still ... />`: registers with the
  scheduler on focus (useFocusEffect), unregisters on blur, measureInWindow for overlay targeting. Slots in use:
  home.greeting (still), home.stage (ambient; also user.idle / app.opened), home.stale (nudge, pre-claimed),
  explore.search, profile.shelf.<status>, book.finish, book.stars (nudges), book.cta (peek, leaves on book.saved),
  search.loading (still), search.empty (peek, whenOff still). EmptyState and the rating card keep `Mascot` /
  `MascotCheer` directly.
- `services/mascot/rules.ts`: every number (ambient calm 1/launch, 6 h, 3 d; lively 3, 1 h, 1 d; 60 s after a
  nudge; reactions calm 6/launch 20 s gap, lively 12 / 8 s; overlay 2/launch; idle 45 s; quiet screens list;
  dev skips cooldowns). AsyncStorage keys unchanged (`director:*`, `nudge:*`) so counts carried over.
- Quiet: keyboard, `ui.quiet`/`ui.loud` events (RatingPrompt, AppDialog), quiet screens (from `screen.focused`,
  emitted by the root layout on every pathname). No polling.
- Events emitted: app.opened (root, cold + back from background), screen.focused (root), book.opened (book
  details), book.saved / book.completed / wishlist.updated (`emitListChange` in book details + Profile menu),
  book.rated (services/ratings.setMyRating), explore.opened (Explore focus), search.empty (books-grid),
  user.idle (scheduler, 45 s without touches, from a capture-phase responder on the root View).
- Setting: `services/mascot/settings.ts` Friends level lively / calm (default) / off (`selida.friendsLevel`),
  Settings → Preferences → «Φιλαράκια» / Friends. `useFriendsStill()` = Reduce Motion or off. Off: no clips,
  scenes, nudges, save-pop friends, overlay; greeting, rating card, empty shelves and empty search stay as stills.
  The stale-reading card still shows when off (budget via claimNudgeBudget), its friend as a still.
- Personalities: `constants/mascot-personalities.ts` (circle enthusiastic, square playful, triangle curious, tall
  shy and never in the overlay, blob sleepy). `affinity(friend, event, kind)` weights scene picks and
  `pickFriend` (overlay). Defaults chosen by Claude, person had not answered yet.
- `components/mascot/mascot-overlay.tsx` mounted once in `app/_layout.tsx` after the Stack, pointerEvents none.
  Today's moment: a friend (by personality) rises from the bottom edge with sparkles for ~2 s. goal.reached in
  calm + lively (no goals exist yet), book.completed in lively only. Waits up to 20 s for quiet to end and for the
  book details sheet to close (native sheets and RN Modals draw above the overlay).
- 2026-12-17 person: the old blob reading scene didn't match the approved model and the book prop looked bad, so
  NO PROPS for now. Scene is now `blob-strolls` (`blob-stroll-sheet.webp`, 120 f, 12 cols x 10 rows, 148x174,
  rendered from tools/mascot/models/blend/friend-blob.blend by `friends_clip.py blob stroll`, packed by
  `pack_clip.py --cols 12`): walks in facing left (0-23), turns front, looks left/right + blink, stretch + yawn,
  happy eyes, turns right, walks out (108-119 loopable). blob-read-sheet.webp parked in _removed-2026-12-17/.
- 2026-12-17 all bundled clips re-rendered from the approved models (tools/mascot/models/blend): square peek/sleep
  (z kept), point x5. `friends_clip.py <friend> <peek|sleep|point|stroll> <dir>` renders (pose computed per frame,
  same frame numbers as the manifest segments; point now turns the upper body toward the target instead of moving
  the eyes), `pack_all.py <dir>` packs every sheet <= 2048 px (cols vary, manifest has `cols`) and the rest PNGs.
  Old sheets are in git (b114a87). The tall friend's pointing arm reads small (thin body, short arms).
- Dev: long-press the Home greeting friend (__DEV__ only) → `mascot-debug.tsx` panel: fire any event, switch level,
  reset all budgets/cooldowns, live scheduler state and decoded sheets.
