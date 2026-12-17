import { SceneFriend } from '@/components/mascot/scene-friend';
import { type Scene } from '@/constants/mascot-manifest';
import { ambientEnded, isQuiet, onQuietChange, requestAmbient } from '@/services/mascot/scheduler';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';

type Props = {
    /** Which slot this is; the director only plays scenes listed for it. */
    place: string;
    height?: number;
    /** Wait after the screen comes into focus before asking for a scene, ms. */
    wait?: number;
    style?: StyleProp<ViewStyle>;
};

/** An ambient scene spot. Thin wrapper kept while screens move to MascotSlot. */
export function FriendStage({ place, height = 76, wait = 2500, style }: Props) {
    const [scene, setScene] = useState<Scene | null>(null);
    const [interrupt, setInterrupt] = useState(false);

    useFocusEffect(
        useCallback(() => {
            let alive = true;
            const t = setTimeout(() => {
                void requestAmbient(place, 'screen.focused').then(s => { if (alive && s) { setInterrupt(false); setScene(s); } else if (s) ambientEnded(); });
            }, wait);
            return () => {
                alive = false;
                clearTimeout(t);
                setScene(cur => { if (cur) ambientEnded(); return null; });
            };
        }, [place, wait]),
    );

    useEffect(() => {
        if (!scene) return;
        if (isQuiet()) setInterrupt(true);
        return onQuietChange(q => { if (q) setInterrupt(true); });
    }, [scene]);

    if (!scene) return null;
    return (
        <SceneFriend scene={scene} height={height} interrupt={interrupt} style={style}
            onEnd={() => { setScene(null); ambientEnded(); }} />
    );
}
