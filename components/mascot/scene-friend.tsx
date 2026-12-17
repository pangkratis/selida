import { ClipView, stepsMs, useClipPlayer } from '@/components/mascot/clip-player';
import { segmentMs, type Scene } from '@/constants/mascot-manifest';
import { useEffect, useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
    cancelAnimation,
    Easing,
    ReduceMotion,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withSequence,
    withTiming,
} from 'react-native-reanimated';

const NEVER = { reduceMotion: ReduceMotion.Never } as const;
/** How far a walking friend travels in or out, in dp (it also fades at the far end). */
const SLIDE = 90;
const FADE = 260;

type Props = {
    scene: Scene;
    height?: number;
    /** Set true to leave early (typing started, a dialog asked for quiet): a quick fade. */
    interrupt?: boolean;
    /** Called once when the scene has played out or faded away after an interrupt. */
    onEnd: () => void;
    style?: StyleProp<ViewStyle>;
};

/**
 * Plays one ambient scene: walks in, does its beats, walks off. Frames, slide and fade
 * all run on the UI thread; onEnd comes from the frame queue's own end callback.
 * Never takes touches, hidden from screen readers.
 */
export function SceneFriend({ scene, height = 76, interrupt = false, onEnd, style }: Props) {
    const player = useClipPlayer(scene.beats[0].seg[0]);
    const x = useSharedValue(SLIDE);
    const opacity = useSharedValue(0);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        if (!ready) return;
        const steps = scene.beats.map(b => ({ seg: b.seg, repeat: b.repeat }));
        const total = stepsMs(steps);
        const first = scene.beats[0];
        const last = scene.beats[scene.beats.length - 1];
        const inMs = first.slide === 'in' ? segmentMs(first.seg, first.repeat) : 0;
        const outMs = last.slide === 'out' ? segmentMs(last.seg, last.repeat) : 0;

        player.play(steps, onEnd);
        x.set(inMs ? SLIDE : 0);
        x.set(withSequence(
            withTiming(0, { duration: inMs, easing: Easing.out(Easing.quad), ...NEVER }),
            withDelay(total - inMs - outMs, withTiming(outMs ? SLIDE : 0, { duration: outMs, easing: Easing.in(Easing.quad), ...NEVER })),
        ));
        opacity.set(withSequence(
            withTiming(1, { duration: FADE, ...NEVER }),
            withDelay(Math.max(0, total - 2 * FADE), withTiming(0, { duration: FADE, ...NEVER })),
        ));
        return () => {
            player.stop();
            cancelAnimation(x);
            cancelAnimation(opacity);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready]);

    useEffect(() => {
        if (!interrupt) return;
        player.stop();
        cancelAnimation(x);
        const t = setTimeout(onEnd, 200);
        opacity.set(withTiming(0, { duration: 160, ...NEVER }));
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [interrupt]);

    const move = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateX: x.get() }] }));

    return (
        <Animated.View pointerEvents="none" style={[style, move]}>
            <ClipView sheets={[scene.sheet]} player={player} height={height} live busy onReady={() => setReady(true)} />
        </Animated.View>
    );
}
