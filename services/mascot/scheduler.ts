import { FriendNames, Scenes, type FriendName, type Scene } from '@/constants/mascot-manifest';
import { affinity, Personalities } from '@/constants/mascot-personalities';
import { claimNudgeBudget, resetNudgeSession } from '@/services/nudges';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AccessibilityInfo, Keyboard } from 'react-native';
import { emit, on, onAny, type MascotEventName, type MascotEvents } from './events';
import { Rules } from './rules';
import { getFriendsLevel } from './settings';

/**
 * The one place that decides whether a friend appears. Screens emit events and offer
 * slots; the scheduler checks the rules (services/mascot/rules.ts), the user's setting
 * and Reduce Motion, then lets a slot play. Deterministic rules plus a little randomness
 * in the pick; no network, no model.
 *
 * Budgets:
 * - ambient: scenes nobody asked for (per launch, global cooldown, same-scene cooldown).
 * - nudges: services/nudges.ts storage (once per launch per key, maxTimes ever).
 * - reactions: automatic responses to the user's own action (per launch, min gap).
 */

// ── Quiet ────────────────────────────────────────────────────────────────────

const quietReasons = new Set<string>();
const quietListeners = new Set<(quiet: boolean) => void>();
let screen = '/';

const notifyQuiet = () => {
    const q = isQuiet();
    quietListeners.forEach(l => l(q));
};
function setQuietReason(reason: string, on_: boolean) {
    const before = quietReasons.has(reason);
    if (on_) quietReasons.add(reason);
    else quietReasons.delete(reason);
    if (before !== on_) notifyQuiet();
}

/** True while friends must stay away: typing, a dialog, a quiet screen. */
export const isQuiet = () => quietReasons.size > 0;
/** Called on every change of quiet; a playing moment leaves when it turns true. */
export function onQuietChange(fn: (quiet: boolean) => void) {
    quietListeners.add(fn);
    return () => { quietListeners.delete(fn); };
}

Keyboard.addListener('keyboardDidShow', () => setQuietReason('keyboard', true));
Keyboard.addListener('keyboardDidHide', () => setQuietReason('keyboard', false));
on('ui.quiet', ({ reason }) => setQuietReason(`ui:${reason}`, true));
on('ui.loud', ({ reason }) => setQuietReason(`ui:${reason}`, false));
on('screen.focused', ({ screen: s }) => {
    screen = s;
    setQuietReason('screen', Rules.quietScreens.some(q => s === q || s.startsWith(q + '/')));
    touched();
});

let reduceMotion = false;
void AccessibilityInfo.isReduceMotionEnabled().then(v => { reduceMotion = v; });
AccessibilityInfo.addEventListener('reduceMotionChanged', v => { reduceMotion = v; });

// ── Idle ─────────────────────────────────────────────────────────────────────

let idleTimer: ReturnType<typeof setTimeout> | null = null;
/** Any touch anywhere (root layout capture). Restarts the idle clock. */
export function touched() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
        idleTimer = null;
        if (!isQuiet() && getFriendsLevel() !== 'off') emit('user.idle', { screen });
    }, Rules.idleMs);
}

// ── Slots ────────────────────────────────────────────────────────────────────

export type SlotRegistration = {
    id: string;
    /** Events this slot wants to hear about while its screen is focused. */
    accepts: MascotEventName[];
    onEvent: <E extends MascotEventName>(name: E, payload: MascotEvents[E]) => void;
    /** Where it is on screen, for overlay moments that walk into a slot. */
    measure?: () => Promise<{ x: number; y: number; width: number; height: number } | null>;
};

const slots = new Map<string, SlotRegistration>();

/** A slot registers while its screen is focused; the returned function unregisters it. */
export function registerSlot(reg: SlotRegistration): () => void {
    slots.set(reg.id, reg);
    return () => { if (slots.get(reg.id) === reg) slots.delete(reg.id); };
}

export const focusedSlots = () => [...slots.keys()];
export const slotById = (id: string) => slots.get(id);

onAny((name, payload) => {
    slots.forEach(s => { if (s.accepts.includes(name)) s.onEvent(name, payload); });
});

// ── Ambient scenes ───────────────────────────────────────────────────────────

const KEY = 'director:'; // same storage keys as the old director, so cooldowns carry over
let ambientShown = 0;
let ambientPlaying = false;
let lastNudge = 0;
const skipCooldowns = () => __DEV__ && Rules.devSkipsCooldowns;

