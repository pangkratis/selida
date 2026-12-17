import { PressableScale } from '@/components/ui/pressable-scale';
import { STAR_COLOR } from '@/components/star-rating';
import { ThemedText } from '@/components/themed-text';
import { BorderRadius, Colors, Elevation, Spacing } from '@/constants/theme';
import { Book } from '@/constants/types';
import { HomeScrollContext } from '@/hooks/home-scroll-context';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useShelfRatings } from '@/services/ratings';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Animated, FlatList, Modal, NativeScrollEvent, NativeSyntheticEvent, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

const CARD_WIDTH = 140;
const CARD_GAP = 16;
const COVER_RATIO = 200 / 140; // cover height / width
// Carousel mode (snapCenter, the Home shelves): one big book in the centre of the
// screen with the neighbours peeking in from both sides — the next book is never
// fully visible, so the centred one has the reader's attention.
const CAROUSEL_WIDTH_SHARE = 0.42;   // 0.5 felt too big (user, 2026-11-16)
const CAROUSEL_MIN_WIDTH = 160;
const CAROUSEL_MAX_WIDTH = 220;
const SIDE_SCALE = 0.88;
const SIDE_OPACITY = 0.55;
// A release after a drag shorter than this (dp) is left to native (settles back).
const SWIPE_MIN_DISTANCE = 10;
// Release velocity (dp/ms) below which native would snap to the nearest book
// (possibly back), so the release is steered to the next book instead.
const SWIPE_MIN_VELOCITY = 0.3;

type HorizontalBookShelfProps = {
  books: Book[];
  onPressBook: (book: Book) => void;
  keyPrefix?: string;
  contentPaddingHorizontal?: number;
  onEndReached?: () => void;
  loadingMore?: boolean;
  // Carousel: bigger books, every swipe (short or long) moves exactly one book
  // to the centre, the side books shrink and fade. Full-width shelves only.
  snapCenter?: boolean;
  /** Plain (non-carousel) shelves only: cover width in dp. Default 140. */
  cardWidth?: number;
};

