import { ClipFPS, type ClipSheet, type Segment } from '@/constants/mascot-manifest';
import { holdSheets, type SheetHold } from '@/services/mascot/sheet-cache';
import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
    cancelAnimation,
    Easing,
    ReduceMotion,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withRepeat,
    withSequence,
    withTiming,
    type AnimationCallback,
    type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/**
 * The one clip player every friend moment uses. A clip is a queue of steps over one or
 * more sprite sheets; the whole queue runs on the UI thread (Reanimated), and `onDone`
 * is called back on JS when the last step ends, so there are no JS timers to drift.
 *
 * Position encoding: pos = sheetIndex * STRIDE + frame, so a single animated value can
 * move across sheets (e.g. the square's peek sheet, then its sleep sheet).
 */
const STRIDE = 1000;
const NEVER = { reduceMotion: ReduceMotion.Never } as const;

export type Step =
    /** Play a segment (either direction) once, or `repeat` times. */
    | { sheet?: number; seg: Segment; repeat?: number }
    /** Stand on one frame for `ms`. */
    | { sheet?: number; hold: number; ms: number };

const at = (sheet: number | undefined, frame: number) => (sheet ?? 0) * STRIDE + frame;
const segMs = (from: number, to: number) => ((Math.abs(to - from) + 1) / ClipFPS) * 1000;

function stepAnim(s: Step) {
    if ('hold' in s) {
        const p = at(s.sheet, s.hold);
        return withSequence(withTiming(p, { duration: 0, ...NEVER }), withDelay(s.ms, withTiming(p, { duration: 0, ...NEVER })));
    }
    const [from, to] = s.seg;
    const run = withSequence(
        withTiming(at(s.sheet, from), { duration: 0, ...NEVER }),
        withTiming(at(s.sheet, to), { duration: segMs(from, to), easing: Easing.linear, ...NEVER }),
    );
    return s.repeat && s.repeat > 1 ? withRepeat(run, s.repeat) : run;
}

const stepEnd = (s: Step) => ('hold' in s ? at(s.sheet, s.hold) : at(s.sheet, s.seg[1]));

/** Total length of a queue in ms. */
export const stepsMs = (steps: Step[]) =>
    steps.reduce((t, s) => t + ('hold' in s ? s.ms : segMs(s.seg[0], s.seg[1]) * (s.repeat ?? 1)), 0);

export type ClipPlayer = {
    pos: SharedValue<number>;
    /** Replaces whatever plays with this queue. `onDone` runs only if it finishes uncancelled. */
    play: (steps: Step[], onDone?: () => void) => void;
    /** Stops and stands on one frame. */
    hold: (frame: number, sheet?: number) => void;
    stop: () => void;
    /** Where the player is now (JS read). */
    now: () => { sheet: number; frame: number };
};

export function useClipPlayer(initial = 0): ClipPlayer {
    const pos = useSharedValue(initial);
    useEffect(() => () => cancelAnimation(pos), [pos]);

    const play = useCallback((steps: Step[], onDone?: () => void) => {
        cancelAnimation(pos);
        if (steps.length === 0) return;
        const done = onDone ?? (() => {});
        const end = stepEnd(steps[steps.length - 1]);
        const finish: AnimationCallback = finished => {
            'worklet';
            if (finished) scheduleOnRN(done);
        };
        pos.set(withSequence(...steps.map(stepAnim), withTiming(end, { duration: 0, ...NEVER }, finish)));
    }, [pos]);

    const hold = useCallback((frame: number, sheet?: number) => {
        cancelAnimation(pos);
        pos.set(at(sheet, frame));
    }, [pos]);

    const stop = useCallback(() => cancelAnimation(pos), [pos]);
    const now = useCallback(() => {
        const p = pos.get();
        const sheet = Math.floor(p / STRIDE);
        return { sheet, frame: Math.floor(p - sheet * STRIDE) };
    }, [pos]);

    return { pos, play, hold, stop, now };
}

