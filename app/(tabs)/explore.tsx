import { FriendSpot } from '@/components/mascot/friend-spot';
import { emit } from '@/services/mascot/events';
import { MascotSlot } from '@/components/mascot/mascot-slot';
import { PressableScale } from '@/components/ui/pressable-scale';
import { useSession } from '@/app/ctx';
import HorizontalBookShelf from '@/components/horizontal-book-shelf';
import { ThemedText } from '@/components/themed-text';
import { TAB_BAR_CONTENT_CLEARANCE } from '@/constants/tab-bar';
import { IconButton } from '@/components/ui/icon-button';
import { SectionHeader } from '@/components/ui/section-header';
import { AccentPalette, BorderRadius, Colors, Elevation, Spacing, onAccent, roundedFont, roundedWeight, toTransparent } from '@/constants/theme';
import { Book } from '@/constants/types';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { GENRE_ICONS_3D, Icons3D } from '@/constants/icons3d';
import { logError } from '@/services/errorLog';
import { supabase } from '@/services/supabaseConfig';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  Pressable,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

const STORAGE_KEY = 'selida_recent_searches';
const MAX_RECENT = 8;
const MAX_VISIBLE = 5;
// Same threshold as the Home genre shelves: a tile that opens a near-empty list is worse than none.
const MIN_GENRE_BOOKS = 40;

type Genre = { slug: string; name_en: string; name_el: string; sort_order: number };
// Genre strip: three tiles per column; a column is a bit under half the screen so the next one peeks.
const GENRE_ROWS = 3;


