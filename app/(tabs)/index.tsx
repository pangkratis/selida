import HorizontalBookShelf from '@/components/horizontal-book-shelf';
import { STAR_COLOR } from '@/components/star-rating';
import { ThemedText } from '@/components/themed-text';
import { TAB_BAR_CONTENT_CLEARANCE } from '@/constants/tab-bar';
import { SectionHeader } from '@/components/ui/section-header';
import { PressableScale } from '@/components/ui/pressable-scale';
import { getBookType } from '@/constants/book-types';
import { Icons3D } from '@/constants/icons3d';
import { MascotDebug } from '@/components/mascot/mascot-debug';
import { StaleReadingNudge } from '@/components/stale-reading-nudge';
import { MascotSlot } from '@/components/mascot/mascot-slot';
import { BorderRadius, Colors, Elevation, Spacing, toTransparent } from '@/constants/theme';
import { Book } from '@/constants/types';
import { HomeScrollContext, HomeScrollContextValue, HomeScrollListener } from '@/hooks/home-scroll-context';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { clearPagedShelfCache, usePagedShelf } from '@/hooks/use-paged-shelf';
import { logError, reportError } from '@/services/errorLog';
import { supabase } from '@/services/supabaseConfig';
import { clearShelfRatingCache, useShelfRatings } from '@/services/ratings';
import { getRecommendationPage, invalidateRecommendationsCache } from '@/services/recommendations';
import { fetchShelfPage } from '@/services/shelves';
import { logUserActivity } from '@/services/userActivity';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Animated, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Reanimated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Duration, EASE_OUT } from '@/constants/motion';
import { useSession } from '../ctx';

/* ── Constants ─────────────────────────────────────────────────────── */

const SECTION_CACHE_TTL = 10 * 60 * 1000;
const READING_LIST_CACHE_TTL = 5 * 60 * 1000;
const TOTAL_SECTIONS = 11;
const INITIAL_REVEALED = 4;
// A genre or subject heading needs this many books to be worth a shelf.
const MIN_TOPIC_BOOKS = 40;
// Home shelf covers: about three and a bit per phone row, like streaming rows.
const SHELF_COVER_WIDTH = 112;

/* ── Types ─────────────────────────────────────────────────────────── */

type ReadingEntry = { bookId: string; status?: string; addedAt?: any };

interface ShelfTopic { kind: 'genre' | 'subcategory'; key: string; labelEn: string; labelEl: string; }
interface BYRSeed { bookId: string; title: string; topic: ShelfTopic; }
interface MFASeed { author: string; }
interface DynamicPlan {
  becauseYouRead: BYRSeed[];
  moreFromAuthor: MFASeed[];
  popularTopic: ShelfTopic | null;
}

/* ── Module-level caches ───────────────────────────────────────────── */

const readingListCache = new Map<string, { entries: ReadingEntry[]; ts: number }>();
const recentlyViewedCache = new Map<string, { books: Book[]; ts: number }>();
const dynamicPlanCache = new Map<string, { plan: DynamicPlan; ts: number }>();

/* ── Helpers ───────────────────────────────────────────────────────── */

// Small and quiet: about the height of the two-line greeting.
const GREETING_MASCOT = 52;

// Greeting text plus the yellow circle friend's pose for the time of day:
// waving in the morning, calm in the afternoon and evening, sleepy late at night.
const getGreeting = () => {
  const hour = new Date().getHours();
  const night = hour >= 22 || hour < 5;
  if (hour < 12) return { key: 'homeGreetingMorning' as const, pose: night ? 'sleepy' as const : 'welcome' as const };
  if (hour < 17) return { key: 'homeGreetingAfternoon' as const, pose: 'idle' as const };
  return { key: 'homeGreetingEvening' as const, pose: night ? 'sleepy' as const : 'idle' as const };
};

/* ── Dynamic plan computation ──────────────────────────────────────── */

const topicId = (t: ShelfTopic) => `${t.kind}:${t.key}`;

