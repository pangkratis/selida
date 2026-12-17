/**
 * Every rendered clip of the clay friends and every ambient scene, in one place.
 * Source of the sheets: tools/mascot (friends.py renders, pack2.py packs). The numbers
 * here must match the images; re-check them against tools/mascot/clips meta.json after
 * a re-render.
 *
 * A sheet is a grid of `cols` columns; each cell is one frame of w x h px plus a 2px
 * transparent gutter (right and bottom) so neighbours never bleed in when scaled.
 * - edge 'bottom-cut': the frame's bottom is a straight cut through the body (peek, sleep).
 *   Sit it on a card or button edge, with the card drawn after it.
 * - edge 'feet': full body, feet on the bottom (point, stroll).
 * - faces 'right': the clip points or walks to the right; mirror it for left.
 * Only bundled sheets are listed. A clip that isn't here simply never gets picked.
 */
export const ClipFPS = 24;

export type FriendName = 'square' | 'circle' | 'triangle' | 'tall' | 'blob';
export const FriendNames: readonly FriendName[] = ['circle', 'square', 'triangle', 'tall', 'blob'];

export type ClipKind = 'peek' | 'sleep' | 'point' | 'stroll';
/** A run of frames, 0-based and inclusive. */
export type Segment = readonly [number, number];

export type ClipSheet = {
    /** Unique id, `<friend>.<kind>`; also the SheetCache key. */
    key: string;
    friend: FriendName;
    kind: ClipKind;
    source: number;
    frames: number;
    cols: number;
    rows: number;
    w: number;
    h: number;
    edge: 'bottom-cut' | 'feet';
    faces: 'front' | 'right';
    /** Named frame ranges a behaviour can play. */
    segments: Record<string, Segment>;
    /** The calm frame to hold when nothing plays. */
    rest: number;
    /** A tiny PNG of the rest frame, shown instead of the sheet when it isn't decoded. */
    still?: number;
};

const PEEK = { peek: [0, 59], rise: [0, 20], wave: [21, 59] } as const;
const SLEEP = { doze: [0, 19], snore: [20, 42], wake: [43, 71] } as const;
const POINT = { reach: [0, 19], tap: [20, 35], back: [36, 55], pointing: [24, 24] } as const;
const STROLL = { walkIn: [0, 23], linger: [24, 107], walkOut: [108, 119] } as const;

type Entry = Omit<ClipSheet, 'key' | 'friend' | 'kind' | 'cols' | 'edge' | 'faces' | 'segments' | 'rest'> &
    Partial<Pick<ClipSheet, 'cols' | 'rest'>>;

const peek = (e: Entry) => ({ cols: 10, edge: 'bottom-cut', faces: 'front', segments: PEEK, rest: 59, ...e }) as const;
const sleep = (e: Entry) => ({ cols: 10, edge: 'bottom-cut', faces: 'front', segments: SLEEP, rest: 19, ...e }) as const;
const point = (e: Entry) => ({ cols: 10, edge: 'feet', faces: 'right', segments: POINT, rest: 0, ...e }) as const;
const stroll = (e: Entry) => ({ cols: 10, edge: 'feet', faces: 'front', segments: STROLL, rest: 32, ...e }) as const;

