import { Mascot } from '@/components/mascot';
import { NudgeFriend } from '@/components/mascot/nudge-friend';
import { PeekFriend } from '@/components/mascot/peek-friend';
import { SceneFriend } from '@/components/mascot/scene-friend';
import { type FriendName, type Scene } from '@/constants/mascot-manifest';
import { type MascotPick } from '@/constants/mascots';
import { type MascotEventName } from '@/services/mascot/events';
import { ambientEnded, claimNudge, isQuiet, onQuietChange, registerSlot, requestAmbient } from '@/services/mascot/scheduler';
import { useFriendsLevel, useFriendsStill } from '@/services/mascot/settings';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

/**
 * A named spot inside a screen where a friend can be. It sits in normal z-order, so a
 * friend can stand behind a card, a button or a book cover (draw those after the slot).
 * The slot registers with the scheduler only while its screen is focused, so a slot on a
 * hidden tab never plays. The screen says what kind of spot it is (`role`); the scheduler
 * decides whether and what plays.
 *
 * Roles:
 * - ambient: an empty spot where a scene may happen (walk in, do something, walk off).
 * - nudge:   a friend pointing at a next step, within the nudge budget.
 * - peek:    a friend peeking over the edge below it (card or button), dozing off later.
 * - still:   a still pose with small motion (breathe, hop on tap).
 * Every friend is decorative: hidden from screen readers, never takes touches unless the
 * role is tappable (peek interactive, still with onPress).
 */
type Common = {
    /** Unique per spot, e.g. "book.cta" (screen.place). Scenes list the slot ids they fit. */
    id: string;
    style?: StyleProp<ViewStyle>;
};

export type AmbientSlotProps = Common & {
    role: 'ambient';
    /** Height in dp; width follows the scene. */
    height?: number;
    /** Wait after the screen comes into focus before asking for a scene, ms. */
    wait?: number;
    /** Events (while focused) that may also start a scene here. */
    accepts?: MascotEventName[];
};

export type NudgeSlotProps = Common & {
    role: 'nudge';
    friend: FriendName;
    /** Budget for this nudge; null when the caller already claimed it (it then always points). */
    nudge: { key: string; maxTimes: number } | null;
    toward?: 'left' | 'right';
    height?: number;
    delay?: number;
    whenSpent?: 'still' | 'hide';
    done?: boolean;
};

export type PeekSlotProps = Common & {
    role: 'peek';
    friend: FriendName;
    size?: number;
    delay?: number;
    sleepAfter?: number;
    interactive?: boolean;
    /** Send it away (happy hop, sinks back) when this is true, or when `leaveOn` fires. */
    away?: boolean;
    leaveOn?: MascotEventName;
    onGone?: () => void;
    /** With the Friends setting off: 'hide' (default) or keep a still pose (empty-state art). */
    whenOff?: 'hide' | 'still';
};

export type StillSlotProps = Common & MascotPick & {
    role: 'still';
    size?: number;
    idle?: 'breathe' | 'bob' | 'none';
    enter?: 'pop' | 'peek' | 'none';
    delay?: number;
    hopKey?: number;
    onPress?: () => void;
    onLongPress?: () => void;
};

export type MascotSlotProps = AmbientSlotProps | NudgeSlotProps | PeekSlotProps | StillSlotProps;

/** Registers the slot with the scheduler while focused; returns a ref to measure it. */
function useSlot(id: string, accepts: MascotEventName[], onEvent: (name: MascotEventName) => void) {
    const ref = useRef<View>(null);
    const handler = useRef(onEvent);
    handler.current = onEvent;
    const acceptsKey = accepts.join(',');
    useFocusEffect(
        useCallback(() => registerSlot({
            id,
            accepts: acceptsKey ? (acceptsKey.split(',') as MascotEventName[]) : [],
            onEvent: name => handler.current(name),
            measure: () => new Promise(resolve => {
                if (!ref.current) return resolve(null);
                ref.current.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
            }),
        }), [id, acceptsKey]),
    );
    return ref;
}

export function MascotSlot(props: MascotSlotProps) {
    switch (props.role) {
        case 'ambient': return <AmbientSlot {...props} />;
        case 'nudge': return <NudgeSlot {...props} />;
        case 'peek': return <PeekSlot {...props} />;
        case 'still': return <StillSlot {...props} />;
    }
}

function AmbientSlot({ id, height = 76, wait = 2500, accepts = ['user.idle', 'app.opened'], style }: AmbientSlotProps) {
    const [scene, setScene] = useState<Scene | null>(null);
    const [interrupt, setInterrupt] = useState(false);
    const playing = useRef(false);
    const focused = useRef(false);

    const ask = useCallback((trigger: MascotEventName) => {
        if (playing.current || !focused.current) return;
        playing.current = true;
        void requestAmbient(id, trigger).then(s => {
            if (s && focused.current) { setInterrupt(false); setScene(s); }
            else { if (s) ambientEnded(); playing.current = false; }
        });
    }, [id]);

    const ref = useSlot(id, accepts, ask);

    useFocusEffect(
        useCallback(() => {
            focused.current = true;
            const t = setTimeout(() => ask('screen.focused'), wait);
            return () => {
                focused.current = false;
                clearTimeout(t);
                setScene(cur => { if (cur) ambientEnded(); return null; });
                playing.current = false;
            };
        }, [ask, wait]),
    );

    useEffect(() => {
        if (!scene) return;
        if (isQuiet()) setInterrupt(true);
        return onQuietChange(q => { if (q) setInterrupt(true); });
    }, [scene]);

    const end = () => {
        setScene(null);
        ambientEnded();
        playing.current = false;
    };

    return (
        <View ref={ref} pointerEvents="none" style={style} collapsable={false}>
            {scene ? <SceneFriend scene={scene} height={height} interrupt={interrupt} onEnd={end} /> : null}
        </View>
    );
}

function NudgeSlot({ id, friend, nudge, style, ...rest }: NudgeSlotProps) {
    const still = useFriendsStill();
    const off = useFriendsLevel() === 'off';
    const [active, setActive] = useState<boolean | null>(nudge ? null : true);
    const ref = useSlot(id, [], () => {});
    const key = nudge?.key;
    const max = nudge?.maxTimes ?? 0;
    useEffect(() => {
        let alive = true;
        if (!key) setActive(true);
        else void claimNudge(key, max).then(ok => { if (alive) setActive(ok); });
        return () => { alive = false; };
    }, [key, max]);
    return (
        <View ref={ref} pointerEvents="none" style={style} collapsable={false}>
            <NudgeFriend friend={friend} active={off ? false : active} still={still} {...rest} />
        </View>
    );
}

function PeekSlot({ id, friend, away = false, leaveOn, onGone, whenOff = 'hide', style, ...rest }: PeekSlotProps) {
    const level = useFriendsLevel();
    const still = useFriendsStill();
    const [leaving, setLeaving] = useState(false);
    const ref = useSlot(id, leaveOn ? [leaveOn] : [], name => { if (name === leaveOn) setLeaving(true); });
    useEffect(() => { if (!away) setLeaving(false); }, [away]);
    if (level === 'off' && whenOff === 'hide') return null;
    return (
        <View ref={ref} pointerEvents="box-none" style={style} collapsable={false}>
            <PeekFriend friend={friend} away={away || leaving} onGone={onGone} still={still} {...rest} />
        </View>
    );
}

function StillSlot({ id, style, ...rest }: StillSlotProps) {
    const ref = useSlot(id, [], () => {});
    return (
        <View ref={ref} style={style} collapsable={false}>
            <Mascot {...rest} />
        </View>
    );
}