async function computeDynamicPlan(uid: string, entries: ReadingEntry[], refreshKey: number): Promise<DynamicPlan> {
  const cacheKey = `plan-${uid}-${refreshKey}`;
  const cached = dynamicPlanCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < SECTION_CACHE_TTL) return cached.plan;

  if (entries.length === 0) return { becauseYouRead: [], moreFromAuthor: [], popularTopic: null };

  // Shuffle for variety — different seeds each session/refresh
  const shuffled = [...entries].sort(() => Math.random() - 0.5);
  const sampleIds = [...new Set(shuffled.map(e => e.bookId))].slice(0, 7);

  const [booksRes, genresRes, browsableRes] = await Promise.all([
    supabase.from('books').select('*').in('id', sampleIds),
    supabase.from('book_genres').select('book_id, confidence, genres(slug, name_en, name_el)').in('book_id', sampleIds),
    supabase.rpc('get_browsable_genres', { p_min_books: MIN_TOPIC_BOOKS }),
  ]);
  const bookMap = new Map((booksRes.data ?? []).map((d: any) => [d.id, d as Book]));
  const allowedGenres = new Set(((browsableRes.data ?? []) as { slug: string }[]).map(g => g.slug));

  // Subject headings are only worth a shelf when enough books carry them.
  const subjectNames = [...new Set([...bookMap.values()].flatMap(b => b.subcategories ?? []))];
  const subjectCounts = new Map<string, number>();
  if (subjectNames.length > 0) {
    const { data } = await supabase.from('subcategories').select('name, book_subcategories(count)').in('name', subjectNames);
    for (const row of (data ?? []) as any[]) subjectCounts.set(row.name, row.book_subcategories?.[0]?.count ?? 0);
  }

  const genreByBook = new Map<string, { conf: number; topic: ShelfTopic }>();
  for (const row of (genresRes.data ?? []) as any[]) {
    const g = row.genres;
    if (!g || !allowedGenres.has(g.slug)) continue;
    const best = genreByBook.get(row.book_id);
    if (!best || row.confidence > best.conf) {
      genreByBook.set(row.book_id, { conf: row.confidence, topic: { kind: 'genre', key: g.slug, labelEn: g.name_en, labelEl: g.name_el } });
    }
  }

  // The most specific subject heading that still has enough books, else the book's genre.
  const topicFor = (book: Book): ShelfTopic | null => {
    const subject = (book.subcategories ?? [])
      .filter(name => (subjectCounts.get(name) ?? 0) >= MIN_TOPIC_BOOKS)
      .sort((a, b) => (subjectCounts.get(a) ?? 0) - (subjectCounts.get(b) ?? 0))[0];
    if (subject) return { kind: 'subcategory', key: subject, labelEn: subject, labelEl: subject };
    return genreByBook.get(book.id)?.topic ?? null;
  };

  // Up to 3 seeds with different topics for BecauseYouRead
  const usedTopics = new Set<string>();
  const byrSeeds: BYRSeed[] = [];
  for (const id of sampleIds) {
    const book = bookMap.get(id);
    const topic = book && topicFor(book);
    if (!book || !topic || usedTopics.has(topicId(topic))) continue;
    usedTopics.add(topicId(topic));
    byrSeeds.push({ bookId: id, title: book.title, topic });
    if (byrSeeds.length >= 3) break;
  }

  // Up to 2 unique-author seeds for MoreFromAuthor
  const usedAuthors = new Set<string>();
  const mfaSeeds: MFASeed[] = [];
  for (const id of sampleIds) {
    const book = bookMap.get(id);
    if (!book?.authors?.[0]) continue;
    const author = book.authors[0];
    if (!usedAuthors.has(author)) {
      usedAuthors.add(author);
      mfaSeeds.push({ author });
    }
    if (mfaSeeds.length >= 2) break;
  }

  // Popular shelf: a topic not already covered above. No fallback — repeating
  // a Because-you-read topic would show nearly the same books twice.
  let popularTopic: ShelfTopic | null = null;
  for (const id of sampleIds) {
    const book = bookMap.get(id);
    const topic = book && topicFor(book);
    if (topic && !usedTopics.has(topicId(topic))) { popularTopic = topic; break; }
  }

  const plan: DynamicPlan = { becauseYouRead: byrSeeds, moreFromAuthor: mfaSeeds, popularTopic };
  dynamicPlanCache.set(cacheKey, { plan, ts: Date.now() });
  return plan;
}

/* ── HomeScreen ────────────────────────────────────────────────────── */

