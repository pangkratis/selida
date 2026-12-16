import { ThemedText } from '@/components/themed-text';
import { BorderRadius, mixHex, Spacing, type ElevationLevel } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

type Props = {
  children: ReactNode;
  /** `tinted` mixes `accent` into the surface. */
  variant?: 'surface' | 'tinted';
  accent?: string;
  elevation?: ElevationLevel;
  /** Optional header strip with an icon and a title. */
  title?: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  /** Pad the body (default true). */
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Content container: radius `md`, flat (no border), optional icon + title header. */
export function Card({
  children,
  variant = 'surface',
  accent,
  elevation: level = 'outline',
  title,
  icon,
  padded = true,
  style,
}: Props) {
  const { scheme, colors, elevation } = useTheme();
  const backgroundColor =
    variant === 'tinted' && accent ? mixHex(colors.surface, accent, scheme === 'dark' ? 0.18 : 0.1) : colors.surface;

  return (
    <View style={[styles.card, { backgroundColor }, elevation[level], style]}>
      {title ? (
        <View style={styles.header}>
          {icon ? <Ionicons name={icon} size={17} color={accent ?? colors.primary} /> : null}
          <ThemedText type="callout" style={{ fontWeight: '700' }} accessibilityRole="header">
            {title}
          </ThemedText>
        </View>
      ) : null}
      <View style={padded ? styles.body : undefined}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: BorderRadius.md },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.smd,
  },
  body: { padding: Spacing.md },
});
