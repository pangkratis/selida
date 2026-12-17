import { SCENES, type Scene, type ScenePlace } from '@/constants/friend-scenes';
import { lastNudgeAt } from '@/services/nudges';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AccessibilityInfo, Keyboard } from 'react-native';

/**
 * Decides when a friend may appear for an ambient scene (not nudges, see services/nudges.ts).
 * Rules, all must pass:
 * - Reduce Motion is off (ambient scenes are pure decoration).
 * - Nothing while the keyboard is up (typing), and nothing while a screen asked for quiet
 *   (setQuiet, e.g. a dialog or the rating prompt).
 * - At most MAX_PER_SESSION scenes per app launch, one at a time, and not within a minute of a nudge.
 * - At least GLOBAL_COOLDOWN between scenes, and SCENE_COOLDOWN before the same scene repeats
 *   (both remembered across launches). In development these two are skipped so a reload replays.
 */
const MAX_PER_SESSION = 1;
const GLOBAL_COOLDOWN = 6 * 60 * 60 * 1000;
const SCENE_COOLDOWN = 3 * 24 * 60 * 60 * 1000;
const AFTER_NUDGE = 60 * 1000;
const KEY = 'director:';

let shownThisSession = 0;
let playing = false;
let keyboardUp = false;
const quiet = new Set<string>();

Keyboard.addListener('keyboardDidShow', () => { keyboardUp = true; });
Keyboard.addListener('keyboardDidHide', () => { keyboardUp = false; });

/** A screen or dialog that must stay calm: setQuiet('rating', true) … setQuiet('rating', false). */
export function setQuiet(reason: string, on: boolean) {
    if (on) quiet.add(reason);
    else quiet.delete(reason);
}

/** True when a playing scene should leave right away (typing started, quiet requested). */
export function shouldInterrupt() {
    return keyboardUp || quiet.size > 0;
}

/** Asks for a scene at `place`. Returns one (and books it) or null. Call sceneEnded() after. */
export async function requestScene(place: ScenePlace): Promise<Scene | null> {
    if (playing || shownThisSession >= MAX_PER_SESSION || shouldInterrupt()) return null;
    if (Date.now() - lastNudgeAt() < AFTER_NUDGE) return null;
    if (await AccessibilityInfo.isReduceMotionEnabled()) return null;
    try {
        const now = Date.now();
        if (!__DEV__) {
            const last = Number((await AsyncStorage.getItem(KEY + 'last')) ?? 0);
            if (now - last < GLOBAL_COOLDOWN) return null;
        }
        const candidates: Scene[] = [];
        for (const scene of SCENES) {
            if (!scene.places.includes(place)) continue;
            if (!__DEV__) {
                const at = Number((await AsyncStorage.getItem(KEY + scene.id)) ?? 0);
                if (now - at < SCENE_COOLDOWN) continue;
            }
            candidates.push(scene);
        }
        if (candidates.length === 0 || playing || shouldInterrupt()) return null;
        const scene = candidates[Math.floor(Math.random() * candidates.length)];
        playing = true;
        shownThisSession += 1;
        await AsyncStorage.multiSet([[KEY + 'last', String(now)], [KEY + scene.id, String(now)]]);
        return scene;
    } catch {
        return null;
    }
}

export function sceneEnded() {
    playing = false;
}
