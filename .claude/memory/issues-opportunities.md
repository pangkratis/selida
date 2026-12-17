# Selida — Issues & Improvement Opportunities

## Active Bugs / Tech Debt

### 0. Hardcoded Biblionet credentials shipped in the app bundle — FIXED (2026-09-19)
- `services/biblionet-api.ts`, `services/catalog-ingestion.ts`, and an inline block in
  `app/catalog-ingestion.tsx` all had the user's real Biblionet username/password hardcoded as
  client-side constants — meaning every app install shipped these in the JS bundle (extractable
  regardless of `__DEV__` guards on the functions that used them, since the top-level `const`
  declarations and the `catalog-ingestion.tsx` route itself are bundled unconditionally).
  Discovered during an app-store-readiness review.
- **Fixed**: added `supabase/functions/biblionet-proxy/` (Edge Function) that holds the
  credential as a server-side secret (`BIBLIONET_USERNAME`/`BIBLIONET_PASSWORD` via
  `supabase secrets set`) and forwards a small allowlist of Biblionet webservice endpoints
  (`search_titles`, `get_title`, `get_month_titles`, `get_title_subject`). All 3 call sites now
  use `supabase.functions.invoke('biblionet-proxy', { body: { endpoint, params } })` instead of
  building the request with the credential directly. Verified working end-to-end via a direct
  curl test against the deployed function (real book data came back from `get_month_titles`).
- **The old password should still be rotated** with whoever administers that Biblionet account —
  it was exposed in git history and local builds regardless of this code fix, which only prevents
  *future* exposure. Not something this fix can resolve on its own; flagged to the user, their
  call to make.
