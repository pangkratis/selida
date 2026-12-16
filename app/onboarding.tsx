import { useSession } from '@/app/ctx';
import HorizontalBookShelf from '@/components/horizontal-book-shelf';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { SectionHeader } from '@/components/ui/section-header';
import { caps } from '@/constants/text';
import { AccentPalette, BorderRadius, Spacing, mixHex, onAccent, roundedFont, Overline } from '@/constants/theme';
import { Book } from '@/constants/types';
import { useTheme } from '@/hooks/use-theme';
import { logEvent } from '@/services/analytics';
import { logError } from '@/services/errorLog';
import { getTrendingBooksByViews, invalidateRecommendationsCache } from '@/services/recommendations';
import { supabase } from '@/services/supabaseConfig';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ActivityIndicator,
    BackHandler,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    TextInput,
    View,
    useWindowDimensions,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

type AddedBook = {
    bookId: string;
    status: string;
    title?: string;
    coverUrl?: string | null;
    authors?: string[];
};

type GenreOption = { slug: string; name_en: string; name_el: string; book_count: number };
type SubcategoryOption = { name: string; book_count: number };
type Topic = { key: string; label: string };

// Genres need this many books to be offered: a chip that leads to a near-empty
// shelf is worse than no chip.
const MIN_GENRE_BOOKS = 20;
const MIN_TOPICS = 3;

// 0 = welcome, 1 = topics, 2 = books (optional), 3 = recap.
type Step = 0 | 1 | 2 | 3;
const LAST_STEP = 3;
// One accent for the whole flow, the same as sign-in and sign-up before it.
const ACCENT = AccentPalette[1];


