import { emit } from '@/services/mascot/events';
import { useSession } from '@/app/ctx';
import CompactBookGrid from '@/components/compact-book-grid';
import { ThemedText } from '@/components/themed-text';
import { MascotSlot } from '@/components/mascot/mascot-slot';
import { EmptyState } from '@/components/ui/empty-state';
import { NavHeader } from '@/components/ui/nav-header';
import { BorderRadius, Colors, Spacing, toTransparent } from '@/constants/theme';
import { Book } from '@/constants/types';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { logSearch } from '@/services/analytics';
import { incrementBookView } from '@/services/bookStats';
import { logError } from '@/services/errorLog';
import { supabase } from '@/services/supabaseConfig';
import { logUserActivity } from '@/services/userActivity';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type GridMode = 'search' | 'all';

export default function BooksGridScreen() {
  const { user } = useSession();
  const router = useRouter();
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ mode?: string; q?: string; title?: string }>();

  const colorScheme = useColorScheme() ?? 'light';
  const theme = Colors[colorScheme];

  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);

  const mode: GridMode = params.mode === 'all' ? 'all' : 'search';
  const queryText = typeof params.q === 'string' ? params.q : '';
  const title = typeof params.title === 'string' ? params.title : `"${queryText}"`;

  const mapDocToBook = (id: string, data: any): Book => ({
    id,
    title: data.title,
    authors: data.authors || [],
    coverUrl: data.coverUrl || null,
    publishedYear: data.publishedYear || null,
    isbn: data.isbn || null,
    isbn10: data.isbn10 || null,
    isbn13: data.isbn13 || null,
    language: data.language || 'en',
    lastFetchedAt: data.lastFetchedAt ? new Date(data.lastFetchedAt) : new Date(),
    description: data.description || '',
    categories: data.categories || [],
    subcategories: data.subcategories || [],
    edition: data.edition || '',
    isActive: data.isActive ?? true,
    popularityCount: data.popularityCount || 0,
    publisher: data.publisher || '',
    pageCount: data.pageCount || 100,
    source: data.source,
  });

  const fetchSearchResults = async (text: string): Promise<Book[]> => {
    const trimmed = text.trim();
    if (!trimmed) return [];
    const { data, error } = await supabase.rpc('search_books', { p_query: trimmed, p_limit: 200 });
    if (error) { void logError(error, 'books-grid/search'); return []; }
    const seen = new Set<string>();
    const results = (data ?? []).map((d: any) => mapDocToBook(d.id, d)).filter((b: Book) => {
      if (seen.has(b.id)) return false;
      seen.add(b.id);
      return true;
    });

    // Logged after dedupe so the recorded count matches what the user sees.
    // A zero here is the signal worth acting on — it's a book the catalog
    // is missing.
    logSearch(trimmed, results.length);

    return results;
  };

  const fetchAllResults = async (): Promise<Book[]> => {
    const { data, error } = await supabase.from('books').select('*').limit(500);
    if (error) { void logError(error, 'books-grid/fetchAll'); return []; }
    const seen = new Set<string>();
    return (data ?? []).map((d: any) => mapDocToBook(d.id, d)).filter((b: Book) => {
      if (seen.has(b.id)) return false;
      seen.add(b.id);
      return true;
    });
  };

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      try {
        const result = mode === 'all'
          ? await fetchAllResults()
          : await fetchSearchResults(queryText);
        if (mounted) setBooks(result);
        if (mounted && mode === 'search' && result.length === 0) emit('search.empty', { query: queryText });
      } catch (error) {
        void logError(error, 'books-grid/load');
        if (mounted) setBooks([]);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => { mounted = false; };
  }, [mode, queryText]);

  const handleBookPress = (book: Book) => {
    if (user?.uid) {
      logUserActivity(user.uid, book.id, 'view_details', 'search_results');
    }
    incrementBookView(book.id);
    router.push({ pathname: '/book-details', params: { book: JSON.stringify(book) } });
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={{ flex: 1 }}>
        <NavHeader title={title} subtitle={loading ? undefined : t('listBookCount', { count: books.length })} />

        {loading ? (
          <View style={styles.center}>
            {/* The square friend bobs while results load (still with reduce motion). */}
            <MascotSlot id="search.loading" role="still" friend="square" pose="idle" size={72} idle="bob" enter="peek" delay={150} />
            <ThemedText type="subhead" muted>{t('listFinding')}</ThemedText>
          </View>
        ) : books.length === 0 ? (
          mode === 'search' ? (
            <View style={styles.empty}>
              {/* Trial (2026-12-16): rendered clip of the square peeking over the card, dozing off after a while. */}
              <MascotSlot id="search.empty" role="peek" friend="square" size={128} whenOff="still" style={styles.peek} />
              <View style={[styles.peekCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <EmptyState
                  title={t('emptySearchTitle', { query: queryText })}
                  body={t('emptySearchBody')}
                  action={{ label: t('emptySearchAgain'), onPress: () => router.back() }}
                />
              </View>
            </View>
          ) : (
            <EmptyState mascot={{ friend: 'blob', pose: 'idle' }} title={t('listEmpty')} body={t('emptyListBody')} style={styles.empty} />
          )
        ) : (
          <CompactBookGrid
            books={books}
            onPressBook={handleBookPress}
            contentPaddingBottom={30}
          />
        )}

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

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.smd,
  },
  empty: { flex: 1, justifyContent: 'center' },
  peek: { alignSelf: 'center', marginBottom: -1 },
  peekCard: {
    marginHorizontal: Spacing.screen,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: BorderRadius.lg,
  },
  fadeBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 40,
  },
});