- **Deploy gotcha for next time**: `supabase functions deploy` failed with a confusing
  `WARN: failed to read file... no such file or directory` + `Entrypoint path does not exist`
  error when the `supabase/functions/` folder was created by hand rather than via `supabase init`
  — there was no `supabase/config.toml` for the CLI to anchor its project-root/path resolution
  against. Fix: run `supabase init` (safe — doesn't touch an existing `functions/` folder) before
  the first deploy in a repo that didn't start with the Supabase CLI. Also: this machine has no
  Docker installed, so `supabase functions deploy <name> --use-api` (server-side bundling, no
  Docker needed) is the right flag here, not the Docker-based default.
- **Follow-up 2026-09-19**: git history containing this credential was also scrubbed — the repo
  was reset to a single fresh "Initial commit" (old history kept only in a local backup folder
  OUTSIDE the repo, `../Selida-old-git-history-backup-<date>`, sibling to the project). See
  `project-state.md` → "Git history reset" for the full record if this ever needs to be referenced.

### 0b. RLS self-privilege-escalation on `users.isAdmin` — FIXED (2026-09-19)
- Manually tested (real auth accounts, real cross-user attempts, not just reasoning about it) —
  found that any authenticated user could `PATCH /rest/v1/users?id=eq.<self>` with
  `{"isAdmin": true}` and it would actually be written. No check anywhere stopped it — the `users`
  UPDATE policy allowed full self-editing including that column, and `catalog-ingestion.tsx`'s
  admin gate is purely a client-side `user.isAdmin` check with nothing backing it server-side.
  Practical impact: any signed-in user could grant themselves access to admin screens/features.
- Everything else tested passed: cross-user SELECT/UPDATE/DELETE on `readingList`/`users`/
  `userActivity` all correctly blocked; INSERT impersonating another `userId` explicitly rejected
  by RLS (403). Full test methodology in `project-state.md` → "RLS audit (2026-09-19)".
- **Fixed** via `sql/migration_10_protect_admin_flag.sql` — a `BEFORE UPDATE` trigger on
  `public.users` that resets `isAdmin` to its previous value unless the caller is `service_role`.
  Applied directly to the live DB via `supabase db query --linked -f <file>` and verified: the
  exact escalation that worked before now no-ops (stays `false`), while normal self-edits
  (displayName, language, etc.) still work.

### 0c. Supabase security advisor findings (2026-09-19) — FIXED except one dashboard toggle
Ran `supabase db advisors --linked --type security` (Supabase's own linter) after the manual RLS
audit above — surfaces issues a manual table-by-table test can't see. Deferred initially, fixed
same day in a follow-up pass via `sql/migration_14_lock_down_internal_functions.sql`.

- **FIXED**: 8 `SECURITY DEFINER` functions that were INTERNAL-only (triggered automatically by
  Postgres, confirmed via grep — zero client-side `.rpc(...)` calls anywhere in the app) were
  nonetheless directly callable via `/rest/v1/rpc/<name>` by both `anon` and `authenticated`:
  `fn_activity_sync_views`, `fn_reading_list_sync_stats`, `fn_sync_book_categories`,
  `fn_sync_book_genres`, `fn_sync_book_popularity`, `fn_sync_book_subcategories`,
  `fn_resolve_all_book_genres`, `fn_resolve_book_genres`. `REVOKE EXECUTE` applied to all 8.
  **Verified all three affected triggers still fire correctly after the revoke** (revoking direct
  RPC access doesn't affect a function's own trigger-context execution) — tested live: updating a
  book's title still regenerates `search_text`, inserting `userActivity` still increments
  `bookStats.views`, inserting into `readingList` still increments `bookStats.wishlist`.
- **Confirmed fine, not a bug**: `search_books`, `get_book_recommendations`,
  `get_browsable_genres`, `get_popular_subcategories` are also anon/authenticated-callable
  `SECURITY DEFINER` functions, but genuinely ARE meant to be called directly by the app — left
  untouched.
- **FIXED**: `create_user_profile` accepted an arbitrary `p_id` from even anonymous callers with
  no ownership check (`on conflict (id) do nothing` meant an anon caller who knew a real user's
  UUID could have pre-squatted that profile row). Rebuilt the function (fetched the REAL live body
  via `pg_get_functiondef` first — the static `schema.sql` was stale, still referencing a `stats`
  column already dropped from the live table) to `raise exception` unless
  `p_id = auth.uid()`, and revoked `anon` execute entirely (kept for `authenticated` — confirmed
  the real signup flow in `app/(auth)/signup.tsx` already has a session by the time it calls this,
  since email confirmation is disabled and `signUp()` returns a session immediately).
  **Verified live**: real signup + own-profile creation still works; anon calls and
  authenticated-as-someone-else calls both correctly rejected.
- **FIXED**: pinned `search_path = public` on `create_user_profile` and `fn_books_search_text`
  (previously mutable — a theoretical search-path-hijack vector for `SECURITY DEFINER` functions).
- **Deferred by user 2026-09-19 — requires a Supabase Pro plan upgrade**: "Leaked Password
  Protection" toggle (Authentication → Policies) turned out to be plan-gated, not just a free
  dashboard toggle — user will revisit later, this is a cost/plan decision, not a code task.
  Confirmed via `supabase config pull` that this setting isn't represented in the CLI's
  `config.toml` schema at all (a full pull of real remote auth/db/storage config came back with no
  trace of it), so it couldn't have been scripted from here even without the plan gate. That same
  `config pull` was otherwise useful independent of this: it turned up that `supabase/config.toml`
  was still `supabase init`'s generic template (localhost `site_url`, MFA disabled, default pooler
  sizes) rather than the project's real settings — now synced, which matters because
  `supabase config push` writes the WHOLE file; pushing the stale template would have silently
  reset real settings back to generic defaults. Don't run `config push` without pulling first if
  this file is ever touched again.
- **Not pursued, cosmetic**: `pg_trgm`/`unaccent` extensions living in the `public` schema instead
  of a dedicated schema — best-practice only, not a real vulnerability, and moving extension
  schemas is a riskier change for marginal benefit.

### 0d. No error tracking or crash recovery at all — FIXED (2026-09-21)
- Pre-launch observability review found: **zero ErrorBoundary anywhere in the app**, 94
  `console.*` calls and 61 `catch` blocks, none of which go anywhere retrievable in a release
  build. One bad render (malformed book field, undefined coverUrl) would white-screen the whole
  app with no recovery path and no report.
- **Decision (user's, 2026-09-21): self-hosted, NOT Sentry.** `docs/privacy.html` explicitly
  promised "No analytics SDKs, no advertising networks, no crash-reporting trackers" — adding a
  third-party reporter would have meant rewriting that section and declaring a new data processor
  on the App Store privacy labels. Trade-off accepted knowingly: no stack symbolication, no error
  grouping, no alerting — reads are manual via the Supabase dashboard. Revisit only with the user.
- **Fixed** via `sql/migration_15_error_logs_and_activity_metadata.sql` (applied live + verified),
  `services/errorLog.ts`, `components/error-boundary.tsx`, wired in `app/_layout.tsx`.
- Privacy policy updated in the same pass (new "Diagnostics" row + search-terms wording in the
  collection table, effective date bumped to 21 September 2026) — the point of going self-hosted
  was that the policy stays true, so **keep it in sync if this area changes again**.

### 0e. No funnel/retention analytics — FIXED (2026-09-21)
- `userActivity` already logged book interactions well (with a genuinely useful `context`
  dimension), but could log nothing else: the service early-returned unless a `bookId` was
  present, so onboarding drop-off, app opens and searches were all invisible.
- **Fixed**: `metadata jsonb` column added to `userActivity`; `logAppEvent` + `logSearch` added
  alongside `logUserActivity`; action types converted from plain `string` to `BookAction` /
  `AppAction` unions (this also closes the "Type the userActivity actions as union type" item
  under Architecture Improvements below). New events wired: `app_open` (_layout.tsx, once per
  launch via a ref), `onboarding_complete` (onboarding.tsx, with subcategory + book counts),
  `search_performed` (books-grid.tsx, with query + result count).
- **Superseded same day by 0f** — a review of "is this enough to know where users got stuck?"
  found it wasn't, and the app-level events moved to a new `appEvents` table.

### 0f. Funnel blind spots found reviewing 0e — FIXED (2026-09-21)
Asked whether 0e's events could actually answer "where did our first users get stuck". They
couldn't. Four gaps, all now closed (`sql/migration_16_app_events.sql` + `services/analytics.ts`
+ `services/deviceId.ts`):
- **Pre-account users were entirely invisible.** Every event required a `userId`, so anyone who
  opened the app, reached signup and left produced zero rows — plausibly the largest MVP drop-off.
  Fixed with an anonymous `deviceId` and the `appEvents` table. Now: signup_started/completed/
  failed, login_started/completed/failed.
- **The onboarding 3-chip gate was invisible.** Only completion was logged, so "picked 2 chips and
  gave up" looked identical to "never opened the screen". Added onboarding_started +
  onboarding_gate_reached.
- **`app_open` undercounted DAU** — fired once per cold launch, no `AppState` listener, so
  background→resume (the common mobile pattern) never logged. Now fires on resume after a 30-min
  gap. This was a genuine defect in 0e, not a missing nice-to-have.
- **No screen views** — a dead tab was indistinguishable from a tab nobody tapped a book in.
  Added `logScreenView` via `usePathname()` in the root layout.
- Privacy policy updated again in the same pass (new "Usage" row covering the anonymous
  identifier and screen views; the "three categories, all tied to your account" line was now
  factually wrong, since pre-auth events are tied to no account, and was rewritten).

### 0g. Nothing reads the analytics back — PARTLY ADDRESSED (2026-09-21)
- **Done**: `sql/analytics/` — `signup-funnel.sql`, `zero-result-searches.sql`,
  `errors-by-context.sql`, `retention.sql`, plus a README with run instructions. All four were
  executed against the live DB before committing, so they're syntax-verified, not just plausible.
  Run via `supabase db query --linked -f <file>` or the dashboard SQL editor.
- **One statement per file on purpose** — `supabase db query` returns only the LAST statement's
  rows, so a two-query file silently hides the first. Keep that rule when adding more.
- **Still open**: no in-app admin screen. Reading still means running SQL by hand. That's a
  deliberate deferral, not an oversight — the client key can't read these tables by design, so an
  admin screen needs an Edge Function with service_role.

### 0g (original note). Nothing reads the analytics back
- `appEvents`, `userActivity` and `errorLogs` are all insert-only with no SELECT policy by design,
  so there is no in-app way to see any of it. Reading means hand-written SQL in the Supabase
  dashboard.
- Nothing is broken; it's just that data nobody looks at answers no questions. Worth either a
  small admin screen (service_role via an Edge Function — the client key deliberately can't read
  these tables) or, cheaper, a saved set of funnel/error SQL queries kept in `sql/`.
- Highest-value queries to write first: signup funnel by day (appEvents), onboarding
  started→gate→complete drop-off, zero-result searches ranked by frequency, errors grouped by
  `context` over the last 7 days.

### 0h. console.error sweep → errorLog — DONE (2026-09-21)
- All production error paths now route through `logError` from `services/errorLog.ts`, so they
  land in `errorLogs` instead of vanishing in a release build. ~30 real call sites converted
  across index.tsx, profile.tsx, settings.tsx, book-details.tsx, book-list.tsx, books-grid.tsx,
  feedback-button.tsx, recommendations.ts, biblionet-api.ts, userActivity.ts.
- Context naming convention: `<file-stem>/<operation>` — e.g. `home/recommendations`,
  `settings/deleteAccount`, `book-details/addToReadingList`. Keep this; `errors-by-context.sql`
  groups on it.
- **~15 `.catch(console.error)` handlers were dead code and were deleted, not converted** —
  `logUserActivity` and `incrementBookView` both swallow their own errors and never reject, so
  those handlers could never fire. (`incrementBookView` is a no-op stub; see bookStats.ts.)
- **Three deliberate exclusions, each documented in-file — don't "finish the job" later without
  reading why**:
  - `hooks/use-storage-state.ts` — `logError` resolves the user via
    `supabase.auth.getSession()`, which reads this very storage layer; reporting a storage
    failure would re-enter the thing that just failed.
  - `services/catalog-ingestion.ts` + `app/catalog-ingestion.tsx` — `__DEV__`-only, loops over
    thousands of books; would flood `errorLogs` and burn the 25-per-launch cap on admin noise.
  - `services/errorLog.ts` itself — its `if (__DEV__) console.error` is the local dev echo.

### 0i. Session tokens were being written to device logs — FIXED (2026-09-21)
- Found during the 0h sweep. `app/_layout.tsx` logged the whole `session` object on **every
  navigation change**. Supabase's `Session` type carries `access_token` AND `refresh_token`, so
  live credentials were going into iOS/Android device logs and, on web, the browser console.
- Fixed by logging `hasSession: !!session` instead. The log line is kept — it's useful — it just
  no longer carries the credential.
- **Also done (2026-09-21)**: all 7 remaining `[Layout]`/`[Auth]` debug `console.log` lines in
  `_layout.tsx` (5) and `ctx.tsx` (2) are now `if (__DEV__)`-guarded, so nothing — including the
  user uids `ctx.tsx` logs — reaches production device logs. The lines were kept rather than
  deleted because they're genuinely useful when debugging the auth/onboarding redirect flow.
- **Convention going forward**: debug `console.log` in app code should be `__DEV__`-guarded;
  real errors go through `logError`. `console.*` is production-visible in React Native release
  builds by default — it is NOT stripped automatically.

### 0j. Free-tier DB size headroom check (2026-09-21) — no action needed yet
- Asked whether the new logging tables would strain the free plan before first users. Measured
  live rather than guessed: total DB was 108 MB, of which **~95 MB is the `books` catalog +
  genre/category tables — fixed cost, doesn't grow with users**. Free tier cap is 500 MB
  (confirmed via supabase.com/pricing, 2026-09-21), so ~400 MB of real headroom exists regardless
  of user count.
- `userActivity` measured at **~910 bytes/row including indexes** (208 KB / 234 rows) — used as
  the working estimate for `appEvents` too, similar column shape. At realistic first-cohort
  volume (tens of users, not all daily-active) that's low single-digit MB/month — not a concern.
  MAU (50k) and egress (5 GB) aren't close to relevant at this scale either; DB size is the only
  binding free-tier constraint.
- **The real gap, still open**: `appEvents`/`errorLogs`/`userActivity` have no retention policy —
  rows accumulate forever. Fine now; becomes relevant if usage actually grows, since `books` is
  flat but logs compound. **User's call (2026-09-21): defer this — plans to upgrade to Pro before
  it becomes a real constraint, so no pruning job needed for now.** Revisit if usage grows
  meaningfully before that upgrade happens, or if `pg_size_pretty(pg_database_size(...))`
  approaches ~350-400 MB. `userActivity` should stay unpruned regardless — it feeds
  recommendations and `bookStats`, unlike the two purely-diagnostic tables.

### 0k. `books`/`ingestion_cursor` RLS let any signed-up user vandalize the catalog — FIXED (2026-09-21)
- **2026-10-31 update — overwrite hole closed (step 1, migration_35):** INSERT/UPDATE stayed open to
  any signed-in user (book-details upserts on every list save), so anyone could rewrite any book's
  title/description/cover via REST. Now BEFORE triggers on `books` act only for direct API calls
  (current_user authenticated/anon) by non-admins: UPDATE silently keeps the old row (live app's
  upsert still succeeds, no release needed); INSERT is allowed but popularity → 0, syncedSub /
  syncedContributors → false, createdAt → now. Admins, service role, dashboard and SECURITY DEFINER
  functions are untouched (helper `fn_caller_is_admin()`). Tested as a user and an admin, rolled back.
  **Still open (step 2, needs an app release):** users can insert fake NEW books (zero popularity,
  visible in search / recent lists). Fix: save books through a server function that takes only the
  Biblionet id and fetches the data itself, then drop the INSERT policy. Also fixes book-details'
  upsert resetting createdAt and forcing source='biblionet' on existing rows.
- Found asking "cross-check before we build" — unrelated to what triggered the check. **Confirmed
  live, not just read from policy text**, same standard as the 2026-09-19 audit: created two
  disposable throwaway accounts with no relationship to each other. Account A inserted a
  throwaway book row. Account B — a totally unrelated signed-up user — successfully UPDATEd and
  DELETEd that row via a plain REST call, no app UI involved. `books_auth_update` and
  `books_auth_delete` both used `using (auth.role() = 'authenticated')` with no ownership or admin
  check, so this generalized to: **any self-registered account could wipe or vandalize the entire
  18k+ book catalog** from curl, independent of anything in the client app.
- Also found: `ingestion_cursor` had `to authenticated using(true) with check(true)` for ALL
  operations — any signed-up user could corrupt the crawl-progress tracker. Lower stakes (no user
  data), same root cause.
- Also found while tracing this: `readCursor()`/`resetCursor()` in `services/catalog-ingestion.ts`
  were NOT `__DEV__`-gated, unlike their sibling functions (`runCatalogIngestion`,
  `syncContributors`, `syncSubcategories`, `clearBookDatabase` all correctly return early when
  `!__DEV__`). So `resetCursor()` could actually execute against production for any authenticated
  user. The RLS fix below closes this regardless, but it's a real inconsistency in that file worth
  knowing about if it's touched again.
- Also found: `app/catalog-ingestion.tsx` (the admin screen, 807 lines — ingestion controls,
  book lookup, clear-database button) had **zero admin check of its own**. The only gate was that
  `settings.tsx` doesn't render a *link* to it for non-admins — the route itself was fully
  reachable by direct navigation (`router.push('/catalog-ingestion')` from anywhere, or a deep
  link) for any signed-in user, admin or not. Presentation-layer hiding, not access control —
  exactly the pattern already flagged once before in this project (`isAdmin` self-escalation, #0b).
- **Fixed**: `sql/migration_17_lock_down_books_and_cursor.sql` — `books` DELETE restricted to
  `isAdmin` users (checked: zero legitimate client delete path exists outside the already-gated
  `clearBookDatabase()`, so zero regression risk). `ingestion_cursor` restricted to `isAdmin` for
  all operations (checked: zero legitimate non-admin read/write path exists at all). Also added an
  `isAdmin` gate directly in `catalog-ingestion.tsx` (defense in depth — the RLS is the real fix,
  this just stops the admin UI from rendering for a non-admin who navigates there directly).
  **Re-verified live after applying**: same two-account test — User B's UPDATE/DELETE on User A's
  book now silently no-ops (PostgREST returns 204 either way; had to separately confirm via a
  public-read GET that the row still existed to prove the block was real, not just an empty-match
  204). Non-admin SELECT on `ingestion_cursor` now returns `[]`. Legitimate flow re-tested and
  still works: an ordinary user inserting a new book and updating their own just-added row both
  still succeed (confirms the wishlist/save flow in `book-details.tsx`'s `upsertBook()` isn't
  broken by this fix).
- **NOT fixed, deliberately flagged rather than rushed**: `books` INSERT/UPDATE is still broadly
  `authenticated`, no ownership or admin check. This is real and known: any signed-up user can
  still overwrite an EXISTING book's title/cover/authors/etc via upsert, because
  `book-details.tsx` calls `upsertBook()` on every single wishlist/reading-status toggle for every
  ordinary user — restricting UPDATE to admin-only would break that core feature outright, and
  `books` has no ownership column to key a narrower policy off of (it's a shared, non-owned
  catalog by design). Closing this properly needs either a validated server-side upsert path (an
  RPC that only allows setting safe fields, can log/rate-limit) or a moderation/versioning model —
  a real design decision, not a policy tweak. Don't silently "fix" this later without discussing
  the approach with the user first; it changes how book-saving works.
- **Also not fixed**: `supabase/functions/biblionet-proxy` has no `isAdmin` check of its own — any
  authenticated user can still invoke it directly via raw HTTP (bypassing the now-gated screen
  entirely) and burn the shared 1000-req/day Biblionet quota. The function does correctly
  allowlist endpoints (`ALLOWED_ENDPOINTS`), so it can't be used as an open relay to arbitrary
  Biblionet methods — the exposure is quota exhaustion / availability, not data leakage. Would
  need a function-level admin check + redeploy (`supabase functions deploy biblionet-proxy
  --use-api`, per the no-Docker gotcha already recorded in #0). Not done — flagged as a follow-up.
- **Test artifacts**: two disposable throwaway accounts were created to prove this
  (`selida.rlscheck.a.<timestamp>@mailinator.com` / `...b...`) and both throwaway book rows were
  deleted afterward (confirmed 0 remaining). The two auth users themselves could not be deleted —
  same limitation as the 2026-09-19 audit's leftover accounts: deleting an auth user needs the
  service_role key, which this tool doesn't have. Harmless (no real data attached); remove via
  Dashboard → Authentication → Users whenever convenient, alongside the earlier leftover pair.

### 0p. Mascot follow-ups (2026-12-16)
- Pose swap idle/hop is an instant image swap; if it feels jumpy on device, crossfade the two images instead.
- Done 2026-12-16: Home greeting friend, finished celebration (sparkles + count + Done), empty states (Profile shelves, search, lists), save pop + loading friends. Still open: offline/error friend; Profile "reading progress friends" row (person skipped it for now); Profile ShelvesSkeleton could get a friend too.
- The circle/square/tall/blob PNGs were fit one by one (not a shared body scale like the triangle), so a pose swap (e.g. greeting at a time boundary) may change size slightly. Only matters if poses start swapping live.
- `ratingSkip` locale key is unused since the rating card got a single Done/Save button.
- Home pull-to-refresh: the friend hops when refresh starts; RefreshControl itself is still the native spinner (a custom peeking pull indicator would need a custom refresh header).

### 0o. Expo web dev server crashes on any web request (found 2026-12-11)
`app.json` web.output='static' makes Metro server-render routes in Node; Supabase auth's
AsyncStorage touches `window` → `ReferenceError: window is not defined` and the whole dev server
exits (also kills the Expo Go session). Workaround for captures: temporarily set output 'single'.
Real fix: give the Supabase client a storage that is SSR-safe on web (guard `typeof window`).

### 0n. Same books on several Home shelves (found 2026-11-05)
- Since migration 42 personalises Trending, it can repeat Recommended's top books (Test User 1:
  Vonnegut on both). Options: pass Recommended's first page as excludes to Trending/New, or a
  per-session "already shown" set in index.tsx. Bigger with more users? No — popularity spreads
  out, but author affinity still pulls the same authors up.

### 0m. Greek typography + labels (found 2026-11-05)
- **FIXED 2026-11-05 — switched Android/Web to Open Runde** (has Greek, closest to SF Pro
  Rounded). Original finding: **Nunito has no Greek glyphs** (Google Fonts subsets: latin, cyrillic, vietnamese). On
  Android/Web all Greek text falls back to the system font (Roboto), so the rounded look only
  exists in English — in a Greek-first app. Fix = a Greek-capable rounded face (e.g. M PLUS
  Rounded 1c / Comfortaa) or accept the fallback. iOS ui-rounded covers Greek.
- **Greek uppercase keeps accents** (e.g. book-details language chip "ΕΛΛΗΝΙΚΆ") wherever `textTransform: 'uppercase'` is used (~6 places
  outside onboarding). onboarding.tsx has a `caps()` helper; could move to a shared util.
- **Dark mode logo**: selida-mark.png's dark base nearly disappears on the dark background
  (onboarding, login, signup). Needs a light-base variant.
- **Genre display names**: some `genres.name_el` are genitive forms that read oddly as chips
  ("Φαντασίας", "Τρόμου") — consider "Φαντασία", "Τρόμος".
- FIXED 2026-11-05: big headline letterSpacing loosened for Open Runde (Home name -1→-0.4,
  Explore headline -1.1→-0.5, splash wordmark -1→-0.4); native splash PNGs re-rendered with
  Open Runde Bold (same 230px/61px box, needs a native build to show); docs/ website self-hosts
  Open Runde (docs/fonts/, woff2 + license) instead of Nunito from Google Fonts.

### 0l. Monthly ingestion follow-ups (2026-11-03)
- Added `ingest-month` (migration 38). Open items: (a) no admin view of `ingest_months` — could
  be a card in Settings → Admin; (b) new books sort last in the subcategory sync queue
  (popularity 0), so they stay without genre/tags for a while — consider giving recent books a
  boost in `fn_subsync_next_batch`; (c) the saveable rule + mapping are duplicated in
  `services/catalog-ingestion.ts` and the Edge Function — change both together;
  (d) `books_search_latin_missing_idx` can be dropped (backfill finished).

### 1. Debug log in bookStats.ts — FIXED (2026-06-25)
- bookStats.ts is now no-op stubs; all stat logic moved to Postgres triggers
- Debug log is gone along with the function bodies

### 2. bookId data integrity (coverUrl stored as ID)
- `services/recommendations.ts` has a workaround that checks if bookId contains '/' or 'http'
  to detect when a coverUrl was accidentally stored as a book ID in readingList
- Root cause likely in `book-details.tsx` where book is first saved — when the book doesn't yet
  have a Supabase-generated ID, the local `book.id` (which may be a coverUrl from Google Books API) gets
  written as the readingList key
- Fix: audit book-details.tsx and ensure bookId is always the Supabase row ID, not coverUrl

### 3. mixHex utility duplicated
- Defined separately in: `app/(tabs)/explore.tsx`, `components/page-header.tsx`, `app/(tabs)/profile.tsx`
- Should be extracted to: `constants/utils.ts` and imported everywhere
- Fix: create shared utility, update all 3 imports

### 4. No user-facing error feedback — STILL OPEN (narrowed 2026-09-21)
- The *fatal* case is now handled: `ErrorBoundary` shows a themed "Something went wrong" screen
  with a retry (see 0d above). What remains is the non-fatal case.
- Most Supabase errors are still swallowed into `console.error` / `logError` with no UI at all —
  a failed "add to wishlist" looks like nothing happened.
- Fix: add a lightweight toast/snackbar system, then pair it with the existing `logError` calls
  (log for us, toast for the user) rather than replacing them.

### 5. Categories hardcoded in explore.tsx
- `HARDCODED_CATEGORIES` array (9 categories) defined directly in explore.tsx
- Should be centralized in `constants/categories.ts` or fetched from Firestore
- The category strings must match exactly what's stored in book.categories[] in Supabase
- SUPERSEDED by the genre taxonomy (migration_06) — Explore should read `get_browsable_genres()`

### 6. books.categories is ~81% junk (measured 2026-06-29)
- Sampled 5,553 books across the full catalog: **81.1% are "Γενικά βιβλία"** (General Books)
- Next: Πληροφορική & υπολογιστές 8.8%, Φιλοσοφία 4.9%; the other 35 categories share ~5%
- Biblionet's `Category` field is effectively dead data — it cannot drive browsing or recommendations
- This is WHY the genre taxonomy (migration_06) exists; do not build features on books.categories

### 7. Subcategory sync is only 7.3% complete (as of last measurement — throughput improved 2026-09-19)
- Only **1,378 of 18,753 books** have `syncedSub = true`
- 441 distinct subject headings from 2,586 book↔subject links
- Onboarding chips (`get_popular_subcategories`) are therefore driven by 7% of the catalog
- Finishing the sync via `syncSubcategories()` would convert a large share of the 68% LLM
  fall-through into deterministic genre matches — highest-leverage data task available
- **Throughput fix (2026-09-19)**: confirmed via Biblionet's own docs (`https://biblionet.gr/webservice/`)
  that subject data can ONLY be fetched one book per request — no batch endpoint, no reverse
  "books by subject" lookup exists (`get_subject` only returns metadata about one subject, not
  which books have it). Don't re-investigate this without new information — see
  `project-state.md` → "Biblionet API shape, confirmed 2026-09-19". Given that hard constraint,
  `syncSubcategories()` was changed to get more done per day within the account's 1000
  requests/day cap: `SUB_BATCH` raised 100→900 (was only using 10% of the daily quota per run),
  results now ordered by `popularityCount DESC` (spend requests on books people actually look at
  first, not arbitrary DB order), and the loop stops early after 5 consecutive failures instead of
  blindly burning through the rest of the batch once something systemic (most likely the daily
  quota) has been hit — surfaced in the admin UI as "stopped early, likely hit today's rate limit."
- **Along the way, found `get_title` uses the wrong parameter name** (`titleid` instead of
  `title`) in `biblionet-api.ts`'s `getBiblionetBookById()` (dead code) and
  `app/catalog-ingestion.tsx`'s admin "Book Lookup" box — **left unfixed, user confirmed they
  don't use that feature**. Don't fix this without checking with the user first, per that note.

### 7d. Personalised recommendations were timing out — FIXED (2026-10-12)
- `errorLogs` had 30 `recommendations/rpc` 57014 timeouts (first 2026-10-04): v1 made every
  category-matching book a candidate (57,961 for the most active user) and took 8.8 s, so users
  silently got trending. Replaced by `get_recommendations` (migration_22) — see `project-state.md`
  → "recommendations.ts — v2".
- **Open — fiction genres are nearly empty**: literature 44,266 books, but crime-thriller 98,
  fantasy 44, science-fiction 32, horror 11, romance 9. Fiction sub-genres only come from Biblionet
  subject headings, and only ~2% of books are subject-synced (see 7c). A crime fan therefore has
  a ~100-book pool. Overall genre coverage is 148,848 / 186,051 (80%) — the old 29% figure is stale.
- **Open — top genre dominates**: subject/author matches outrank genre-only books, so a secondary
  genre (e.g. 30% technology) gets no slots in the top 250.
- **Decided with the user (2026-10-12)**: no AI or paid services for the MVP (embeddings and
  LLM-generated tags both discussed and declined); mood tags will come later from readers picking
  a mood when they finish a book; keep popularity in the score even though `bookStats` is nearly
  empty pre-launch — don't design scoring around pre-launch data.
- Unused leftovers: `books.searchTags` (word fragments, 16,058 books) is no longer scored.

### 7e. Home category shelves seeded on junk categories — FIXED (2026-10-17)
- Was: shelves used `categories[0]` of reading-list books, so users got "Popular in Γενικά βιβλία".
  Now genres / subject headings with ≥ 40 books (see project-state.md → Home). The user's
  decision: no categories for shelves; use genres or subcategories.
- **Still open**: a literature-heavy reader gets one genre topic, so fewer Because-you-read shelves
  than before (up to 3 unique topics) and usually no Popular-in shelf. It improves as the
  subject-heading sync grows (more specific topics per book).
- **Editions of saved books — FIXED (2026-10-17, migration_25)**: recommendations and every shelf
  now exclude the user's saved books AND their other editions (same lower(title) + lower(first
  author)) via `fn_saved_work_ids(user)`. Was id-only, so a second edition of Σφαγείο 5 appeared
  in its own "Because you read" shelf. Verified: 0 leaks across all shelf kinds and 250 recs for a
  user whose 29 saved rows expand to 113 ids (84 hidden editions). Not covered: Recently Viewed
  (still id-only, it is the user's own history). Editions are still not collapsed against each
  other in genre/subcategory/quick/new shelves (only recs and the author shelf collapse them);
  a precomputed work-key column would fix that properly (49,711 duplicate pairs).
- Trending ends after ~112 books (all of `bookStats`); it only gets deep once there is real usage.

### 7b. Ingestion silently dropped ~22% of books with an empty Writer field — FIXED (2026-09-21)
- User-reported as "ingestion dates don't change, we don't get to next month/year" — investigation
  found the cursor-advancement logic itself was actually correct (verified live: fetched a real
  page, confirmed `advance()` computes the right next position; confirmed via a rolled-back
  transaction that the known admin account CAN write to `ingestion_cursor` under the migration_17
  RLS). Likely explanation for the original report: the cold-start crash (expo-localization
  mismatch) and splash hang, both fixed the same session, probably prevented completing a clean
  ingestion run at all in the days before this was reported — not a separate cursor bug.
- **What WAS a real, separate bug, found along the way**: `services/catalog-ingestion.ts`'s
  `saveable` filter required `item.Writer` non-empty. Pulled a real page (2023/11, page 1) to
  check impact: **22 of 100 books** had a genuine `WriterID` reference but an empty `Writer`
  string — and `WriterName` was ALSO empty for every one of those 22, so there was no better
  same-response field to fall back to. Otherwise-complete books (cover, id, summary all present)
  were silently excluded on this one field.
- **Fixed**: dropped `Writer` from the `saveable` filter. Author resolution already has its own
  dedicated pass — `syncContributors()` resolves `WriterID` → a real name via `get_contributors`
  into `contributors`/`book_contributors`, independent of this `Writer` string, and runs against
  every book with `syncedContributors=false` (the column default for every new row) regardless of
  `books.authors`. Same pattern as subcategories being deliberately deferred to their own sync
  pass rather than required at initial ingestion.

### 7c. "Sync subcategories" threw a DB statement-timeout error — FIXED (2026-10-09)
- User-reported as "throws an error." `syncSubcategories()`'s batch-selection query
  (`WHERE "syncedSub" = false AND "biblionetId" IS NOT NULL ORDER BY "popularityCount" DESC
  LIMIT 900`) had no supporting index. `books` has grown to **~187,500 rows** — roughly 10x the
  ~18,753 last measured in #7 above — and the full scan + sort now exceeds Postgres's statement
  timeout (`57014`).
- **Confirmed live, not just read from the query**: the identical filter without the
  `ORDER BY` returned instantly via a direct REST call; adding `ORDER BY "popularityCount" DESC`
  reproduced `57014` directly, independent of the app. Even a bare `count=exact` on
  `syncedSub = false` alone timed out — table size, not query shape, is the root driver.
- **Fixed**: `sql/migration_21_subsync_queue_index.sql` — a partial index matching the query
  shape exactly: `CREATE INDEX books_subsync_queue_idx ON books ("popularityCount" DESC) WHERE
  "syncedSub" = false AND "biblionetId" IS NOT NULL`. Applied live via
  `supabase db query --linked -f sql/migration_21_subsync_queue_index.sql`; re-ran the exact
  failing query afterward and confirmed it now returns in milliseconds.
- **Current completion, measured while diagnosing this**: only **1,526 of 187,514 books**
  (0.8%) have `syncedSub = true` (3,401 `book_subcategories` rows, 593 distinct subject names) —
  far lower than #7's 7.3%, because the catalog has grown ~10x since that measurement while
  Biblionet's 1,000 req/day cap (and this sync being manually-triggered, and apparently broken
  for an unknown stretch before this fix) kept throughput flat. **Not fixed by this migration**:
  at the 1,000/day ceiling, closing the ~186,000-book gap is a throughput problem, not just an
  error-handling one — worth a real conversation before assuming the fix here means subcategory
  coverage will meaningfully improve on its own.
