import { Duration, EASE_IN_OUT, EASE_OUT } from '@/constants/motion';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, View } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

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

/**
 * Five stars, either read-only or tappable (1–5). Tappable stars give a selection
 * tick, and the newly filled ones pop together (rating is a rare, happy
 * moment). Reduce motion: no pop, the fill still changes.
 */
export default function StarRating({ value, size = 25, onChange, emptyColor = '#C9CFC9', gap = 4 }: Props) {
    const { t } = useTranslation();
    return (
        <View style={{ flexDirection: 'row', gap }} accessibilityRole={onChange ? 'adjustable' : 'image'}
            accessibilityLabel={t('ratingStarsLabel', { count: value })}>
            {[1, 2, 3, 4, 5].map(n => {
                const filled = n <= value;
                const icon = (
                    <Ionicons name={filled ? 'star' : 'star-outline'} size={size} color={filled ? STAR_COLOR : emptyColor} />
                );
                return onChange ? (
                    <Pressable key={n} onPress={() => {
                        if (n !== value && Platform.OS !== 'web') void Haptics.selectionAsync();
                        onChange(n);
                    }} hitSlop={6} accessibilityRole="button"
                        accessibilityLabel={t('ratingStarsLabel', { count: n })}>
                        <PopStar filled={filled}>{icon}</PopStar>
                    </Pressable>
                ) : <View key={n}>{icon}</View>;
            })}
        </View>
    );
}

// Only a star that just turned on pops, so lowering a rating stays calm.
function PopStar({ filled, children }: { filled: boolean; children: React.ReactNode }) {
    const scale = useSharedValue(1);
    const wasFilled = useRef(filled);
    useEffect(() => {
        const turnedOn = filled && !wasFilled.current;
        wasFilled.current = filled;
        if (!turnedOn) return;
        const cfg = { reduceMotion: ReduceMotion.System };
        scale.set(withSequence(
            withTiming(1.22, { duration: Duration.press, easing: EASE_OUT, ...cfg }),
            withTiming(1, { duration: 160, easing: EASE_IN_OUT, ...cfg }),
        ));
    }, [filled, scale]);
    const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
    return <Animated.View style={style}>{children}</Animated.View>;
}
