import { useSession } from '@/app/ctx';
import CompactBookGrid from '@/components/compact-book-grid';
import { ThemedText } from '@/components/themed-text';
import { Mascot } from '@/components/mascot';
import { EmptyState } from '@/components/ui/empty-state';
import { ShelfFriends } from '@/constants/mascots';
import { NavHeader } from '@/components/ui/nav-header';
import { BorderRadius, Colors, Spacing, toTransparent } from '@/constants/theme';
import { Book } from '@/constants/types';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { logError } from '@/services/errorLog';
import { supabase } from '@/services/supabaseConfig';
import { getRecommendationsForUser, getTrendingBooksByViews } from '@/services/recommendations';
import { fetchShelfPage } from '@/services/shelves';
import { logUserActivity } from '@/services/userActivity';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const PAGE_SIZE = 30;
const GRID_COLUMNS = 3;
const GRID_PADDING = 20;
const GRID_GAP = 12;

function SkeletonFooter({ borderColor }: { borderColor: string }) {
    const { width } = useWindowDimensions();
    const cardWidth = (width - GRID_PADDING * 2 - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS;
    return (
        <View style={{ paddingHorizontal: GRID_PADDING, paddingTop: Spacing.md }}>
            {[0, 1].map(row => (
                <View key={row} style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.md }}>
                    {[0, 1, 2].map(col => (
                        <View key={col} style={{ width: cardWidth }}>
                            <View style={{ width: '100%', aspectRatio: 0.7, borderRadius: BorderRadius.sm, backgroundColor: borderColor }} />
                            <View style={{ height: 11, borderRadius: BorderRadius.xs, backgroundColor: borderColor, marginTop: Spacing.sm, width: '75%' }} />
                            <View style={{ height: 9, borderRadius: BorderRadius.xs, backgroundColor: borderColor, marginTop: Spacing.xs, width: '50%' }} />
                        </View>
                    ))}
                </View>
            ))}
        </View>
    );
}

// 'genre' takes the genre slug in the `key` param (Explore's genre grid).
type ListType = 'recommendations' | 'trending' | 'genre' | 'user-reading' | 'user-wishlist' | 'user-completed';

const USER_LIST_STATUS: Partial<Record<ListType, 'reading' | 'wishlist' | 'completed'>> = {
    'user-reading': 'reading',
    'user-wishlist': 'wishlist',
    'user-completed': 'completed',
};

const EMPTY_SHELF_COPY = {
    reading: { title: 'profileNoReading', body: 'profileNoReadingHint' },
    wishlist: { title: 'profileNoWishlist', body: 'profileNoWishlistHint' },
    completed: { title: 'profileNoFinished', body: 'profileNoFinishedHint' },
} as const;

