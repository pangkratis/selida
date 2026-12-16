import { ThemedText } from '@/components/themed-text';
import { BorderRadius, mixHex, onAccent, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';

type Props = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: 'md' | 'lg';
  /** Leading Ionicons glyph. */
  icon?: ComponentProps<typeof Ionicons>['name'];
  /** Fill for `primary` (e.g. a screen's accent). Text colour follows it. Default: theme.primaryStrong. */
  color?: string;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

const HEIGHT = { md: 44, lg: 52 } as const;

/**
 * The one button. Pill-shaped (shape lock: every control is `full`), 44 or 52
 * tall, pressed feedback, light haptic on primary, disabled/loading block presses.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'lg',
  icon,
  color,
  loading = false,
  disabled = false,
  fullWidth = false,
  accessibilityHint,
  style,
}: Props) {
  const { colors } = useTheme();
  const inactive = disabled || loading;

  const fill =
    variant === 'primary' ? color ?? colors.primaryStrong
    : variant === 'destructive' ? colors.destructive
    : variant === 'secondary' ? mixHex(colors.surface, colors.textMuted, 0.12)
    : 'transparent';
  const textColor =
    variant === 'primary' ? (color ? onAccent(color) : colors.onPrimary)
    : variant === 'destructive' ? '#FFFFFF'
    : variant === 'ghost' ? (color ?? colors.primaryStrong)
    : colors.text;

  return (
    <Pressable
      onPress={() => {
        if (variant === 'primary' && Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        {
          height: HEIGHT[size],
          paddingHorizontal: size === 'lg' ? Spacing.lg : Spacing.mdl,
          backgroundColor: fill,
          opacity: inactive ? 0.5 : pressed ? 0.85 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        fullWidth && styles.fullWidth,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <View style={styles.content}>
          {icon ? <Ionicons name={icon} size={size === 'lg' ? 18 : 16} color={textColor} /> : null}
          <ThemedText type="callout" style={{ color: textColor, fontWeight: '700' }} numberOfLines={1}>
            {label}
          </ThemedText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  fullWidth: { alignSelf: 'stretch' },
  content: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
});
