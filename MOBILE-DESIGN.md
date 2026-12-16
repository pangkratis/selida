# Selida — Mobile Design

Read this before any UI change. Approved 2026-12-11 (proposal: "Selida style system proposal" Claude Doc).
Skills that read this file: `mobile-taste`, `mobile-design-system`, `mobile-design-review`, `expo-design-system`
(vendored in `.claude/skills/`).

## App Read
- Book discovery + reading tracker for Greek readers first (el/en). iOS, Android and web from one codebase.
- Plain `StyleSheet`; single token entry point `constants/theme.ts`; `useTheme()` (hooks/use-theme.ts) for
  scheme + colors + elevation.
- Tone: bright, friendly, rounded; books are the hero, chrome stays quiet.

## Design System

### Colors (`Colors.light` / `Colors.dark`)
| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| background | #FFFFFF | #1F1C18 | Screen background, white since 2026-12-15 (was #FEFBF8); 6-digit so `mixHex` works |
| surface | #FFFFFF | #2C2820 | Cards, sheets, inputs |
| text | #2D3A2D | #F2F9F3 | Primary text |
| textMuted | #627062 | #8B9A8B | Secondary text (`secondary` is a legacy alias) |
| border | #E6EDE6 | #3D4A3D | Hairlines |
| primary | #4CA55A | #6FB87A | Icons, selection, large fills |
| primaryStrong | #378544 | #6FB87A | Fill behind white text (4.6:1) |
| onPrimary | #FFFFFF | #1F1C18 | Text on primaryStrong |
| destructive | #D64545 | #F07070 | Delete/remove (`error` is a legacy alias) |

`AccentPalette` (5 colors) is the brand. **One accent per screen** (RISK 1): a screen or flow picks one
palette color and uses it for its accents; no cycling the palette across cards on one screen. Book details
uses the book's hashed accent. Text on an accent fill: `onAccent(color)` (dark on the yellow).

### Type — `<ThemedText type=…>` (Typography in theme.ts)
display 34/41 800 · title1 28/34 800 · title2 22/28 700 · title3 18/24 700 · body 16/24 400 ·
callout 15/21 600 · subhead 14/20 500 · footnote 13/18 500 · caption 12/16 600.
`muted` prop = textMuted. `maxScale` bounds font scaling (1.2 titles, 1.5 body). No raw `fontSize` in new code;
override weight only when needed. Decorative glyphs (watermarks) are the only one-off sizes.

**Serif for book titles only** (RISK 3): `<ThemedText font="serif">` → Literata (SemiBold/Bold, Greek
covered), bundled via `@expo-google-fonts/literata`, loaded with `FONT_FILES` in app/_layout.tsx. Never for
UI headings.

### Spacing (`Spacing`)
xxs 2 · xs 4 · sm 8 · smd 12 · md 16 · mdl 20 · lg 24 · xl 32 · xxl 40 · screen 20 (horizontal gutter).

### Radius (`BorderRadius`) + shape lock
xs 4 (progress, tiny badges) · sm 8 (covers, thumbnails, icon squares) · ms 12 (inputs, small tiles) ·
md 16 (cards) · lg 20 (hero cards, banners) · xl 28 (sheets, dialogs, hero bottoms) · full (every button,
chip, search field — RISK 2). `pill` (24) is deprecated.

### Elevation (`Elevation[scheme]`, boxShadow)
none · card · floating. Dark mode uses a 1px border instead of a soft shadow (covers only; flat containers have none). No `shadow*`/`elevation:` props
in new code.

## Components (`components/ui/`)
Button (primary/secondary/ghost/destructive, md 44 / lg 52, icon, color, loading) · IconButton (44 target,
label required) · Card (title/icon header, tinted, elevation) · Chip (filled/soft, selected, count, noWrap)
· SectionHeader (title2 + subtitle + action) · ListRow (icon square, title, detail, chevron/trailing) ·
EmptyState · NavHeader (back IconButton, centred title3 + caption subtitle; pushed list screens). Every tappable gets `accessibilityRole` + label.

## RISK register
1. One accent per screen — kept (approved). Exception (owner, 2026-12-11): small colour details may cycle
   `AccentPalette` — e.g. Explore's genre tiles are plain surface tiles whose ICON alone is a palette colour
   (Instacart-style). Subtle, never tinted panels; chrome (buttons, focus) keeps one accent.
2. All controls are full pills — kept (approved).
3. Serif (Literata) for book titles only — kept (approved).

## Migration status
- Done: tokens, ThemedText scale, components, **Book details** (reference screen), **Profile** (accent blue),
  **Home** (shelf headers → SectionHeader + "See all" text; the 3-dot see-all was removed), **Explore**
  (accent purple; watermarks now all purple; search field is a full pill), shared `HorizontalBookShelf`
  (serif titles, card elevation, a11y labels).
- Done (phase 2, 2026-12-11): **ReaderProfileCard** (Card + soft Chip moods; mix bar keeps distinct palette
  colours because it is a chart), **book-list / books-grid** (NavHeader, EmptyState, strings moved to i18n) +
  `CompactBookGrid`, **Settings** (accent AccentPalette[4]; segmented control is a full pill), **login /
  signup** (accent AccentPalette[1]; Buttons, IconButton back, reset modal = xl radius + floating elevation)
  + `FloatingField` (radius `ms`, focus ring via boxShadow, eye toggle is an IconButton with a label),
  **Onboarding** (one accent AccentPalette[1] for all 4 steps instead of a colour per step; topic chips are
  Chip with selected state; bottom CTA is Button with loading; search field is a full pill).
- Next (not yet asked for): admin (catalog-ingestion, book-tags-admin, book-triage, book-triage-list); small
  components (feedback-button, rating-prompt, app-dialog, country-picker, error-boundary, legal-notice,
  auth-background-circles); then remove unused color keys.
- Audit after Explore (2026-12-11): raw fontSize 233 → 189, legacy shadow lines 130 → 86 app-wide.
- After phase 2 (`grep -rn "fontSize:"` / `grep -rnE "shadow(Color|Opacity|Radius|Offset)|elevation:"` over
  app/ + components/ .tsx): 106 fontSize lines, 41 shadow lines.
- Re-run the audit greps (`.claude/skills/expo-design-system/references/audit.md`) after each screen.

## Surfaces (owner, 2026-12-11)
**Flat, no borders (owner, 2026-12-15, supersedes the Notion-style outline):** light mode is pure white and
cards are white, so containers (`Card`, settings groups, Home featured cards, profile counts, Card headers)
have NO border or shadow. `Elevation.outline` is now `{}` in both schemes. Group with spacing and small
section titles; separators between rows stay as hairlines. A light border is kept ONLY on controls: inputs,
search fields, chips, tappable text-only tiles (Explore genre tiles), the reader type card, long-press menu
rows, floating tab bar/dialogs. Book covers keep the small `card` shadow; `floating` for sheets/overlays.
