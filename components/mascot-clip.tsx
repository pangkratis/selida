import { ClipCols, ClipFPS, FriendClips, type ClipSheet } from '@/constants/friend-clips';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useEffect, useRef } from 'react';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
    cancelAnimation,
    Easing,
    ReduceMotion,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withRepeat,
    withSequence,
    withTiming,
    type SharedValue,
} from 'react-native-reanimated';

/**
 * Rendered clips of the blue square friend (Blender, 24 fps), played from sprite
 * sheets so we can choose which frames run: play a range once, loop a range, jump
 * to another clip. Works in Expo Go (expo-image + Reanimated only).
 *
 * Sheets (constants/friend-clips.ts): 10 columns, each cell is one frame plus a 2px transparent gutter
 * so neighbours never bleed in when scaled. The frames' bottom edge is a straight cut
 * through the body, so place the clip right on top of a card edge (card drawn after
 * it, overlapping by 1px) and the friend reads as peeking from behind the card.
 * Source: project files mascot/clips (square-blender.py renders them).
 */
const FPS = ClipFPS;
const Sheets = [FriendClips.square.peek, FriendClips.square.sleep] as const;
const FRAME = { w: FriendClips.square.peek.w, h: FriendClips.square.peek.h };

/** The calm last frame of the peek clip; also the reduce-motion pose. */
const REST = require('@/assets/images/mascots/clips/square-rest.png');

const PEEK = 0;
const SLEEP = 1;
/** Frame ranges (0-based, inclusive). */
const Seg = {
    peek: [0, 59], // rises from behind the edge, waves, blinks
    wave: [21, 59], // the wave alone, for a tap while awake
    doze: [0, 19], // eyes droop, leans over
    snore: [20, 42], // breathing + a floating z, loops
    wake: [43, 71], // startled hop, arms up, wiggle, settles awake
} as const;

const NEVER = { reduceMotion: ReduceMotion.Never } as const;
const ms = (from: number, to: number) => ((Math.abs(to - from) + 1) / FPS) * 1000;
/** Plays frames from → to (either direction) once. */
const run = (from: number, to: number) =>
    withSequence(withTiming(from, { duration: 0, ...NEVER }), withTiming(to, { duration: ms(from, to), easing: Easing.linear, ...NEVER }));
/** How many snore loops before it lies still, so it never animates forever. */
const SNORES = 4;

type Phase = 'hidden' | 'peeking' | 'awake' | 'asleep' | 'waking' | 'leaving';

type Props = {
    /** Width in dp; height follows the frame ratio (about 0.8x). */
    size?: number;
    /** Wait before peeking, ms. */
    delay?: number;
    /** Awake time before it dozes off, ms. */
    sleepAfter?: number;
    /** false = purely decorative, never takes a touch (e.g. tucked behind a button). */
    interactive?: boolean;
    /** Set true to send it away: a happy hop, then it sinks back behind the edge and calls onGone. */
    away?: boolean;
    onGone?: () => void;
    style?: StyleProp<ViewStyle>;
};

/**
 * The blue square peeks over the edge below it, waves, and dozes off after a while.
 * Tap: wakes it with a silly hop (or waves again if awake). `away`: happy hop, then it hides.
 * Reduce motion: a still pose (and it simply disappears when sent away).
 * Decorative: hidden from screen readers.
 */
export function SquarePeek({ size = 128, delay = 250, sleepAfter = 5000, interactive = true, away = false, onGone, style }: Props) {
    const reduced = useReducedMotion();
    const clip = useSharedValue(PEEK);
    const frame = useSharedValue(0);
    const phase = useRef<Phase>('hidden');
    const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

    const later = (fn: () => void, wait: number) => {
        timers.current.push(setTimeout(fn, wait));
    };
    const clearTimers = () => {
        timers.current.forEach(clearTimeout);
        timers.current = [];
    };

    const doze = () => {
        phase.current = 'asleep';
        clip.set(SLEEP);
        // Snores a few times, then lies still asleep (frame 19: eyes shut, no z).
        frame.set(withSequence(run(...Seg.doze), withRepeat(run(...Seg.snore), SNORES), withTiming(Seg.doze[1], { duration: 0, ...NEVER })));
    };
    const play = (c: number, [from, to]: readonly [number, number], then: () => void) => {
        cancelAnimation(frame);
        clip.set(c);
        frame.set(run(from, to));
        later(then, ms(from, to));
    };
    const awakeThenDoze = (wait: number) => {
        phase.current = 'awake';
        later(doze, wait);
    };

    useEffect(() => {
        if (reduced) return;
        later(() => {
            phase.current = 'peeking';
            play(PEEK, Seg.peek, () => awakeThenDoze(sleepAfter));
        }, delay);
        return () => {
            clearTimers();
            cancelAnimation(frame);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reduced]);

    useEffect(() => {
        if (!away) return;
        clearTimers();
        if (reduced || phase.current === 'hidden') {
            phase.current = 'hidden';
            cancelAnimation(frame);
            clip.set(PEEK);
            frame.set(0);
            onGone?.();
            return;
        }
        // Happy hop (the wake clip, arms up), then sink back down: the rise played backwards.
        phase.current = 'leaving';
        play(SLEEP, Seg.wake, () =>
            play(PEEK, [20, 0], () => {
                phase.current = 'hidden';
                onGone?.();
            }),
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [away]);

    const onPress = () => {
        if (!interactive || reduced || (phase.current !== 'awake' && phase.current !== 'asleep')) return;
        clearTimers();
        if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        if (phase.current === 'asleep') {
            phase.current = 'waking';
            play(SLEEP, Seg.wake, () => awakeThenDoze(sleepAfter * 1.5));
        } else {
            phase.current = 'waking';
            play(PEEK, Seg.wave, () => awakeThenDoze(sleepAfter));
        }
    };

    const k = size / FRAME.w;
    const box = { width: size, height: FRAME.h * k };

    return (
        <Pressable
            onPress={onPress}
            disabled={!interactive}
            pointerEvents={interactive ? 'auto' : 'none'}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={[box, styles.clip, style]}
        >
            {reduced ? (
                <Image source={REST} style={StyleSheet.absoluteFill} contentFit="contain" transition={0} />
            ) : (
                Sheets.map((sheet, i) => <SheetLayer key={i} index={i} sheet={sheet} k={k} clip={clip} frame={frame} />)
            )}
        </Pressable>
    );
}

/**
 * One sprite sheet, cropped to a single frame by the parent (overflow hidden). Shows
 * when `clip` equals `index` (pass the same value to both for a lone sheet). `k` is
 * dp per sheet pixel. Exported for the other clip players (friend-guide.tsx).
 */
export function SheetLayer({
    index,
    sheet,
    k,
    clip,
    frame,
}: {
    index: number;
    sheet: ClipSheet;
    k: number;
    clip: SharedValue<number>;
    frame: SharedValue<number>;
}) {
    const cw = (sheet.w + 2) * k;
    const ch = (sheet.h + 2) * k;
    const animated = useAnimatedStyle(() => {
        const on = clip.get() === index;
        const i = Math.min(Math.max(Math.floor(frame.get()), 0), sheet.frames - 1);
        return {
            opacity: on ? 1 : 0,
            transform: [{ translateX: -(i % ClipCols) * cw }, { translateY: -Math.floor(i / ClipCols) * ch }],
        };
    });
    return (
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: ClipCols * cw, height: sheet.rows * ch }, animated]}>
            <Image source={sheet.source} style={StyleSheet.absoluteFill} contentFit="fill" transition={0} />
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    clip: { overflow: 'hidden' },
});
