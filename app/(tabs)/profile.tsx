import { FriendSpot } from '@/components/mascot/friend-spot';
import { emit, emitListChange } from '@/services/mascot/events';
import { useSession } from '@/app/ctx';
import { ThemedText } from '@/components/themed-text';
import { useTranslation } from 'react-i18next';
import { TAB_BAR_CONTENT_CLEARANCE } from '@/constants/tab-bar';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow } from '@/components/ui/list-row';
import { SectionHeader } from '@/components/ui/section-header';
import { Icons3D } from '@/constants/icons3d';
import { BorderRadius, Colors, Elevation, Spacing, toTransparent } from '@/constants/theme';
import { ReadingListItem } from '@/constants/types';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { logError } from '@/services/errorLog';
import { setMyRating } from '@/services/ratings';
import { supabase } from "@/services/supabaseConfig";
import { logUserActivity } from '@/services/userActivity';
import FeedbackButton from '@/components/feedback-button';
import RatingPrompt from '@/components/rating-prompt';
import ReaderProfileCard from '@/components/reader-profile-card';
import { MascotSlot } from '@/components/mascot/mascot-slot';
import { ShelfFriends } from '@/constants/mascots';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Reanimated, { FadeOut, LayoutAnimationConfig, LinearTransition, ReduceMotion, SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { Duration, EASE_IN_OUT, EASE_SHEET, POP_IN } from '@/constants/motion';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
    ActivityIndicator,
    Animated,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    View,
} from 'react-native';

/* ── Helpers ─────────────────────────────────────────────────────── */

type ShelfKey = 'reading' | 'wishlist' | 'finished';

/* ── Shelf sub-components ───────────────────────────────────────── */

const SHELF_COVER_WIDTH = 108;

function ReadingCard({ item, theme, onPress, onLongPress }: {
    item: ReadingListItem; theme: typeof Colors.light; onPress: () => void; onLongPress: () => void;
}) {
    const { t } = useTranslation();
    const title = item.title || t('unknownTitle');
    return (
        <Pressable
            style={({ pressed }) => [{ width: SHELF_COVER_WIDTH, opacity: pressed ? 0.85 : 1 }]}
            onPress={onPress}
            onLongPress={onLongPress}
            accessibilityRole="button"
            accessibilityLabel={title}
        >
            <Image
                source={{ uri: item.coverUrl ?? undefined }}
                style={{ width: SHELF_COVER_WIDTH, aspectRatio: 2 / 3, borderRadius: BorderRadius.sm, backgroundColor: theme.border }}
                contentFit="cover"
                transition={200}
            />
            <ThemedText type="footnote" font="serif" style={{ marginTop: Spacing.sm }} numberOfLines={2}>
                {title}
            </ThemedText>
            <ThemedText type="caption" muted style={{ marginTop: Spacing.xxs }} numberOfLines={1}>
                {item.authors?.join(', ') || t('unknownAuthor')}
            </ThemedText>
        </Pressable>
    );
}

