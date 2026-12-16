import { roundedFont, serifFont, Typography, type TypeStep } from '@/constants/theme';
import { useThemeColor } from '@/hooks/use-theme-color';
import { Platform, StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

/** Legacy presets from the Expo template, kept so old call sites don't change. */
type LegacyType = 'default' | 'title' | 'defaultSemiBold' | 'subtitle' | 'link';

export type ThemedTextProps = TextProps & {
  lightColor?: string;
  darkColor?: string;
  /** A step of the type scale (constants/theme.ts → Typography), or a legacy preset. */
  type?: TypeStep | LegacyType;
  /** 'serif' is for book titles only (Literata). Everything else stays rounded. */
  font?: 'rounded' | 'serif';
  /** Shorthand for the theme's muted text colour. */
  muted?: boolean;
};

const LEGACY_WEIGHT: Partial<Record<LegacyType, string>> = {
  defaultSemiBold: '600',
  title: 'bold',
  subtitle: 'bold',
};

export function ThemedText({
  style,
  lightColor,
  darkColor,
  type = 'default',
  font = 'rounded',
  muted = false,
  maxFontSizeMultiplier,
  ...rest
}: ThemedTextProps) {
  const textColor = useThemeColor({ light: lightColor, dark: darkColor }, 'text');
  const mutedColor = useThemeColor({ light: lightColor, dark: darkColor }, 'textMuted');
  const color = muted ? mutedColor : textColor;

  const step = type in Typography ? Typography[type as TypeStep] : undefined;

  // Derive fontFamily from the effective fontWeight so the rounded font is
  // used at every weight on Android/web (iOS uses ui-rounded natively).
  // Merge the preset's weight first so the family is right even when the
  // caller passes no explicit fontWeight.
  // Muted small text (authors, captions, hints) reads calmer at regular weight;
  // the coloured, un-muted small steps keep their preset weight. A caller's
  // explicit fontWeight still wins (Overline labels, links).
  const MUTED_REGULAR = type === 'subhead' || type === 'footnote' || type === 'caption';
  const presetWeight = muted && MUTED_REGULAR ? '400' : step?.fontWeight ?? LEGACY_WEIGHT[type as LegacyType];
  const flatStyle = StyleSheet.flatten(style);
  const fontWeight = String(flatStyle?.fontWeight ?? presetWeight ?? '400');
  const fontFamily = font === 'serif' ? serifFont(fontWeight) : roundedFont(fontWeight);

  // The 'default' preset's lineHeight (24) is too short for big text, which
  // then gets its descenders cut off (the "y" in "My Library"). When a caller
  // makes the text bigger without giving a lineHeight, size the line to fit.
  const fontSize = typeof flatStyle?.fontSize === 'number' ? flatStyle.fontSize : undefined;
  const autoLineHeight =
    fontSize !== undefined && flatStyle?.lineHeight === undefined && fontSize * 1.25 > 24
      ? { lineHeight: Math.ceil(fontSize * 1.25) }
      : undefined;

  return (
    <Text
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? step?.maxScale ?? 1.5}
      style={[
        { color, fontFamily },
        step ? { fontSize: step.fontSize, lineHeight: step.lineHeight, fontWeight: presetWeight as TextStyle['fontWeight'] } : undefined,
        type === 'default' ? styles.default : undefined,
        type === 'title' ? styles.title : undefined,
        type === 'defaultSemiBold' ? styles.defaultSemiBold : undefined,
        type === 'subtitle' ? styles.subtitle : undefined,
        type === 'link' ? styles.link : undefined,
        style,
        autoLineHeight,
        // Android: each weight is its own font file (OpenRunde-Bold…), so the
        // weight is already in the font. Passing fontWeight as well makes
        // Android fake-bold it again, drawing text wider than it measured —
        // Greek headings wrapped and lost their last word. Keep the family,
        // drop the weight. Same for the serif's per-weight files.
        Platform.OS === 'android' ? { fontFamily, fontWeight: 'normal' as const } : undefined,
        // iOS/web: a named serif file already carries its weight too.
        font === 'serif' && Platform.OS !== 'android' ? { fontWeight: 'normal' as const } : undefined,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  default: {
    fontSize: 16,
    lineHeight: 24,
  },
  defaultSemiBold: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600',
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    lineHeight: 38,
  },
  subtitle: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  link: {
    lineHeight: 30,
    fontSize: 16,
    color: '#378544',
  },
});