export default function ExploreScreen() {
  const { t, i18n } = useTranslation();
  const { user } = useSession();
  const colorScheme = useColorScheme() ?? 'light';
  const theme = Colors[colorScheme];
  const elevation = Elevation[colorScheme];
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [searchText, setSearchText] = useState('');
  const [focused, setFocused] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [recentlyViewed, setRecentlyViewed] = useState<Book[]>([]);
  const [genres, setGenres] = useState<Genre[]>([]);
  const { width: screenWidth } = useWindowDimensions();
  const inputRef = useRef<TextInput>(null);

  // Explore's own color, the same purple as its tab in the navbar.
  const accent = AccentPalette[4];
  const active = focused || searchText.length > 0;

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(json => { if (json) setRecentSearches(JSON.parse(json)); })
      .catch(() => null);
  }, []);

  useEffect(() => {
    supabase.rpc('get_browsable_genres', { p_min_books: MIN_GENRE_BOOKS }).then(({ data, error }) => {
      if (error) { void logError(error, 'explore/genres'); return; }
      setGenres(((data ?? []) as Genre[]).sort((a, b) => a.sort_order - b.sort_order));
    });
  }, []);

  const isGreek = i18n.language.startsWith('el');
  const genreTileWidth = Math.round(Math.min(200, screenWidth * 0.42));
  // Columns of GENRE_ROWS tiles, in curated order down each column.
  const genreColumns: Genre[][] = [];
  genres.forEach((genre, index) => {
    if (index % GENRE_ROWS === 0) genreColumns.push([]);
    genreColumns[genreColumns.length - 1].push(genre);
  });
  const openGenre = (g: Genre) => {
    const label = isGreek ? g.name_el : g.name_en;
    router.push({ pathname: '/book-list', params: { title: label, type: 'genre', key: g.slug } });
  };

  const loadRecentlyViewed = useCallback(async () => {
    if (!user?.uid) return;
    const { data: activity } = await supabase
      .from('userActivity')
      .select('bookId')
      .eq('userId', user.uid)
      .eq('action', 'view_details')
      .eq('context', 'search_results')
      .order('createdAt', { ascending: false })
      .limit(40);
    if (!activity || activity.length === 0) return;
    const seen = new Set<string>();
    const uniqueIds: string[] = [];
    for (const row of activity) {
      if (row.bookId && !seen.has(row.bookId) && !row.bookId.includes('/') && !row.bookId.includes('http')) {
        seen.add(row.bookId);
        uniqueIds.push(row.bookId);
        if (uniqueIds.length >= 12) break;
      }
    }
    if (uniqueIds.length === 0) return;
    const { data: books } = await supabase.from('books').select('*').in('id', uniqueIds);
    if (!books) return;
    const booksMap = new Map(books.map((b: Book) => [b.id, b]));
    setRecentlyViewed(uniqueIds.map(id => booksMap.get(id)).filter(Boolean) as Book[]);
  }, [user?.uid]);

  useFocusEffect(useCallback(() => { loadRecentlyViewed(); }, [loadRecentlyViewed]));
  useFocusEffect(useCallback(() => { emit('explore.opened', {}); }, []));

  const saveAndNavigate = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    const updated = [trimmed, ...recentSearches.filter(s => s !== trimmed)].slice(0, MAX_RECENT);
    setRecentSearches(updated);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated)).catch(() => null);
    router.push({ pathname: '/books-grid', params: { mode: 'search', q: trimmed, title: `"${trimmed}"` } });
  };

  const removeRecent = (search: string) => {
    const updated = recentSearches.filter(s => s !== search);
    setRecentSearches(updated);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated)).catch(() => null);
  };

  const clearAllRecent = () => {
    setRecentSearches([]);
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => null);
  };

  return (
    <SafeAreaView edges={['bottom']} style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ flex: 1 }}>
        {/* Top-aligned stage — a real ScrollView, not a flex:1 "push to bottom" layout, so a
            long recent-searches list (up to MAX_VISIBLE) can never overflow into and visually
            overlap the "Recently viewed" shelf below it; it just scrolls instead. */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[styles.stage, { paddingTop: insets.top + Spacing.md }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >

          {/* Screen title, same size and position as Home's, so the search field sits near the top. */}
          <ThemedText type="title1" accessibilityRole="header" numberOfLines={1}>
            {t('tabExplore')}
          </ThemedText>

          {/* Search card — a full pill (shape lock); the accent glow marks focus */}
          <View>
          {/* Nudge: the first couple of visits, the blue square stands on the field's right end
              and points at it; it fades as soon as the field is used. */}
          <MascotSlot id="explore.search" role="nudge" friend="square" toward="left" height={52} nudge={{ key: 'explore-search', maxTimes: 2 }}
            whenSpent="hide" delay={700} done={active} style={styles.searchNudge} />
          {/* Friends test mode only (constants/mascot-dev.ts): the square peeks over the field's
              top edge (drawn before the field, so the field covers its cut). */}
          <FriendSpot friend="square" kind="peek" height={52} style={styles.testPeek} />
          <Pressable
            style={[
              styles.searchCard,
              {
                backgroundColor: theme.surface,
                borderColor: active ? accent : theme.border,
              },
              active ? { boxShadow: `0px 6px 16px ${accent}33` } : null,
            ]}
            onPress={() => inputRef.current?.focus()}
            accessible={false}
          >
            <Ionicons name="search-outline" size={21} color={active ? accent : theme.textMuted} />
            <TextInput
              ref={inputRef}
              style={[styles.searchInput, { color: theme.text, fontFamily: roundedFont('500'), fontWeight: roundedWeight('500') }]}
              placeholder={t('explorePlaceholder')}
              placeholderTextColor={theme.textMuted}
              value={searchText}
              onChangeText={setSearchText}
              onSubmitEditing={() => saveAndNavigate(searchText)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              returnKeyType="search"
              autoCorrect={false}
              accessibilityLabel={t('explorePlaceholder')}
              maxFontSizeMultiplier={1.5}
            />
            {searchText.length > 0 && (
              <IconButton
                icon="arrow-forward"
                size={34}
                backgroundColor={accent}
                color={onAccent(accent)}
                accessibilityLabel={t('exploreSearch')}
                onPress={() => saveAndNavigate(searchText)}
              />
            )}
          </Pressable>
          </View>

          {/* Recent searches / hint — stays static regardless of typing, so the page doesn't
              shift as the user types */}
          {recentSearches.length > 0 ? (
            <View>
              <View style={styles.recentHeader}>
                <ThemedText type="callout" muted>
                  {t('exploreRecentSearches')}
                </ThemedText>
                <Pressable onPress={clearAllRecent} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('exploreClearAll')}>
                  {({ pressed }) => (
                    <ThemedText type="footnote" muted style={{ opacity: pressed ? 0.5 : 0.8 }}>
                      {t('exploreClearAll')}
                    </ThemedText>
                  )}
                </Pressable>
              </View>

              {recentSearches.slice(0, MAX_VISIBLE).map((s, i) => (
                <Pressable
                  key={i}
                  style={({ pressed }) => [
                    styles.recentItem,
                    { borderBottomColor: theme.border, opacity: pressed ? 0.65 : 1 },
                    i < Math.min(recentSearches.length, MAX_VISIBLE) - 1 && { borderBottomWidth: StyleSheet.hairlineWidth },
                  ]}
                  onPress={() => saveAndNavigate(s)}
                  accessibilityRole="button"
                  accessibilityLabel={s}
                >
                  <Ionicons name="time-outline" size={15} color={theme.textMuted} />
                  <ThemedText type="subhead" style={styles.recentText} numberOfLines={1}>
                    {s}
                  </ThemedText>
                  <IconButton
                    icon="close"
                    variant="plain"
                    size={24}
                    color={theme.textMuted}
                    accessibilityLabel={t('exploreRemoveRecent')}
                    onPress={() => removeRecent(s)}
                  />
                </Pressable>
              ))}
            </View>
          ) : null}

          {/* Browse by genre: every genre in a three-row strip that scrolls sideways, so the
              section stays short and Recently viewed stays in view. Tiles stay plain; only
              the small 3D emoji brings colour (subtle, Instacart/Notion-style). */}
          {genres.length > 0 && (
            <View style={styles.genreSection}>
              <SectionHeader title={t('exploreGenres')} />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.edgeBleed}
                contentContainerStyle={styles.genreStripContent}
              >
                {genreColumns.map((column, c) => (
                  <View key={c} style={styles.genreColumn}>
                    {column.map(g => {
                      const label = isGreek ? g.name_el : g.name_en;
                      return (
                        <PressableScale
                          key={g.slug}
                          onPress={() => openGenre(g)}
                          accessibilityRole="button"
                          accessibilityLabel={label}
                          style={[
                            styles.genreTile,
                            { width: genreTileWidth, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border },
                          ]}
                        >
                          <Image source={GENRE_ICONS_3D[g.slug] ?? Icons3D.books} style={styles.genreIcon} contentFit="contain" accessible={false} />
                          <ThemedText type="callout" numberOfLines={2} style={styles.genreLabel}>{label}</ThemedText>
                        </PressableScale>
                      );
                    })}
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Recently viewed books — now just the next item in scroll flow, not pinned via
              flex:1 push-to-bottom (that let a long recent-searches list overflow past its box
              and visually overlap this section). */}
          {recentlyViewed.length > 0 && (
            <View style={styles.recentlyViewedSection}>
              <SectionHeader title={t('homeRecentlyViewed')} />
              <View style={styles.edgeBleed}>
                <HorizontalBookShelf
                  books={recentlyViewed}
                  keyPrefix="rv"
                  contentPaddingHorizontal={Spacing.screen}
                  cardWidth={112}
                  onPressBook={book => router.push({ pathname: '/book-details', params: { book: JSON.stringify(book) } })}
                />
              </View>
            </View>
          )}
        </ScrollView>

        {/* Top fade: solid behind the status bar, then a short fade, so content
            scrolled up doesn't run under the clock/battery icons. */}
        <LinearGradient
          colors={[theme.background, theme.background, toTransparent(theme.background)]}
          locations={[0, insets.top / (insets.top + TOP_FADE), 1]}
          pointerEvents="none"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + TOP_FADE }}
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
    </SafeAreaView>
  );
}

// Height (dp) of the fade below the status bar.
const TOP_FADE = 28;

const styles = StyleSheet.create({
  container: { flex: 1 },
  stage: {
    paddingHorizontal: Spacing.screen,
    paddingBottom: TAB_BAR_CONTENT_CLEARANCE,
    alignItems: 'stretch',
    gap: Spacing.mdl,
    zIndex: 1,
  },
  searchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.smd,
    paddingLeft: Spacing.mdl,
    paddingRight: Spacing.smd,
    height: 56,
    borderRadius: BorderRadius.full,
    borderWidth: 1.5,
  },
  testPeek: { position: 'absolute', right: Spacing.lg, bottom: 56 - 1 },
  searchNudge: { position: 'absolute', right: Spacing.lg, bottom: 56 - 3, zIndex: 1 },
  searchInput: {
    flex: 1,
    fontSize: 16,
    height: '100%',
  },
  genreSection: { gap: Spacing.md, paddingTop: Spacing.sm },
  // The strip bleeds to the screen edges (stage has the gutter) and re-adds it as content padding.
  edgeBleed: { marginHorizontal: -Spacing.screen },
  genreStripContent: { paddingHorizontal: Spacing.screen, gap: Spacing.smd },
  genreColumn: { gap: Spacing.smd },
  genreTile: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.ms,
  },
  genreLabel: { flex: 1 },
  genreIcon: { width: 34, height: 34 },
  recentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: Spacing.sm,
  },
  recentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.smd,
    minHeight: 48,
  },
  recentText: {
    flex: 1,
  },
  recentlyViewedSection: {
    paddingTop: Spacing.lg,
    gap: Spacing.md,
  },
  fadeBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: TAB_BAR_CONTENT_CLEARANCE + 24,
  },
});
