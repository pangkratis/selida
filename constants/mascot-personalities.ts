import { type ClipKind, type FriendName } from '@/constants/mascot-manifest';
import { type MascotPick } from '@/constants/mascots';
import { type MascotEventName } from '@/services/mascot/events';

/**
 * Who each friend is, as plain data. The scheduler multiplies these weights when it picks
 * who appears for an event and which clip plays; there is no personality code. Swap any
 * trait by editing a row. Weights are 0..1 (missing = `base`).
 */
export type Personality = {
    trait: 'enthusiastic' | 'playful' | 'curious' | 'shy' | 'sleepy';
    /** How much this friend cares about each event. */
    likes: Partial<Record<MascotEventName, number>>;
    /** Clip kinds it prefers to play. */
    prefers: Partial<Record<ClipKind, number>>;
    /** Overall: how often it shows up compared to the others. */
    frequency: number;
    /** May it appear in the global overlay (in front of everything)? */
    overlay: boolean;
    /** Only on calm screens (no lists being scrolled, no forms). */
    calmOnly?: boolean;
    /** The still pose it uses for a quick pop-up cheer in the overlay. */
    cheer: MascotPick;
};

const base = 0.2;

export const Personalities: Record<FriendName, Personality> = {
    circle: {
        trait: 'enthusiastic',
        likes: { 'app.opened': 1, 'wishlist.updated': 0.9, 'goal.reached': 1, 'book.completed': 0.6 },
        prefers: { peek: 0.6, point: 0.8 },
        frequency: 1,
        overlay: true,
        cheer: { friend: 'circle', pose: 'welcome' },
    },
    square: {
        trait: 'playful',
        likes: { 'explore.opened': 1, 'search.empty': 1, 'book.opened': 0.9 },
        prefers: { peek: 1, sleep: 0.9, point: 0.7 },
        frequency: 0.7,
        overlay: true,
        cheer: { friend: 'square', pose: 'proud' },
    },
    triangle: {
        trait: 'curious',
        likes: { 'book.completed': 1, 'book.rated': 1, 'book.opened': 0.4 },
        prefers: { point: 1, peek: 0.6 },
        frequency: 0.7,
        overlay: true,
        cheer: { friend: 'triangle', pose: 'hop' },
    },
    tall: {
        trait: 'shy',
        likes: { 'book.saved': 0.8 },
        prefers: { peek: 1, point: 0.4 },
        frequency: 0.35,
        overlay: false,
        cheer: { friend: 'tall', pose: 'wave' },
    },
    blob: {
        trait: 'sleepy',
        likes: { 'user.idle': 1, 'app.opened': 0.3 },
        prefers: { stroll: 1, sleep: 1, peek: 0.4 },
        frequency: 0.35,
        overlay: true,
        calmOnly: true,
        cheer: { friend: 'blob', pose: 'sleepy' },
    },
};

/** How much `friend` wants to answer `event` with a `kind` clip. */
export function affinity(friend: FriendName, event: MascotEventName, kind?: ClipKind): number {
    const p = Personalities[friend];
    const like = p.likes[event] ?? base;
    const pref = kind ? (p.prefers[kind] ?? base) : 1;
    return p.frequency * like * pref;
}