const raw = {
    square: {
        peek: peek({
            source: require('@/assets/images/mascots/clips/square-peek-sheet.webp'), frames: 60, cols: 8, rows: 8, w: 242, h: 171,
            still: require('@/assets/images/mascots/clips/square-peek-rest.png'),
        }),
        sleep: sleep({ source: require('@/assets/images/mascots/clips/square-sleep-sheet.webp'), frames: 72, cols: 8, rows: 9, w: 242, h: 171 }),
        point: point({
            source: require('@/assets/images/mascots/clips/square-point-sheet.webp'), frames: 56, cols: 9, rows: 7, w: 214, h: 178,
            still: require('@/assets/images/mascots/clips/square-point-rest.png'),
        }),
    },
    triangle: {
        point: point({
            source: require('@/assets/images/mascots/clips/triangle-point-sheet.webp'), frames: 56, cols: 10, rows: 6, w: 154, h: 168,
            still: require('@/assets/images/mascots/clips/triangle-point-rest.png'),
        }),
    },
    circle: {
        point: point({
            source: require('@/assets/images/mascots/clips/circle-point-sheet.webp'), frames: 56, cols: 10, rows: 6, w: 196, h: 169,
            still: require('@/assets/images/mascots/clips/circle-point-rest.png'),
        }),
    },
    tall: {
        point: point({
            source: require('@/assets/images/mascots/clips/tall-point-sheet.webp'), frames: 56, cols: 10, rows: 6, w: 80, h: 168,
            still: require('@/assets/images/mascots/clips/tall-point-rest.png'),
        }),
    },
    blob: {
        point: point({
            source: require('@/assets/images/mascots/clips/blob-point-sheet.webp'), frames: 56, cols: 10, rows: 6, w: 154, h: 170,
            still: require('@/assets/images/mascots/clips/blob-point-rest.png'),
        }),
        stroll: stroll({ source: require('@/assets/images/mascots/clips/blob-stroll-sheet.webp'), frames: 120, cols: 12, rows: 10, w: 148, h: 174 }),
    },
} satisfies Record<FriendName, Partial<Record<ClipKind, Entry & { cols: number; edge: string }>>>;

type Raw = typeof raw;
const withKeys = Object.fromEntries(
    Object.entries(raw).map(([friend, clips]) => [
        friend,
        Object.fromEntries(Object.entries(clips).map(([kind, e]) => [kind, { ...e, key: `${friend}.${kind}`, friend, kind }])),
    ]),
) as { [F in keyof Raw]: { [K in keyof Raw[F]]: ClipSheet } };

export const Clips = withKeys;

/** The sheet for a friend's clip, or undefined when it isn't bundled. */
export function clipFor(friend: FriendName, kind: ClipKind): ClipSheet | undefined {
    return (Clips[friend] as Partial<Record<ClipKind, ClipSheet>>)[kind];
}

/** Friends that have every one of these clips bundled. */
export function friendsWith(...kinds: ClipKind[]): FriendName[] {
    return FriendNames.filter(f => kinds.every(k => clipFor(f, k)));
}

/** Frames → ms at the clip frame rate. */
export const segmentMs = ([from, to]: Segment, repeat = 1) => ((Math.abs(to - from) + 1) / ClipFPS) * 1000 * repeat;

// ── Ambient scenes ────────────────────────────────────────────────────────────

export type SceneMood = 'calm' | 'playful' | 'sleepy';

/** A run of frames. `slide` moves the whole friend in from / out to the side while it plays. */
export type Beat = { seg: Segment; repeat?: number; slide?: 'in' | 'out' };

export type Scene = {
    id: string;
    friend: FriendName;
    sheet: ClipSheet;
    mood: SceneMood;
    /** Slot ids that may host it (see components/mascot/mascot-slot.tsx). */
    slots: string[];
    beats: Beat[];
};

/**
 * Short rendered moments the scheduler can play in an ambient slot.
 * Add one: render and pack its sheet, list it above, then describe its beats here.
 */
export const Scenes: Scene[] = [
    {
        // Walks in, looks around, a big stretch and yawn, smiles, walks off. No props (person's call, 2026-12-17).
        id: 'blob-strolls',
        friend: 'blob',
        sheet: Clips.blob.stroll,
        mood: 'calm',
        slots: ['home.stage'],
        beats: [
            { seg: STROLL.walkIn, slide: 'in' },
            { seg: STROLL.linger },
            { seg: STROLL.walkOut, repeat: 2, slide: 'out' },
        ],
    },
];

export const sceneMs = (s: Scene) => s.beats.reduce((t, b) => t + segmentMs(b.seg, b.repeat), 0);