export default function HomeScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<BottomTabNavigationProp<Record<string, undefined>>>();
  const scrollRef = useRef<ScrollView>(null);

  // Pressing the Home tab while already on Home scrolls back to the top,
  // the same as most tab bars. Tab presses on other tabs don't reach here.
  useEffect(() => {
    return navigation.addListener('tabPress', () => {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    });
  }, [navigation]);

  const { user } = useSession();
  const firstName = user?.displayName?.trim().split(/\s+/)[0] ?? '';
  const greeting = getGreeting();
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme() ?? 'light';
  const theme = Colors[colorScheme];
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [debugOpen, setDebugOpen] = useState(false);
  const [readingListEntries, setReadingListEntries] = useState<ReadingEntry[]>([]);
  const [dynamicPlan, setDynamicPlan] = useState<DynamicPlan | null>(null);
  const [revealedCount, setRevealedCount] = useState(INITIAL_REVEALED);

  const scrollListeners = useRef(new Set<HomeScrollListener>());
  const hintClaimed = useRef(false);
  const scrollContextValue = useMemo<HomeScrollContextValue>(() => ({
    active: true,
    addScrollListener: (fn) => {
      scrollListeners.current.add(fn);
      return () => scrollListeners.current.delete(fn);
    },
    claimHint: () => {
      if (hintClaimed.current) return false;
      hintClaimed.current = true;
      return true;
    },
  }), []);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    if (user?.uid) {
      readingListCache.delete(user.uid);
      recentlyViewedCache.delete(user.uid);
      invalidateRecommendationsCache(user.uid);
    }
    clearPagedShelfCache();
    clearShelfRatingCache();
    dynamicPlanCache.clear();
    hintClaimed.current = false;
    setDynamicPlan(null);
    setRevealedCount(INITIAL_REVEALED);
    setRefreshKey(prev => prev + 1);
    setTimeout(() => setRefreshing(false), 1500);
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) return;
    const uid = user.uid;
    const cached = readingListCache.get(uid);
    if (cached && Date.now() - cached.ts < READING_LIST_CACHE_TTL) {
      setReadingListEntries(cached.entries);
      return;
    }
    supabase.from('readingList').select('bookId, status, addedAt').eq('userId', uid).limit(50)
      .then(({ data, error }) => {
        if (error) { void logError(error, 'home/readingList'); return; }
        const entries = (data ?? []) as ReadingEntry[];
        readingListCache.set(uid, { entries, ts: Date.now() });
        setReadingListEntries(entries);
      });
  }, [user?.uid, refreshKey]);

  useEffect(() => {
    if (!user?.uid) return;
    if (readingListEntries.length === 0) {
      setDynamicPlan({ becauseYouRead: [], moreFromAuthor: [], popularTopic: null });
      return;
    }
    computeDynamicPlan(user.uid, readingListEntries, refreshKey)
      .then(setDynamicPlan)
      .catch(reportError('home/computeDynamicPlan'));
  }, [user?.uid, readingListEntries, refreshKey]);

  const handleScroll = useCallback(({ nativeEvent }: any) => {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    if (contentSize.height - contentOffset.y - layoutMeasurement.height < 600) {
      setRevealedCount(c => Math.min(c + 1, TOTAL_SECTIONS));
    }
    scrollListeners.current.forEach(fn => fn());
  }, []);

  return (
    <HomeScrollContext.Provider value={scrollContextValue}>
      <SafeAreaView edges={['bottom']} style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.fadeContainer}>
          <ScrollView
            ref={scrollRef}
            onScroll={handleScroll}
            scrollEventThrottle={150}
            decelerationRate={0.92}
            contentContainerStyle={styles.scrollContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={theme.primary}
                colors={[theme.primary]}
              />
            }
          >
            {/* The yellow circle friend beside a two-line block: greeting over first name.
                It breathes quietly, hops when tapped and after a pull to refresh. */}
            <View style={[styles.header, { paddingTop: insets.top + Spacing.md }]} accessible accessibilityRole="header"
              accessibilityLabel={firstName ? `${t(greeting.key)}, ${firstName}` : t(greeting.key)}>
              <View style={styles.greetingRow}>
                <MascotSlot id="home.greeting" role="still" friend="circle" pose={greeting.pose} size={GREETING_MASCOT} hopKey={refreshKey}
                  onPress={() => {}} onLongPress={__DEV__ ? () => setDebugOpen(true) : undefined} />
                <View style={styles.greetingText}>
                  <ThemedText type={firstName ? 'title3' : 'title1'} style={firstName ? { color: theme.textMuted } : undefined}>
                    {firstName ? `${t(greeting.key)},` : t(greeting.key)}
                  </ThemedText>
                  {firstName ? (
                    <ThemedText type="title1" numberOfLines={1}>{firstName}</ThemedText>
                  ) : null}
                </View>
              </View>
              {/* Ambient friend scene spot (the mascot scheduler decides; rare, decorative). */}
              <MascotSlot id="home.stage" role="ambient" height={76} style={styles.greetingStage} />
            </View>

            {/* Nudge: a Reading-shelf book untouched for a week (rare, see the component). */}
            <StaleReadingNudge entries={readingListEntries} />

            {/* sections 0–1: always loaded */}
            <RecommendationSection refreshKey={refreshKey} readingListEntries={readingListEntries} />
            <TrendingSection refreshKey={refreshKey} readingListEntries={readingListEntries} />

            {/* sections 2–10: revealed as user scrolls */}
            {revealedCount > 2 && dynamicPlan?.becauseYouRead[0] && (
              <BecauseYouReadShelf
                key={`byr-0-${dynamicPlan.becauseYouRead[0].bookId}`}
                seed={dynamicPlan.becauseYouRead[0]}
                readingListEntries={readingListEntries}
              />
            )}
            {revealedCount > 3 && dynamicPlan?.moreFromAuthor[0] && (
              <MoreFromAuthorShelf
                key={`mfa-0-${dynamicPlan.moreFromAuthor[0].author}`}
                seed={dynamicPlan.moreFromAuthor[0]}
                readingListEntries={readingListEntries}
              />
            )}
            {revealedCount > 4 && dynamicPlan?.becauseYouRead[1] && (
              <BecauseYouReadShelf
                key={`byr-1-${dynamicPlan.becauseYouRead[1].bookId}`}
                seed={dynamicPlan.becauseYouRead[1]}
                readingListEntries={readingListEntries}
              />
            )}
            {revealedCount > 5 && dynamicPlan?.popularTopic && (
              <PopularInTopicShelf
                key={`pit-${topicId(dynamicPlan.popularTopic)}`}
                topic={dynamicPlan.popularTopic}
                readingListEntries={readingListEntries}
              />
            )}
            {revealedCount > 6 && dynamicPlan?.becauseYouRead[2] && (
              <BecauseYouReadShelf
                key={`byr-2-${dynamicPlan.becauseYouRead[2].bookId}`}
                seed={dynamicPlan.becauseYouRead[2]}
                readingListEntries={readingListEntries}
              />
            )}
            {revealedCount > 7 && dynamicPlan?.moreFromAuthor[1] && (
              <MoreFromAuthorShelf
                key={`mfa-1-${dynamicPlan.moreFromAuthor[1].author}`}
                seed={dynamicPlan.moreFromAuthor[1]}
                readingListEntries={readingListEntries}
              />
            )}
            {revealedCount > 8 && <QuickReadsSection refreshKey={refreshKey} readingListEntries={readingListEntries} />}
            {revealedCount > 9 && <RecentlyViewedSection refreshKey={refreshKey} readingListEntries={readingListEntries} />}
            {revealedCount > 10 && <NewArrivalsSection refreshKey={refreshKey} readingListEntries={readingListEntries} />}

            {revealedCount < TOTAL_SECTIONS && (
              <View style={styles.bottomLoader}>
                <ActivityIndicator size="small" color={theme.secondary} />
              </View>
            )}

          </ScrollView>

          <LinearGradient
            colors={[theme.background, theme.background, toTransparent(theme.background)]}
            locations={[0, 0.6, 1]}
            pointerEvents="none"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 32 }}
          />
          <LinearGradient
            colors={[toTransparent(theme.background), theme.background]}
            locations={[0, 0.8]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            pointerEvents="none"
            style={styles.fadeBottom}
          />
        </View>
        {__DEV__ ? <MascotDebug visible={debugOpen} onClose={() => setDebugOpen(false)} /> : null}
      </SafeAreaView>
    </HomeScrollContext.Provider>
  );
}