/** A scene's weight: its friend's personality for this trigger and this kind of clip. */
const weigh = (scene: Scene, trigger: MascotEventName) => affinity(scene.friend, trigger, scene.sheet.kind);

function pickWeighted<T>(items: { item: T; weight: number }[]): T | null {
    const total = items.reduce((t, i) => t + Math.max(0, i.weight), 0);
    if (total <= 0) return null;
    let r = Math.random() * total;
    for (const i of items) {
        r -= Math.max(0, i.weight);
        if (r <= 0) return i.item;
    }
    return items[items.length - 1].item;
}

/** Asks for an ambient scene in a slot. Returns one (and books it) or null. Call ambientEnded() after. */
export async function requestAmbient(slotId: string, trigger: MascotEventName): Promise<Scene | null> {
    const level = getFriendsLevel();
    if (level === 'off' || reduceMotion) return null;
    const rule = Rules.ambient[level];
    if (ambientPlaying || ambientShown >= rule.perLaunch || isQuiet()) return null;
    if (Date.now() - lastNudge < Rules.afterNudgeMs) return null;
    try {
        const now = Date.now();
        if (!skipCooldowns()) {
            const last = Number((await AsyncStorage.getItem(KEY + 'last')) ?? 0);
            if (now - last < rule.cooldownMs) return null;
        }
        const candidates: { item: Scene; weight: number }[] = [];
        for (const scene of Scenes) {
            if (!scene.slots.includes(slotId)) continue;
            if (!skipCooldowns()) {
                const at = Number((await AsyncStorage.getItem(KEY + scene.id)) ?? 0);
                if (now - at < rule.sameSceneMs) continue;
            }
            candidates.push({ item: scene, weight: weigh(scene, trigger) });
        }
        const scene = pickWeighted(candidates);
        if (!scene || ambientPlaying || isQuiet() || !slots.has(slotId)) return null;
        ambientPlaying = true;
        ambientShown += 1;
        await AsyncStorage.multiSet([[KEY + 'last', String(now)], [KEY + scene.id, String(now)]]);
        return scene;
    } catch {
        return null;
    }
}

export function ambientEnded() {
    ambientPlaying = false;
}

/**
 * Picks a friend for an event by personality (weighted, with a little randomness).
 * `can` filters who is able to (has the clips, may use the overlay, ...).
 */
export function pickFriend(event: MascotEventName, can: (f: FriendName) => boolean = () => true): FriendName | null {
    return pickWeighted(FriendNames.filter(can).map(f => ({ item: f, weight: affinity(f, event) })));
}

export const mayUseOverlay = (f: FriendName) => Personalities[f].overlay;

// ── Nudges ───────────────────────────────────────────────────────────────────

/** A nudge (a friend pointing at a next step): once per launch per key, `maxTimes` ever. */
export async function claimNudge(key: string, maxTimes: number): Promise<boolean> {
    if (getFriendsLevel() === 'off') return false;
    const ok = await claimNudgeBudget(key, maxTimes);
    if (ok) lastNudge = Date.now();
    return ok;
}

// ── Reactions ────────────────────────────────────────────────────────────────

let reactions = 0;
let lastReaction = 0;
let overlayMoments = 0;

/** May an automatic reaction play now? Books it when yes. */
export function allowReaction(kind: 'slot' | 'overlay' = 'slot'): boolean {
    const level = getFriendsLevel();
    if (level === 'off') return false;
    const rule = Rules.reactions[level];
    const now = Date.now();
    if (reactions >= rule.perLaunch || now - lastReaction < rule.gapMs) return false;
    if (kind === 'overlay' && (overlayMoments >= Rules.overlay.perLaunch || isQuiet() || reduceMotion)) return false;
    reactions += 1;
    lastReaction = now;
    if (kind === 'overlay') overlayMoments += 1;
    return true;
}

// ── Debug ────────────────────────────────────────────────────────────────────

/** Dev panel: forget this launch's counts and every stored cooldown and nudge count. */
export async function resetBudgets() {
    ambientShown = 0;
    ambientPlaying = false;
    lastNudge = 0;
    reactions = 0;
    lastReaction = 0;
    overlayMoments = 0;
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter(k => k.startsWith(KEY) || k.startsWith('nudge:')));
    resetNudgeSession();
}

export function debugState() {
    return {
        screen,
        quiet: [...quietReasons],
        slots: [...slots.keys()],
        ambientShown,
        ambientPlaying,
        reactions,
        overlayMoments,
        level: getFriendsLevel(),
        reduceMotion,
    };
}
