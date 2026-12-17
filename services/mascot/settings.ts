import { logError } from '@/services/errorLog';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import type { FriendsLevel } from './rules';

/**
 * The user's "Friends" setting (Settings → Preferences).
 * - lively: more ambient scenes, shorter gaps.
 * - calm (default): today's behaviour.
 * - off: no clips, scenes, nudges or pop-ups; friends that are part of a card's
 *   design (greeting, rating card, empty states) stay as still art.
 */
const STORAGE_KEY = 'selida.friendsLevel';
const DEFAULT: FriendsLevel = 'calm';

let current: FriendsLevel = DEFAULT;
const listeners = new Set<() => void>();
const isLevel = (v: unknown): v is FriendsLevel => v === 'lively' || v === 'calm' || v === 'off';

export async function loadFriendsLevel(): Promise<void> {
    try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);
        if (isLevel(stored)) current = stored;
    } catch (e) {
        void logError(e, 'mascot-settings/load');
    }
    listeners.forEach(l => l());
}

export function setFriendsLevel(level: FriendsLevel) {
    current = level;
    listeners.forEach(l => l());
    AsyncStorage.setItem(STORAGE_KEY, level).catch(e => void logError(e, 'mascot-settings/save'));
}

export const getFriendsLevel = () => current;

export function onFriendsLevelChange(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
}

export const useFriendsLevel = (): FriendsLevel => useSyncExternalStore(onFriendsLevelChange, () => current, () => DEFAULT);

/** True when friends should hold still: system Reduce Motion, or the setting is Off. */
export function useFriendsStill(): boolean {
    const reduced = useReducedMotion();
    const level = useFriendsLevel();
    return reduced || level === 'off';
}