export default function HorizontalBookShelf({
  books,
  onPressBook,
  keyPrefix = 'book',
  contentPaddingHorizontal = 20,
  onEndReached,
  loadingMore = false,
  snapCenter = false,
  cardWidth: plainCardWidth = CARD_WIDTH,
}: HorizontalBookShelfProps) {
  const colorScheme = useColorScheme() ?? 'light';
  const theme = Colors[colorScheme];
  const elevation = Elevation[colorScheme];
  const { t } = useTranslation();
  const { active, addScrollListener, claimHint } = useContext(HomeScrollContext);
  const containerRef = useRef<View>(null);
  const listRef = useRef<FlatList>(null);
  const hintFired = useRef(false);
  const { height: screenHeight, width } = useWindowDimensions();
  const [previewCover, setPreviewCover] = useState<string | null>(null);

  const cardWidth = snapCenter
    ? Math.round(Math.min(CAROUSEL_MAX_WIDTH, Math.max(CAROUSEL_MIN_WIDTH, width * CAROUSEL_WIDTH_SHARE)))
    : plainCardWidth;
  const coverHeight = Math.round(cardWidth * COVER_RATIO);
  const step = cardWidth + CARD_GAP;
  // The shelf opens as a plain row from the left margin with nothing highlighted
  // (no empty gap before the first book). The first swipe centres book 2, and
  // from then on every swipe centres the next book. Swiping back to the start
  // returns to the plain row.
  const rightPadding = snapCenter ? Math.max(contentPaddingHorizontal, (width - cardWidth) / 2) : contentPaddingHorizontal;
  // Scroll offset that centres book i (i >= 1). Kept >= 1 so the rest positions
  // stay strictly increasing even on screens too wide to centre book 2.
  const centreOffset = (i: number) =>
    Math.max(1, contentPaddingHorizontal + step * i + cardWidth / 2 - width / 2);
  const firstCentre = centreOffset(1);
  const restOffset = (k: number) => (k === 0 ? 0 : firstCentre + step * (k - 1));
  const snapOffsets = snapCenter ? books.map((_, k) => restOffset(k)) : undefined;
  const scrollX = useRef(new Animated.Value(0)).current;
  // Readers' averages (only books with enough ratings have one).
  const ratings = useShelfRatings(books.map((b) => b.id));

  // One swipe = one book. The platform's own snapping does the normal case
  // smoothly: disableIntervalMomentum makes a flick stop at the next rest point
  // after the release position, however fast. Two cases it gets wrong are
  // corrected here on release: a drag longer than one book (native would go on
  // to the rest point after that one) and a slow short drag (native snaps to the
  // nearest rest point, i.e. back). Everything else is left to native, because
  // the fully hand-made snap (scrollToOffset on every release) felt harsh.
  const dragStart = useRef(0);
  const nearestRest = (x: number) => {
    if (x < firstCentre / 2) return 0;
    return Math.max(1, Math.min(books.length - 1, Math.round((x - firstCentre) / step) + 1));
  };
  const handleDragStart = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    dragStart.current = nearestRest(e.nativeEvent.contentOffset.x);
  };
  const handleDragEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const start = Math.min(dragStart.current, books.length - 1);
    const dragged = x - restOffset(start);
    if (Math.abs(dragged) < SWIPE_MIN_DISTANCE) return; // a tap or a wobble: native settles back
    const dir = Math.sign(dragged);
    const target = Math.max(0, Math.min(books.length - 1, start + dir));
    const targetX = restOffset(target);
    // Android reports the finger's velocity, iOS the content's: flip on Android
    // so positive always means "scrolling forward".
    const v = (Platform.OS === 'android' ? -1 : 1) * (e.nativeEvent.velocity?.x ?? 0);
    const overshot = dir > 0 ? x > targetX : x < targetX;
    const tooSlow = v * dir < SWIPE_MIN_VELOCITY;
    if (overshot || tooSlow) listRef.current?.scrollToOffset({ offset: targetX, animated: true });
  };

  useEffect(() => {
    if (books.length === 0 || !active) return;

    let unsubscribe: () => void;

    const checkPosition = () => {
      if (hintFired.current) { unsubscribe?.(); return; }
      containerRef.current?.measureInWindow((_x, y) => {
        if (y > screenHeight * 0.45 && y < screenHeight) {
          hintFired.current = true;
          unsubscribe?.();
          if (!claimHint()) return;
          setTimeout(() => listRef.current?.scrollToOffset({ offset: 52, animated: true }), 80);
          setTimeout(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }), 780);
        }
      });
    };

    unsubscribe = addScrollListener(checkPosition);
    const timer = setTimeout(checkPosition, 200);

    return () => { unsubscribe(); clearTimeout(timer); };
  }, [books.length, active, addScrollListener, screenHeight]);

  return (
    <View ref={containerRef}>
      <Animated.FlatList
        ref={listRef}
        onScroll={snapCenter ? Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true }) : undefined}
        scrollEventThrottle={16}
        data={books}
        horizontal
        showsHorizontalScrollIndicator={false}
        // Carousel steps one book at a time; plain shelves scroll freely with normal momentum.
        decelerationRate={snapCenter ? 'fast' : 'normal'}
        snapToOffsets={snapOffsets}
        disableIntervalMomentum={snapCenter}
        onScrollBeginDrag={snapCenter ? handleDragStart : undefined}
        onScrollEndDrag={snapCenter ? handleDragEnd : undefined}
        onEndReached={onEndReached}
        onEndReachedThreshold={2}
        initialNumToRender={5}
        maxToRenderPerBatch={6}
        windowSize={7}
        keyExtractor={(item) => `${keyPrefix}-${item.id}`}
        extraData={ratings}
        contentContainerStyle={{ paddingLeft: contentPaddingHorizontal, paddingRight: rightPadding }}
        renderItem={({ item, index }) => {
          // In carousel mode every book is full size at the start (rest 0); after
          // that only the centred book is, the others shrink and fade.
          let focus = null;
          if (snapCenter) {
            const points: [number, number][] = [[0, 1]];
            const add = (k: number) => {
              if (k >= 1) points.push([restOffset(k), k === index ? 1 : 0]);
            };
            add(1);
            if (index - 1 > 1) add(index - 1);
            if (index > 1) add(index);
            if (index + 1 > 1) add(index + 1);
            const inputRange = points.map((p) => p[0]);
            const amount = (on: number, off: number) => points.map((p) => (p[1] ? on : off));
            focus = {
              opacity: scrollX.interpolate({ inputRange, outputRange: amount(1, SIDE_OPACITY), extrapolate: 'clamp' }),
              transform: [{ scale: scrollX.interpolate({ inputRange, outputRange: amount(1, SIDE_SCALE), extrapolate: 'clamp' }) }],
            };
          }
          return (
            <Animated.View style={[{ width: cardWidth }, focus]}>
              <PressableScale
                onPress={() => onPressBook(item)}
                onLongPress={() => { if (item.coverUrl) setPreviewCover(item.coverUrl); }}
                delayLongPress={350}
                accessibilityRole="button"
                accessibilityLabel={[item.title, item.authors?.[0]].filter(Boolean).join(', ')}
              >
                <View style={[styles.coverFrame, elevation.card]}>
                  <Image
                    source={{ uri: item.coverUrl || undefined }}
                    style={[styles.bookCover, { width: cardWidth, height: coverHeight, backgroundColor: theme.border }]}
                    contentFit="cover"
                    transition={200}
                  />
                </View>
                <ThemedText
                  type={snapCenter ? 'subhead' : 'footnote'}
                  font="serif"
                  style={[styles.bookTitle, snapCenter && styles.centred]}
                  numberOfLines={1}
                >
                  {item.title || t('unknownTitle')}
                </ThemedText>
                {/* Author, then the average if there is one: the author is cut short
                    (…) so the rating always fits. Carousel: the pair is centred. */}
                <View style={[styles.authorRow, snapCenter ? styles.authorRowCentred : styles.authorRowSpread]}>
                  <ThemedText type={snapCenter ? 'footnote' : 'caption'} muted style={[styles.bookAuthor, snapCenter && styles.centred, styles.authorText]} numberOfLines={1}>
                    {item.authors?.[0] || t('unknownAuthor')}
                  </ThemedText>
                  {ratings.has(item.id) && (
                    <View style={styles.rating}>
                      <Ionicons name="star" size={snapCenter ? 14 : 13} color={STAR_COLOR} />
                      <ThemedText type={snapCenter ? 'footnote' : 'caption'} muted style={styles.ratingText}>
                        {ratings.get(item.id)!.average.toFixed(1)}
                      </ThemedText>
                    </View>
                  )}
                </View>
              </PressableScale>
            </Animated.View>
          );
        }}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListFooterComponent={loadingMore ? (
          <View style={[styles.footer, { height: coverHeight }]}>
            <ActivityIndicator size="small" color={theme.secondary} />
          </View>
        ) : null}
      />

      <Modal visible={!!previewCover} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setPreviewCover(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPreviewCover(null)} accessibilityRole="button" accessibilityLabel={t('a11yClose')}>
          <View style={{ width: width * 0.85, aspectRatio: 0.67, borderRadius: BorderRadius.md, overflow: 'hidden' }}>
            <Image
              source={{ uri: previewCover || undefined }}
              style={{ width: '100%', height: '100%' }}
              contentFit="cover"
              transition={200}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  coverFrame: {
    borderRadius: BorderRadius.sm,
    marginBottom: Spacing.smd,
  },
  bookCover: {
    borderRadius: BorderRadius.sm,
  },
  bookTitle: {
    marginBottom: Spacing.xxs,
  },
  bookAuthor: {
    fontWeight: '400',
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  authorRowCentred: {
    justifyContent: 'center',
  },
  authorRowSpread: {
    justifyContent: 'space-between',
  },
  authorText: {
    flexShrink: 1,
  },
  rating: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xxs,
    flexShrink: 0,
  },
  ratingText: {
    fontWeight: '600',
  },
  centred: {
    textAlign: 'center',
  },
  separator: {
    width: CARD_GAP,
  },
  footer: {
    width: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
