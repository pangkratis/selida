import { NudgeFriend } from '@/components/mascot/nudge-friend';
import { type FriendName } from '@/constants/mascot-manifest';
import { claimNudge } from '@/services/mascot/scheduler';
import { useEffect, useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';

export type GuideFriend = FriendName;

type Props = {
    friend: GuideFriend;
    toward?: 'left' | 'right';
    height?: number;
    /** Budget key for services/nudges (once per session, `maxTimes` ever). Leave out when the
     *  caller already claimed the nudge (it then always points). */
    nudgeKey?: string;
    maxTimes?: number;
    delay?: number;
    whenSpent?: 'still' | 'hide';
    done?: boolean;
    style?: StyleProp<ViewStyle>;
};

/** A friend pointing at a next step, gated by the nudge budget. Thin wrapper kept while screens move to MascotSlot. */
export function FriendGuide({ nudgeKey, maxTimes = 3, ...rest }: Props) {
    const [active, setActive] = useState<boolean | null>(nudgeKey ? null : true);
    useEffect(() => {
        let alive = true;
        if (!nudgeKey) setActive(true);
        else void claimNudge(nudgeKey, maxTimes).then(ok => { if (alive) setActive(ok); });
        return () => { alive = false; };
    }, [nudgeKey, maxTimes]);
    return <NudgeFriend {...rest} active={active} />;
}
