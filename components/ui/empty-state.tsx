import { ThemedText } from '@/components/themed-text';
import { BorderRadius, mixHex, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Button } from './button';

type Props = {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  body?: string;
  color?: string;
  action?: { label: string; onPress: () => void };
  style?: StyleProp<ViewStyle>;
};

/** Centered empty list placeholder: tinted icon disc, title, one line of body, optional action. */
export function EmptyState({ icon, title, body, color, action, style }: Props) {
  const { scheme, colors } = useTheme();
  const tint = color ?? colors.primary;
  return (
    <View style={[styles.wrap, style]}>
      <View style={[styles.disc, { backgroundColor: mixHex(colors.surface, tint, scheme === 'dark' ? 0.22 : 0.14) }]}>
        <Ionicons name={icon} size={28} color={tint} />
      </View>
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

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xl, paddingHorizontal: Spacing.lg },
  disc: { width: 64, height: 64, borderRadius: BorderRadius.full, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.xs },
  center: { textAlign: 'center' },
  action: { marginTop: Spacing.sm },
});