/* ── PagedShelfSection ─────────────────────────────────────────────── */

type PagedShelfSectionProps = {
  cacheKey: string | null;
  errorContext: string;
  load: (offset: number, limit: number) => Promise<Book[]>;
  title: string;
  keyPrefix: string;
  activityContext: string;
  readingListEntries: ReadingEntry[];
  seeAllType?: string;
  /** `featured`: the wide-card row that opens Home (Recommended). */
  variant?: 'shelf' | 'featured';
  /** Clay icon before the title. Only Recommended and Trending get one, so it stays a highlight. */
  icon?: ShelfIcon;
};

// One shelf that keeps loading as the user scrolls it; "see all" (when given)
// is the fallback for browsing the same list as a grid.
function PagedShelfSection({
  cacheKey, errorContext, load, title, keyPrefix, activityContext, readingListEntries, seeAllType, variant = 'shelf', icon,
}: PagedShelfSectionProps) {
  const { user } = useSession();
  const { t } = useTranslation();
  const router = useRouter();
  const { books, loading, loadingMore, loadMore } = usePagedShelf(cacheKey, errorContext, load);

  const visible = useMemo(() => {
    const readSet = new Set(readingListEntries.map(e => e.bookId));
    return books.filter(b => !readSet.has(b.id));
  }, [books, readingListEntries]);

  if (loading) return <ShelfSkeleton variant={variant} />;
  if (visible.length === 0) return null;

  const openSeeAll = () => router.push({ pathname: '/book-list', params: { title, type: seeAllType } });
  const openBook = (item: Book) => {
    if (user?.uid) logUserActivity(user.uid, item.id, 'view_details', activityContext);
    router.push({ pathname: '/book-details', params: { book: JSON.stringify(item) } });
  };

  return (
    // Fades in where the skeleton was, so loaded shelves don't pop (opacity only,
    // so it's kept under reduce motion too).
    <Reanimated.View entering={SHELF_FADE_IN} style={styles.sectionContainer}>
      <SectionHeader
        title={title}
        image={icon ? SHELF_ICONS[icon] : undefined}
        actionLabel={seeAllType ? t('seeAll') : undefined}
        onAction={seeAllType ? openSeeAll : undefined}
        style={styles.sectionHeader}
      />
      {variant === 'featured' ? (
        <FeaturedBookRow books={visible} keyPrefix={keyPrefix} onEndReached={loadMore} onPressBook={openBook} />
      ) : (
        <HorizontalBookShelf
          books={visible}
          keyPrefix={keyPrefix}
          onEndReached={loadMore}
          loadingMore={loadingMore}
          cardWidth={SHELF_COVER_WIDTH}
          onPressBook={openBook}
        />
      )}
    </Reanimated.View>
  );
}