- Verified against the same real page that surfaced the bug: 94/100 saveable after the fix (was
  72/100), CoverImage/TitlesID/Summary still correctly enforced.
- Checked both `book.authors` read sites before changing this: home screen's "more from author"
  seeding already guards `!book?.authors?.[0]`, admin screen's `.join(', ')` renders safely blank.
  No downstream fix needed for the empty-array transitional state.

### 7c. Mass-ingest button added (2026-09-21) — user-requested feature
- `runMassIngestion(requestCount = 800)` in `services/catalog-ingestion.ts` — loops
  `runCatalogIngestion()` up to N times rather than duplicating its logic, so any future fix to
  the single-request path (like 7b above) applies here automatically. Same
  `MAX_CONSECUTIVE_FAILURES` consecutive-failure-stop pattern as `syncSubcategories`/
  `syncContributors`. Resumable/interruptible for free — `runCatalogIngestion()` already persists
  the cursor after every single request.
- UI follows this file's existing convention deliberately (one button, one spinner, one final
  summary) rather than a new live-progress pattern — matches how `syncSubcategories`/
  `syncContributors` already present large batches.
- **Added mutual-exclusion guards that didn't fully exist before**: single-run and mass-ingest now
  disable each other (both touch the same `ingestion_cursor` row — concurrent runs could race on
  reading/writing it). Also extended the guard to the reset and clear-database buttons, which
  **were not guarded against the single-run button running concurrently either, before this** —
  a pre-existing gap, worth knowing about if touching this file's button states again.
