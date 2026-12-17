import { ClipView, useClipPlayer, type Step } from '@/components/mascot/clip-player';
import { clipFor, type FriendName } from '@/constants/mascot-manifest';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

/** Sheet indexes inside this player. */
const PEEK = 0;
const SLEEP = 1;
/** How many snore loops before it lies still, so it never animates forever. */
const SNORES = 4;

type Phase = 'hidden' | 'peeking' | 'awake' | 'asleep' | 'waking' | 'leaving';

export type PeekFriendProps = {
    /** Any friend with peek and sleep clips (see friendsWith('peek', 'sleep')). */
    friend: FriendName;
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
    /** Force the still pose (reduce motion, friends setting off). */
    still?: boolean;
    style?: StyleProp<ViewStyle>;
};

/**
 * A friend peeks over the edge below it, waves, and dozes off after a while.
 * Tap: wakes it with a silly hop (or waves again if awake). `away`: happy hop, then it hides.
 * The whole wake-doze-snore run is one queue on the UI thread (no JS timers).
 * Still (reduce motion or setting): a still pose, and it simply disappears when sent away.
 */
export function PeekFriend({ friend, size = 128, delay = 250, sleepAfter = 5000, interactive = true, away = false, onGone, still, style }: PeekFriendProps) {
    const peek = clipFor(friend, 'peek');
    const sleep = clipFor(friend, 'sleep');
    const reduced = useReducedMotion() || !!still;
    const player = useClipPlayer(0);
    const phase = useRef<Phase>('hidden');
    const [ready, setReady] = useState(false);
    const [busy, setBusy] = useState(true);

    if (!peek || !sleep) throw new Error(`PeekFriend: ${friend} has no peek/sleep clips`);
    const S = peek.segments;
    const Z = sleep.segments;

    /** Awake for a while, then doze, snore a few times and lie still asleep. */
    const awakeThenDoze = (wait: number): Step[] => [
        { sheet: PEEK, hold: peek.rest, ms: wait },
        { sheet: SLEEP, seg: Z.doze },
        { sheet: SLEEP, seg: Z.snore, repeat: SNORES },
        { sheet: SLEEP, hold: Z.doze[1], ms: 0 },
    ];
    const settle = () => { phase.current = 'asleep'; setBusy(false); };

    useEffect(() => {
        if (reduced || !ready) return;
        phase.current = 'peeking';
        setBusy(true);
        player.play([{ sheet: PEEK, hold: 0, ms: delay }, { sheet: PEEK, seg: S.peek }, ...awakeThenDoze(sleepAfter)], settle);
        // Phase follows the queue: read it from the position when needed (see onPress).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reduced, ready]);

    useEffect(() => {
        if (!away) return;
        if (reduced || phase.current === 'hidden' || !ready) {
            phase.current = 'hidden';
            player.hold(0, PEEK);
            onGone?.();
            return;
        }
        // Happy hop (the wake clip, arms up), then sink back down: the rise played backwards.
        phase.current = 'leaving';
        setBusy(true);
        player.play([{ sheet: SLEEP, seg: Z.wake }, { sheet: PEEK, seg: [S.rise[1], S.rise[0]] }], () => {
            phase.current = 'hidden';
            onGone?.();
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [away]);

    const onPress = () => {
        if (!interactive || reduced || !ready || phase.current === 'leaving' || phase.current === 'hidden') return;
        const { sheet, frame } = player.now();
        if (sheet === PEEK && frame < S.wave[0]) return; // still rising
        if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setBusy(true);
        phase.current = 'waking';
        const asleep = sheet === SLEEP && frame <= Z.snore[1];
        player.play(
            asleep
                ? [{ sheet: SLEEP, seg: Z.wake }, ...awakeThenDoze(sleepAfter * 1.5)]
                : [{ sheet: PEEK, seg: S.wave }, ...awakeThenDoze(sleepAfter)],
            settle,
        );
    };

    const box = { width: size, height: (peek.h * size) / peek.w };
    return (
        <Pressable
            onPress={onPress}
            disabled={!interactive}
            pointerEvents={interactive ? 'auto' : 'none'}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={[box, style]}
        >
            <ClipView sheets={[peek, sleep]} player={player} width={size} live={!reduced} busy={busy}
                onReady={() => setReady(true)} onEvicted={() => setReady(false)} />
        </Pressable>
    );
}
