import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';

type Props = {
  title: string;
  subtitle?: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  iconColor?: string;
  /** A small 3D emoji (constants/icons3d) before the title; wins over `icon`. */
  image?: ImageSourcePropType;
  /** e.g. "See all": shown as a muted chevron, used as its accessibility label. */
  actionLabel?: string;
  onAction?: () => void;
  /** `title3` (default) for shelves; `title2` for a screen's main sections. */
  size?: 'title2' | 'title3';
  /** Something small shown before the action (e.g. a friend in test mode). */
  accessory?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Title row above a shelf or list: `title3`/`title2`, optional subtitle and a trailing chevron
 *  button (the "See all" action). */
export function SectionHeader({ title, subtitle, icon, iconColor, image, actionLabel, onAction, size = 'title3', accessory, style }: Props) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, style]}>
      <View style={styles.text}>
        <View style={styles.titleRow}>
          {image ? <Image source={image} style={styles.image} contentFit="contain" accessible={false} /> : icon ? <Ionicons name={icon} size={20} color={iconColor ?? colors.primary} /> : null}
          <ThemedText type={size} accessibilityRole="header" numberOfLines={1} style={styles.flex}>
            {title}
          </ThemedText>
        </View>
        {subtitle ? (
          <ThemedText type="subhead" muted numberOfLines={1}>
            {subtitle}
          </ThemedText>
        ) : null}
      </View>
      {accessory}
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={12} accessibilityRole="button" accessibilityLabel={actionLabel}>
          {({ pressed }) => <Ionicons name="chevron-forward" size={20} color={colors.textMuted} style={{ opacity: pressed ? 0.5 : 1 }} />}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.smd },
  text: { flex: 1, gap: Spacing.xxs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  flex: { flexShrink: 1 },
  image: { width: 24, height: 24 },
});