- **Shares the same daily Biblionet quota** as `syncSubcategories` (900/run) and
  `syncContributors` — surfaced directly in the UI while mass-ingest is running, not just a code
  comment, since running 800 + 900 the same day will reliably trigger the early stop.

### 8. language stored as Greek words, not ISO codes — BLOCKS Google Books
- Actual values: `ελληνικά` (952), `αγγλικά` (19), `γαλλικά` (7), `ιταλικά` (2), `''` (20)
- Google Books returns ISO 639-1 (`el`, `en`, `fr`)
- `recommendations.ts` applies a **-15 score penalty** on language mismatch, so every Google Books
  result would be permanently penalised against a Greek user's stored preference
- Fix BEFORE adding the second source: normalise to ISO 639-1, keep a display-name lookup

### 9. No cross-source book identity — BLOCKS Google Books
- `books` upserts use `onConflict: 'biblionetId'`; Google Books rows have no `biblionetId`
- Postgres treats NULLs as distinct in unique constraints → duplicates accumulate silently
  rather than conflicting
- Needs a real identity strategy (normalised ISBN-13 as cross-source key + fallback for books
  without one) before any second source is ingested

### 10. Subject headings mix five facet types
- Biblionet `SubjectTitle` values conflate genre, form, audience, place, language, and period:
  `Ελλάς` (place), `Μεταφράσεις στα αγγλικά` (language), `1967-1974` (period),
  `Παιδικά βιβλία` (audience), `Αστυνομική λογοτεχνία` (genre)
