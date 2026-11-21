import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { TouchableOpacity, View } from 'react-native';

export const STAR_COLOR = '#F2B01E';

type Props = {
    /** 0–5; 0 = not rated. */
    value: number;
    size?: number;
    /** When given, the stars are tappable. */
    onChange?: (rating: number) => void;
    emptyColor?: string;
    gap?: number;
};

/** Five stars, either read-only or tappable (1–5). */
export default function StarRating({ value, size = 25, onChange, emptyColor = '#C9CFC9', gap = 4 }: Props) {
    const { t } = useTranslation();
    return (
        <View style={{ flexDirection: 'row', gap }} accessibilityRole={onChange ? 'adjustable' : 'image'}
            accessibilityLabel={t('ratingStarsLabel', { count: value })}>
            {[1, 2, 3, 4, 5].map(n => {
                const icon = (
                    <Ionicons name={n <= value ? 'star' : 'star-outline'} size={size} color={n <= value ? STAR_COLOR : emptyColor} />
                );
                return onChange ? (
                    <TouchableOpacity key={n} onPress={() => onChange(n)} hitSlop={6} accessibilityRole="button"
                        accessibilityLabel={t('ratingStarsLabel', { count: n })}>
                        {icon}
                    </TouchableOpacity>
                ) : <View key={n}>{icon}</View>;
            })}
        </View>
    );
}
