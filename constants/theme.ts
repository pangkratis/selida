/**
 * Bright Baby Theme - Book Recommendation App
 * Cheerful mobile app design using bright pastel baby colors with leaf green as the main theme.
 */

import { Platform, type TextStyle } from 'react-native';

// Primary Green Palette
// Ranges from #F2F9F3 (lightest) to #2F6E38 (darkest)
// Main accents: #6FB87A and #4CA55A

export const Colors = {
  light: {
    // Base - Fresh & Cheerful
    text: '#2D3A2D', // Dark green-gray
    // 6-digit on purpose: mixHex() only parses 6-digit hex (was '#fefbf8ff').
    background: '#FFFFFF', // White (owner, 2026-12-15; was #FEFBF8 soft warm white)
    surface: '#FFFFFF', // Pure white cards

    // Semantic tokens (style system, 2026-12-11 — see MOBILE-DESIGN.md)
    textMuted: '#627062', // Muted text, 5.1:1 on background
    primaryStrong: '#378544', // Fill for buttons with white text (4.6:1)
    onPrimary: '#FFFFFF', // Text on primaryStrong
    destructive: '#D64545', // 4.3:1 on background

    // Primary - Leaf Green
    tint: '#4CA55A',
    primary: '#4CA55A',
    primaryLight: '#6FB87A',
    primaryDark: '#2F6E38',
    primaryBackground: '#F2F9F3',

    // Supporting
    secondary: '#627062', // Muted text — alias of textMuted (was #6B7A6B, 4.4:1)
    border: '#E6EDE6', // Light green-gray border
    icon: '#6B7A6B',
    tabIconDefault: '#9BA89B',
    tabIconSelected: '#4CA55A',

    // Status Colors
    error: '#D64545', // alias of destructive (was #E85555, 3.5:1)
    success: '#4CA55A',
    warning: '#FADB5C',

    // Gradient Colors (fresh green gradient)
    gradientStart: '#F2F9F3', // Lightest green
    gradientMid: '#6FB87A', // Mid green
    gradientEnd: '#4CA55A', // Primary green

    // Accent
    accent: '#6FB87A',

    // Section-Specific Accent Colors
    sectionForYou: '#FADB5C', // Yellow
    sectionForYouBg: '#FEF9E0',
    sectionBecauseLiked: '#ED85A2', // Pink
    sectionBecauseLikedBg: '#FCE8ED',
    sectionTrending: '#5CB8E4', // Blue
    sectionTrendingBg: '#E0F2FA',
    sectionNewReleases: '#BA9DE3', // Purple
    sectionNewReleasesBg: '#F2ECFA',
    sectionPeach: '#F8AD70', // Peach
    sectionPeachBg: '#FEEFE4',

    // Profile Tab Colors
    tabReading: '#5CB8E4', // Blue
    tabReadingBg: '#E0F2FA',
    tabWishlist: '#ED85A2', // Pink
    tabWishlistBg: '#FCE8ED',
    tabFinished: '#4CA55A', // Green
    tabFinishedBg: '#F2F9F3',
  },
  dark: {
    // Base - Deep Forest Night
    text: '#F2F9F3', // Light green-white
    background: '#1F1C18', // Deep warm dark
    surface: '#2C2820', // Elevated warm dark surface

    // Semantic tokens (style system, 2026-12-11 — see MOBILE-DESIGN.md)
    textMuted: '#8B9A8B',
    primaryStrong: '#6FB87A',
    onPrimary: '#1F1C18',
    destructive: '#F07070',

    // Primary - Brighter Green for visibility
    tint: '#6FB87A',
    primary: '#6FB87A',
    primaryLight: '#8ECC98',
    primaryDark: '#4CA55A',
    primaryBackground: '#243324',

    // Supporting
    secondary: '#8B9A8B',
    border: '#3D4A3D',
    icon: '#8B9A8B',
    tabIconDefault: '#5A6A5A',
    tabIconSelected: '#6FB87A',

    // Status
    error: '#F07070',
    success: '#6FB87A',
    warning: '#FADB5C',

    // Gradient Colors
    gradientStart: '#243324',
    gradientMid: '#4CA55A',
    gradientEnd: '#6FB87A',

    // Accent
    accent: '#8ECC98',

    // Section-Specific Accent Colors (slightly muted for dark mode)
    sectionForYou: '#FADB5C',
    sectionForYouBg: '#3A3520',
    sectionBecauseLiked: '#ED85A2',
    sectionBecauseLikedBg: '#3A2530',
    sectionTrending: '#5CB8E4',
    sectionTrendingBg: '#1A3040',
    sectionNewReleases: '#BA9DE3',
    sectionNewReleasesBg: '#2A2540',
    sectionPeach: '#F8AD70',
    sectionPeachBg: '#3A2A1A',

    // Profile Tab Colors
    tabReading: '#5CB8E4',
    tabReadingBg: '#1A3040',
    tabWishlist: '#ED85A2',
    tabWishlistBg: '#3A2530',
    tabFinished: '#6FB87A',
    tabFinishedBg: '#243324',
  },
};