- Thema (the international standard) formalises exactly this split as "qualifiers"
- migration_06 deliberately excludes qualifier values from genre mapping — do not "fix" this
- `catalog-ingestion.ts` splits `SubjectTitle` on `' - '`, which destroys hierarchy; some values
  survive unsplit (`Νεοελληνική πεζογραφία - Μυθιστόρημα`), suggesting inconsistent dash chars

---

## Missing / Placeholder Features

### Recent Activity Section (Home screen)
- Currently renders an empty state
- Data already exists: `userActivity` table logs all user actions with context
- Implementation: query userActivity where userId==uid, order by createdAt DESC, limit 10
- Display: HorizontalBookShelf or a simple activity feed

### Book List Pagination
- `books-grid.tsx` fetches up to 140 results and displays all at once
- Should implement offset pagination with Supabase `.range(from, to)`

### Reading Goals
- No reading goals (e.g., "read 20 books this year")
- Could be stored in users table as goalBooksPerYear jsonb field, tracked against stats.booksReadCount

### Offline Support
- Auth token persists via expo-secure-store (user stays logged in)
- All Supabase queries fail without network — no offline cache configured
- No built-in offline persistence in Supabase JS client — would need manual caching layer

### Search UX improvements
- No search history
- No autocomplete / suggestions
- No filtering by language, year within search results
- Search re-queries on every navigation — no caching between visits