/* ── Shelf icons ───────────────────────────────────────────────────── */

// Clay icons only on the two headline shelves; every other title stays plain.
const SHELF_ICONS = {
  recommended: Icons3D.sparkles,
  trending: Icons3D.fire,
} as const;
type ShelfIcon = keyof typeof SHELF_ICONS;

// Loaded shelf replacing its skeleton: a short ease-out fade, nothing that moves.
const SHELF_FADE_IN = FadeIn.duration(Duration.fade).easing(EASE_OUT);

/* ── ShelfSkeleton ─────────────────────────────────────────────────── */

// Grey placeholders in the exact footprint of a loading shelf (header + covers,
// or header + featured card), pulsing gently, so the page doesn't jump on load.
function ShelfSkeleton({ variant }: { variant: 'shelf' | 'featured' }) {
  const colorScheme = useColorScheme() ?? 'light';
  const block = Colors[colorScheme].border;
  const { width } = useWindowDimensions();
  const pulse = useRef(new Animated.Value(0.55)).current;
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) return; // static grey blocks instead of a pulse
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  const line = (w: number | `${number}%`, h: number) => (
    <View style={{ width: w, height: h, borderRadius: BorderRadius.xs, backgroundColor: block }} />
  );

  return (
    <Animated.View style={[styles.sectionContainer, { opacity: pulse }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.sectionHeader, styles.skeletonHeader]}>{line(160, 18)}</View>
      {variant === 'featured' ? (
        <View style={styles.featuredRow}>
          <View style={[styles.featuredCard, { width: Math.round(Math.min(360, width - Spacing.screen * 2 - Spacing.xl))}]}>
            <View style={[styles.featuredCover, { backgroundColor: block }]} />
            <View style={[styles.featuredText, { gap: Spacing.sm }]}>
              {line('90%', 18)}
              {line('55%', 12)}
              {line('100%', 10)}
              {line('80%', 10)}
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.skeletonRow}>
          {[0, 1, 2, 3].map(i => (
            <View key={i} style={{ width: SHELF_COVER_WIDTH, gap: Spacing.xs }}>
              <View style={{ width: SHELF_COVER_WIDTH, height: Math.round(SHELF_COVER_WIDTH * 200 / 140), borderRadius: BorderRadius.sm, backgroundColor: block, marginBottom: Spacing.xs }} />
              {line('85%', 11)}
              {line('55%', 9)}
            </View>
          ))}
        </View>
      )}
    </Animated.View>
  );
}

