import { PressableScale } from '@/components/ui/pressable-scale';
import { ThemedText } from '@/components/themed-text';
import { BorderRadius, Colors, Elevation, Spacing } from '@/constants/theme';
import { Book } from '@/constants/types';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { Image } from 'expo-image';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, View, useWindowDimensions } from 'react-native';

type CompactBookGridProps = {
  books: Book[];
  onPressBook: (book: Book) => void;
  columns?: number;
  contentPaddingHorizontal?: number;
  contentPaddingBottom?: number;
  onEndReached?: () => void;
  onEndReachedThreshold?: number;
  ListFooterComponent?: React.ReactElement | null;
};

export default function CompactBookGrid({
  books,
  onPressBook,
  columns = 3,
  contentPaddingHorizontal = 20,
  contentPaddingBottom = 40,
  onEndReached,
  onEndReachedThreshold = 0.3,
  ListFooterComponent,
}: CompactBookGridProps) {
  const { t } = useTranslation();
  const colorScheme = useColorScheme() ?? 'light';
  const theme = Colors[colorScheme];
  const elevation = Elevation[colorScheme];
  const { width } = useWindowDimensions();

  const gap = 12;
  const cardWidth = useMemo(() => {
    return (width - contentPaddingHorizontal * 2 - gap * (columns - 1)) / columns;
  }, [width, contentPaddingHorizontal, gap, columns]);

  return (
    <FlatList
      data={books}
      numColumns={columns}
      key={columns}
      keyExtractor={(item, index) => `${item.id}-${index}`}
      contentContainerStyle={{
        paddingHorizontal: contentPaddingHorizontal,
        paddingTop: 4,
        paddingBottom: contentPaddingBottom,
      }}
      columnWrapperStyle={styles.gridRow}
      showsVerticalScrollIndicator={false}
      onEndReached={onEndReached}
      onEndReachedThreshold={onEndReachedThreshold}
      ListFooterComponent={ListFooterComponent}
      renderItem={({ item }) => {
        return (
          <PressableScale
            style={[styles.gridCard, { width: cardWidth }]}
            onPress={() => onPressBook(item)}
            accessibilityRole="button"
            accessibilityLabel={[item.title, item.authors?.[0]].filter(Boolean).join(', ')}
          >
            <View style={[styles.coverFrame, elevation.card]}>
              <Image
                source={{ uri: item.coverUrl || undefined }}
                style={[styles.gridCover, { backgroundColor: theme.border }]}
                contentFit="cover"
                transition={300}
              />
            </View>
            <ThemedText type="footnote" font="serif" numberOfLines={2}>
              {item.title || t('unknownTitle')}
            </ThemedText>
            <ThemedText type="caption" muted style={styles.gridAuthor} numberOfLines={1}>
              {item.authors?.[0] || t('unknownAuthor')}
            </ThemedText>
          </PressableScale>
        );
      }}
      ItemSeparatorComponent={() => null}
    />
  );
}

const styles = StyleSheet.create({
  gridRow: {
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  gridCard: {
    padding: 0,
  },
  coverFrame: {
    borderRadius: BorderRadius.sm,
    marginBottom: Spacing.sm,
  },
  gridCover: {
    width: '100%',
    aspectRatio: 0.7,
    borderRadius: BorderRadius.sm,
  },
  gridAuthor: {
    marginTop: Spacing.xxs,
    fontWeight: '500',
  },
});