---

## UX / Quality of Life Improvements

### Clay icon set: missing checkmark (2026-12-15) — FIXED (2026-12-15, clay check.png added; assets/emoji3d removed)
The new clay icons (`assets/images/icons`, see project-state "Icons: clay set") replaced the Fluent
emoji everywhere except `Icons3D.check` (Profile "finished" count + shelf), which still uses the
Fluent `assets/emoji3d/check.png` — one mismatched style. Fix: generate a clay checkmark in the same
Higgsfield style, drop it in `assets/images/icons/check.png`, repoint, delete `assets/emoji3d/` and
`_removed-2026-12-15/`.

### Reader-type mascots are mapped in code, not the DB (2026-12-15)
`constants/reader-type-icons.ts` hard-codes 25 genre + 18 mood mascots. Adding a row to
`reader_archetypes`/`reader_mood_nouns` in the dashboard gives no mascot (falls back to the genre
clay icon) until a PNG + map entry ship in an app release. `sql/migration_49_reader_type_icon_images.sql`
(optional, NOT run) adds an `icon_image` key column as a first step if icons should become
DB-driven; the app would still need to read it.

### Book cover fallback
- No fallback image shown when coverUrl is missing or fails to load
- Should show a placeholder (colored box with first letter of title)

### Empty recommendations onboarding — FIXED (2026-06-25)
- Onboarding now shows subcategory chips from get_popular_subcategories RPC
- Selected chips saved as preferredSubcategories on the users row
- Recommendation engine uses preferredSubcategories as cold-start signal when readingList is empty