export default function OnboardingScreen() {
    const { t, i18n } = useTranslation();
    const { user } = useSession();
    const router = useRouter();
    const { scheme: colorScheme, colors: theme, elevation } = useTheme();
    const { width } = useWindowDimensions();

    const [step, setStep] = useState<Step>(0);
    const [searchText, setSearchText] = useState('');
    const [searchResults, setSearchResults] = useState<Book[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [addedBooks, setAddedBooks] = useState<AddedBook[]>([]);
    const [genres, setGenres] = useState<GenreOption[]>([]);
    const [subcategories, setSubcategories] = useState<SubcategoryOption[]>([]);
    // Keys are 'g:<slug>' for genres and 's:<name>' for subcategories, so a
    // genre and a subcategory can never collide.
    const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
    const [trendingBooks, setTrendingBooks] = useState<Book[]>([]);
    const [isCompleting, setIsCompleting] = useState(false);
    const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const scrollRef = useRef<ScrollView>(null);

    const gridGap = Spacing.smd;
    const columns = 3;
    const cardWidth = (width - Spacing.screen * 2 - gridGap * (columns - 1)) / columns;
    const isActiveSearch = searchText.trim().length > 0;

    // Genres first, then subcategories, shown as one list of topics. The
    // user sees a single set of tags; they're stored separately on save.
    const topics = useMemo<Topic[]>(() => {
        const isGreek = i18n.language.startsWith('el');
        const genreTopics = genres.map(g => ({
            key: `g:${g.slug}`,
            label: isGreek ? g.name_el : g.name_en,
        }));
        const subTopics = subcategories.map(s => ({ key: `s:${s.name}`, label: s.name }));
        return [...genreTopics, ...subTopics];
    }, [genres, subcategories, i18n.language]);

    const selectedTopics = useMemo(
        () => topics.filter(topic => selectedKeys.includes(topic.key)),
        [topics, selectedKeys],
    );

    useEffect(() => {
        const load = async () => {
            const [genreResult, subResult, trending] = await Promise.all([
                supabase.rpc('get_browsable_genres', { p_min_books: MIN_GENRE_BOOKS }),
                supabase.rpc('get_onboarding_subcategories', { p_limit: 20 }),
                getTrendingBooksByViews(20),
            ]);
            if (genreResult.error) void logError(genreResult.error, 'onboarding/genres');
            else if (genreResult.data) setGenres(genreResult.data as GenreOption[]);
            if (subResult.error) void logError(subResult.error, 'onboarding/subcategories');
            else if (subResult.data) setSubcategories(subResult.data);
            setTrendingBooks(trending);
        };
        load();
    }, []);

    useEffect(() => {
        if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
        if (!searchText.trim()) { setSearchResults([]); return; }

        searchTimeoutRef.current = setTimeout(async () => {
            setIsSearching(true);
            try {
                const { data, error } = await supabase.rpc('search_books', { p_query: searchText.trim(), p_limit: 12 });
                if (error) throw error;
                setSearchResults(((data ?? []) as any[]).map(row => ({
                    ...row,
                    authors: row.authors ?? [],
                    categories: row.categories ?? [],
                    description: row.description ?? '',
                    edition: row.edition ?? '',
                    isActive: row.isActive ?? true,
                    popularityCount: row.popularityCount ?? 0,
                    publisher: row.publisher ?? '',
                    lastFetchedAt: row.lastFetchedAt ? new Date(row.lastFetchedAt) : new Date(),
                })));
            } catch (error) {
                void logError(error, 'onboarding/search');
                setSearchResults([]);
            } finally {
                setIsSearching(false);
            }
        }, 400);

        return () => { if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current); };
    }, [searchText]);

    useEffect(() => {
        if (!user?.uid) return;
        const userId = user.uid;

        const loadReadingList = async () => {
            const { data: rlData } = await supabase
                .from('readingList').select('bookId, status').eq('userId', userId);
            const items: AddedBook[] = await Promise.all(
                (rlData ?? []).map(async (row: any) => {
                    const item: AddedBook = { bookId: row.bookId, status: row.status };
                    try {
                        const { data: bookData } = await supabase
                            .from('books').select('title, coverUrl, authors').eq('id', row.bookId).maybeSingle();
                        if (bookData) {
                            item.title = bookData.title;
                            item.coverUrl = bookData.coverUrl;
                            item.authors = bookData.authors;
                        }
                    } catch { /* book details unavailable */ }
                    return item;
                })
            );
            setAddedBooks(items);
        };

        loadReadingList();

        const channel = supabase
            .channel(`onboarding-rl-${userId}-${Date.now()}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'readingList', filter: `userId=eq.${userId}` },
                () => { loadReadingList(); })
            .subscribe();

        return () => { supabase.removeChannel(channel); };
    }, [user?.uid]);

    // Onboarding funnel, step 1 of 3. Fired once on mount so the denominator
    // exists: without it, someone who opens this screen and quits is
    // indistinguishable from someone who never reached it.
    useEffect(() => {
        logEvent('onboarding_started', 'onboarding');
    }, []);

    // Step 2 of 3. Next on the topics step only unlocks at MIN_TOPICS picks, so
    // this is the gate people get stuck behind.
    const gateLogged = useRef(false);
    useEffect(() => {
        if (gateLogged.current || selectedKeys.length < MIN_TOPICS) return;
        gateLogged.current = true;
        logEvent('onboarding_gate_reached', 'onboarding', {
            topicCount: selectedKeys.length,
        });
    }, [selectedKeys.length]);

    // Android back button walks back through the steps instead of leaving.
    useEffect(() => {
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (step === 0) return false;
            setStep(s => (s - 1) as Step);
            return true;
        });
        return () => sub.remove();
    }, [step]);

    useEffect(() => {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
    }, [step]);

    const toggleTopic = (key: string) => {
        setSelectedKeys(prev =>
            prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
        );
    };

    const handleBookPress = (book: Book) => {
        router.push({ pathname: '/book-details', params: { book: JSON.stringify(book) } });
    };

    const completeOnboarding = async () => {
        if (!user?.uid || isCompleting) return;
        setIsCompleting(true);
        try {
            const preferredGenres = selectedKeys.filter(k => k.startsWith('g:')).map(k => k.slice(2));
            const preferredSubcategories = selectedKeys.filter(k => k.startsWith('s:')).map(k => k.slice(2));
            const { error } = await supabase.from('users').update({
                onboardingComplete: true,
                preferredGenres,
                preferredSubcategories,
            }).eq('id', user.uid);
            if (error) throw error;
            // Drop any pool cached before these picks existed, so they take
            // effect on the first home screen load.
            invalidateRecommendationsCache(user.uid);

            // Final step of the onboarding funnel — see onboarding_started
            // and onboarding_gate_reached for the two steps before it.
            logEvent('onboarding_complete', 'onboarding', {
                topicCount: selectedKeys.length,
                booksAdded: addedBooks.length,
            });

            router.replace('/');
        } catch (err) {
            void logError(err, 'onboarding/completeOnboarding');
            setIsCompleting(false);
        }
    };

    if (!user) {
        return (
            <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color={ACCENT} />
                </View>
            </SafeAreaView>
        );
    }

    const isDark = colorScheme === 'dark';
    const softTint = (ratio = isDark ? 0.22 : 0.14) => mixHex(theme.surface, ACCENT, ratio);
    const topicsMissing = Math.max(MIN_TOPICS - selectedKeys.length, 0);
    // Unfilled progress segments: visible on both themes.
    const track = mixHex(theme.surface, theme.textMuted, isDark ? 0.3 : 0.2);
    // Small accent text (eyebrow, edit links) is pulled toward the text colour for contrast.
    const ink = mixHex(ACCENT, theme.text, isDark ? 0.1 : 0.4);

    /* ── Bottom button, per step ───────────────────────────────────── */
    const primary = (() => {
        switch (step) {
            case 0: return { label: t('obIntroStart'), enabled: true, onPress: () => setStep(1) };
            case 1: return {
                label: topicsMissing > 0 ? t('obTopicsPickMore', { count: topicsMissing }) : t('obNextToBooks'),
                enabled: topicsMissing === 0,
                onPress: () => setStep(2),
            };
            case 2: return {
                label: addedBooks.length > 0 ? t('obNextToRecap') : t('obBooksSkip'),
                enabled: true,
                onPress: () => setStep(3),
            };
            default: return {
                label: isCompleting ? t('loading') : t('obRecapFinish'),
                enabled: !isCompleting,
                onPress: completeOnboarding,
            };
        }
    })();

    /* ── Top bar: back + progress ──────────────────────────────────── */
    const topBar = (
        <View style={styles.topBar}>
            <View style={styles.topBarRow}>
                {step > 0 ? (
                    <IconButton
                        icon="chevron-back"
                        variant="plain"
                        accessibilityLabel={t('obBack')}
                        onPress={() => setStep(s => (s - 1) as Step)}
                        color={theme.text}
                        style={styles.backButton}
                    />
                ) : <View />}
                <ThemedText type="caption" muted numberOfLines={1} style={styles.stepLabel}>
                    {caps(step === 0 ? t('obWelcomeLabel') : t('obStepOf', { step, total: LAST_STEP }))}
                </ThemedText>
            </View>
            <View style={styles.progressRow} accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: LAST_STEP, now: step }}>
                {[0, 1, 2, 3].map(i => (
                    <View
                        key={i}
                        style={[styles.progressSegment, { backgroundColor: i <= step ? ACCENT : track }]}
                    />
                ))}
            </View>
        </View>
    );

    const heading = (eyebrow: string, title: string, body: string) => (
        <View style={styles.headingBlock}>
            <ThemedText type="caption" style={[styles.eyebrow, { color: ink }]}>{caps(eyebrow)}</ThemedText>
            <ThemedText type="title1">{title}</ThemedText>
            <ThemedText type="body" muted>{body}</ThemedText>
        </View>
    );

    const iconBadge = (icon: React.ComponentProps<typeof Ionicons>['name']) => (
        <View style={[styles.iconBadge, { backgroundColor: softTint() }]}>
            <Ionicons name={icon} size={20} color={ACCENT} />
        </View>
    );

    /* ── Step 0: welcome ───────────────────────────────────────────── */
    const introSteps = [
        { icon: 'pricetags' as const, title: t('obIntroStep1Title'), text: t('obIntroStep1Text') },
        { icon: 'library' as const, title: t('obIntroStep2Title'), text: t('obIntroStep2Text') },
        { icon: 'sparkles' as const, title: t('obIntroStep3Title'), text: t('obIntroStep3Text') },
    ];
    const renderIntro = () => (
        <>
            <View style={styles.introHero}>
                <Image
                    source={require('../assets/images/selida-mark.png')}
                    style={{ width: 120, height: 120 * (600 / 1040) }}
                    contentFit="contain"
                    accessibilityIgnoresInvertColors
                />
            </View>
            {heading(t('obIntroEyebrow'), t('obIntroTitle'), t('obIntroBody'))}

            <SectionHeader title={t('obIntroHowTitle')} style={styles.sectionHeader} />
            <View style={styles.list}>
                {introSteps.map(item => (
                    <Card key={item.title} style={styles.introItem}>
                        {iconBadge(item.icon)}
                        <View style={styles.flex}>
                            <ThemedText type="callout">{item.title}</ThemedText>
                            <ThemedText type="subhead" muted style={styles.introItemText}>{item.text}</ThemedText>
                        </View>
                    </Card>
                ))}
            </View>
            <View style={styles.noteRow}>
                <Ionicons name="time-outline" size={16} color={theme.textMuted} />
                <ThemedText type="footnote" muted style={styles.flex}>{t('obIntroTime')}</ThemedText>
            </View>
        </>
    );

    /* ── Step 1: topics ────────────────────────────────────────────── */
    const renderTopics = () => (
        <>
            {heading(t('obTopicsEyebrow'), t('obTopicsTitle'), t('obTopicsBody'))}
            <View style={[styles.counter, { backgroundColor: softTint(isDark ? 0.2 : 0.12) }]}>
                <Ionicons
                    name={topicsMissing === 0 ? 'checkmark-circle' : 'ellipse-outline'}
                    size={18}
                    color={topicsMissing === 0 ? theme.tabFinished : ACCENT}
                />
                <ThemedText type="subhead" style={styles.flex}>
                    {topicsMissing === 0
                        ? t('obTopicsDone', { count: selectedKeys.length })
                        : t('obTopicsProgress', { count: selectedKeys.length, total: MIN_TOPICS })}
                </ThemedText>
                {selectedKeys.length > 0 && (
                    <Button
                        label={t('obTopicsClear')}
                        variant="ghost"
                        size="md"
                        color={ink}
                        onPress={() => setSelectedKeys([])}
                        style={styles.clearButton}
                    />
                )}
            </View>
            {topics.length === 0 ? (
                <ActivityIndicator style={{ marginTop: Spacing.xl }} color={ACCENT} />
            ) : (
                <View style={styles.chipsWrap}>
                    {topics.map(topic => {
                        const selected = selectedKeys.includes(topic.key);
                        return (
                            <Chip
                                key={topic.key}
                                label={topic.label}
                                color={ACCENT}
                                selected={selected}
                                icon={selected ? 'checkmark' : undefined}
                                onPress={() => toggleTopic(topic.key)}
                            />
                        );
                    })}
                </View>
            )}
        </>
    );

    /* ── Step 2: books ─────────────────────────────────────────────── */
    const renderBooks = () => (
        <>
            {heading(t('obBooksEyebrow'), t('obBooksTitle'), t('obBooksBody'))}

            <View style={styles.howTo}>
                {[t('obBooksHow1'), t('obBooksHow2', { button: t('bookSaveToWishlist') })].map((line, i) => (
                    <View key={i} style={styles.howToRow}>
                        <View style={[styles.howToNum, { backgroundColor: ACCENT }]}>
                            <ThemedText type="caption" style={{ color: onAccent(ACCENT) }}>{i + 1}</ThemedText>
                        </View>
                        <ThemedText type="subhead" style={styles.flex}>{line}</ThemedText>
                    </View>
                ))}
            </View>

            <View style={[styles.searchBar, { backgroundColor: theme.surface, borderColor: theme.border }, elevation.card]}>
                <Ionicons name="search" size={18} color={theme.icon} />
                <TextInput
                    style={[styles.searchInput, { color: theme.text, fontFamily: roundedFont('400') }]}
                    placeholder={t('onboardingSearchPlaceholder')}
                    placeholderTextColor={theme.textMuted}
                    value={searchText}
                    onChangeText={setSearchText}
                    returnKeyType="search"
                    accessibilityLabel={t('onboardingSearchPlaceholder')}
                    maxFontSizeMultiplier={1.5}
                />
                {searchText.length > 0 && (
                    <IconButton
                        icon="close-circle"
                        variant="plain"
                        size={28}
                        accessibilityLabel={t('a11yClose')}
                        onPress={() => { setSearchText(''); setSearchResults([]); }}
                    />
                )}
            </View>

            {addedBooks.length > 0 && (
                <View style={styles.section}>
                    <SectionHeader title={t('onboardingYourBooks', { count: addedBooks.length })} />
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.addedBooksRow}>
                        {addedBooks.map(item => (
                            <View key={item.bookId} style={styles.addedBookCard}>
                                <View style={[styles.coverFrame, elevation.card]}>
                                    <Image
                                        source={{ uri: item.coverUrl || undefined }}
                                        style={[styles.addedBookCover, { backgroundColor: theme.border }]}
                                        contentFit="cover"
                                        transition={200}
                                        accessibilityLabel={item.title || t('untitled')}
                                    />
                                </View>
                                <ThemedText type="caption" font="serif" numberOfLines={1}>
                                    {item.title || t('untitled')}
                                </ThemedText>
                            </View>
                        ))}
                    </ScrollView>
                </View>
            )}

            {isActiveSearch && isSearching && (
                <View style={styles.searchingContainer}>
                    <ActivityIndicator size="small" color={ACCENT} />
                </View>
            )}

            {isActiveSearch && !isSearching && searchResults.length > 0 && (
                <View style={styles.section}>
                    <SectionHeader title={t('onboardingResults')} />
                    <View style={styles.resultsGrid}>
                        {searchResults.map((book, index) => (
                            <Pressable
                                key={`${book.id}-${index}`}
                                style={({ pressed }) => [{ width: cardWidth, marginBottom: Spacing.md, opacity: pressed ? 0.85 : 1 }]}
                                onPress={() => handleBookPress(book)}
                                accessibilityRole="button"
                                accessibilityLabel={[book.title, book.authors?.[0]].filter(Boolean).join(', ')}
                            >
                                <View style={[styles.coverFrame, elevation.card]}>
                                    <Image
                                        source={{ uri: book.coverUrl || undefined }}
                                        style={[styles.resultCover, { backgroundColor: theme.border }]}
                                        contentFit="cover"
                                        transition={300}
                                    />
                                </View>
                                <ThemedText type="footnote" font="serif" numberOfLines={2}>
                                    {book.title || t('unknownTitle')}
                                </ThemedText>
                                <ThemedText type="caption" muted numberOfLines={1} style={styles.resultAuthor}>
                                    {book.authors?.[0] || t('unknownAuthor')}
                                </ThemedText>
                            </Pressable>
                        ))}
                    </View>
                </View>
            )}

            {isActiveSearch && !isSearching && searchResults.length === 0 && (
                <EmptyState icon="search-outline" title={t('onboardingNoResults')} />
            )}

            {!isActiveSearch && trendingBooks.length > 0 && (
                <View style={styles.section}>
                    <SectionHeader title={t('onboardingPopularRightNow')} subtitle={t('obBooksPopularHint')} />
                    <HorizontalBookShelf
                        books={trendingBooks}
                        keyPrefix="ob-trend"
                        contentPaddingHorizontal={0}
                        onPressBook={handleBookPress}
                    />
                </View>
            )}
        </>
    );

    /* ── Step 3: recap ─────────────────────────────────────────────── */
    const renderRecap = () => (
        <>
            {heading(t('obRecapEyebrow'), t('obRecapTitle'), t('obRecapBody'))}

            <Card style={styles.recapCard}>
                <View style={styles.recapRow}>
                    {iconBadge('pricetags')}
                    <View style={styles.flex}>
                        <ThemedText type="caption" muted style={Overline}>{caps(t('obRecapTopics'))}</ThemedText>
                        <View style={styles.recapChips}>
                            {selectedTopics.map(topic => (
                                <Chip key={topic.key} label={topic.label} color={ACCENT} />
                            ))}
                        </View>
                    </View>
                    <Button label={t('obRecapEdit')} variant="ghost" size="md" color={ink} onPress={() => setStep(1)} style={styles.editButton} />
                </View>

                <View style={[styles.divider, { backgroundColor: theme.border }]} />

                <View style={styles.recapRow}>
                    {iconBadge('library')}
                    <View style={styles.flex}>
                        <ThemedText type="caption" muted style={Overline}>{caps(t('obRecapBooks'))}</ThemedText>
                        <ThemedText type="callout" style={styles.recapValue}>
                            {addedBooks.length > 0 ? t('obRecapBooksCount', { count: addedBooks.length }) : t('obRecapBooksNone')}
                        </ThemedText>
                    </View>
                    <Button
                        label={addedBooks.length > 0 ? t('obRecapEdit') : t('obRecapAdd')}
                        variant="ghost"
                        size="md"
                        color={ink}
                        onPress={() => setStep(2)}
                        style={styles.editButton}
                    />
                </View>
            </Card>

            <SectionHeader title={t('obRecapNextTitle')} style={styles.sectionHeader} />
            <View style={styles.list}>
                {[
                    { icon: 'home' as const, text: t('obRecapNext1') },
                    { icon: 'compass' as const, text: t('obRecapNext2') },
                    { icon: 'timer-outline' as const, text: t('obRecapNext3') },
                ].map(item => (
                    <View key={item.text} style={styles.nextRow}>
                        <Ionicons name={item.icon} size={18} color={ACCENT} style={styles.nextIcon} />
                        <ThemedText type="subhead" muted style={styles.flex}>{item.text}</ThemedText>
                    </View>
                ))}
            </View>
        </>
    );

    return (
        <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
                {topBar}
                <ScrollView
                    ref={scrollRef}
                    contentContainerStyle={styles.scrollContent}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                >
                    <Animated.View key={step} entering={FadeIn.duration(220)}>
                        {step === 0 && renderIntro()}
                        {step === 1 && renderTopics()}
                        {step === 2 && renderBooks()}
                        {step === 3 && renderRecap()}
                    </Animated.View>
                </ScrollView>

                <View style={[styles.bottomBar, { backgroundColor: theme.background, borderTopColor: theme.border }]}>
                    <Button
                        label={primary.label}
                        onPress={primary.onPress}
                        color={ACCENT}
                        disabled={!primary.enabled}
                        loading={step === LAST_STEP && isCompleting}
                        fullWidth
                    />
                </View>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    flex: { flex: 1 },
    loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    scrollContent: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.md, paddingBottom: Spacing.xl },

    // Top bar
    topBar: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.sm, gap: Spacing.smd },
    topBarRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 },
    backButton: { marginLeft: -Spacing.sm },
    stepLabel: { ...Overline, flexShrink: 0 },
    progressRow: { flexDirection: 'row', gap: Spacing.xs + 2 },
    progressSegment: { flex: 1, height: 5, borderRadius: BorderRadius.full },

    // Heading
    headingBlock: { marginTop: Spacing.md, gap: Spacing.sm },
    eyebrow: Overline,
    sectionHeader: { marginTop: Spacing.lg },
    section: { marginTop: Spacing.lg },
    list: { gap: Spacing.smd },

    // Intro
    introHero: { alignItems: 'center', paddingTop: Spacing.md, paddingBottom: Spacing.sm },
    introItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.smd },
    iconBadge: { width: 40, height: 40, borderRadius: BorderRadius.full, alignItems: 'center', justifyContent: 'center' },
    introItemText: { marginTop: Spacing.xxs },
    noteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, marginTop: Spacing.md },

    // Topics
    counter: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        marginTop: Spacing.md,
        minHeight: 48,
        paddingLeft: Spacing.md,
        paddingRight: Spacing.xs,
        borderRadius: BorderRadius.full,
    },
    clearButton: { paddingHorizontal: Spacing.smd },
    chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.md },

    // Books
    howTo: { marginTop: Spacing.md, gap: Spacing.smd },
    howToRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.smd },
    howToNum: { width: 22, height: 22, borderRadius: BorderRadius.full, alignItems: 'center', justifyContent: 'center' },
    searchBar: {
        marginTop: Spacing.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: BorderRadius.full,
        minHeight: 50,
        paddingLeft: Spacing.md,
        paddingRight: Spacing.sm,
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
    },
    searchInput: { flex: 1, fontSize: 16, height: '100%' },
    addedBooksRow: { gap: Spacing.smd, paddingVertical: Spacing.xs },
    addedBookCard: { width: 90, gap: Spacing.xs + 2 },
    coverFrame: { borderRadius: BorderRadius.sm, marginBottom: Spacing.sm },
    addedBookCover: { width: 90, height: 128, borderRadius: BorderRadius.sm },
    resultsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
    resultCover: { width: '100%', aspectRatio: 0.7, borderRadius: BorderRadius.sm },
    resultAuthor: { marginTop: Spacing.xxs },
    searchingContainer: { paddingVertical: Spacing.xl, alignItems: 'center' },

    // Recap
    recapCard: { marginTop: Spacing.lg },
    recapRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.smd },
    recapValue: { marginTop: Spacing.xxs },
    recapChips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs + 2, marginTop: Spacing.xs + 2 },
    editButton: { paddingHorizontal: Spacing.sm, marginTop: -Spacing.smd + 2 },
    divider: { height: StyleSheet.hairlineWidth, marginVertical: Spacing.md },
    nextRow: { flexDirection: 'row', gap: Spacing.smd },
    nextIcon: { marginTop: Spacing.xxs },

    // Bottom bar
    bottomBar: {
        paddingHorizontal: Spacing.screen,
        paddingTop: Spacing.smd,
        paddingBottom: Spacing.md,
        borderTopWidth: StyleSheet.hairlineWidth,
    },
});
