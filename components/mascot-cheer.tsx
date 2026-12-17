import { Mascots, type TrianglePose } from '@/constants/mascots';
import { EASE_IN_OUT, EASE_OUT } from '@/constants/motion';
import { useFriendsStill } from '@/services/mascot/settings';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Animated, {
    cancelAnimation,
    ReduceMotion,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withRepeat,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';

const NEVER = { reduceMotion: ReduceMotion.Never } as const;
const t = (toValue: number, duration: number, easing = EASE_OUT) => withTiming(toValue, { duration, easing, ...NEVER });
// Bouncy but settled: used for tilts and leans so they overshoot a touch, like a body.
const spring = (toValue: number) => withSpring(toValue, { damping: 9, stiffness: 170, mass: 0.8, ...NEVER });
const rand = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(items: T[]) => items[Math.floor(Math.random() * items.length)];
const haptic = (kind: 'light' | 'success') => {
    if (Platform.OS === 'web') return;
    void (kind === 'success'
        ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
};

type Gesture = 'hop' | 'bigHop' | 'tilt' | 'wiggle' | 'point' | 'please' | 'nod' | 'aww';

/**
 * The little red triangle friend on the "How was it?" card after a book is finished.
 * It keeps itself busy so the card feels alive and gently asks for a rating:
 * - Enters with a hop, then breathes slowly the whole time.
 * - Not rated yet: soon leans over and points at the stars, then every 2–3.5s does a
 *   random gesture (hopeful "please" with little bounces, pointing again, a curious
 *   tilt, a wiggle). Randomised timing and order so it never loops mechanically.
 * - Reacts to the rating: 5 = double hop + success haptic, 4 = hop + light haptic,
 *   3 = happy nod, 1–2 = a soft sympathetic slump ("aww"). Afterwards it idles happily
 *   (or calmly, after a low rating) with rarer gestures.
 * - Reduce motion: no movement at all; it only changes pose, less often.
 * Decorative: hidden from screen readers, ignores touches.
 */
export function MascotCheer({ size = 96, rating = 0 }: { size?: number; rating?: number }) {
    const reduced = useFriendsStill();
    const [pose, setPose] = useState<TrianglePose>('hop');
    const opacity = useSharedValue(0);
    const y = useSharedValue(reduced ? 0 : 24);
    const rot = useSharedValue(0);
    const squash = useSharedValue(1);
    const breath = useSharedValue(1);
    // Gesture timers are cleared whenever the rating changes; intro timers only on unmount.
    const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
    const introTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
    const entered = useRef(false);

    const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(fn, ms)); };
    const introLater = (fn: () => void, ms: number) => { introTimers.current.push(setTimeout(fn, ms)); };
    const clearAll = () => { timers.current.forEach(clearTimeout); timers.current = []; };
    const land = (atMs: number) => squash.set(withDelay(atMs, withSequence(t(0.92, 90), spring(1))));

    /** Plays one gesture; `rest` is the pose it returns to. */
    const play = (g: Gesture, rest: TrianglePose) => {
        if (reduced) {
            const show: Record<Gesture, TrianglePose> = { hop: 'hop', bigHop: 'hop', tilt: rest, wiggle: rest, point: 'point', please: 'please', nod: 'idle', aww: 'aww' };
            setPose(show[g]);
            if (g !== 'aww') later(() => setPose(rest), 1400);
            return;
        }
        switch (g) {
            case 'hop':
                setPose('hop');
                y.set(withSequence(t(-16, 200), t(0, 190, EASE_IN_OUT)));
                land(380);
                later(() => setPose(rest), 520);
                break;
            case 'bigHop':
                setPose('hop');
                y.set(withSequence(t(-24, 220), t(0, 200, EASE_IN_OUT), t(-12, 170), t(0, 170, EASE_IN_OUT)));
                rot.set(withSequence(spring(-10), withDelay(220, spring(10)), withDelay(200, spring(0))));
                land(410); land(760);
                later(() => setPose(rest), 950);
                break;
            case 'tilt': {
                const d = pick([-1, 1]);
                rot.set(withSequence(spring(9 * d), withDelay(rand(500, 900), spring(0))));
                break;
            }
            case 'wiggle':
                rot.set(withSequence(t(-7, 90), t(7, 110), t(-5, 100), t(4, 90), spring(0)));
                break;
            case 'point':
                // Leans down toward the star row and points at it, then straightens.
                setPose('point');
                rot.set(spring(6));
                y.set(spring(5));
                squash.set(spring(0.97));
                later(() => { rot.set(spring(0)); y.set(spring(0)); squash.set(spring(1)); setPose(rest); }, rand(1300, 1700));
                break;
            case 'please':
                setPose('please');
                y.set(withSequence(t(-7, 150), t(0, 150, EASE_IN_OUT), t(-7, 150), t(0, 150, EASE_IN_OUT)));
                rot.set(withSequence(spring(-4), withDelay(300, spring(4)), withDelay(300, spring(0))));
                later(() => setPose(rest), 1500);
                break;
            case 'nod':
                setPose('idle');
                squash.set(withSequence(t(0.94, 120), t(1, 140, EASE_IN_OUT), t(0.95, 120), spring(1)));
                break;
            case 'aww':
                setPose('aww');
                rot.set(spring(-5));
                squash.set(spring(0.95));
                break;
        }
    };

    // Entrance + breath. Runs once per mount.
    useEffect(() => {
        const delay = 120;
        if (reduced) {
            opacity.set(withDelay(delay, t(1, 200)));
            introLater(() => setPose('idle'), delay + 500);
        } else {
            opacity.set(withDelay(delay, t(1, 140)));
            y.set(withDelay(delay, withSequence(t(-12, 240), t(0, 190, EASE_IN_OUT))));
            land(delay + 420);
            breath.set(withDelay(delay + 700, withRepeat(t(1.025, 1600, EASE_IN_OUT), -1, true)));
            introLater(() => setPose('idle'), delay + 440);
        }
        introLater(() => { entered.current = true; }, 700);
        return () => {
            introTimers.current.forEach(clearTimeout);
            clearAll();
            cancelAnimation(breath);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Reaction to the rating, then a self-scheduling idle loop of gestures.
    useEffect(() => {
        clearAll();
        const low = rating > 0 && rating <= 2;
        const rest: TrianglePose = low ? 'aww' : 'idle';
        if (!reduced && !low) { rot.set(spring(0)); squash.set(spring(1)); }

        // Let the entrance hop finish before the first reaction.
        const wait = entered.current ? 0 : 750;
        let first = wait;
        if (rating === 0) {
            // Ask for a rating: point at the stars shortly after arriving.
            first = entered.current ? 0 : 1100;
            later(() => play('point', 'idle'), first);
            first += 2200;
        } else if (rating === 5) { later(() => { play('bigHop', 'idle'); haptic('success'); }, wait); first += 1800; }
        else if (rating === 4) { later(() => { play('hop', 'idle'); haptic('light'); }, wait); first += 1600; }
        else if (rating === 3) { later(() => play('nod', 'idle'), wait); first += 1800; }
        else { later(() => play('aww', 'aww'), wait); first += 2600; }

        const loop = () => {
            const options: Gesture[] = rating === 0
                ? ['please', 'please', 'point', 'tilt', 'wiggle']
                : low ? ['tilt'] : ['tilt', 'wiggle', 'hop', 'tilt'];
            play(pick(options), rest);
            const gap = rating === 0 ? rand(2000, 3400) : rand(3200, 5200);
            later(loop, reduced ? gap * 1.6 : gap);
        };
        later(loop, first + rand(0, 600));
        return clearAll;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rating, reduced]);

    const style = useAnimatedStyle(() => {
        const s = squash.get();
        const b = breath.get();
        return {
            opacity: opacity.get(),
            transform: [
                { translateY: y.get() },
                // Rotate and squash around the feet so it stays planted on the card.
                { translateY: size / 2 },
                { rotate: `${rot.get()}deg` },
                { scaleX: (2 - s) * b },
                { scaleY: s * b },
                { translateY: -size / 2 },
            ],
        };
    });

    return (
        <Animated.View
            style={[{ width: size, height: size }, style]}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
        >
            <Image source={Mascots.triangle[pose]} style={StyleSheet.absoluteFill} contentFit="contain" transition={0} />
        </Animated.View>
    );
}
