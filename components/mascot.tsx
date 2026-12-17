import { FriendColors, Mascots, type MascotPick } from '@/constants/mascots';
import { EASE_IN_OUT, EASE_OUT } from '@/constants/motion';
import { useFriendsStill } from '@/services/mascot/settings';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useEffect, useRef } from 'react';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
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
    type SharedValue,
} from 'react-native-reanimated';

const NEVER = { reduceMotion: ReduceMotion.Never } as const;
const t = (toValue: number, duration: number, easing = EASE_OUT) => withTiming(toValue, { duration, easing, ...NEVER });
const spring = (toValue: number) => withSpring(toValue, { damping: 9, stiffness: 170, mass: 0.8, ...NEVER });

type Props = MascotPick & {
    size?: number;
    /** Quiet loop while visible. 'breathe' = slow swell, 'bob' = gentle up and down (loaders). */
    idle?: 'breathe' | 'bob' | 'none';
    /** 'pop' = small hop in, 'peek' = rises from below, 'none' = just there. */
    enter?: 'pop' | 'peek' | 'none';
    /** Delay before the entrance, in ms. */
    delay?: number;
    /** Change this number to make the friend hop once (e.g. on a refresh). */
    hopKey?: number;
    /** Makes the friend tappable: it hops with a light haptic, then calls this. */
    onPress?: () => void;
    onLongPress?: () => void;
    style?: StyleProp<ViewStyle>;
};

/**
 * One clay friend with small, calm motion. All transforms pivot at the feet so it
 * stays planted. Reduce motion: fades in and stays still; pose changes still show.
 * Decorative unless `onPress` is set.
 */
export function Mascot({ friend, pose, size = 64, idle = 'breathe', enter = 'pop', delay = 80, hopKey, onPress, onLongPress, style }: Props) {
    const reduced = useFriendsStill();
    const opacity = useSharedValue(enter === 'none' ? 1 : 0);
    const y = useSharedValue(reduced || enter === 'none' ? 0 : enter === 'peek' ? size * 0.35 : 14);
    const squash = useSharedValue(1);
    const loop = useSharedValue(0);
    const firstHop = useRef(hopKey);

    const hop = () => {
        if (reduced) return;
        y.set(withSequence(t(-size * 0.16, 190), t(0, 180, EASE_IN_OUT)));
        squash.set(withDelay(360, withSequence(t(0.92, 80), spring(1))));
    };

    useEffect(() => {
        if (enter !== 'none') opacity.set(withDelay(delay, t(1, reduced ? 220 : 160)));
        if (!reduced) {
            if (enter === 'pop') {
                y.set(withDelay(delay, withSequence(t(-size * 0.1, 220), t(0, 180, EASE_IN_OUT))));
                squash.set(withDelay(delay + 400, withSequence(t(0.93, 80), spring(1))));
            } else if (enter === 'peek') {
                y.set(withDelay(delay, spring(0)));
            }
            if (idle !== 'none') {
                loop.set(withDelay(delay + 600, withRepeat(t(1, idle === 'bob' ? 700 : 1700, EASE_IN_OUT), -1, true)));
            }
        }
        return () => cancelAnimation(loop);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reduced]);

    useEffect(() => {
        if (hopKey === undefined || hopKey === firstHop.current) return;
        hop();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hopKey]);

    const animated = useAnimatedStyle(() => {
        const l = loop.get();
        const breathe = idle === 'breathe' ? 1 + 0.025 * l : 1;
        const bob = idle === 'bob' ? -size * 0.06 * l : 0;
        const s = squash.get();
        return {
            opacity: opacity.get(),
            transform: [
                { translateY: y.get() + bob },
                { translateY: size / 2 },
                { scaleX: (2 - s) * breathe },
                { scaleY: s * breathe },
                { translateY: -size / 2 },
            ],
        };
    });

    const body = (
        <Animated.View style={[{ width: size, height: size }, animated, style]} pointerEvents="none">
            <Image source={Mascots[friend][pose as never]} style={StyleSheet.absoluteFill} contentFit="contain" transition={0} />
        </Animated.View>
    );

    if (!onPress) {
        return (
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {body}
            </View>
        );
    }
    return (
        <Pressable
            hitSlop={8}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            onPress={() => {
                hop();
                if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onPress();
            }}
            onLongPress={onLongPress}
        >
            {body}
        </Pressable>
    );
}

const SPARKS = 12;

function Spark({ i, progress, radius, dot }: { i: number; progress: SharedValue<number>; radius: number; dot: number }) {
    // Even spread with a little jitter baked in by index so it never looks like a clock face.
    const angle = (i / SPARKS) * Math.PI * 2 + (i % 3) * 0.18;
    const reach = radius * (0.75 + ((i * 7) % 5) * 0.08);
    const scale = 0.7 + ((i * 5) % 4) * 0.15;
    const style = useAnimatedStyle(() => {
        const p = progress.get();
        return {
            opacity: p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85,
            transform: [
                { translateX: Math.cos(angle) * reach * p },
                { translateY: Math.sin(angle) * reach * p - 6 * p },
                { scale: scale * (1 - 0.4 * p) },
            ],
        };
    });
    return (
        <Animated.View
            style={[
                { position: 'absolute', width: dot, height: dot, borderRadius: dot / 2, backgroundColor: FriendColors[i % FriendColors.length] },
                i % 4 === 0 && { borderRadius: 2 },
                style,
            ]}
        />
    );
}

/**
 * A light burst of logo-coloured dots from the centre of its parent. Plays each time
 * `playKey` changes (and once on mount when `playOnMount`). About 0.8s. Renders
 * nothing with reduce motion on. Put it inside a positioned box the size of the area.
 */
export function Sparkles({ playKey = 0, radius = 70, dot = 7, delay = 0, playOnMount = true }: { playKey?: number; radius?: number; dot?: number; delay?: number; playOnMount?: boolean }) {
    const reduced = useFriendsStill();
    const progress = useSharedValue(0);
    const mounted = useRef(false);

    useEffect(() => {
        const first = !mounted.current;
        mounted.current = true;
        if (reduced || (first && !playOnMount)) return;
        progress.set(0);
        progress.set(withDelay(delay, withTiming(1, { duration: 820, easing: EASE_OUT, ...NEVER })));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [playKey, reduced]);

    if (reduced) return null;
    return (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
            {Array.from({ length: SPARKS }, (_, i) => (
                <Spark key={i} i={i} progress={progress} radius={radius} dot={dot} />
            ))}
        </View>
    );
}