// Cycling accent palette used across cards throughout the app
// Previous palette (vibrant):
// export const AccentPalette = ['#C07ED6', '#6BA3D6', '#f8ad70', '#7EC87E', '#f07070'];
// export const AccentPalette = ['#C07ED6', '#7EC87E', '#6BA3D6', '#D6A56B', '#D67E8E'];
// Warm Mediterranean (muted):
// export const AccentPalette = ['#E8B44C', '#4A9A9A', '#C4804A', '#8AAD7B', '#C47272'];
// Warm + cheerful:
// export const AccentPalette = ['#E8B44C', '#4A9A9A', '#C07ED6', '#6BC48C', '#E87490'];
// Current palette (bold + cheerful):
export const AccentPalette = ['#F7C81F', '#2D8FD5', '#F25577', '#34C759', '#C07ED6'];

// Design Tokens — style system (see MOBILE-DESIGN.md). Existing names are
// never renamed; new steps were added from the values screens used most.
export const Spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  smd: 12,
  md: 16,
  mdl: 20,
  lg: 24,
  xl: 32,
  xxl: 40,
  /** Horizontal screen gutter (same as the Home shelves' left margin). */
  screen: 20,
};

/**
 * Shape lock: buttons, chips, search fields → `full`; cards → `md`; hero
 * cards/banners → `lg`; sheets/dialogs → `xl`; inputs/small tiles → `ms`;
 * covers/thumbnails → `sm`; progress bars/tiny badges → `xs`.
 */
export const BorderRadius = {
  xs: 4,
  sm: 8,
  ms: 12,
  md: 16,
  lg: 20,
  xl: 28,
  /** @deprecated use `full` for pills. Kept at 24 so existing screens don't change. */
  pill: 24,
  full: 9999,
};

/**
 * Type scale. Use through `<ThemedText type="title2">`. Each step owns its
 * size, line height and weight; `maxScale` bounds Dynamic Type / font scaling.
 */
export const Typography = {
  display: { fontSize: 34, lineHeight: 43, fontWeight: '700', maxScale: 1.2 },
  title1: { fontSize: 28, lineHeight: 35, fontWeight: '700', maxScale: 1.2 },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: '700', maxScale: 1.2 },
  title3: { fontSize: 18, lineHeight: 24, fontWeight: '700', maxScale: 1.3 },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400', maxScale: 1.5 },
  callout: { fontSize: 15, lineHeight: 21, fontWeight: '600', maxScale: 1.5 },
  subhead: { fontSize: 14, lineHeight: 20, fontWeight: '500', maxScale: 1.5 },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: '500', maxScale: 1.5 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '600', maxScale: 1.4 },
} as const satisfies Record<string, { fontSize: number; lineHeight: number; fontWeight: TextStyle['fontWeight']; maxScale: number }>;

export type TypeStep = keyof typeof Typography;

/** Small uppercase labels (section labels, eyebrows): one weight and tracking everywhere.
 *  Pair with type="caption" and caps() for the text. 0.6 ≈ 0.05em at 12pt. */
export const Overline = { fontWeight: '700', letterSpacing: 0.6 } as const satisfies TextStyle;

