import { ThemedText } from '@/components/themed-text';
import { caps } from '@/constants/text';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { GENRE_ICONS_3D, Icons3D } from '@/constants/icons3d';
import { readerTypeIcon } from '@/constants/reader-type-icons';
import { AccentPalette, BorderRadius, Colors, Spacing, mixHex, Overline } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { logError } from '@/services/errorLog';
import { ReaderProfile, fetchReaderProfile } from '@/services/reader-profile';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LayoutAnimation, Pressable, View } from 'react-native';

// The reader type itself is chosen and named in the database
// (get_reader_profile, migrations 41 + 48; names editable in reader_archetypes /
// reader_flavours / reader_mood_nouns). This card only shows it.
const MIX_SLICES = 3;
// Literature is a catch-all genre: when it is at least this share of the genre
// mix the bar says nothing, so it shows the reader's themes instead.
const LITERATURE_DOMINANT = 0.7;

type Props = {
    /** Changes whenever the reading list reloads, so the card refreshes with it. */
    refreshKey: unknown;
};

export default function ReaderProfileCard({ refreshKey }: Props) {
    const { t, i18n } = useTranslation();
    const colorScheme = useColorScheme() ?? 'light';
    const theme = Colors[colorScheme];
    const isGreek = i18n.language.startsWith('el');
    const [profile, setProfile] = useState<ReaderProfile | null>(null);
    // Collapsed by default: just the type's name; tap to see tagline, moods and the mix.
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
        let cancelled = false;
        fetchReaderProfile()
            .then(p => { if (!cancelled) setProfile(p); })
            .catch(err => void logError(err, 'reader-profile-card/fetch'));
        return () => { cancelled = true; };
    }, [refreshKey]);

    const view = useMemo(() => {
        if (!profile) return null;
        const fromBooks = profile.source !== 'picks';
        const rt = profile.type;
        const type = rt ? {
            title: `${isGreek ? rt.noun_el : rt.noun_en} ${isGreek ? rt.of_el : rt.of_en}`,
            tagline: isGreek ? rt.tagline_el : rt.tagline_en,
            // The type's clay mascot (mood's, else genre's); else the genre's clay icon, else books.
            image: readerTypeIcon(rt) ?? GENRE_ICONS_3D[rt.genre] ?? Icons3D.books,
        } : null;
        const moods = (profile.moods ?? []).map(m => isGreek ? m.label_el : m.label_en);

        // Mix bar: top slices + "other", as shares of the total score. Genres
        // normally; themes when Literature swamps the genres.
        const genreTotal = profile.genres.reduce((sum, g) => sum + (g.score ?? 0), 0);
        const top = profile.genres[0];
        const themes = profile.themes ?? [];
        const showThemes = fromBooks && genreTotal > 0 && top?.slug === 'literature'
            && (top.score ?? 0) / genreTotal >= LITERATURE_DOMINANT && themes.length >= 2;
        const items = showThemes
            ? themes.map(th => ({ key: th.slug, label: isGreek ? th.label_el : th.label_en, score: th.score ?? 0 }))
            : profile.genres.map(g => ({ key: g.slug, label: isGreek ? g.name_el : g.name_en, score: g.score ?? 0 }));
        const total = items.reduce((sum, it) => sum + it.score, 0);
        const slices = fromBooks && total > 0
            ? items.slice(0, MIX_SLICES).map((it, i) => ({
                key: it.key,
                label: it.label,
                share: it.score / total,
                color: AccentPalette[i % AccentPalette.length],
            }))
            : [];
        const other = 1 - slices.reduce((sum, s) => sum + s.share, 0);
        return { fromBooks, type, moods, slices, other, showThemes };
    }, [profile, isGreek]);

    if (!profile || !view) return null;

    const accent = AccentPalette[1];
    const track = mixHex(theme.surface, theme.textMuted, colorScheme === 'dark' ? 0.3 : 0.18);
    const pct = (share: number) => `${Math.max(1, Math.round(share * 100))}%`;

    return (
        <View style={{ paddingHorizontal: Spacing.screen, marginTop: Spacing.md }}>
            {/* ── Reader type ─────────────────────────────────── */}
            <Card padded={false} style={{ padding: Spacing.md, borderWidth: 1, borderColor: theme.border }}>
                <Pressable
                    onPress={() => {
                        if (!view.type) return;
                        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                        setExpanded(v => !v);
                    }}
                    disabled={!view.type}
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                    accessibilityLabel={view.type ? `${t('readerTypeEyebrow')}: ${view.type.title}` : undefined}
                >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <ThemedText type="caption" style={[Overline, { color: theme.text }]}>
                        {caps(t('readerTypeEyebrow'))}
                    </ThemedText>
                    {view.type ? (
                        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={theme.textMuted} />
                    ) : null}
                </View>

                {view.type ? (
                    <>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.smd, marginTop: Spacing.smd }}>
                            {/* Bare clay mascot, no coloured circle behind it; 52pt so the detail reads. */}
                            <Image source={view.type.image} style={{ width: 52, height: 52 }} contentFit="contain" accessible={false} />
                            <View style={{ flex: 1, gap: Spacing.xxs }}>
                                <ThemedText type="title2">
                                    {view.type.title}
                                </ThemedText>
                                <ThemedText type="subhead" muted numberOfLines={expanded ? undefined : 1}>
                                    {view.type.tagline}
                                </ThemedText>
                            </View>
                        </View>

                        {expanded && (<>
                        {view.moods.length > 0 && (
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.md }}>
                                {view.moods.map(mood => (
                                    <Chip key={mood} label={mood} color={accent} />
                                ))}
                            </View>
                        )}

                        {/* Mix bar: a chart, so its slices keep distinct palette colours
                            (the one-accent rule is for chrome, not data). */}
                        {view.slices.length > 0 && (
                            <View style={{ marginTop: Spacing.md }}>
                                <ThemedText type="footnote" muted style={{ fontWeight: '600', marginBottom: Spacing.sm }}>
                                    {view.showThemes ? t('readerMixThemes') : t('readerMixGenres')}
                                </ThemedText>
                                <View style={{ flexDirection: 'row', height: 10, borderRadius: BorderRadius.xs, overflow: 'hidden', backgroundColor: track, gap: 2 }}>
                                    {view.slices.map(s => (
                                        <View key={s.key} style={{ flex: s.share, backgroundColor: s.color }} />
                                    ))}
                                    {view.other > 0.005 && <View style={{ flex: view.other, backgroundColor: track }} />}
                                </View>
                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.smd, rowGap: Spacing.xs, marginTop: Spacing.smd }}>
                                    {view.slices.map(s => (
                                        <View key={s.key} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                                            <View style={{ width: 8, height: 8, borderRadius: BorderRadius.full, backgroundColor: s.color }} />
                                            <ThemedText type="footnote" style={{ fontWeight: '600' }}>
                                                {s.label} <ThemedText type="footnote" muted>{pct(s.share)}</ThemedText>
                                            </ThemedText>
                                        </View>
                                    ))}
                                    {view.other > 0.005 && (
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                                            <View style={{ width: 8, height: 8, borderRadius: BorderRadius.full, backgroundColor: track }} />
                                            <ThemedText type="footnote" muted>
                                                {t('readerOther')} {pct(view.other)}
                                            </ThemedText>
                                        </View>
                                    )}
                                </View>
                            </View>
                        )}

                        {!view.fromBooks && (
                            <ThemedText type="footnote" muted style={{ marginTop: Spacing.smd }}>
                                {t('readerTypeFromPicks')}
                            </ThemedText>
                        )}
                        </>)}
                    </>
                ) : (
                    <ThemedText type="subhead" muted style={{ marginTop: Spacing.sm }}>
                        {t('readerTypeEmpty')}
                    </ThemedText>
                )}
                </Pressable>
            </Card>

        </View>
    );
}
