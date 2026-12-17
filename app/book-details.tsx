import { emit, emitListChange } from '@/services/mascot/events';
import RatingPrompt from '@/components/rating-prompt';
import StarRating, { STAR_COLOR } from '@/components/star-rating';
import { ThemedText } from '@/components/themed-text';
import { caps } from '@/constants/text';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow } from '@/components/ui/list-row';
import { SectionHeader } from '@/components/ui/section-header';
import HorizontalBookShelf from '@/components/horizontal-book-shelf';
import { getBookType } from '@/constants/book-types';
import { BOOK_DETAILS_ICONS_3D, GENRE_ICONS_3D, Icons3D } from '@/constants/icons3d';
import { BorderRadius, clamp, Colors, Elevation, Spacing, mixHex, Overline } from '@/constants/theme';
import { Book } from '@/constants/types';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BookTag, fetchBookTags, groupTags, tagLabel } from '@/services/book-tags';
import { logError } from '@/services/errorLog';
import { BookRating, MIN_RATINGS_TO_SHOW, fetchBookRating, setMyRating } from '@/services/ratings';
import { fetchShelfPage } from '@/services/shelves';
import { supabase } from '@/services/supabaseConfig';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Reanimated, { FadeIn, ReduceMotion, SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { PressableScale } from '@/components/ui/pressable-scale';
import { StatusReward, type RewardKind } from '@/components/status-reward';
import { MascotSlot } from '@/components/mascot/mascot-slot';
import { retireNudge } from '@/services/nudges';
import { Duration, EASE_OUT, EASE_SHEET, RewardDuration } from '@/constants/motion';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { logUserActivity } from '../services/userActivity';
import { useSession } from './ctx';

type BookGenre = { slug: string; name_en: string; name_el: string };

export default function BookDetailsScreen() {
    const { t, i18n } = useTranslation();
    const router = useRouter();
    const params = useLocalSearchParams();
    const { user } = useSession();
    const colorScheme = useColorScheme() ?? 'light';
    const theme = Colors[colorScheme];
    const elevation = Elevation[colorScheme];

    const book: Book = params.book ? JSON.parse(params.book as string) : null;
    const [status, setStatus] = useState<string | null>(null);
    // The blue square peeks over "Save to wishlist" (trial 2026-12-16): only once we know the
    // book is on no list, once per visit; it hops and hides when the book gets saved.
    const [statusLoaded, setStatusLoaded] = useState(false);
    const [peekFriend, setPeekFriend] = useState<'off' | 'on' | 'leaving'>('off');
    const [coverVisible, setCoverVisible] = useState(false);
    const [genres, setGenres] = useState<BookGenre[]>([]);
    const [tags, setTags] = useState<BookTag[]>([]);
    const [rating, setRating] = useState<BookRating | null>(null);
    const [ratingPromptOpen, setRatingPromptOpen] = useState(false);
    // Nudge: on a finished book with no rating of yours, the red triangle points at the stars
    // (rare: twice per book at most, see services/nudges). Waits for the rating prompt to close.
    const [rateNudge, setRateNudge] = useState<'off' | 'on' | 'done'>('off');
    // Nudge: reading for 2+ weeks → the green friend stands on the split button and points at
    // "Mark as finished" (twice per book at most). Set once we know when it moved to Reading.
    const [finishNudge, setFinishNudge] = useState(false);
    const [addedAt, setAddedAt] = useState<string | null>(null);
    // Finished-book count for the celebration line ("That's 7 books finished").
    const [finishedCount, setFinishedCount] = useState(0);
    // Reward played when a book lands in a list (see StatusReward).
    const [reward, setReward] = useState<{ kind: RewardKind; key: number }>({ kind: 'wishlist', key: 0 });
    const reduceMotion = useReducedMotion();
    const [shelfSheetOpen, setShelfSheetOpen] = useState(false);
    const { width } = useWindowDimensions();
    // Discovery shelves at the bottom: the author's other books, and books like this one.
    const [authorBooks, setAuthorBooks] = useState<Book[]>([]);
    const [similarBooks, setSimilarBooks] = useState<Book[]>([]);

    // Average (all editions) + the reader's own rating. Refetched after a change.
    const loadRating = async (bookId: string) => {
        try { setRating(await fetchBookRating(bookId)); }
        catch (e) { void logError(e, 'book-details/rating'); }
    };
    useEffect(() => {
        if (user?.uid && book?.id) void loadRating(book.id);
    }, [user?.uid, book?.id]);
    useEffect(() => {
        if (book?.id) emit('book.opened', { bookId: book.id });
    }, [book?.id]);

    const saveRating = async (value: number | null) => {
        if (!user?.uid || !book?.id) return;
        setRating(r => r ? { ...r, mine: value } : r);
        try {
            await setMyRating(user.uid, book.id, value);
            void loadRating(book.id);
        } catch (e) { void logError(e, 'book-details/saveRating'); }
    };

    useEffect(() => {
        if (status !== 'completed' || !rating || ratingPromptOpen) return;
        if (!rating.mine) setRateNudge(n => (n === 'off' ? 'on' : n));
        else setRateNudge(n => {
            if (n === 'on' && book?.id) retireNudge(`rate-${book.id}`, RATE_NUDGE_TIMES);
            return n === 'on' ? 'done' : n;
        });
    }, [status, rating, ratingPromptOpen, book?.id]);

    useEffect(() => {
        if (status !== 'reading' || !user?.uid || !book?.id) { setFinishNudge(false); return; }
        let alive = true;
        void supabase.from('userActivity').select('createdAt').eq('userId', user.uid).eq('bookId', book.id)
            .eq('action', 'add_to_reading').order('createdAt', { ascending: false }).limit(1).maybeSingle()
            .then(({ data }) => {
                const since = data?.createdAt ?? addedAt;
                if (alive && since && Date.now() - new Date(since).getTime() > FINISH_NUDGE_DAYS * 24 * 60 * 60 * 1000) setFinishNudge(true);
            });
        return () => { alive = false; };
    }, [status, addedAt, user?.uid, book?.id]);

    useEffect(() => {
        if (!statusLoaded) return;
        if (!status) setPeekFriend(p => (p === 'off' ? 'on' : p));
        else setPeekFriend(p => (p === 'on' ? 'leaving' : p));
    }, [statusLoaded, status]);

    useEffect(() => {
        if (!user?.uid || !book?.id) return;
        const userId = user.uid;
        const bookId = book.id;

        const load = async () => {
            const { data } = await supabase.from('readingList').select('status, addedAt').eq('userId', userId).eq('bookId', bookId).maybeSingle();
            setStatus(data?.status ?? null);
            setAddedAt(data?.addedAt ?? null);
            setStatusLoaded(true);
        };
        load();

        const channel = supabase
            .channel(`rl-${userId}-${bookId}-${Date.now()}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'readingList', filter: `userId=eq.${userId}` },
                (payload: any) => {
                    if (payload.eventType === 'DELETE') setStatus(null);
                    else if (payload.new?.bookId === bookId) setStatus(payload.new.status ?? null);
                })
            .subscribe();

        return () => { supabase.removeChannel(channel); };
    }, [user?.uid, book?.id]);

    // Genre taxonomy (book_genres/genres) — source-independent, replaces the raw
    // `book.categories` for display (that column is ~81% junk "Γενικά βιβλία",
    // see issues-opportunities.md). Coverage is partial (~29% of books have a
    // genre assigned as of 2026-09-19), so this silently renders nothing when
    // a book has none yet — no loading/error state needed for a one-shot,
    // non-critical lookup like this.
    useEffect(() => {
        if (!book?.id) return;
        supabase
            .from('book_genres')
            .select('is_primary, confidence, genres(slug, name_en, name_el)')
            .eq('book_id', book.id)
            .order('is_primary', { ascending: false })
            .order('confidence', { ascending: false })
            .then(({ data }) => {
                setGenres((data ?? []).map((row: any) => row.genres).filter(Boolean));
            });
    }, [book?.id]);

    // Mood / themes / setting tags (book_tags). Most books have none yet — the
    // daily enrichment job works through the synced catalog — so the card just
    // stays hidden until a book has some.
    useEffect(() => {
        if (!book?.id) return;
        fetchBookTags(book.id)
            .then(setTags)
            .catch(e => void logError(e, 'book-details/fetchBookTags'));
    }, [book?.id]);

    // Author shelf: first author's other books. Similar shelf: the book's first subcategory
    // (most specific), else its primary genre — same RPC as the Home shelves.
    const firstAuthor = book?.authors?.[0] ?? null;
    const similarKind: 'subcategory' | 'genre' | null = book?.subcategories?.[0] ? 'subcategory' : genres[0] ? 'genre' : null;
    const similarKey = book?.subcategories?.[0] ?? genres[0]?.slug ?? null;
    useEffect(() => {
        if (!book?.id || !firstAuthor) return;
        fetchShelfPage('author', firstAuthor, 0, 12, book.id)
            .then(setAuthorBooks)
            .catch(e => void logError(e, 'book-details/authorShelf'));
    }, [book?.id, firstAuthor]);
    useEffect(() => {
        if (!book?.id || !similarKind || !similarKey) return;
        fetchShelfPage(similarKind, similarKey, 0, 12, book.id)
            .then(rows => setSimilarBooks(rows.filter(b => !b.authors?.includes(firstAuthor ?? ''))))
            .catch(e => void logError(e, 'book-details/similarShelf'));
    }, [book?.id, similarKind, similarKey, firstAuthor]);

    const openBook = (b: Book) => {
        if (user?.uid) void logUserActivity(user.uid, b.id, 'view_details', 'book_details_shelf');
        router.push({ pathname: '/book-details', params: { book: JSON.stringify(b) } });
    };

    if (!book) {
        return (
            <View style={[styles.container, { backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }]}>
                <ThemedText>{t('bookNotFound')}</ThemedText>
            </View>
        );
    }

    const setListStatus = async (next: 'wishlist' | 'reading' | 'completed') => {
        if (!user?.uid || !book?.id || status === next) return;
        const action = next === 'reading' ? 'add_to_reading' : next === 'completed' ? 'mark_completed' : 'add_to_wishlist';
        try {
            if (!status) {
                await upsertBook(book);
                await addToReadingList(user.uid, book.id, next);
            } else {
                // update (not upsert) keeps addedAt, so moving a book between
                // lists doesn't reset when it was first saved.
                const { error } = await supabase.from('readingList')
                    .update({ status: next })
                    .eq('userId', user.uid)
                    .eq('bookId', book.id);
                if (error) throw error;
            }
            setStatus(next);
            emitListChange(book.id, status, next);
            // Reward + haptic in the same frame: a light tap for wishlist/reading, a success
            // notification for finishing. The rating prompt waits until the reward has played.
            setReward(r => ({ kind: next, key: r.key + 1 }));
            if (Platform.OS !== 'web') {
                void (next === 'completed'
                    ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
                    : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
            }
            void logUserActivity(user.uid, book.id, action, 'book_details');
            if (next === 'completed') {
                // Count fetch runs while the reward plays; if it's slow or fails the card
                // just says "Book finished".
                setFinishedCount(0);
                void supabase.from('readingList')
                    .select('bookId', { count: 'exact', head: true })
                    .eq('userId', user.uid)
                    .eq('status', 'completed')
                    .then(({ count }) => { if (count) setFinishedCount(count); });
                setTimeout(() => setRatingPromptOpen(true), reduceMotion ? 300 : RewardDuration.total);
            }
        } catch (e) {
            void logError(e, 'book-details/setListStatus');
        }
    };

    const removeFromList = async () => {
        if (!user?.uid || !book?.id) return;
        await removeFromReadingList(user.uid, book.id);
        if (status === 'wishlist') emit('wishlist.updated', { bookId: book.id, added: false });
        setStatus(null);
        void logUserActivity(user.uid, book.id, 'remove_from_list', 'book_details');
    };

    const addToReadingList = async (uid: string, bookId: string, listStatus: 'reading' | 'wishlist' | 'completed') => {
        try {
            const { error } = await supabase.from('readingList').upsert(
                { userId: uid, bookId, status: listStatus, addedAt: new Date().toISOString() },
                { onConflict: 'userId,bookId' }
            );
            if (error) throw error;
        } catch (error) { void logError(error, 'book-details/addToReadingList'); }
    };

    const removeFromReadingList = async (uid: string, bookId: string) => {
        try {
            const { error } = await supabase.from('readingList').delete().eq('userId', uid).eq('bookId', bookId);
            if (error) throw error;
        } catch (error) { void logError(error, 'book-details/removeFromReadingList'); }
    };

    const upsertBook = async (book: Book): Promise<void> => {
        const {
            id,
            // ScoredBook fields
            score, matchReason, match_reason,
            // ReadingList fields that can leak when opened from profile
            addedAt, status, progressPercentage, totalReadingTimeSeconds,
            lastSessionStart, isReading, userId, bookId,
            ...bookData
        } = book as any;
        const { error } = await supabase.from('books').upsert(
            { id, ...bookData, source: 'biblionet', createdAt: new Date().toISOString() },
            { onConflict: 'id' }
        );
        if (error) void logError(error, 'book-details/upsertBook');
    };

    /* ── Derived display values ──────────────────────────────────── */

    // The three lists, with the same clay icons as the Profile shelves.
    const statusOptions = [
        { key: 'wishlist' as const, label: t('bookStatusWishlist'), caption: t('bookInWishlist'), image: Icons3D.heart },
        { key: 'reading' as const, label: t('bookStatusReading'), caption: t('bookInReading'), image: Icons3D.books },
        { key: 'completed' as const, label: t('bookStatusFinished'), caption: t('bookInFinished'), image: Icons3D.check },
    ];
    // Soft green split button (owner, 2026-12-16: the solid green was too strong): a light
    // primary tint with dark green text in light mode, a deeper tint with light green text in dark.
    const ctaFill = mixHex(theme.surface, theme.primary, colorScheme === 'dark' ? 0.24 : 0.16);
    const ctaText = colorScheme === 'dark' ? theme.primaryLight : theme.primaryDark;
    const currentStatus = statusOptions.find(o => o.key === status) ?? null;
    // The split button's main action: the next step. A finished book has none (only "Change list").
    const primaryAction = (() => {
        if (!status) return { label: t('bookSaveToWishlist'), icon: 'heart-outline' as const, next: 'wishlist' as const };
        if (status === 'wishlist') return { label: t('bookStartReading'), icon: 'book-outline' as const, next: 'reading' as const };
        if (status === 'reading') return { label: t('bookMarkFinished'), icon: 'checkmark' as const, next: 'completed' as const };
        return null;
    })();

    // What kind of book: the same 18pt clay icon + muted label as the Home Recommended card.
    // Falls back to the primary genre from the taxonomy when the subjects match no type.
    const bookType = getBookType(book);
    const typeLine = bookType
        ? { icon: bookType.icon, label: isGreekLang(i18n.language) ? bookType.el : bookType.en }
        : genres[0]
            ? { icon: GENRE_ICONS_3D[genres[0].slug] ?? Icons3D.books, label: isGreekLang(i18n.language) ? genres[0].name_el : genres[0].name_en }
            : null;

    const stats: { key: string; value: string; label: string }[] = [
        rating && rating.average != null && rating.count >= MIN_RATINGS_TO_SHOW
            ? { key: 'rating', value: rating.average.toFixed(1), label: t('bookStatRatings', { count: rating.count }) } : null,
        book.pageCount ? { key: 'pages', value: String(book.pageCount), label: t('bookStatPages') } : null,
        book.publishedYear ? { key: 'year', value: String(book.publishedYear), label: t('bookStatYear') } : null,
    ].filter((v): v is { key: string; value: string; label: string } => !!v);
    const languageInStats = stats.length < 3 && !!book.language;
    if (languageInStats) stats.push({ key: 'lang', value: book.language!.toUpperCase(), label: t('bookStatLanguage') });

    const isGreek = isGreekLang(i18n.language);
    const grouped = groupTags(tags);
    const tagRows = [
        { key: 'mood', label: t('bookTagsMood'), tags: grouped.mood },
        { key: 'theme', label: t('bookTagsThemes'), tags: grouped.theme },
        { key: 'experience', label: t('bookTagsExperience'), tags: grouped.experience },
        { key: 'storytelling', label: t('bookTagsStyle'), tags: grouped.storytelling },
    ].filter(row => row.tags.length > 0);
    const hasTags = tagRows.length > 0 || grouped.setting.length > 0 || grouped.trueStory;

    // Details: plain label/value rows (they replace the genre and subject chips).
    const detailRows = [
        genres.length > 0 ? { key: 'genre', label: t('bookGenre'), value: genres.map(g => isGreek ? g.name_el : g.name_en).join(' · ') } : null,
        book.subcategories?.length ? { key: 'subjects', label: t('bookSubjects'), value: book.subcategories.join(' · ') } : null,
        book.publisher ? { key: 'publisher', label: t('bookPublisher'), value: book.publisher } : null,
        book.language && !languageInStats ? { key: 'lang', label: t('bookStatLanguage'), value: book.language.toUpperCase() } : null,
        book.isbn ? { key: 'isbn', label: t('bookIsbn'), value: book.isbn } : null,
    ].filter((r): r is { key: string; label: string; value: string } => !!r);

    // Hero cover: clamped to screen width so it reads the same on small and large phones.
    const coverWidth = clamp(120, width * 0.38, 160);
    const coverHeight = coverWidth * 1.5; // 2:3


    /* ── Render ──────────────────────────────────────────────────── */


    return (
        <SafeAreaView edges={['bottom']} style={[styles.container, { backgroundColor: theme.background }]}>
            {/*
              ScrollView MUST be the sheet's first child (react-native-screens' iOS form-sheet
              finds its "tracking" scroll view by walking only the FIRST child at each level —
              see RNSScrollViewFinder.mm — so a sibling rendered before it, like the grabber used
              to be, makes the sheet fail to find the ScrollView at all and it never scrolls).
              The grabber is rendered after it instead, as an absolute overlay, so it stays
              visually on top without occupying the first-child slot.
            */}
            <ScrollView style={styles.scrollView} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} nestedScrollEnabled={true}>

                {/* ── Hero: one white page, no tint ─────────────── */}
                {/* The sheet stops at 92% height (see _layout.tsx), below the status bar, so
                    only room for the grabber is needed, not the top safe-area inset. */}
                <View style={styles.hero}>
                    <IconButton icon="close" variant="plain" color={theme.textMuted} accessibilityLabel={t('a11yClose')} onPress={() => router.back()} style={styles.closeButton} />

                    <Pressable
                        onPress={() => setCoverVisible(true)}
                        accessibilityRole="imagebutton"
                        accessibilityLabel={t('a11yViewCover')}
                        style={({ pressed }) => [styles.coverWrap, elevation.floating, { opacity: pressed ? 0.9 : 1 }]}
                    >
                        <Image
                            source={{ uri: book.coverUrl || undefined }}
                            style={[styles.cover, { width: coverWidth, height: coverHeight, backgroundColor: theme.border }]}
                            contentFit="cover"
                            transition={200}
                        />
                    </Pressable>

                    {/* Title — the serif is for book titles only */}
                    <ThemedText type="title2" font="serif" style={styles.title} numberOfLines={3} accessibilityRole="header">
                        {book.title}
                    </ThemedText>

                    <ThemedText type="subhead" muted style={[styles.center, styles.regular]} numberOfLines={2}>
                        {book.authors?.join(', ') || t('unknownAuthor')}
                    </ThemedText>

                    {typeLine && (
                        <View style={styles.typeLine}>
                            <Image source={typeLine.icon} style={styles.typeIcon} contentFit="contain" accessible={false} />
                            <ThemedText type="caption" muted numberOfLines={1}>{typeLine.label}</ThemedText>
                        </View>
                    )}

                    {/* Stats: big values, small labels, hairline dividers. Rating only from
                        MIN_RATINGS_TO_SHOW ratings up; language fills in when fewer than three. */}
                    {stats.length > 0 && (
                        <View style={styles.statsRow}>
                            {stats.map((st, i) => (
                                <View key={st.key} style={styles.statCell}>
                                    {i > 0 && <View style={[styles.statDivider, { backgroundColor: theme.border }]} />}
                                    <View style={styles.statValueRow}>
                                        {st.key === 'rating' && <Ionicons name="star" size={16} color={STAR_COLOR} />}
                                        <ThemedText type="title3">{st.value}</ThemedText>
                                    </View>
                                    <ThemedText type="caption" muted numberOfLines={1}>{st.label}</ThemedText>
                                </View>
                            ))}
                        </View>
                    )}
                </View>

                {/* ── Shelf action: split button + list sheet ───── */}
                {/* Left part does the next step (save → start → finish); the chevron opens a sheet
                    with every list, so any move (or removing) is one tap away. */}
                <View style={styles.statusBlock}>
                    {/* The reward plays over the status line's small icon, then fades away
                        leaving that icon in place: the book "lands" in its list. */}
                    <View style={styles.rewardAnchor} pointerEvents="none">
                        <StatusReward kind={reward.key ? reward.kind : null} playKey={reward.key} />
                    </View>
                    {currentStatus && (
                        <Reanimated.View key={currentStatus.key} entering={FadeIn.duration(Duration.fade).easing(EASE_OUT)} style={styles.statusLine}>
                            <Image source={currentStatus.image} style={styles.statusLineIcon} contentFit="contain" accessible={false} />
                            <ThemedText type="footnote" muted>{currentStatus.caption}</ThemedText>
                        </Reanimated.View>
                    )}

                    {primaryAction ? (
                        <View style={styles.splitRow}>
                            {/* Drawn first so the button covers its bottom edge; never takes touches. */}
                            {peekFriend !== 'off' && (
                                <MascotSlot
                                    id="book.cta"
                                    role="peek"
                                    friend="square"
                                    size={PEEK_SIZE}
                                    delay={700}
                                    interactive={false}
                                    away={peekFriend === 'leaving'}
                                    leaveOn="book.saved"
                                    onGone={() => setPeekFriend('off')}
                                    style={styles.peekFriend}
                                />
                            )}
                            {finishNudge && status === 'reading' && book && (
                                <MascotSlot
                                    id="book.finish"
                                    role="nudge"
                                    friend="tall"
                                    toward="left"
                                    height={56}
                                    nudge={{ key: `finish-${book.id}`, maxTimes: 2 }}
                                    whenSpent="hide"
                                    delay={900}
                                    style={styles.finishNudge}
                                />
                            )}
                            <PressableScale
                                pressedScale={0.98}
                                onPress={() => { void setListStatus(primaryAction.next); }}
                                accessibilityRole="button"
                                accessibilityLabel={primaryAction.label}
                                style={[styles.splitMain, { backgroundColor: ctaFill }]}
                            >
                                <Ionicons name={primaryAction.icon} size={18} color={ctaText} />
                                <ThemedText type="callout" numberOfLines={1} style={{ color: ctaText, fontWeight: '700' }}>{primaryAction.label}</ThemedText>
                            </PressableScale>
                            <PressableScale
                                pressedScale={0.94}
                                onPress={() => setShelfSheetOpen(true)}
                                accessibilityRole="button"
                                accessibilityLabel={t('bookChangeList')}
                                style={[styles.splitSide, { backgroundColor: ctaFill }]}
                            >
                                <Ionicons name="chevron-down" size={18} color={ctaText} />
                            </PressableScale>
                        </View>
                    ) : (
                        <PressableScale
                            pressedScale={0.98}
                            onPress={() => setShelfSheetOpen(true)}
                            accessibilityRole="button"
                            accessibilityLabel={t('bookChangeList')}
                            style={[styles.outlinePill, { borderColor: theme.border }]}
                        >
                            <ThemedText type="callout" style={{ fontWeight: '600' }}>{t('bookChangeList')}</ThemedText>
                            <Ionicons name="chevron-down" size={16} color={theme.textMuted} />
                        </PressableScale>
                    )}

                    {/* Your rating — finished books only; tap a star to change it */}
                    {status === 'completed' && (
                        <View style={styles.myRating}>
                            <ThemedText type="caption" muted>{t('ratingYours')}</ThemedText>
                            <View>
                                <StarRating value={rating?.mine ?? 0} size={26} gap={8} onChange={v => void saveRating(v)}
                                    emptyColor={mixHex(theme.surface, theme.textMuted, 0.45)} />
                                {rateNudge !== 'off' && book && (
                                    <MascotSlot
                                        id="book.stars"
                                        role="nudge"
                                        friend="triangle"
                                        toward="left"
                                        height={58}
                                        nudge={{ key: `rate-${book.id}`, maxTimes: RATE_NUDGE_TIMES }}
                                        whenSpent="hide"
                                        done={rateNudge === 'done'}
                                        style={styles.rateNudge}
                                    />
                                )}
                            </View>
                        </View>
                    )}
                </View>

                {/* ── Mood & themes: plain text, no chips ───────── */}
                {hasTags && (
                    <View style={styles.section}>
                        <SectionHeader title={t('bookTagsTitle')} image={BOOK_DETAILS_ICONS_3D.moodJar} />
                        {grouped.trueStory && (
                            <View style={styles.iconLine}>
                                <Ionicons name="ribbon-outline" size={16} color={theme.icon} />
                                <ThemedText type="subhead">{t('bookTagsTrueStory')}</ThemedText>
                            </View>
                        )}
                        {grouped.setting.length > 0 && (
                            <View style={styles.tagGroup}>
                                <ThemedText type="caption" muted style={Overline}>{caps(t('bookTagsSetting'))}</ThemedText>
                                <View style={styles.iconLine}>
                                    <Ionicons name="location-outline" size={16} color={theme.icon} />
                                    <ThemedText type="subhead" style={styles.flex}>
                                        {grouped.setting.map(tag => tagLabel(tag, isGreek)).join(' · ')}
                                    </ThemedText>
                                </View>
                            </View>
                        )}
                        {tagRows.map(row => (
                            <View key={row.key} style={styles.tagGroup}>
                                <ThemedText type="caption" muted style={Overline}>{caps(row.label)}</ThemedText>
                                <ThemedText type="subhead">
                                    {row.tags.map(tag => tagLabel(tag, isGreek)).join(' · ')}
                                </ThemedText>
                            </View>
                        ))}
                    </View>
                )}

                {/* ── About ─────────────────────────────────────── */}
                <View style={styles.section}>
                    <SectionHeader title={t('bookAbout')} image={BOOK_DETAILS_ICONS_3D.doorBook} />
                    <ThemedText type="body" style={book.description ? undefined : { color: theme.textMuted }}>
                        {book.description || t('bookNoDescription')}
                    </ThemedText>
                </View>

                {/* ── Details: label / value rows ───────────────── */}
                {detailRows.length > 0 && (
                    <View style={styles.section}>
                        <SectionHeader title={t('bookDetails')} image={BOOK_DETAILS_ICONS_3D.libraryCard} />
                        <View>
                            {detailRows.map((row, i) => (
                                <View key={row.key} style={[styles.detailRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }]}>
                                    <ThemedText type="footnote" muted style={[styles.detailLabel, styles.regular]}>{row.label}</ThemedText>
                                    <ThemedText type="subhead" style={styles.detailValue} selectable={row.key === 'isbn'}>{row.value}</ThemedText>
                                </View>
                            ))}
                        </View>
                    </View>
                )}

                {/* ── Keep discovering ──────────────────────────── */}
                {authorBooks.length > 0 && firstAuthor && (
                    <View style={styles.shelf}>
                        <SectionHeader title={t('homeMoreFromAuthor', { author: firstAuthor })} image={Icons3D.writingHand} style={styles.shelfHeader} />
                        <HorizontalBookShelf books={authorBooks} keyPrefix="bd-author" cardWidth={112} onPressBook={openBook} />
                    </View>
                )}
                {similarBooks.length > 0 && (
                    <View style={styles.shelf}>
                        <SectionHeader title={t('bookYouMayLike')} image={Icons3D.sparkles} style={styles.shelfHeader} />
                        <HorizontalBookShelf books={similarBooks} keyPrefix="bd-similar" cardWidth={112} onPressBook={openBook} />
                    </View>
                )}

            </ScrollView>

            {/* Grabber — rendered after the ScrollView, absolute, so it stays the visible top
                indicator without being the sheet's first child (see comment above). */}
            <View style={styles.grabberContainer} pointerEvents="none">
                <View style={[styles.grabber, { backgroundColor: theme.border }]} />
            </View>

            {/* ── List sheet (from the split button's chevron) ───── */}
            <Modal visible={shelfSheetOpen} transparent animationType="fade" onRequestClose={() => setShelfSheetOpen(false)}>
                <Pressable style={styles.sheetBackdrop} onPress={() => setShelfSheetOpen(false)} accessibilityLabel={t('profileCancel')}>
                    <Pressable onPress={() => {}}>
                        {/* The panel rises from the bottom edge while the backdrop fades
                            (iOS sheet curve, 300ms). Reduce motion: no rise, just the fade. */}
                        <Reanimated.View
                            entering={SlideInDown.duration(Duration.sheet).easing(EASE_SHEET).reduceMotion(ReduceMotion.System)}
                            style={[styles.sheet, { backgroundColor: theme.surface }, elevation.floating]}
                        >
                            <View style={[styles.sheetGrabber, { backgroundColor: theme.border }]} />
                            <ThemedText type="title3" font="serif" numberOfLines={1} style={styles.sheetTitle}>{book.title}</ThemedText>
                            {statusOptions.map(o => (
                                <ListRow
                                    key={o.key}
                                    title={o.label}
                                    image={o.image}
                                    trailing={status === o.key ? <Ionicons name="checkmark" size={20} color={theme.primary} /> : null}
                                    onPress={() => {
                                        setShelfSheetOpen(false);
                                        void setListStatus(o.key);
                                    }}
                                    style={[styles.sheetRow, { borderColor: status === o.key ? theme.primary : theme.border }]}
                                />
                            ))}
                            {status && (
                                <ListRow
                                    title={t('bookRemoveFromList')}
                                    icon="trash-outline"
                                    bareIcon
                                    destructive
                                    trailing={null}
                                    onPress={() => { setShelfSheetOpen(false); void removeFromList(); }}
                                    style={[styles.sheetRow, { borderColor: theme.border }]}
                                />
                            )}
                            <Button label={t('profileCancel')} variant="secondary" fullWidth onPress={() => setShelfSheetOpen(false)} style={styles.sheetCancel} />
                        </Reanimated.View>
                    </Pressable>
                </Pressable>
            </Modal>

            <RatingPrompt
                visible={ratingPromptOpen}
                finishedCount={finishedCount}
                bookTitle={book.title}
                initial={rating?.mine}
                onDone={value => { setRatingPromptOpen(false); if (value) void saveRating(value); }}
            />

            {/* ── Cover lightbox ────────────────────────────────── */}
            <Modal visible={coverVisible} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setCoverVisible(false)}>
                <Pressable
                    style={styles.lightboxBackdrop}
                    onPress={() => setCoverVisible(false)}
                    accessibilityRole="button"
                    accessibilityLabel={t('a11yClose')}
                >
                    <View style={[styles.lightboxImage, { width: width * 0.85 }]}>
                        <Image
                            source={{ uri: book.coverUrl || undefined }}
                            style={styles.fill}
                            contentFit="cover"
                            transition={200}
                        />
                    </View>
                    <View style={styles.lightboxClose}>
                        <Ionicons name="close" size={20} color="#FFFFFF" />
                    </View>
                </Pressable>
            </Modal>
        </SafeAreaView>
    );
}

const isGreekLang = (lang: string) => lang.startsWith('el');

const styles = StyleSheet.create({
    container: { flex: 1 },
    scrollView: { flex: 1 },
    scroll: { paddingBottom: Spacing.xxl },
    center: { textAlign: 'center' },
    regular: { fontWeight: '400' },
    flex: { flex: 1 },
    fill: { width: '100%', height: '100%' },

    grabberContainer: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        alignItems: 'center',
        paddingTop: Spacing.sm,
    },
    grabber: { width: 36, height: 4, borderRadius: BorderRadius.xs, opacity: 0.4 },

    // Hero
    hero: {
        paddingTop: Spacing.mdl,
        paddingHorizontal: Spacing.screen,
        alignItems: 'center',
    },
    closeButton: { alignSelf: 'flex-end', marginBottom: Spacing.xs },
    coverWrap: { borderRadius: BorderRadius.sm, marginBottom: Spacing.mdl },
    cover: { borderRadius: BorderRadius.sm },
    title: { textAlign: 'center', marginBottom: Spacing.xs },
    typeLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginTop: Spacing.smd },
    typeIcon: { width: 18, height: 18 },
    statsRow: { flexDirection: 'row', alignSelf: 'stretch', marginTop: Spacing.mdl },
    statCell: { flex: 1, alignItems: 'center', gap: Spacing.xxs, paddingHorizontal: Spacing.xs },
    statDivider: { position: 'absolute', left: 0, top: 6, bottom: 6, width: StyleSheet.hairlineWidth },
    statValueRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },

    // Shelf status
    statusBlock: { paddingHorizontal: Spacing.screen, marginTop: Spacing.xl, alignItems: 'center' },
    statusLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginBottom: Spacing.smd },
    statusLineIcon: { width: 18, height: 18 },
    rewardAnchor: { position: 'absolute', left: 0, right: 0, top: -13, alignItems: 'center', zIndex: 2 },
    splitRow: { flexDirection: 'row', gap: 2 },
    // Sits behind the main half, near its right end where the top edge is flat; the bottom
    // 12dp (the clip's straight cut) hides behind the button.
    peekFriend: { position: 'absolute', right: 58, bottom: 52 - 12 },
    // Stands on the button's right end (above the chevron), pointing back at the label.
    finishNudge: { position: 'absolute', right: 6, bottom: 52 - 3, zIndex: 1 },
    splitMain: {
        height: 52,
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        paddingLeft: Spacing.lg,
        paddingRight: Spacing.mdl,
        borderTopLeftRadius: BorderRadius.full,
        borderBottomLeftRadius: BorderRadius.full,
    },
    splitSide: {
        height: 52,
        width: 48,
        alignItems: 'center',
        justifyContent: 'center',
        paddingRight: Spacing.xxs,
        borderTopRightRadius: BorderRadius.full,
        borderBottomRightRadius: BorderRadius.full,
    },
    outlinePill: {
        height: 44,
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.xs,
        paddingHorizontal: Spacing.mdl,
        borderRadius: BorderRadius.full,
        borderWidth: 1,
    },
    myRating: { alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.md },
    // Stands just right of the stars, feet on their baseline, pointing back at them.
    rateNudge: { position: 'absolute', left: '100%', bottom: -2, marginLeft: Spacing.sm },

    // Sections: flat, separated by spacing only
    section: { paddingHorizontal: Spacing.screen, marginTop: Spacing.xl, gap: Spacing.smd },
    tagGroup: { gap: Spacing.xs },
    iconLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md, paddingVertical: Spacing.smd },
    detailLabel: { width: 96 },
    detailValue: { flex: 1, textAlign: 'right' },

    // List sheet (same look as the Profile long-press menu)
    sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.45)', justifyContent: 'flex-end' },
    sheet: {
        borderTopLeftRadius: BorderRadius.xl,
        borderTopRightRadius: BorderRadius.xl,
        paddingTop: Spacing.smd,
        paddingBottom: Spacing.xl,
        paddingHorizontal: Spacing.screen,
        gap: Spacing.sm,
    },
    sheetGrabber: { width: 36, height: 4, borderRadius: BorderRadius.xs, alignSelf: 'center', marginBottom: Spacing.smd },
    sheetTitle: { marginBottom: Spacing.smd },
    sheetRow: { borderRadius: BorderRadius.md, borderWidth: 1 },
    sheetCancel: { marginTop: Spacing.sm },

    // Discovery shelves
    shelf: { marginTop: Spacing.xl, gap: Spacing.smd },
    shelfHeader: { paddingHorizontal: Spacing.screen },

    // Lightbox
    lightboxBackdrop: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    lightboxImage: { aspectRatio: 0.67, borderRadius: BorderRadius.md, overflow: 'hidden' },
    lightboxClose: {
        position: 'absolute',
        top: 52,
        right: Spacing.mdl,
        width: 36,
        height: 36,
        borderRadius: BorderRadius.full,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0, 0, 0, 0.55)',
    },
});

const PEEK_SIZE = 72;
const RATE_NUDGE_TIMES = 2;
const FINISH_NUDGE_DAYS = 14;
