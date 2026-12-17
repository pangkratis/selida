import { ClipView, useClipPlayer, type Step } from '@/components/mascot/clip-player';
import { FRIENDS_TEST_MODE } from '@/constants/mascot-dev';
import { clipFor, type ClipKind, type ClipSheet, type FriendName } from '@/constants/mascot-manifest';
import { useIsFocused } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';

/** Pause between loops, ms. */
const GAP = 1200;

/** One loop of a clip, without the parts that only make sense with a slide (stroll walks). */
function loopSteps(sheet: ClipSheet): Step[] {
    const S = sheet.segments;
    switch (sheet.kind) {
        case 'peek': return [{ seg: S.peek }, { hold: sheet.rest, ms: 1500 }];
        case 'sleep': return [{ seg: S.doze }, { seg: S.snore, repeat: 3 }, { seg: S.wake }];
        case 'point': return [{ seg: S.reach }, { seg: S.tap, repeat: 2 }, { seg: S.back }];
        default: return [{ seg: S.linger }];
    }
}

type Props = {
    friend: FriendName;
    kind: ClipKind;
    /** Frame height in dp (the Home greeting friend is 52). */
    height: number;
    /** Point clips point right; 'left' mirrors. */
    toward?: 'left' | 'right';
    style?: StyleProp<ViewStyle>;
};

/**
 * Friends test mode only (constants/mascot-dev.ts): one friend playing one clip on a loop in a
 * fixed spot, to judge how it sits in the UI. Bypasses the scheduler on purpose; animates only
 * while its screen is focused. Renders nothing when test mode is off. Never takes touches.
 */
export function FriendSpot({ friend, kind, height, toward = 'right', style }: Props) {
    const sheet = clipFor(friend, kind);
    const focused = useIsFocused();
    const player = useClipPlayer(sheet?.rest ?? 0);
    const [ready, setReady] = useState(false);
    const [run, setRun] = useState(0);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        if (!sheet || !ready || !focused) return;
        player.play(loopSteps(sheet), () => { timer.current = setTimeout(() => setRun(r => r + 1), GAP); });
        return () => { if (timer.current) clearTimeout(timer.current); player.stop(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready, run, focused]);

    if (!FRIENDS_TEST_MODE || !sheet) return null;
    return (
        <ClipView sheets={[sheet]} player={player} height={height} mirror={toward === 'left'}
            live={focused} busy onReady={() => setReady(true)} onEvicted={() => setReady(false)} style={style} />
    );
}