/* ── FeaturedBookRow ───────────────────────────────────────────────── */

// Wide cards, one per swipe, so the first row of Home reads as the pick of the
// day rather than one more shelf (streaming homes open the same way).
function FeaturedBookRow({ books, keyPrefix, onEndReached, onPressBook }: {
  books: Book[];
  keyPrefix: string;
  onEndReached: () => void;
  onPressBook: (book: Book) => void;
}) {
  const { width } = useWindowDimensions();
  const colorScheme = useColorScheme() ?? 'light';
  const theme = Colors[colorScheme];
  const ratings = useShelfRatings(books.map(b => b.id));
  const { t, i18n } = useTranslation();
  const isGreek = i18n.language.startsWith('el');
  const cardWidth = Math.round(Math.min(360, width - Spacing.screen * 2 - Spacing.xl));
  const step = cardWidth + Spacing.smd;

  return (
    <FlatList
      data={books}
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={step}
      decelerationRate="fast"
      disableIntervalMomentum
      onEndReached={onEndReached}
      onEndReachedThreshold={2}
      initialNumToRender={3}
      extraData={ratings}
      keyExtractor={(item) => `${keyPrefix}-${item.id}`}
      contentContainerStyle={styles.featuredRow}
      renderItem={({ item }) => {
        const rating = ratings.get(item.id);
        const bookType = getBookType(item);
        return (
          <PressableScale
            onPress={() => onPressBook(item)}
            accessibilityRole="button"
            accessibilityLabel={[item.title, item.authors?.[0]].filter(Boolean).join(', ')}
            style={[
              styles.featuredCard,
              { width: cardWidth, backgroundColor: theme.surface },
              Elevation[colorScheme].outline,
            ]}
          >
            <Image
              source={{ uri: item.coverUrl || undefined }}
              style={[styles.featuredCover, { backgroundColor: theme.border }]}
              contentFit="cover"
              transition={200}
            />
            <View style={styles.featuredText}>
              <ThemedText type="title3" font="serif" numberOfLines={2}>{item.title || t('unknownTitle')}</ThemedText>
              <View style={styles.featuredMeta}>
                <ThemedText type="footnote" muted numberOfLines={1} style={styles.featuredAuthor}>
                  {item.authors?.[0] || t('unknownAuthor')}
                </ThemedText>
                {rating ? (
                  <View style={styles.featuredRating}>
                    <Ionicons name="star" size={13} color={STAR_COLOR} />
                    <ThemedText type="caption" muted>{rating.average.toFixed(1)}</ThemedText>
                  </View>
                ) : null}
              </View>
              {/* What kind of book: a small clay icon + muted label. */}
              {bookType ? (
                <View style={styles.featuredType}>
                  <Image source={bookType.icon} style={styles.featuredTypeIcon} contentFit="contain" accessible={false} />
                  <ThemedText type="caption" muted numberOfLines={1}>{isGreek ? bookType.el : bookType.en}</ThemedText>
                </View>
              ) : null}
              {item.description ? (
                <ThemedText type="footnote" muted numberOfLines={bookType ? 3 : 4} style={styles.featuredDescription}>
                  {item.description}
                </ThemedText>
              ) : null}
            </View>
          </PressableScale>
        );
      }}
    />
  );
}

const shortLabel = (text: string, max: number) => (text.length > max ? text.substring(0, max).trimEnd() + '…' : text);

/* ── Shelves ───────────────────────────────────────────────────────── */

type ShelfProps = { readingListEntries: ReadingEntry[] };
type KeyedShelfProps = ShelfProps & { refreshKey: number };

function RecommendationSection({ refreshKey, readingListEntries }: KeyedShelfProps) {
  const { t } = useTranslation();
  const uid = useSession().user?.uid;
  return (
    <PagedShelfSection
      cacheKey={uid ? `recs-${uid}-${refreshKey}` : null}
      errorContext="home/recommendations"
      load={(offset, limit) => getRecommendationPage(uid ?? '', offset, limit)}
      title={t('homeRecommended')}
      keyPrefix="home-recommendation"
      activityContext="home_recommendations"
      readingListEntries={readingListEntries}
      seeAllType="recommendations"
      variant="featured"
    />
  );
}