/**
 * One sprite sheet, cropped to a single frame by the parent (overflow hidden). Shows
 * when the player's position is on sheet `index`. `k` is dp per sheet pixel.
 */
export function SheetLayer({ index, sheet, k, pos, onLoad }: {
    index: number;
    sheet: ClipSheet;
    k: number;
    pos: SharedValue<number>;
    onLoad?: () => void;
}) {
    const cw = (sheet.w + 2) * k;
    const ch = (sheet.h + 2) * k;
    const animated = useAnimatedStyle(() => {
        const p = pos.get();
        const on = Math.floor(p / STRIDE) === index;
        const i = Math.min(Math.max(Math.floor(p - index * STRIDE), 0), sheet.frames - 1);
        return {
            opacity: on ? 1 : 0,
            transform: [{ translateX: -(i % sheet.cols) * cw }, { translateY: -Math.floor(i / sheet.cols) * ch }],
        };
    });
    return (
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: sheet.cols * cw, height: sheet.rows * ch }, animated]}>
            <Image source={sheet.source} style={StyleSheet.absoluteFill} contentFit="fill" transition={0} onLoad={onLoad} />
        </Animated.View>
    );
}

type ClipViewProps = {
    /** The sheets this view can play; the first one sets the frame size. */
    sheets: ClipSheet[];
    player: ClipPlayer;
    /** Size: give a height (feet clips) or a width (peek clips). */
    height?: number;
    width?: number;
    /** Mount the sheets (decoded). false shows the first sheet's still PNG instead. */
    live: boolean;
    /** Playing right now: the cache never takes the sheets back while busy. */
    busy?: boolean;
    /** All sheets loaded and decoded: safe to start playing. */
    onReady?: () => void;
    /** The cache took the sheets back (an idle view past the memory budget). */
    onEvicted?: () => void;
    mirror?: boolean;
    style?: StyleProp<ViewStyle>;
};

/**
 * A box exactly one frame big that shows the player's current frame, or the still PNG
 * when the sheets aren't live. Holds its sheets in the SheetCache while live.
 * Never takes touches and is hidden from screen readers (wrap it to make it tappable).
 */
export function ClipView({ sheets, player, height, width, live, busy = true, onReady, onEvicted, mirror, style }: ClipViewProps) {
    const first = sheets[0];
    const k = width !== undefined ? width / first.w : (height ?? first.h) / first.h;
    const keys = sheets.map(s => s.key).join('|');
    const hold = useRef<SheetHold | null>(null);
    const [evicted, setEvicted] = useState(false);
    const loaded = useRef(0);
    const fired = useRef(false);
    const readyCb = useRef(onReady);
    readyCb.current = onReady;
    const evictCb = useRef(onEvicted);
    evictCb.current = onEvicted;

    const mounted = live && !evicted;
    const fire = () => {
        if (fired.current) return;
        fired.current = true;
        readyCb.current?.();
    };

    useEffect(() => {
        if (!live) { setEvicted(false); return; }
        loaded.current = 0;
        fired.current = false;
        hold.current = holdSheets(keys.split('|'), () => {
            hold.current = null;
            setEvicted(true);
            evictCb.current?.();
        }, busy);
        // If a load event never comes (already decoded), start anyway.
        const fallback = setTimeout(fire, 900);
        return () => {
            clearTimeout(fallback);
            hold.current?.release();
            hold.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [live, keys]);

    useEffect(() => { hold.current?.setBusy(busy); }, [busy]);

    const onLoad = useCallback(() => {
        loaded.current += 1;
        if (loaded.current === sheets.length) fire();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sheets.length]);

    return (
        <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[{ width: first.w * k, height: first.h * k, overflow: 'hidden' }, mirror && { transform: [{ scaleX: -1 }] }, style]}
        >
            {mounted
                ? sheets.map((s, i) => <SheetLayer key={s.key} index={i} sheet={s} k={k} pos={player.pos} onLoad={onLoad} />)
                : first.still
                    ? <Image source={first.still} style={StyleSheet.absoluteFill} contentFit="contain" transition={0} />
                    : null}
        </View>
    );
}
