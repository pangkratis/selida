import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { IconButton } from './icon-button';

type Props = {
  title: string;
  subtitle?: string;
  /** Defaults to router.back(). */
  onBack?: () => void;
  trailing?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Pushed-screen header: back button, centred title + optional subtitle, optional trailing control. */
export function NavHeader({ title, subtitle, onBack, trailing, style }: Props) {
  const router = useRouter();
  const { t } = useTranslation();
  return (
    <View style={[styles.row, style]}>
      <IconButton icon="arrow-back" size={40} accessibilityLabel={t('a11yBack')} onPress={onBack ?? (() => router.back())} />
      <View style={styles.center}>
        <ThemedText type="title3" accessibilityRole="header" numberOfLines={1} style={styles.text}>
          {title}
        </ThemedText>
        {subtitle ? (
          <ThemedText type="caption" muted style={styles.text} numberOfLines={1}>
            {subtitle}
          </ThemedText>
        ) : null}
      </View>
      <View style={styles.side}>{trailing}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.smd,
    paddingHorizontal: Spacing.screen,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
  },
  center: { flex: 1, alignItems: 'center' },
  text: { textAlign: 'center' },
  side: { width: 40, alignItems: 'flex-end' },
});
