import { ClipView, useClipPlayer } from '@/components/mascot/clip-player';
import { clipFor, type FriendName } from '@/constants/mascot-manifest';
import { useEffect, useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

const NEVER = { reduceMotion: ReduceMotion.Never } as const;

export type NudgeFriendProps = {
    /** Any friend with a point clip. */
    friend: FriendName;
    /** Which side the thing it points at is on. The clip points right; left is mirrored. */
    toward?: 'left' | 'right';
    /** Height in dp; width follows the friend's shape. */
    height?: number;
    /** true = point now, false = no nudge this time, null = still deciding. */
    active: boolean | null;
    delay?: number;
    /** When there is no nudge: 'still' keeps the friend standing there, 'hide' shows nothing. */
    whenSpent?: 'still' | 'hide';
    /** Set true when the nudge did its job (e.g. the user rated): the friend fades away. */
    done?: boolean;
    /** Force stills (reduce motion, friends setting off). */
    still?: boolean;
    style?: StyleProp<ViewStyle>;
};

/**
 * A clay friend that points at something the user could do next. Points twice, a few
 * seconds apart, then stands still. Whether it points is decided by the caller (the
 * scheduler's nudge budget). Once it's done its sheet is released and a still PNG stays.
 * Reduce motion: a still frame (pointing when active, standing when not). Never takes touches.
 */
export function NudgeFriend({ friend, toward = 'right', height = 72, active, delay = 600, whenSpent = 'still', done = false, still, style }: NudgeFriendProps) {
    const sheet = clipFor(friend, 'point');
    const reduced = useReducedMotion() || !!still;
    const player = useClipPlayer(0);
    const [ready, setReady] = useState(false);
    const [finished, setFinished] = useState(false);
    const opacity = useSharedValue(whenSpent === 'still' ? 1 : 0);

    if (!sheet) throw new Error(`NudgeFriend: ${friend} has no point clip`);
    const P = sheet.segments;
    const live = !!active && !finished && !done;

    useEffect(() => {
        if (!active || done) return;
        if (opacity.get() < 1) opacity.set(withDelay(Math.max(0, delay - 200), withTiming(1, { duration: 200, ...NEVER })));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active]);

    useEffect(() => {
        if (!live || !ready) return;
        if (reduced) {
            player.hold(P.pointing[0]);
            return;
        }
        const round = [{ seg: P.reach }, { seg: P.tap, repeat: 2 }, { seg: P.back }] as const;
        player.play([{ hold: 0, ms: delay }, ...round, { hold: sheet.rest, ms: 3500 }, ...round], () => setFinished(true));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [live, ready, reduced]);

    useEffect(() => {
        if (!done) return;
        player.stop();
        opacity.set(withTiming(0, { duration: 220, ...NEVER }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [done]);

    const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));

    if (whenSpent === 'hide' && !active) return null;
    // Reduce motion while active: hold the pointing frame (needs the sheet); otherwise the still PNG.
    return (
        <Animated.View pointerEvents="none" style={[fade, style]}>
            <ClipView sheets={[sheet]} player={player} height={height} mirror={toward === 'left'}
                live={live} busy={live && !reduced} onReady={() => setReady(true)} onEvicted={() => setReady(false)} />
        </Animated.View>
    );
}
