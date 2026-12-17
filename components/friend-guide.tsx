import { SheetLayer } from '@/components/mascot-clip';
import { ClipFPS, FriendClips, type ClipSheet } from '@/constants/friend-clips';
import { claimNudge } from '@/services/nudges';
import { useEffect, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
    cancelAnimation,
    Easing,
    ReduceMotion,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withDelay,
    withRepeat,
    withSequence,
    withTiming,
} from 'react-native-reanimated';

type Clips = typeof FriendClips;
/** Friends that have a rendered point clip. */
export type GuideFriend = { [K in keyof Clips]: 'point' extends keyof Clips[K] ? K : never }[keyof Clips];

const NEVER = { reduceMotion: ReduceMotion.Never } as const;
const run = (from: number, to: number) =>
    withSequence(
        withTiming(from, { duration: 0, ...NEVER }),
        withTiming(to, { duration: ((Math.abs(to - from) + 1) / ClipFPS) * 1000, easing: Easing.linear, ...NEVER }),
    );
/** Point clip frames: 0-19 look + reach, 20-35 two "this one!" taps, 36-55 back to rest. */
const POINTING = 24;
const round = () => withSequence(run(0, 19), withRepeat(run(20, 35), 2), run(36, 55));

type Props = {
    friend: GuideFriend;
    /** Which side the thing it points at is on. The clip points right; left is mirrored. */
    toward?: 'left' | 'right';
    /** Height in dp; width follows the friend's shape. */
    height?: number;
    /** Budget key for services/nudges (once per session, `maxTimes` ever). Leave out when the
     *  caller already claimed the nudge (it then always points). */
    nudgeKey?: string;
    maxTimes?: number;
    delay?: number;
    /** Once the nudge is used up: 'still' keeps the friend standing there, 'hide' shows nothing. */
    whenSpent?: 'still' | 'hide';
    /** Set true when the nudge did its job (e.g. the user rated): the friend fades away. */
    done?: boolean;
    style?: StyleProp<ViewStyle>;
};

/**
 * A clay friend that points at something the user could do next (rendered Blender clip,
 * see constants/friend-clips.ts). Points twice, a few seconds apart, then stands still.
 * Rare by design: claimNudge decides whether it points at all. Never takes touches.
 * Reduce motion: a still frame (pointing when the nudge is on, standing when it isn't).
 */
export function FriendGuide({ friend, toward = 'right', height = 72, nudgeKey, maxTimes = 3, delay = 600, whenSpent = 'still', done = false, style }: Props) {
    const sheet = (FriendClips[friend] as { point: ClipSheet }).point;
    const reduced = useReducedMotion();
    const [active, setActive] = useState<boolean | null>(null);
    const frame = useSharedValue(0);
    const clip = useSharedValue(0);
    const opacity = useSharedValue(whenSpent === 'still' ? 1 : 0);

    useEffect(() => {
        let alive = true;
        if (!nudgeKey) setActive(true);
        else void claimNudge(nudgeKey, maxTimes).then(ok => { if (alive) setActive(ok); });
        return () => { alive = false; };
    }, [nudgeKey, maxTimes]);

    useEffect(() => {
        if (!active || done) return;
        if (opacity.get() < 1) opacity.set(withDelay(Math.max(0, delay - 200), withTiming(1, { duration: 200, ...NEVER })));
        if (reduced) {
            frame.set(POINTING);
            return;
        }
        frame.set(withDelay(delay, withSequence(round(), withDelay(3500, round()))));
        return () => cancelAnimation(frame);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active, reduced]);

    useEffect(() => {
        if (!done) return;
        cancelAnimation(frame);
        opacity.set(withTiming(0, { duration: 220, ...NEVER }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [done]);

    const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));

    if (active === null && whenSpent === 'hide') return null;
    if (active === false && whenSpent === 'hide') return null;

    const k = height / sheet.h;
    return (
        <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[{ width: sheet.w * k, height, overflow: 'hidden' }, toward === 'left' && { transform: [{ scaleX: -1 }] }, fade, style]}
        >
            <View style={{ flex: 1 }}>
                <SheetLayer index={0} sheet={sheet} k={k} clip={clip} frame={frame} />
            </View>
        </Animated.View>
    );
}
