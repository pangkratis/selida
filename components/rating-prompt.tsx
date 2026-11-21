import StarRating from '@/components/star-rating';
import { ThemedText } from '@/components/themed-text';
import { BorderRadius, Colors, Spacing, mixHex, roundedFont } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, TouchableOpacity, View } from 'react-native';

type Props = {
    visible: boolean;
    bookTitle?: string;
    initial?: number | null;
    /** Called with the chosen rating, or null when skipped. */
    onDone: (rating: number | null) => void;
};

/** "How was it?" — shown after a book is marked finished. Always skippable. */
export default function RatingPrompt({ visible, bookTitle, initial, onDone }: Props) {
    const { t } = useTranslation();
    const colorScheme = useColorScheme() ?? 'light';
    const theme = Colors[colorScheme];
    const [value, setValue] = useState(initial ?? 0);

    useEffect(() => { if (visible) setValue(initial ?? 0); }, [visible, initial]);

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={() => onDone(null)}>
            <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: Spacing.lg }} onPress={() => onDone(null)}>
                <Pressable onPress={() => {}} style={{ backgroundColor: theme.surface, borderRadius: BorderRadius.lg + 4, padding: 22, alignItems: 'center', gap: 10 }}>
                    <ThemedText style={{ fontSize: 20, fontWeight: '800', fontFamily: roundedFont('800'), color: theme.text }}>
                        {t('ratingPromptTitle')}
                    </ThemedText>
                    {bookTitle ? (
                        <ThemedText numberOfLines={2} style={{ fontSize: 14.5, fontWeight: '600', fontFamily: roundedFont('600'), color: theme.secondary, textAlign: 'center' }}>
                            {bookTitle}
                        </ThemedText>
                    ) : null}
                    <View style={{ marginVertical: 8 }}>
                        <StarRating value={value} size={38} gap={10} onChange={setValue} emptyColor={mixHex(theme.surface, theme.secondary, 0.4)} />
                    </View>
                    <ThemedText style={{ fontSize: 13, lineHeight: 18, fontWeight: '500', fontFamily: roundedFont('500'), color: theme.secondary, textAlign: 'center' }}>
                        {t('ratingPromptBody')}
                    </ThemedText>
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 8, alignSelf: 'stretch' }}>
                        <TouchableOpacity onPress={() => onDone(null)} style={{ flex: 1, paddingVertical: 13, borderRadius: BorderRadius.pill, alignItems: 'center', backgroundColor: theme.background }}>
                            <ThemedText style={{ fontSize: 15, fontWeight: '700', fontFamily: roundedFont('700'), color: theme.secondary }}>{t('ratingSkip')}</ThemedText>
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={() => value > 0 && onDone(value)}
                            disabled={value === 0}
                            style={{ flex: 1, paddingVertical: 13, borderRadius: BorderRadius.pill, alignItems: 'center', backgroundColor: value > 0 ? theme.tabFinished : mixHex(theme.surface, theme.secondary, 0.2) }}
                        >
                            <ThemedText style={{ fontSize: 15, fontWeight: '700', fontFamily: roundedFont('700'), color: value > 0 ? '#fff' : theme.secondary }}>{t('ratingSave')}</ThemedText>
                        </TouchableOpacity>
                    </View>
                </Pressable>
            </Pressable>
        </Modal>
    );
}