### Manual reading progress
- 1 min/page assumption may be inaccurate for different readers
- No way for user to set their actual current page
- Could add a "Set page" input in book-details

### Long book titles in cards
- HorizontalBookShelf truncates title to 1 line
- CompactBookGrid shows no title — could show truncated title below cover

---

## Architecture Improvements

### Centralize Book utilities
- `mapDocToBook` is defined in books-grid.tsx but useful elsewhere
- Should live in a shared `utils/book-utils.ts`

### Type the userActivity actions as union type — DONE (2026-09-21)
- Now `BookAction` | `AppAction` unions exported from `services/userActivity.ts` — see item 0e above.

### Extract large screen components
- profile.tsx (rewritten 2026-09-02 as hero + shelves, see project-state.md) still keeps its
  shelf sub-components (ShelfHeader, ReadingCard, CoverOnlyCard, FinishedRow, empty-state tiles)
  defined locally in the same file rather than extracted — fine at current size, revisit if the
  file keeps growing. The stale "StatsTiles, CategoryCloud, BookTabList" suggestion here no
  longer applies — those don't exist in the current structure.
- Same for home (index.tsx): ContinueReadingSection, RecommendationsSection, etc.

- (2026-10-23) tied_books went 3,039 -> 3,199 after migration_31; check what the metric counts and whether the remaining ties matter.
- (2026-10-23) Table bloat on `books` and `book_genres` (dead tuples >> live); autovacuum last ran 10-03 / 10-19. Slows offset-based paging; consider vacuum from the dashboard.

- (2026-10-31) Book tags pilot findings: DONE — dropped `pace` and `style`, added `early-modern` period. enrich-books job is deployed but disabled until an Anthropic API key + credits exist.