/**
 * Elevation as cross-platform `boxShadow` (RN 0.76+, iOS/Android/web).
 * Dark mode can't show soft shadows, so it adds a hairline border instead.
 */
export const Elevation = {
  light: {
    none: {},
    card: { boxShadow: '0px 2px 8px rgba(45, 58, 45, 0.08)' },
    /** Flat surface (owner, 2026-12-15): white cards on a white page, so NO border or shadow;
     *  group with spacing and small section titles. A border is reserved for controls (inputs, chips,
     *  search fields, tappable text tiles, long-press menu rows). Book covers keep `card`. */
    outline: {},
    floating: { boxShadow: '0px 8px 24px rgba(45, 58, 45, 0.14)' },
  },
  dark: {
    none: {},
    card: { borderWidth: 1, borderColor: '#3D4A3D' },
    outline: {},
    floating: { boxShadow: '0px 8px 24px rgba(0, 0, 0, 0.5)', borderWidth: 1, borderColor: '#3D4A3D' },
  },
} as const;

export type ElevationLevel = keyof typeof Elevation.light;

export const Fonts = Platform.select({
  ios: {
    /** Rounded system font for headings */
    heading: 'System',
    /** Regular system font for body */
    body: 'System',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    heading: 'OpenRunde-Regular',
    body: 'OpenRunde-Regular',
    rounded: 'OpenRunde-Regular',
    mono: 'monospace',
  },
  web: {
    heading: 'OpenRunde-Regular',
    body: 'OpenRunde-Regular',
    rounded: 'OpenRunde-Regular',
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  },
});

/**
 * Open Runde (a rounded Inter, SIL OFL — assets/fonts/open-runde-license.txt)
 * per weight for Android/web. Chosen because it is the closest free match to
 * iOS's SF Pro Rounded AND covers Greek; the previous font (Nunito) had no
 * Greek glyphs, so all Greek text fell back to Roboto.
 * Loaded in app/_layout.tsx. Open Runde has no 800 weight — it maps to Bold.
 */
const ROUNDED_WEIGHT_MAP: Record<string, string> = {
  '400': 'OpenRunde-Regular',
  '500': 'OpenRunde-Medium',
  '600': 'OpenRunde-Semibold',
  '700': 'OpenRunde-Bold',
  '800': 'OpenRunde-Bold',
  '900': 'OpenRunde-Bold',
  'normal': 'OpenRunde-Regular',
  'bold': 'OpenRunde-Bold',
};

/** Font files to load with expo-font's useFonts (app/_layout.tsx). */
export const ROUNDED_FONT_FILES = {
  'OpenRunde-Regular': require('../assets/fonts/open-runde-regular.otf'),
  'OpenRunde-Medium': require('../assets/fonts/open-runde-medium.otf'),
  'OpenRunde-Semibold': require('../assets/fonts/open-runde-semibold.otf'),
  'OpenRunde-Bold': require('../assets/fonts/open-runde-bold.otf'),
};

/**
 * Literata (SIL OFL, @expo-google-fonts/literata) — the serif used ONLY for
 * book titles, on every platform. Has full Greek incl. tonos/dialytika.
 * Don't spread it to headings: it's a deliberate contrast to the rounded UI.
 */
export const SERIF_FONT_FILES = {
  'Literata-SemiBold': require('@expo-google-fonts/literata/600SemiBold/Literata_600SemiBold.ttf'),
  'Literata-Bold': require('@expo-google-fonts/literata/700Bold/Literata_700Bold.ttf'),
};

/** Every bundled font; load this one map in app/_layout.tsx. */
export const FONT_FILES = { ...ROUNDED_FONT_FILES, ...SERIF_FONT_FILES };

/** Serif family for book titles. Weights below 700 use SemiBold. */
export function serifFont(weight: string = '600'): string {
  return weight === '700' || weight === '800' || weight === '900' || weight === 'bold'
    ? 'Literata-Bold'
    : 'Literata-SemiBold';
}

