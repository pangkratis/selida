import { ThemedText } from '@/components/themed-text';
import { BorderRadius, mixHex, onAccent, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

type Props = {
  label: string;
  /** `filled`: solid colour, contrasting text. `soft`: colour mixed into the surface, normal text. */
  variant?: 'filled' | 'soft';
  /** Defaults to theme.primary. */
  color?: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  count?: number;
  /** Selected chips render filled whatever the variant. */
  selected?: boolean;
  /** When set, the chip is a button. */
  onPress?: () => void;
  /**
   * Keep short labels on one line. On Android a pill sized to its text could
   * break at a space and hide the second line ("Αμερικανική πεζογραφία").
   */
  noWrap?: boolean;
  style?: StyleProp<ViewStyle>;
};

const NO_WRAP_MAX = 40;

export function Chip({ label, variant = 'soft', color, icon, count, selected, onPress, noWrap = true, style }: Props) {
  const { scheme, colors } = useTheme();
  const base = color ?? colors.primary;
  const filled = variant === 'filled' || selected;
  const backgroundColor = filled ? base : mixHex(colors.surface, base, scheme === 'dark' ? 0.22 : 0.12);
  const textColor = filled ? onAccent(base) : colors.text;
  const text = noWrap && label.length <= NO_WRAP_MAX ? label.replace(/ /g, ' ') : label;

  const body = (
    <>
      {icon ? <Ionicons name={icon} size={14} color={filled ? textColor : base} /> : null}
      <ThemedText type="footnote" style={{ color: textColor, fontWeight: '600' }}>
        {text}
      </ThemedText>
      {count != null ? (
        <ThemedText type="caption" style={{ color: textColor, opacity: 0.75 }}>
          {count}
        </ThemedText>
      ) : null}
    </>
  );

  if (!onPress) return <View style={[styles.chip, { backgroundColor }, style]}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [styles.chip, { backgroundColor, opacity: pressed ? 0.8 : 1 }, style]}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    borderRadius: BorderRadius.full,
    paddingVertical: Spacing.xs + 1,
    paddingHorizontal: Spacing.smd,
  },
});
