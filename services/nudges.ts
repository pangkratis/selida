import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Keeps the friends' nudges rare. A nudge (a friend pointing at a button, the stars, ...)
 * plays at most once per app session for its key, and at most `maxTimes` ever.
 * Counts live in AsyncStorage under `nudge:<key>`; failures just mean "no nudge".
 */
const PREFIX = 'nudge:';
const thisSession = new Set<string>();
let lastShown = 0;

/** When a nudge last played (ms), so ambient scenes keep their distance (friend-director). */
export const lastNudgeAt = () => lastShown;

export async function claimNudge(key: string, maxTimes: number): Promise<boolean> {
    if (thisSession.has(key)) return false;
    thisSession.add(key);
    try {
        const shown = Number((await AsyncStorage.getItem(PREFIX + key)) ?? 0);
        if (shown >= maxTimes) return false;
        await AsyncStorage.setItem(PREFIX + key, String(shown + 1));
        lastShown = Date.now();
        return true;
    } catch {
        return false;
    }
}

/** The nudge did its job (e.g. the user rated): never show it again. */
export function retireNudge(key: string, maxTimes: number) {
    thisSession.add(key);
    void AsyncStorage.setItem(PREFIX + key, String(maxTimes)).catch(() => {});
}