/**
 * Returns the correct rounded fontFamily for the given weight.
 * - iOS: always `'ui-rounded'` (SF Pro Rounded — the OS handles weight natively)
 * - Android / Web: the matching named Open Runde font file
 */
export function roundedFont(weight: string = '400'): string {
  if (Platform.OS === 'ios') return 'ui-rounded';
  return ROUNDED_WEIGHT_MAP[weight] ?? 'OpenRunde-Regular';
}

/**
 * The fontWeight to pair with roundedFont(). On Android each weight is its own
 * font file, so the weight must NOT be passed again — Android would fake-bold
 * the already-bold file and draw it wider than it measured (Greek headings
 * wrapped and lost words). ThemedText does this itself; use this for plain
 * <Text>/<TextInput> styles: `{ fontWeight: roundedWeight('700'), fontFamily: roundedFont('700') }`.
 */
export function roundedWeight<W extends TextStyle['fontWeight']>(weight: W): W | 'normal' {
  return Platform.OS === 'android' ? 'normal' : weight;
}

/* ── Color Utilities ─────────────────────────────────────────────── */

const hexToRgb = (hex: string): { r: number; g: number; b: number } | null => {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length !== 6) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
  return { r, g, b };
};

const rgbToHex = ({ r, g, b }: { r: number; g: number; b: number }): string => {
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};

/**
 * Linearly blends two hex colours.
 * @param baseHex   The starting colour (ratio = 0).
 * @param accentHex The target colour  (ratio = 1).
 * @param ratio     Mix weight in [0, 1].
 */
export function mixHex(baseHex: string, accentHex: string, ratio: number): string {
  const base = hexToRgb(baseHex);
  const accent = hexToRgb(accentHex);
  if (!base || !accent) return baseHex;
  const w = Math.max(0, Math.min(1, ratio));
  return rgbToHex({
    r: base.r + (accent.r - base.r) * w,
    g: base.g + (accent.g - base.g) * w,
    b: base.b + (accent.b - base.b) * w,
  });
}

/** WCAG contrast ratio between two 6-digit hex colours (1–21). */
export function contrastRatio(aHex: string, bHex: string): number {
  const lum = (hex: string) => {
    const rgb = hexToRgb(hex.slice(0, 7));
    if (!rgb) return 0;
    const ch = [rgb.r, rgb.g, rgb.b].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const [lo, hi] = [lum(aHex), lum(bHex)].sort((x, y) => x - y);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Text colour to put on an AccentPalette fill: white, unless white is too
 * faint on it (the yellow #F7C81F is 1.6:1), then the dark text colour.
 */
export function onAccent(accentHex: string): string {
  return contrastRatio('#FFFFFF', accentHex) >= 2.5 ? '#FFFFFF' : '#2D3A2D';
}

/**
 * Returns a fully-transparent version of `hex`, preserving its RGB channels.
 *
 * Use this instead of the literal string `'transparent'` as a LinearGradient
 * endpoint. `'transparent'` is `rgba(0,0,0,0)` — interpolating an opaque color
 * toward it also interpolates the RGB channels toward black, so a fade to
 * "transparent" visibly passes through a gray/muddy band partway through
 * instead of just fading out in the original hue.
 */
export function toTransparent(hex: string): string {
  const rgbOnly = hex.length >= 7 ? hex.slice(0, 7) : hex;
  return `${rgbOnly}00`;
}

/**
 * Bounds `preferred` to [min, max]. Use this — paired with `useWindowDimensions()`
 * at the call site — for the small class of elements whose size is deliberately
 * NOT full-width/flex-driven but should still track screen width within limits
 * (a floating pill, a centered hero image): e.g.
 * `clamp(190, screenWidth * 0.55, 236)`.
 *
 * Do NOT reach for this for spacing, font sizes, icon sizes, or border radii —
 * those are already device-density-independent as plain point values and stay
 * static across the phone-width range; scaling them by screen width would
 * introduce inconsistency that isn't currently a problem, not fix one. This
 * also isn't for content that should just fill available space — use Flexbox/
 * percentage width for that instead, no formula needed.
 */
export function clamp(min: number, preferred: number, max: number): number {
  return Math.min(Math.max(preferred, min), max);
}
