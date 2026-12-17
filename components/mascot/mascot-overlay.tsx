import { Mascot, Sparkles } from '@/components/mascot';
import { Personalities } from '@/constants/mascot-personalities';
import { type FriendName } from '@/constants/mascot-manifest';
import { EASE_IN_OUT, EASE_OUT } from '@/constants/motion';
import { TAB_BAR_CONTENT_CLEARANCE } from '@/constants/tab-bar';
import { Spacing } from '@/constants/theme';
import { on, type MascotEventName } from '@/services/mascot/events';
import { allowReaction, isQuiet, mayUseOverlay, onQuietChange, pickFriend } from '@/services/mascot/scheduler';
import { getFriendsLevel } from '@/services/mascot/settings';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const NEVER = { reduceMotion: ReduceMotion.Never } as const;
const SIZE = 84;
/** A moment waits this long at most for quiet to end (e.g. the rating card to close). */
const PENDING_MS = 20 * 1000;
const SHOW_MS = 2200;

/**
 * Overlay moments: which events may bring a friend up in front of everything, and from which level.
 * Calm keeps today's behaviour, so only events that don't exist yet (goals) play there.
 */
const MOMENTS: { event: MascotEventName; levels: ('calm' | 'lively')[] }[] = [
    { event: 'goal.reached', levels: ['calm', 'lively'] },
    { event: 'book.completed', levels: ['lively'] },
];

/** Screens drawn as native sheets cover the overlay; a moment waits until one of these is in front. */
const COVERED = ['/book-details'];

type Moment = { friend: FriendName; event: MascotEventName; at: number };

/**
 * The global front layer, mounted once in the root layout above the navigator. It never
 * takes touches (box-none, and the friend itself is pointerEvents none). For moments not
 * tied to a spot in a screen: today a quick cheer (a friend pops up from the bottom edge
 * with sparkles and ducks away); walking and celebrate clips come with the new renders.
 * Native sheets and RN Modals draw above it, so a moment waits until they close.
 */
export function MascotOverlay({ screen }: { screen: string }) {
    const insets = useSafeAreaInsets();
    const [moment, setMoment] = useState<Moment | null>(null);
    const pending = useRef<Moment | null>(null);
    const playing = useRef(false);
    const screenRef = useRef(screen);
    screenRef.current = screen;
    const y = useSharedValue(SIZE);
    const opacity = useSharedValue(0);

    const tryPlay = () => {
        const m = pending.current;
        if (!m || playing.current) return;
        if (Date.now() - m.at > PENDING_MS) { pending.current = null; return; }
        if (isQuiet() || COVERED.includes(screenRef.current)) return;
        pending.current = null;
        if (!allowReaction('overlay')) return;
        playing.current = true;
        setMoment(m);
    };

    useEffect(() => {
        const offs = MOMENTS.map(({ event, levels }) => on(event, () => {
            const level = getFriendsLevel();
            if (level === 'off' || !levels.includes(level)) return;
            const friend = pickFriend(event, mayUseOverlay);
            if (!friend) return;
            pending.current = { friend, event, at: Date.now() };
            setTimeout(tryPlay, 400);
        }));
        const offQuiet = onQuietChange(q => { if (!q) setTimeout(tryPlay, 500); });
        return () => { offs.forEach(o => o()); offQuiet(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // A pending moment plays when a covering sheet closes.
    useEffect(() => { if (pending.current) setTimeout(tryPlay, 500); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [screen]);

    useEffect(() => {
        if (!moment) return;
        y.set(SIZE);
        opacity.set(0);
        y.set(withSequence(
            withTiming(0, { duration: 320, easing: EASE_OUT, ...NEVER }),
            withDelay(SHOW_MS - 640, withTiming(SIZE, { duration: 320, easing: EASE_IN_OUT, ...NEVER })),
        ));
        opacity.set(withSequence(withTiming(1, { duration: 160, ...NEVER }), withDelay(SHOW_MS - 320, withTiming(0, { duration: 160, ...NEVER }))));
        const t = setTimeout(() => { playing.current = false; setMoment(null); }, SHOW_MS + 50);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [moment]);

    const rise = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateY: y.get() }] }));

    if (!moment) return null;
    const cheer = Personalities[moment.friend].cheer;
    const onTabs = !screen.startsWith('/book-') && screen !== '/settings';
    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Animated.View style={[styles.spot, { bottom: insets.bottom + (onTabs ? TAB_BAR_CONTENT_CLEARANCE : Spacing.lg) }, rise]}>
                <Sparkles playKey={moment.at} radius={64} />
                <Mascot {...cheer} size={SIZE} idle="none" enter="none" hopKey={moment.at} />
            </Animated.View>
        </View>
    );
}

const styles = StyleSheet.create({
    spot: { position: 'absolute', right: Spacing.screen, width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
});
