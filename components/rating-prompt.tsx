import { Sparkles } from '@/components/mascot';
import { MascotCheer } from '@/components/mascot-cheer';
import StarRating from '@/components/star-rating';
import { emit } from '@/services/mascot/events';
import { ThemedText } from '@/components/themed-text';
import { BorderRadius, Colors, Spacing, mixHex, roundedFont } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { POP_IN } from '@/constants/motion';
import React, { useEffect, useState } from 'react';
import Animated from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, TouchableOpacity, View } from 'react-native';

const MASCOT = 96;

type Props = {
    visible: boolean;
    bookTitle?: string;
    initial?: number | null;
    /** How many books the reader has finished, this one included. Shapes the green line on top. */
    finishedCount?: number;
    /** Called with the chosen rating, or null when skipped. */
    onDone: (rating: number | null) => void;
};

/**
 * "How was it?" — the small celebration shown after a book is marked finished.
 * The little triangle friend sits on the card with a light burst of logo-coloured
 * sparkles, nudges for a rating and reacts to it (see MascotCheer); 5 stars bursts again.
 * The green line on top counts finished books when that's meaningful.
 * One clear button: "Done" before rating (closes, no rating), "Save" once rated.
 */
export default function RatingPrompt({ visible, bookTitle, initial, finishedCount = 0, onDone }: Props) {
    const { t } = useTranslation();
    const colorScheme = useColorScheme() ?? 'light';
    const theme = Colors[colorScheme];
    const [value, setValue] = useState(initial ?? 0);

    const [burst, setBurst] = useState(0);

    useEffect(() => { if (visible) { setValue(initial ?? 0); setBurst(0); } }, [visible, initial]);
    // No ambient friend scenes while this prompt is up (ui.quiet, services/mascot/scheduler).
    useEffect(() => {
        if (!visible) return;
        emit('ui.quiet', { reason: 'rating-prompt' });
        return () => emit('ui.loud', { reason: 'rating-prompt' });
    }, [visible]);

    const rate = (v: number) => {
        if (v === 5 && value !== 5) setBurst(b => b + 1);
        setValue(v);
    };

    const headline = finishedCount >= 2
        ? t('ratingFinishedCount', { count: finishedCount })
        : finishedCount === 1 ? t('ratingFirstFinished') : t('ratingPromptFinished');

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={() => onDone(null)}>
            <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: Spacing.lg }} onPress={() => onDone(null)}>
                <Pressable onPress={() => {}}>
                <Animated.View entering={POP_IN} style={{ backgroundColor: theme.surface, borderRadius: BorderRadius.lg + 4, padding: 22, paddingTop: MASCOT * 0.42, marginTop: MASCOT * 0.6, alignItems: 'center', gap: 10 }}>
                    {/* Sits on the card's top edge, its lower part overlapping the card. */}
                    <View style={{ position: 'absolute', top: -MASCOT * 0.62, alignSelf: 'center' }}>
                        {/* Burst once as it lands, again on 5 stars. */}
                        <View pointerEvents="none" style={{ position: 'absolute', left: -MASCOT * 0.5, right: -MASCOT * 0.5, top: -MASCOT * 0.4, bottom: -MASCOT * 0.3 }}>
                            <Sparkles playKey={burst} radius={MASCOT * 0.95} delay={burst === 0 ? 420 : 120} />
                        </View>
                        <MascotCheer size={MASCOT} rating={value} />
                    </View>
                    <ThemedText type="footnote" style={{ color: theme.tabFinished, fontWeight: '600', textAlign: 'center' }}>
                        {headline}
                    </ThemedText>
                    <ThemedText style={{ fontSize: 20, lineHeight: 26, fontWeight: '700', fontFamily: roundedFont('700'), color: theme.text }}>
                        {t('ratingPromptTitle')}
                    </ThemedText>
                    {bookTitle ? (
                        <ThemedText type="callout" numberOfLines={2} style={{ color: theme.secondary, textAlign: 'center' }}>
                            {bookTitle}
                        </ThemedText>
                    ) : null}
                    <View style={{ marginVertical: 8 }}>
                        <StarRating value={value} size={38} gap={10} onChange={rate} emptyColor={mixHex(theme.surface, theme.secondary, 0.4)} />
                    </View>
                    <ThemedText type="footnote" style={{ color: theme.secondary, textAlign: 'center' }}>
                        {t('ratingPromptBody')}
                    </ThemedText>
                    <TouchableOpacity
                        onPress={() => onDone(value > 0 ? value : null)}
                        accessibilityRole="button"
                        style={{ marginTop: 8, alignSelf: 'stretch', paddingVertical: 14, borderRadius: BorderRadius.pill, alignItems: 'center', backgroundColor: value > 0 ? theme.tabFinished : mixHex(theme.surface, theme.secondary, 0.14) }}
                    >
                        <ThemedText type="callout" style={{ fontWeight: '700', color: value > 0 ? '#fff' : theme.text }}>
                            {value > 0 ? t('ratingSave') : t('ratingDone')}
                        </ThemedText>
                    </TouchableOpacity>
                </Animated.View>
                </Pressable>
            </Pressable>
        </Modal>
    );
}