- (2026-10-31) FOLLOW-UP ~2026-11-14: use book tags in recommendations. Not used yet — get_recommendations still scores genres, subject headings, authors, popularity. Wait until most synced books are tagged (~1,000/day; ~16k backlog on 2026-10-31). Plan: per-user tag profile from readingList books (completed > reading > wishlist, implied tags half), overlap bonus on candidates (theme + mood strongest, setting less, experience least; untagged books neutral, no penalty), tag-based reason line ("dark, reflective books about memory"), start with a small weight and check with test accounts. Database-only change, no app release needed.

- (2026-11-01) Database read-only incident during the search_latin backfill (project is on Pro, so not the 500 MB free quota — likely disk/WAL growth outpacing autoscaling). Housekeeping options, not urgent: VACUUM FULL books/book_genres at a quiet hour (locks the table ~1–2 min), drop the old `books_search_text_trgm` index (45 MB) once search_latin is complete, review `book_categories` (51 MB, legacy). Check Dashboard → Database → disk usage before any future bulk update.

### 0o. UI drift + accessibility gaps (audit 2026-12-11) — IN PROGRESS (all user-facing screens converted 2026-12-11; admin screens + small components left)
Raw font sizes/spacing/radii/shadows across screens, five button shapes, no shared controls, low-contrast
muted text / error / white-on-green, no a11y roles on most tappables, no font-scale bounds. Fix plan is the
style system proposal (see project-state.md → "UI skills + style system"). Approved 2026-12-11; migrate screen by screen per MOBILE-DESIGN.md → Migration status.

### Icons on coloured circles/tiles elsewhere (noted 2026-12-15, not changed)
Owner dislikes icons inside a coloured circle/badge (Profile cleaned up 2026-12-15). Same pattern
still on: Settings rows (tinted icon squares, settings.tsx ~L76), Onboarding `iconBadge`,
`app-dialog.tsx` iconCircle, `error-boundary.tsx` iconCircle, `IconButton` default `tinted`
variant (e.g. book-details/nav-header back buttons), mood `Chip`s (tinted pills, text only).
- 2026-12-15: container borders removed app-wide (flat white cards); see project-state 'Flat surfaces'. Don't re-add borders to cards; only controls get one.

### Typography/copy follow-ups (audit 2026-12-16, not changed)
- 2026-12-16: book-details no longer uses Chip/Card or a per-book accent tint (genre/subject chips -> Details rows, tag chips -> plain text). Chip/Card still used by onboarding and reader-profile-card.
- FIXED 2026-12-16: EN now Log in / Log out everywhere.
- FIXED 2026-12-16: EN "Finished" everywhere; EL "Ολοκληρωμένα/Ολοκληρωμένο" (owner finds «Τελειωμένα» silly).
- FIXED 2026-12-16: countries.ts has nameEl + countryName(); picker search matches both, accent-insensitive.
- FIXED 2026-12-16: feedback modal shows feedbackFailed under the input.
- FIXED 2026-12-16: EL homePopularIn is «Δημοφιλή στην κατηγορία «X»».
- No tabular numbers on stats that change (reader card pages/time, onboarding counts); add fontVariant ['tabular-nums'] if they animate/update live.
- Admin screens (catalog-ingestion, tags-admin) use 10–11px text and px letterSpacing; below the 12px floor.
- components/page-header.tsx is unused.
- `bookStatusNotSaved` unused; its EL text "Δεν αποθηκεύτηκε" reads like a failure if it's ever used.
- FIXED 2026-12-16: muted subhead/footnote/caption default to 400 in ThemedText (explicit fontWeight still wins).
- PARTLY FIXED 2026-12-16: feedback modal + country picker headers are ThemedText title2. app-dialog and rating-prompt titles still 20pt raw; country rows still raw <Text>.
- 2026-12-16: display/title1 line heights raised to ~1.25 (43/35) for accent headroom; still not checked on a device.

### Motion follow-ups (2026-12-16 motion pass, not done)
- DONE 2026-12-16 (150ms crossfade): Tab switch slides pages 400ms; animate-expo guidance says tabs (100+/day) should not slide. Options: 'none', or a 150ms crossfade. Owner chose the slide on 2026-12-11, so ask before changing.
- DONE 2026-12-16 (Profile shelves only; reader-profile-card LayoutAnimation still open): Book moving lists in Profile shelves has no bridge (item just jumps between shelves); Reanimated itemLayoutAnimation / LinearTransition on the shelf rows could fix it. reader-profile-card still uses LayoutAnimation (easeInEaseOut preset = ease-in, and Android-flaky).
- PARTLY DONE 2026-12-16 (Profile status sheet rises, app-dialog curve fixed, rating prompt pops in; cover previews unchanged): Other modals (cover preview, Profile status modal, app-dialog) still use Modal animationType fade only; could reuse the SlideInDown sheet pattern for bottom-anchored ones.
- Skeleton pulses use core Animated (700ms loops); fine, but could move to Reanimated CSS animation.
- DONE 2026-12-16 (star pop + save rewards): Rating stars / "marked as finished" are the rare moments where a small delight beat (star scale pop, success haptic) is allowed.
- Pull to refresh on Home is the native RefreshControl; keep it.

### Rendered mascot clips follow-ups (2026-12-16 trial)
- Device feel-check of `SquarePeek` (books-grid empty search) not done yet; check sheet decode delay on first peek
  and sharpness on 3x phones (frames are 213 px wide shown at 128 dp, so slightly soft; re-render at 1.5x if needed).
- Done: all five friends modelled (tools/mascot). Peek/sleep sheets for circle/triangle/tall/blob rendered, not yet bundled.
- Alpha video was ruled out for now: VP9/WebM alpha is Android-only, HEVC alpha needs Apple's encoder, and both need
  a native player (dev build). Animated WebP via expo-image works in Expo Go but can't pick frame ranges.

### Mascot system follow-ups (2026-12-17)
- Not yet checked on a device: the new clip player end callbacks (scheduleOnRN), SheetCache evictions, overlay
  cheer position above the tab bar, idle detection via the root View capture responder.
- The square sheets are 2060-2150 px wide (over 2048); re-pack them to 8 columns for low-end Android.
- `blob-read` sheet has no source script (lost); rebuild it from the new models in tools/mascot/models.
- Overlay can't show over native sheets (book details) or RN Modals; moments wait for them to close.
- Not done yet: bundle peek/sleep for the other four friends and let personalities pick the book.cta friend;
  walk / celebrate / hide clips (Phase 5); speech bubbles; mascot-to-mascot scenes; remote clip download.
- Run `npx expo lint` on the Mac (can't run from the cloud).