// Grey cover placeholders while the lists load (same idea as the Home shelf skeleton).
function ShelvesSkeleton({ theme }: { theme: typeof Colors.light }) {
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
    const block = theme.border;
    return (
        <Animated.View style={{ opacity: pulse }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {[0, 1].map(s => (
                <View key={s} style={{ marginTop: Spacing.lg, paddingHorizontal: Spacing.screen, gap: Spacing.smd }}>
                    <View style={{ width: 150, height: 18, borderRadius: BorderRadius.xs, backgroundColor: block }} />
                    <View style={{ flexDirection: 'row', gap: Spacing.md, overflow: 'hidden' }}>
                        {[0, 1, 2, 3].map(i => (
                            <View key={i} style={{ width: SHELF_COVER_WIDTH, aspectRatio: 2 / 3, borderRadius: BorderRadius.sm, backgroundColor: block }} />
                        ))}
                    </View>
                </View>
            ))}
        </Animated.View>
    );
}

// Motion for the shelves and the status sheet (tokens in constants/motion.ts).
const SHELF_REFLOW = LinearTransition.duration(250).easing(EASE_IN_OUT).reduceMotion(ReduceMotion.System);
const SHELF_CARD_OUT = FadeOut.duration(150);
const SHEET_IN = SlideInDown.duration(Duration.sheet).easing(EASE_SHEET).reduceMotion(ReduceMotion.System);

/* ── Main Screen ─────────────────────────────────────────────────── */

export default function ProfileScreen() {
    const { t } = useTranslation();
    const router = useRouter();
    const { user } = useSession();
    const [readingList, setReadingList] = useState<ReadingListItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [menuItem, setMenuItem] = useState<ReadingListItem | null>(null);
    // Book just marked finished from the menu — asked "How was it?".
    const [ratingFor, setRatingFor] = useState<{ bookId: string; title?: string; finished?: number } | null>(null);

    const colorScheme = useColorScheme() ?? 'light';
    const theme = Colors[colorScheme];
    const elevation = Elevation[colorScheme];

    const displayName = user?.displayName?.trim() ?? '';

    const scrollRef = useRef<ScrollView>(null);
    const sectionY = useRef<Record<ShelfKey, number>>({ reading: 0, wishlist: 0, finished: 0 });
    const scrollToSection = (key: ShelfKey) => {
        scrollRef.current?.scrollTo({ y: Math.max(0, sectionY.current[key] - Spacing.md), animated: true });
    };

    /* ── Data fetching ─────────────────────────────────────────── */

    // Skeleton only on the first load. Later reloads (realtime, after a move) keep the
    // shelves on screen so a moved book can glide out of one shelf and into another.
    const loadedOnce = useRef(false);
    const loadReadingList = useCallback(async () => {
        if (!user?.uid) return;
        if (!loadedOnce.current) setLoading(true);
        try {
            const { data: rlData, error } = await supabase
                .from('readingList')
                // '*' rather than a column list, so the screen keeps working whether or not
                // statusChangedAt (migration_45) exists yet.
                .select('*')
                .eq('userId', user.uid);
            if (error) throw error;
            const itemsWithDetails = await Promise.all(
                (rlData ?? []).map(async (row: any) => {
                    const bookDetails = await getBookDetails(row.bookId);
                    return { ...row, ...bookDetails };
                })
            );
            setReadingList(itemsWithDetails as ReadingListItem[]);
        } catch (err) {
            void logError(err, 'profile/loadReadingList');
        } finally {
            loadedOnce.current = true;
            setLoading(false);
        }
    }, [user?.uid]);

    // Load once (on mount / when the user becomes available) and otherwise rely
    // on the realtime subscription below to keep the list in sync — NOT on
    // focus, which used to force a full reload every time this screen regained
    // focus (e.g. closing book-details). Requires readingList to have
    // REPLICA IDENTITY FULL (sql/migration_09) so realtime DELETEs are caught.
    useEffect(() => { loadReadingList(); }, [loadReadingList]);

    useEffect(() => {
        if (!user?.uid) return;
        const channel = supabase
            .channel(`reading-list-${user.uid}-${Date.now()}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'readingList', filter: `userId=eq.${user.uid}` },
                () => { loadReadingList(); })
            .subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [user?.uid, loadReadingList]);

    const getBookDetails = async (bookId: string) => {
        const { data, error } = await supabase.from('books').select('*').eq('id', bookId).maybeSingle();
        if (error) void logError(error, 'profile/getBookDetails');
        if (data) return data;
        return { id: bookId };
    };

    /* ── Derived data ──────────────────────────────────────────── */

    // Newest first in every shelf: when the book entered this list (statusChangedAt),
    // falling back to the finish date / save date for rows without it.
    const enteredAt = (item: ReadingListItem) =>
        new Date(item.statusChangedAt ?? item.completedAt ?? item.addedAt ?? 0).getTime();
    const newestFirst = (a: ReadingListItem, b: ReadingListItem) => enteredAt(b) - enteredAt(a);
    const readingBooks = readingList.filter(item => item.status === 'reading').sort(newestFirst);
    const wishlistBooks = readingList.filter(item => item.status === 'wishlist').sort(newestFirst);
    const finishedBooks = readingList.filter(item => item.status === 'completed').sort(newestFirst);

    /* ── Navigation helper ─────────────────────────────────────── */

    const navigateToBook = (item: any) => {
        const bookId = item.bookId || item.id;
        if (user?.uid) {
            logUserActivity(user.uid, bookId, "view_details", "profile");
        }
        const sanitizeForJson = (value: any): any => {
            if (value === null || value === undefined) return value;
            if (typeof value === 'function') return undefined;
            if (
                typeof value === 'object' &&
                typeof value.seconds === 'number' &&
                typeof value.nanoseconds === 'number'
            ) {
                return value.seconds * 1000 + Math.round(value.nanoseconds / 1e6);
            }
            if (value instanceof Date) return value.getTime();
            if (Array.isArray(value)) return value.map(sanitizeForJson);
            if (typeof value === 'object') {
                const out: Record<string, any> = {};
                for (const key of Object.keys(value)) {
                    const sanitized = sanitizeForJson(value[key]);
                    if (sanitized !== undefined) out[key] = sanitized;
                }
                return out;
            }
            return value;
        };

        const bookParam = sanitizeForJson({ ...item, id: bookId });
        router.push({
            pathname: "/book-details",
            params: {
                book: JSON.stringify(bookParam),
                origin: item.status === 'reading' ? 'readingList' : undefined,
            },
        });
    };

    /* ── Status menu handler ───────────────────────────────────── */

    const handleStatusChange = async (newStatus: 'wishlist' | 'reading' | 'completed' | null) => {
        if (!menuItem || !user?.uid) return;
        const bookId = menuItem.bookId || (menuItem as any).id;
        setMenuItem(null);
        if (!bookId) return;
        try {
            if (newStatus === null) {
                const { error } = await supabase.from('readingList').delete().eq('userId', user.uid).eq('bookId', bookId);
                if (error) throw error;
                logUserActivity(user.uid, bookId, 'remove_from_list', 'profile');
                if (menuItem.status === 'wishlist') emit('wishlist.updated', { bookId, added: false });
            } else {
                const { error } = await supabase.from('readingList').update({ status: newStatus }).eq('userId', user.uid).eq('bookId', bookId);
                if (error) throw error;
                const action = newStatus === 'reading' ? 'add_to_reading'
                    : newStatus === 'completed' ? 'mark_completed'
                    : 'add_to_wishlist';
                logUserActivity(user.uid, bookId, action, 'profile');
                emitListChange(bookId, menuItem.status, newStatus);
                if (newStatus === 'completed') {
                    // The list may not have refreshed yet, so count this book in by hand.
                    const finished = finishedBooks.filter(b => (b.bookId || (b as any).id) !== bookId).length + 1;
                    setRatingFor({ bookId, title: menuItem.title, finished });
                }
            }
        } catch (e) {
            void logError(e, 'profile/updateStatus');
        }
    };

    /* ── Guards ─────────────────────────────────────────────────── */

    if (!user) {
        return (
            <View style={{ flex: 1, backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }}>
                <ActivityIndicator color={theme.tint} />
            </View>
        );
    }

    /* ── Render ─────────────────────────────────────────────────── */

    const shelves = [
        { key: 'reading' as ShelfKey, title: t('profileCurrentlyReading'), label: t('profileReading'), type: 'user-reading', status: 'reading' as const, items: readingBooks, empty: t('profileNoReadingHint') },
        { key: 'wishlist' as ShelfKey, title: t('profileYourWishlist'), label: t('profileWishlist'), type: 'user-wishlist', status: 'wishlist' as const, items: wishlistBooks, empty: t('profileNoWishlistHint') },
        { key: 'finished' as ShelfKey, title: t('profileCompletedBooks'), label: t('profileFinished'), type: 'user-completed', status: 'completed' as const, items: finishedBooks, empty: t('profileNoFinishedHint') },
    ];

    const menuOptions = [
        { status: 'wishlist' as const, image: Icons3D.heart, label: t('profileMoveToWishlist') },
        { status: 'reading' as const, image: Icons3D.books, label: t('profileMoveToReading') },
        { status: 'completed' as const, image: Icons3D.check, label: t('profileMarkFinished') },
    ].filter(o => o.status !== menuItem?.status);
    // Menu rows: thin border, no tinted fill (Notion-like, same as the cards).
    const menuRowStyle = { borderRadius: BorderRadius.md, borderWidth: 1, borderColor: theme.border };

    return (
        <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: theme.background }}>
            <View style={{ flex: 1 }}>
            <ScrollView
                ref={scrollRef}
                contentContainerStyle={{ paddingBottom: TAB_BAR_CONTENT_CLEARANCE }}
                showsVerticalScrollIndicator={false}
            >
                {/* ── Identity header: name + "My Library", feedback and settings as bare
                    icons on the right. No avatar (there is no photo upload, so an initial
                    circle was just noise). Plain background, no tinted hero. ── */}
                <View style={{ paddingHorizontal: Spacing.screen, paddingTop: Spacing.md }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                        {/* Friends test mode only (constants/mascot-dev.ts): the triangle beside the name, like Home's greeting. */}
                        <FriendSpot friend="triangle" kind="point" height={52} style={{ marginRight: Spacing.sm }} />
                        <View style={{ flex: 1, gap: Spacing.xxs }}>
                            <ThemedText type="title1" accessibilityRole="header" numberOfLines={1}>
                                {displayName || t('profileYourLibrary')}
                            </ThemedText>
                            {displayName ? (
                                <ThemedText type="subhead" muted numberOfLines={1}>{t('profileYourLibrary')}</ThemedText>
                            ) : null}
                        </View>
                        <FeedbackButton />
                        <IconButton
                            icon="settings-outline"
                            variant="plain"
                            size={40}
                            color={theme.textMuted}
                            accessibilityLabel={t('settingsTitle')}
                            onPress={() => router.push('/settings')}
                        />
                    </View>

                    {/* ── Counts: three plain numbers, one per list ── */}
                    <View style={[{
                        flexDirection: 'row',
                        backgroundColor: theme.surface,
                        borderRadius: BorderRadius.md,
                        marginTop: Spacing.lg,
                    }, elevation.outline]}>
                        {shelves.map((col, i) => (
                            <React.Fragment key={col.key}>
                                {i > 0 && <View style={{ width: StyleSheet.hairlineWidth, height: 36, alignSelf: 'center', backgroundColor: theme.border }} />}
                                <Pressable
                                    onPress={() => scrollToSection(col.key)}
                                    accessibilityRole="button"
                                    accessibilityLabel={`${col.label}: ${loading ? '' : col.items.length}`}
                                    style={({ pressed }) => ({ flex: 1, alignItems: 'center', paddingVertical: Spacing.smd, paddingHorizontal: Spacing.xs, opacity: pressed ? 0.7 : 1 })}
                                >
                                    <ThemedText type="title2">
                                        {loading ? '–' : col.items.length}
                                    </ThemedText>
                                    <ThemedText type="caption" muted>
                                        {col.label}
                                    </ThemedText>
                                </Pressable>
                            </React.Fragment>
                        ))}
                    </View>
                </View>

                {loading && <ShelvesSkeleton theme={theme} />}

                {!loading && (
                    // No pop-in for the covers that are there when the page first appears.
                    <LayoutAnimationConfig skipEntering>
                        {/* ── Reader type + stats ───────────────── */}
                        <ReaderProfileCard refreshKey={readingList} />

                        {/* ── Reading / Wishlist / Finished shelves ─ */}
                        {shelves.map(shelf => (
                            <View
                                key={shelf.key}
                                style={{ marginTop: Spacing.lg }}
                                onLayout={(e) => { sectionY.current[shelf.key] = e.nativeEvent.layout.y; }}
                            >
                                <SectionHeader
                                    title={shelf.title}
                                    // Friends test mode only (constants/mascot-dev.ts): tall points at the Reading title, blob idles by Finished.
                                    accessory={shelf.status === 'reading' ? <FriendSpot friend="tall" kind="point" toward="left" height={52} />
                                        : shelf.status === 'completed' ? <FriendSpot friend="blob" kind="stroll" height={52} /> : undefined}
                                    actionLabel={t('seeAll')}
                                    onAction={() => router.push({ pathname: '/book-list', params: { title: shelf.title, type: shelf.type } })}
                                    style={{ paddingHorizontal: Spacing.screen, marginBottom: Spacing.smd }}
                                />
                                {shelf.items.length === 0 ? (
                                    // Empty shelf: its friend, one calm line and a way to find a book.
                                    <View style={{ marginHorizontal: Spacing.screen, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: theme.border }}>
                                        {/* Nudge: the shelf's friend points at "Find a book" (a few times ever, then just stands there). */}
                                        <MascotSlot id={`profile.shelf.${shelf.status}`} role="nudge" friend={ShelfFriends[shelf.status].friend} toward="right" height={72}
                                            nudge={{ key: `shelf-${shelf.status}`, maxTimes: 3 }} delay={500} />
                                        <View style={{ flex: 1, alignItems: 'flex-start', gap: Spacing.sm }}>
                                            <ThemedText type="subhead" muted>{shelf.empty}</ThemedText>
                                            <Button label={t('emptyFindBook')} variant="secondary" size="md" onPress={() => router.navigate('/explore')} />
                                        </View>
                                    </View>
                                ) : (
                                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: Spacing.screen, gap: Spacing.md }}>
                                        {shelf.items.map((item) => (
                                            // A moved book fades out of its old shelf and pops into the
                                            // new one; the covers around it slide over to close or open
                                            // the gap (transform only, on the UI thread).
                                            <Reanimated.View
                                                key={item.bookId || item.id}
                                                entering={POP_IN}
                                                exiting={SHELF_CARD_OUT}
                                                layout={SHELF_REFLOW}
                                            >
                                                <ReadingCard
                                                    item={item}
                                                    theme={theme}
                                                    onPress={() => navigateToBook(item)}
                                                    onLongPress={() => setMenuItem(item)}
                                                />
                                            </Reanimated.View>
                                        ))}
                                    </ScrollView>
                                )}
                            </View>
                        ))}
                    </LayoutAnimationConfig>
                )}

            </ScrollView>

            {/* Top fade: the SafeAreaView already keeps content below the status
                bar, so this only softens the hard edge content scrolls under. */}
            <LinearGradient
                colors={[theme.background, toTransparent(theme.background)]}
                pointerEvents="none"
                style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 28 }}
            />

            <LinearGradient
                colors={[toTransparent(theme.background), theme.background]}
                locations={[0, 0.8]}
                start={{ x: 0, y: 0 }}
                end={{ x: 0, y: 1 }}
                pointerEvents="none"
                style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 40 }}
            />
            </View>

            <RatingPrompt
                visible={!!ratingFor}
                bookTitle={ratingFor?.title}
                finishedCount={ratingFor?.finished}
                onDone={value => {
                    const target = ratingFor;
                    setRatingFor(null);
                    if (value && target && user?.uid) {
                        setMyRating(user.uid, target.bookId, value).catch(e => void logError(e, 'profile/saveRating'));
                    }
                }}
            />

            {/* ── Status Menu Modal ─────────────────────────────── */}
            <Modal
                visible={!!menuItem}
                transparent
                animationType="fade"
                onRequestClose={() => setMenuItem(null)}
            >
                <Pressable
                    style={{ flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.45)', justifyContent: 'flex-end' }}
                    onPress={() => setMenuItem(null)}
                    accessibilityLabel={t('profileCancel')}
                >
                    <Pressable onPress={() => {}}>
                        {/* Rises from the bottom while the backdrop fades (same as the book page's list sheet). */}
                        <Reanimated.View entering={SHEET_IN} style={[{
                            backgroundColor: theme.surface,
                            borderTopLeftRadius: BorderRadius.xl,
                            borderTopRightRadius: BorderRadius.xl,
                            paddingTop: Spacing.smd,
                            paddingBottom: Spacing.xl,
                            paddingHorizontal: Spacing.screen,
                            gap: Spacing.sm,
                        }, elevation.floating]}>
                            {/* Grabber */}
                            <View style={{
                                width: 36,
                                height: 4,
                                borderRadius: BorderRadius.xs,
                                backgroundColor: theme.border,
                                alignSelf: 'center',
                                marginBottom: Spacing.smd,
                            }} />

                            <ThemedText type="title3" font="serif" style={{ marginBottom: Spacing.smd }} numberOfLines={1}>
                                {menuItem?.title || 'Book'}
                            </ThemedText>

                            {menuOptions.map(o => (
                                <ListRow
                                    key={o.status}
                                    title={o.label}
                                    image={o.image}
                                    trailing={null}
                                    onPress={() => handleStatusChange(o.status)}
                                    style={menuRowStyle}
                                />
                            ))}
                            <ListRow
                                title={t('profileRemoveFromList')}
                                icon="trash-outline"
                                bareIcon
                                destructive
                                trailing={null}
                                onPress={() => handleStatusChange(null)}
                                style={menuRowStyle}
                            />

                            <Button
                                label={t('profileCancel')}
                                variant="secondary"
                                fullWidth
                                onPress={() => setMenuItem(null)}
                                style={{ marginTop: Spacing.sm }}
                            />
                        </Reanimated.View>
                    </Pressable>
                </Pressable>
            </Modal>

        </SafeAreaView>
    );
}
