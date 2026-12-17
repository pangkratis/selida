import { useSession } from '@/app/ctx';
import { MascotSlot } from '@/components/mascot/mascot-slot';
import { ThemedText } from '@/components/themed-text';
import { BorderRadius, Spacing } from '@/constants/theme';
import { Book } from '@/constants/types';
import { useTheme } from '@/hooks/use-theme';
import { logError } from '@/services/errorLog';
import { claimNudgeBudget } from '@/services/nudges';
import { supabase } from '@/services/supabaseConfig';
import { logUserActivity } from '@/services/userActivity';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Reanimated, { FadeIn, FadeOut } from 'react-native-reanimated';

const STALE_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

type Entry = { bookId: string; status?: string; addedAt?: any };

/**
 * Home nudge: a book on the Reading shelf that hasn't been opened for a week gets a small
 * card under the greeting, with the green friend pointing at it (slot home.stale). Rare: twice per book
 * ever, once per app launch (services/nudges). Nothing shows otherwise.
 */
export function StaleReadingNudge({ entries }: { entries: Entry[] }) {
    const { user } = useSession();
    const router = useRouter();
    const { t } = useTranslation();
    const { colors } = useTheme();
    const [book, setBook] = useState<Book | null>(null);
    const [closed, setClosed] = useState(false);

    const readingIds = entries.filter(e => e.status === 'reading').map(e => e.bookId).sort().join(',');

    useEffect(() => {
        const uid = user?.uid;
        if (!uid || !readingIds) return;
        let alive = true;
        (async () => {
            try {
                const ids = readingIds.split(',');
                // Last time each reading book was opened (or moved to Reading).
                const { data } = await supabase
                    .from('userActivity')
                    .select('bookId, createdAt')
                    .eq('userId', uid)
                    .in('bookId', ids)
                    .in('action', ['view_details', 'add_to_reading'])
                    .order('createdAt', { ascending: false })
                    .limit(200);
                const last = new Map<string, number>();
                for (const row of data ?? []) {
                    if (!last.has(row.bookId)) last.set(row.bookId, new Date(row.createdAt).getTime());
                }
                const now = Date.now();
                const stale = ids
                    .map(id => {
                        const added = entries.find(e => e.bookId === id)?.addedAt;
                        const touched = last.get(id) ?? (added ? new Date(added).getTime() : now);
                        return { id, touched };
                    })
                    .filter(b => now - b.touched > STALE_DAYS * DAY)
                    .sort((a, b) => a.touched - b.touched);
                for (const candidate of stale) {
                    if (!(await claimNudgeBudget(`stale-${candidate.id}`, 2))) continue;
                    const { data: row } = await supabase.from('books').select('*').eq('id', candidate.id).maybeSingle();
                    if (alive && row) setBook(row as Book);
                    return;
                }
            } catch (e) {
                void logError(e, 'home/staleReadingNudge');
            }
        })();
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.uid, readingIds]);

    if (!book || closed) return null;

    const open = () => {
        if (user?.uid) void logUserActivity(user.uid, book.id, 'view_details', 'home_stale_nudge');
        setClosed(true);
        router.push({ pathname: '/book-details', params: { book: JSON.stringify(book) } });
    };

    return (
        <Reanimated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(160)} style={styles.wrap}>
            <Pressable
                onPress={open}
                accessibilityRole="button"
                accessibilityLabel={`${t('staleNudgeTitle')} ${book.title}`}
                style={({ pressed }) => [styles.card, { borderColor: colors.border, backgroundColor: colors.surface, opacity: pressed ? 0.85 : 1 }]}
            >
                <Image source={{ uri: book.coverUrl || undefined }} style={[styles.cover, { backgroundColor: colors.border }]} contentFit="cover" />
                <View style={styles.text}>
                    <ThemedText type="footnote" muted>{t('staleNudgeTitle')}</ThemedText>
                    <ThemedText type="callout" numberOfLines={1} style={{ fontWeight: '600' }}>{book.title}</ThemedText>
                    <ThemedText type="footnote" muted numberOfLines={1}>{t('staleNudgeBody')}</ThemedText>
                </View>
                {/* Room for the friend, who stands at the card's right end pointing back at the book. */}
                <View style={styles.friendSlot} />
            </Pressable>
            <MascotSlot id="home.stale" role="nudge" friend="tall" nudge={null} toward="left" height={64} delay={700} style={styles.friend} />
        </Reanimated.View>
    );
}

const styles = StyleSheet.create({
    wrap: { marginHorizontal: Spacing.screen, marginTop: Spacing.md },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.smd,
        padding: Spacing.smd,
        borderWidth: 1,
        borderRadius: BorderRadius.md,
    },
    cover: { width: 40, height: 60, borderRadius: BorderRadius.xs },
    text: { flex: 1, gap: 2 },
    friendSlot: { width: 44 },
    friend: { position: 'absolute', right: Spacing.md, bottom: Spacing.sm },
});