function TrendingSection({ refreshKey, readingListEntries }: KeyedShelfProps) {
  const { t } = useTranslation();
  const uid = useSession().user?.uid;
  return (
    <PagedShelfSection
      cacheKey={uid ? `trending-${uid}-${refreshKey}` : null}
      errorContext="home/trending"
      load={(offset, limit) => fetchShelfPage('trending', null, offset, limit)}
      title={t('homeTrending')}
      keyPrefix="trending"
      activityContext="home_trending"
      readingListEntries={readingListEntries}
      seeAllType="trending"
    />
  );
}

function BecauseYouReadShelf({ seed, readingListEntries }: ShelfProps & { seed: BYRSeed }) {
  const { t } = useTranslation();
  const uid = useSession().user?.uid;
  return (
    <PagedShelfSection
      cacheKey={uid ? `byr-${uid}-${seed.bookId}-${topicId(seed.topic)}` : null}
      errorContext="home/becauseYouRead"
      load={(offset, limit) => fetchShelfPage(seed.topic.kind, seed.topic.key, offset, limit, seed.bookId)}
      title={t('homeBecauseYouRead', { title: shortLabel(seed.title, 22) })}
      keyPrefix={`byr-${seed.bookId}`}
      activityContext="home_because_you_read"
      readingListEntries={readingListEntries}
    />
  );
}

function MoreFromAuthorShelf({ seed, readingListEntries }: ShelfProps & { seed: MFASeed }) {
  const { t } = useTranslation();
  const uid = useSession().user?.uid;
  return (
    <PagedShelfSection
      cacheKey={uid ? `mfa-${uid}-${seed.author}` : null}
      errorContext="home/moreFromAuthor"
      load={(offset, limit) => fetchShelfPage('author', seed.author, offset, limit)}
      title={t('homeMoreFromAuthor', { author: shortLabel(seed.author, 25) })}
      keyPrefix={`mfa-${seed.author}`}
      activityContext="home_more_from_author"
      readingListEntries={readingListEntries}
    />
  );
}

function PopularInTopicShelf({ topic, readingListEntries }: ShelfProps & { topic: ShelfTopic }) {
  const { t, i18n } = useTranslation();
  const uid = useSession().user?.uid;
  const label = i18n.language.startsWith('el') ? topic.labelEl : topic.labelEn;
  return (
    <PagedShelfSection
      cacheKey={uid ? `pit-${uid}-${topicId(topic)}` : null}
      errorContext="home/popularTopic"
      load={(offset, limit) => fetchShelfPage(topic.kind, topic.key, offset, limit)}
      title={t('homePopularIn', { category: shortLabel(label, 25) })}
      keyPrefix={`pit-${topicId(topic)}`}
      activityContext="home_popular_category"
      readingListEntries={readingListEntries}
    />
  );
}

function QuickReadsSection({ refreshKey, readingListEntries }: KeyedShelfProps) {
  const { t } = useTranslation();
  const uid = useSession().user?.uid;
  return (
    <PagedShelfSection
      cacheKey={uid ? `quick-${uid}-${refreshKey}` : null}
      errorContext="home/quickReads"
      load={(offset, limit) => fetchShelfPage('quick', null, offset, limit)}
      title={t('homeQuickReads')}
      keyPrefix="home-quick-reads"
      activityContext="home_quick_reads"
      readingListEntries={readingListEntries}
    />
  );
}

function NewArrivalsSection({ refreshKey, readingListEntries }: KeyedShelfProps) {
  const { t } = useTranslation();
  const uid = useSession().user?.uid;
  return (
    <PagedShelfSection
      cacheKey={uid ? `new-${uid}-${refreshKey}` : null}
      errorContext="home/newArrivals"
      load={(offset, limit) => fetchShelfPage('new', null, offset, limit)}
      title={t('homeNewArrivals')}
      keyPrefix="home-new-arrivals"
      activityContext="home_new_arrivals"
      readingListEntries={readingListEntries}
    />
  );
}

/* ── RecentlyViewedSection ─────────────────────────────────────────── */

