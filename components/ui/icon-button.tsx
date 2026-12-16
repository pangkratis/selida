import { BorderRadius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

type Props = {
  icon: ComponentProps<typeof Ionicons>['name'];
  /** Required: icon-only controls need a spoken name. */
  accessibilityLabel: string;
  onPress: () => void;
  /** `tinted` sits on a surface-coloured circle with the card elevation; `plain` is just the glyph. */
  variant?: 'plain' | 'tinted';
  /** Visual diameter; the touch target is always at least 44. */
  size?: number;
  color?: string;
  backgroundColor?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  variant = 'tinted',
  size = 36,
  color,
  backgroundColor,
  disabled = false,
  style,
}: Props) {
  const { colors, elevation } = useTheme();
  const slop = Math.max(0, (44 - size) / 2);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={slop}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.base,
        { width: size, height: size, opacity: disabled ? 0.5 : pressed ? 0.7 : 1 },
        variant === 'tinted' && [{ backgroundColor: backgroundColor ?? colors.surface }, elevation.card],
        style,
      ]}
    >
      <Ionicons name={icon} size={Math.round(size * 0.55)} color={color ?? colors.icon} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: BorderRadius.full, alignItems: 'center', justifyContent: 'center' },
});
