import { SheetLayer } from '@/components/mascot-clip';
import { beatMs, type Scene, type ScenePlace } from '@/constants/friend-scenes';
import { requestScene, sceneEnded, shouldInterrupt } from '@/services/friend-director';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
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
} from 'react-native-reanimated';

const NEVER = { reduceMotion: ReduceMotion.Never } as const;
const FPS = 24;
const run = (from: number, to: number) =>
    withSequence(
        withTiming(from, { duration: 0, ...NEVER }),
        withTiming(to, { duration: ((Math.abs(to - from) + 1) / FPS) * 1000, easing: Easing.linear, ...NEVER }),
    );
/** How far a walking friend travels in or out, in dp (it also fades at the far end). */
const SLIDE = 90;
const FADE = 260;

type Props = {
    /** Which spot this is; the director only plays scenes tagged for it. */
    place: ScenePlace;
    /** Height in dp; width follows the scene's frames. */
    height?: number;
    /** Wait after the screen comes into focus before asking for a scene, ms. */
    wait?: number;
    /** Position it (usually absolute) where the friend should stand. */
    style?: StyleProp<ViewStyle>;
};

/**
 * A spot where a friend may turn up for a short scene (walk in, do something, walk off).
 * Whether and what is up to services/friend-director (rare, never while typing, never with
 * Reduce Motion). Renders nothing otherwise. Never takes touches, hidden from screen readers.
 */
export function FriendStage({ place, height = 76, wait = 2500, style }: Props) {
    const [scene, setScene] = useState<Scene | null>(null);
    const frame = useSharedValue(0);
    const clip = useSharedValue(0);
    const x = useSharedValue(SLIDE);
    const opacity = useSharedValue(0);
    const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

    const clear = () => {
        timers.current.forEach(clearTimeout);
        timers.current = [];
    };
    const finish = useCallback(() => {
        clear();
        setScene(null);
        sceneEnded();
    }, []);

    // Ask once each time the screen gains focus; leave quietly when it loses focus.
    useFocusEffect(
        useCallback(() => {
            let alive = true;
            const t = setTimeout(() => {
                void requestScene(place).then(s => { if (alive && s) setScene(s); else if (s) sceneEnded(); });
            }, wait);
            return () => {
                alive = false;
                clearTimeout(t);
                setScene(cur => {
                    if (cur) sceneEnded();
                    return null;
                });
                clear();
            };
        }, [place, wait]),
    );

    useEffect(() => {
        if (!scene) return;
        const first = scene.beats[0];
        const last = scene.beats[scene.beats.length - 1];
        const total = scene.beats.reduce((t, b) => t + beatMs(b), 0);
        const inMs = first.slide === 'in' ? beatMs(first) : 0;
        const outMs = last.slide === 'out' ? beatMs(last) : 0;

        frame.set(withSequence(...scene.beats.map(b => (b.repeat && b.repeat > 1 ? withRepeat(run(b.from, b.to), b.repeat) : run(b.from, b.to)))));
        x.set(inMs ? SLIDE : 0);
        x.set(withSequence(
            withTiming(0, { duration: inMs, easing: Easing.out(Easing.quad), ...NEVER }),
            withDelay(total - inMs - outMs, withTiming(outMs ? SLIDE : 0, { duration: outMs, easing: Easing.in(Easing.quad), ...NEVER })),
        ));
        opacity.set(withSequence(
            withTiming(1, { duration: FADE, ...NEVER }),
            withDelay(Math.max(0, total - 2 * FADE), withTiming(0, { duration: FADE, ...NEVER })),
        ));
        timers.current.push(setTimeout(finish, total + 50));
        // Typing started or a dialog asked for quiet: fade out early.
        const poll = setInterval(() => {
            if (!shouldInterrupt()) return;
            clearInterval(poll);
            cancelAnimation(frame);
            cancelAnimation(x);
            opacity.set(withTiming(0, { duration: 160, ...NEVER }));
            timers.current.push(setTimeout(finish, 200));
        }, 250);
        return () => {
            clearInterval(poll);
            cancelAnimation(frame);
            cancelAnimation(x);
            cancelAnimation(opacity);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [scene]);

    const move = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateX: x.get() }] }));

    if (!scene) return null;
    const k = height / scene.sheet.h;
    return (
        <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[{ width: scene.sheet.w * k, height, overflow: 'hidden' }, style, move]}
        >
            <SheetLayer index={0} sheet={scene.sheet} k={k} clip={clip} frame={frame} />
        </Animated.View>
    );
}