export default function BookListScreen() {
    const { user } = useSession();
    const router = useRouter();
    const { t } = useTranslation();
    const colorScheme = useColorScheme() ?? 'light';
    const theme = Colors[colorScheme];
    const params = useLocalSearchParams<{ title: string; type: ListType; key?: string }>();

    const [books, setBooks] = useState<Book[]>([]);
    const [loadingInitial, setLoadingInitial] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(true);

    const offsetRef = useRef<number>(0);
    const shownIdsRef = useRef<Set<string>>(new Set());
    const dominantLanguageRef = useRef<string | null>(null);
    const loadingMoreRef = useRef(false);

    const title = params.title || 'Books';
    const type = params.type || 'recommendations';
    const userStatus = USER_LIST_STATUS[type];

    const isUserList = type in USER_LIST_STATUS;
    const genreKey = type === 'genre' && typeof params.key === 'string' ? params.key : null;

    useEffect(() => {
        async function fetchInitial() {
            setLoadingInitial(true);
            try {
                let result: Book[] = [];
                if (userStatus && user?.uid) {
                    const { data: rlData, error } = await supabase
                        .from('readingList')
                        .select('*')
                        .eq('userId', user.uid)
                        .eq('status', userStatus);
                    if (error) throw error;
                    // Newest first: when the book entered this list (statusChangedAt,
                    // migration_45), else finish date / save date. Sorted here so it works
                    // whether or not that column exists yet.
                    const enteredAt = (r: any) => new Date(r.statusChangedAt ?? r.completedAt ?? r.addedAt ?? 0).getTime();
                    rlData?.sort((a: any, b: any) => enteredAt(b) - enteredAt(a));
                    const books = await Promise.all(
                        (rlData ?? []).map(async (row: any) => {
                            const { data } = await supabase.from('books').select('*').eq('id', row.bookId).maybeSingle();
                            return (data ?? { id: row.bookId }) as Book;
                        })
                    );
                    result = books;
                    setHasMore(false);
                } else if (type === 'recommendations' && user?.uid) {
                    result = await getRecommendationsForUser(user.uid, 250);
                } else if (type === 'trending') {
                    result = await getTrendingBooksByViews(100);
                } else if (genreKey) {
                    // Paged by the same RPC as the Home shelves (get_shelf_books).
                    result = await fetchShelfPage('genre', genreKey, 0, PAGE_SIZE);
                    offsetRef.current = result.length;
                    if (result.length < PAGE_SIZE) setHasMore(false);
                }

                // Derive dominant language from the pool to filter tier 2
                if (result.length > 0) {
                    const langCounts: Record<string, number> = {};
                    result.forEach(b => {
                        if (b.language) langCounts[b.language] = (langCounts[b.language] || 0) + 1;
                    });
                    dominantLanguageRef.current = Object.entries(langCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
                }

                shownIdsRef.current = new Set(result.map(b => b.id));
                setBooks(result);
            } catch (error) {
                void logError(error, 'book-list/fetch');
            } finally {
                setLoadingInitial(false);
            }
        }
        fetchInitial();
    }, [type, userStatus, user?.uid, genreKey]);

    const loadMore = useCallback(async () => {
        if (isUserList || loadingMoreRef.current || !hasMore || loadingInitial) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
        try {
            if (genreKey) {
                const page = await fetchShelfPage('genre', genreKey, offsetRef.current, PAGE_SIZE);
                offsetRef.current += page.length;
                if (page.length < PAGE_SIZE) setHasMore(false);
                const fresh = page.filter(b => !shownIdsRef.current.has(b.id));
                fresh.forEach(b => shownIdsRef.current.add(b.id));
                setBooks(prev => [...prev, ...fresh]);
                return;
            }
            const { data, error } = await supabase
                .from('books')
                .select('*')
                .order('popularityCount', { ascending: false })
                .range(offsetRef.current, offsetRef.current + PAGE_SIZE - 1);

            if (error) throw error;
            if (!data || data.length === 0) { setHasMore(false); return; }

            const newBooks = (data as Book[]).filter(b => {
                if (shownIdsRef.current.has(b.id)) return false;
                if (dominantLanguageRef.current && b.language && b.language !== dominantLanguageRef.current) return false;
                return true;
            });

            offsetRef.current += data.length;
            if (data.length < PAGE_SIZE) setHasMore(false);
            newBooks.forEach(b => shownIdsRef.current.add(b.id));
            setBooks(prev => [...prev, ...newBooks]);
        } catch (e) {
            void logError(e, 'book-list/loadMore');
        } finally {
            loadingMoreRef.current = false;
            setLoadingMore(false);
        }
    }, [hasMore, loadingInitial, isUserList, genreKey]);

    const handleBookPress = async (item: Book) => {
        if (user?.uid) {
            logUserActivity(user.uid, item.id, 'view_details', `list_${type}`);
        }
        router.push({
            pathname: '/book-details',
            params: {
                book: JSON.stringify(item),
                origin: type === 'user-reading' ? 'readingList' : undefined,
            },
        });
    };

    const footer = loadingMore
        ? <SkeletonFooter borderColor={theme.border} />
        : !isUserList && !hasMore && books.length > 0
        ? <View style={styles.footer}><ThemedText type="footnote" muted>{t('listSeenAll')}</ThemedText></View>
        : null;

    return (
        <SafeAreaView edges={['top', 'bottom']} style={[styles.safeArea, { backgroundColor: theme.background }]}>
            <NavHeader
                title={title}
                subtitle={loadingInitial ? undefined : (hasMore ? `${t('listBookCount', { count: books.length })}+` : t('listBookCount', { count: books.length }))}
            />

            <View style={{ flex: 1 }}>
                {loadingInitial ? (
                    <View style={styles.loadingContainer}>
                        {/* A friend bobs while the list loads: the shelf's own friend for personal lists. */}
                        <Mascot {...(userStatus ? ShelfFriends[userStatus] : { friend: 'circle' as const, pose: 'idle' as const })} size={72} idle="bob" enter="peek" delay={150} />
                        <ThemedText type="subhead" muted>{t('listFinding')}</ThemedText>
                    </View>
                ) : books.length === 0 ? (
                    userStatus ? (
                        <EmptyState
                            mascot={ShelfFriends[userStatus]}
                            title={t(EMPTY_SHELF_COPY[userStatus].title)}
                            body={t(EMPTY_SHELF_COPY[userStatus].body)}
                            action={{ label: t('emptyFindBook'), onPress: () => router.navigate('/explore') }}
                            style={styles.emptyContainer}
                        />
                    ) : (
                        <EmptyState mascot={{ friend: 'blob', pose: 'idle' }} title={t('listEmpty')} body={t('emptyListBody')} style={styles.emptyContainer} />
                    )
                ) : (
                    <CompactBookGrid
                        books={books}
                        onPressBook={handleBookPress}
                        onEndReached={loadMore}
                        onEndReachedThreshold={0.3}
                        ListFooterComponent={footer}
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
    loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.smd },
    emptyContainer: { flex: 1, justifyContent: 'center' },
    footer: { paddingVertical: Spacing.xl, alignItems: 'center' },
    fadeBottom: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: 40,
    },
});
