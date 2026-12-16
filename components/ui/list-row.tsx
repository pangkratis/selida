import { ThemedText } from '@/components/themed-text';
import { BorderRadius, mixHex, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';

type Props = {
  title: string;
  detail?: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  /** Colours the icon and its tinted square. */
  iconColor?: string;
  /** Show `icon` as a bare glyph, without the tinted square. */
  bareIcon?: boolean;
  /** A clay icon (constants/icons3d) shown bare, with no square; wins over `icon`. */
  image?: ImageSourcePropType;
  /** Trailing element; defaults to a chevron when the row is pressable. Pass null for none. */
  trailing?: ReactNode;
  onPress?: () => void;
  destructive?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Settings / admin list row: icon square, title, detail, chevron or a custom trailing control. */
export function ListRow({ title, detail, icon, iconColor, bareIcon, image, trailing, onPress, destructive, style }: Props) {
  const { scheme, colors } = useTheme();
  const tint = destructive ? colors.destructive : iconColor ?? colors.primary;
  const content = (
    <>
      {image ? (
        <Image source={image} style={styles.image} contentFit="contain" accessible={false} />
      ) : icon && bareIcon ? (
        <Ionicons name={icon} size={22} color={tint} />
      ) : icon ? (
        <View style={[styles.iconBox, { backgroundColor: mixHex(colors.surface, tint, scheme === 'dark' ? 0.22 : 0.14) }]}>
          <Ionicons name={icon} size={18} color={tint} />
        </View>
      ) : null}
      <View style={styles.text}>
        <ThemedText type="callout" style={destructive ? { color: colors.destructive } : undefined} numberOfLines={1}>
          {title}
        </ThemedText>
        {detail ? (
          <ThemedText type="footnote" muted numberOfLines={2}>
            {detail}
          </ThemedText>
        ) : null}
      </View>
      {trailing !== undefined ? trailing : (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null)}
    </>
  );

  if (!onPress) return <View style={[styles.row, style]}>{content}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }, style]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.smd,
    minHeight: 52,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  iconBox: { width: 32, height: 32, borderRadius: BorderRadius.sm, alignItems: 'center', justifyContent: 'center' },
  image: { width: 24, height: 24 },
  text: { flex: 1, gap: Spacing.xxs },
});