function RecentlyViewedSection({ refreshKey, readingListEntries }: { refreshKey: number; readingListEntries: ReadingEntry[] }) {
  const { t } = useTranslation();
  const { user } = useSession();
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    async function fetch() {
      setLoading(true);
      if (!user?.uid) { setLoading(false); return; }
      try {
        const cached = recentlyViewedCache.get(user.uid);
        if (cached && Date.now() - cached.ts < SECTION_CACHE_TTL) {
          setBooks(cached.books);
          setLoading(false);
          return;
        }

        const { data: activityData } = await supabase
          .from('userActivity')
          .select('bookId, action, createdAt')
          .eq('userId', user.uid)
          .eq('action', 'view_details')
          .order('createdAt', { ascending: false })
          .limit(30);

        const seen = new Set<string>();
        const bookIds: string[] = [];
        for (const d of activityData ?? []) {
          const id = d.bookId as string;
          if (id && !seen.has(id)) { seen.add(id); bookIds.push(id); }
          if (bookIds.length >= 30) break;
        }
        if (bookIds.length === 0) { setLoading(false); return; }

        const { data: booksData } = await supabase.from('books').select('*').in('id', bookIds);
        const bookMap = new Map<string, Book>((booksData ?? []).map((d: any) => [d.id, d as Book]));
        const result = bookIds.map(id => bookMap.get(id)).filter((b): b is Book => !!b);

        recentlyViewedCache.set(user.uid, { books: result, ts: Date.now() });
        setBooks(result);
      } catch (e) {
        void logError(e, 'home/recentlyViewed');
      } finally {
        setLoading(false);
      }
    }
    fetch();
  }, [user?.uid, refreshKey]);

  if (loading) return <ShelfSkeleton variant="shelf" />;

  const readSet = new Set(readingListEntries.map(e => e.bookId));
  const filtered = books.filter(b => !readSet.has(b.id));
  if (filtered.length === 0) return null;

  return (
    <Reanimated.View entering={SHELF_FADE_IN} style={styles.sectionContainer}>
      <SectionHeader
        title={t('homeRecentlyViewed')}
        style={styles.sectionHeader}
      />
      <HorizontalBookShelf
        books={filtered}
        keyPrefix="home-recently-viewed"
        cardWidth={SHELF_COVER_WIDTH}
        onPressBook={(item) => {
          if (user?.uid) logUserActivity(user.uid, item.id, 'view_details', 'home_recently_viewed');
          router.push({ pathname: '/book-details', params: { book: JSON.stringify(item) } });
        }}
      />
    </Reanimated.View>
  );
}

/* ── Styles ────────────────────────────────────────────────────────── */

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  fadeContainer: { flex: 1 },
  fadeBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: TAB_BAR_CONTENT_CLEARANCE + 24,
  },
  scrollContent: { paddingBottom: TAB_BAR_CONTENT_CLEARANCE },
  header: {
    paddingHorizontal: Spacing.screen,
    paddingBottom: Spacing.lg,
  },
  greetingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.smd },
  // The friend stands at the right end of the greeting row, feet on its baseline.
  greetingStage: { position: 'absolute', right: Spacing.screen, bottom: 0 },
  greetingText: { flex: 1 },
  featuredRow: { paddingHorizontal: Spacing.screen, gap: Spacing.smd, paddingBottom: Spacing.xs },
  featuredCard: {
    flexDirection: 'row',
    gap: Spacing.md,
    padding: Spacing.smd,
    borderRadius: BorderRadius.md,
  },
  featuredCover: { width: 100, height: 150, borderRadius: BorderRadius.sm },
  featuredText: { flex: 1, gap: Spacing.xs, paddingVertical: Spacing.xs },
  featuredMeta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  featuredAuthor: { flexShrink: 1 },
  featuredRating: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xxs },
  featuredDescription: { fontWeight: '400', lineHeight: 19, marginTop: Spacing.xxs },
  featuredType: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  featuredTypeIcon: { width: 18, height: 18 },
  sectionHeader: {
    paddingHorizontal: Spacing.screen,
    marginBottom: Spacing.md,
  },
  sectionContainer: { marginBottom: Spacing.xl },
  skeletonHeader: { height: 28, justifyContent: 'center' },
  skeletonRow: { flexDirection: 'row', gap: 16, paddingHorizontal: Spacing.screen, overflow: 'hidden' },
  bottomLoader: {
    paddingVertical: Spacing.lg,
    alignItems: 'center',
  },
});