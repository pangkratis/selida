import { Mascot } from '@/components/mascot';
import { ThemedText } from '@/components/themed-text';
import type { MascotPick } from '@/constants/mascots';
import { BorderRadius, mixHex, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Button } from './button';

type Props = {
  icon?: ComponentProps<typeof Ionicons>['name'];
  /** One of the clay friends instead of the icon disc (preferred for list and search empties). */
  mascot?: MascotPick;
  title: string;
  body?: string;
  color?: string;
  action?: { label: string; onPress: () => void };
  style?: StyleProp<ViewStyle>;
};

/** Centered empty list placeholder: a clay friend (or tinted icon disc), title, one line of body, optional action. */
export function EmptyState({ icon, mascot, title, body, color, action, style }: Props) {
  const { scheme, colors } = useTheme();
  const tint = color ?? colors.primary;
  return (
    <View style={[styles.wrap, style]}>
      {mascot ? (
        <Mascot {...mascot} size={MASCOT_SIZE} style={styles.mascot} />
      ) : icon ? (
        <View style={[styles.disc, { backgroundColor: mixHex(colors.surface, tint, scheme === 'dark' ? 0.22 : 0.14) }]}>
          <Ionicons name={icon} size={28} color={tint} />
        </View>
      ) : null}
      <ThemedText type="title3" style={styles.center}>
        {title}
      </ThemedText>
      {body ? (
        <ThemedText type="subhead" muted style={styles.center}>
          {body}
        </ThemedText>
      ) : null}
      {action ? <Button label={action.label} onPress={action.onPress} size="md" color={color} style={styles.action} /> : null}
    </View>
  );
}

const MASCOT_SIZE = 96;

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xl, paddingHorizontal: Spacing.lg },
  disc: { width: 64, height: 64, borderRadius: BorderRadius.full, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.xs },
  mascot: { marginBottom: Spacing.xs },
  center: { textAlign: 'center' },
  action: { marginTop: Spacing.sm },
});
