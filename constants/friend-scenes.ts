import { FriendClips, type ClipSheet } from '@/constants/friend-clips';

/**
 * The friends' scene library: short rendered moments the director (services/friend-director.ts)
 * can play on a screen. Tags say who, the mood, where a scene may appear and how long it runs.
 * Add a scene: render its clip (Claude project files mascot/clips/friends.py), pack the sheet,
 * register it in friend-clips.ts, then describe its beats here.
 */
export type SceneMood = 'calm' | 'playful' | 'sleepy';
/** Spots a screen offers with <FriendStage place="..." />. Unlisted places never get scenes. */
export type ScenePlace = 'home-greeting';

/** A run of frames. `slide` moves the whole friend in from / out to the side while it plays. */
export type Beat = { from: number; to: number; repeat?: number; slide?: 'in' | 'out' };

export type Scene = {
    id: string;
    friend: 'square' | 'circle' | 'triangle' | 'tall' | 'blob';
    sheet: ClipSheet;
    mood: SceneMood;
    places: ScenePlace[];
    beats: Beat[];
};

export const SCENES: Scene[] = [
    {
        // Walks in, pulls out a book, reads (a page turns, a little nod), closes it, smiles, walks off.
        id: 'blob-reads',
        friend: 'blob',
        sheet: FriendClips.blob.read,
        mood: 'calm',
        places: ['home-greeting'],
        beats: [
            { from: 0, to: 23, slide: 'in' },
            { from: 24, to: 107 },
            { from: 108, to: 119, repeat: 2, slide: 'out' },
        ],
    },
];

const FPS = 24;
export const beatMs = (b: Beat) => ((Math.abs(b.to - b.from) + 1) / FPS) * 1000 * (b.repeat ?? 1);
export const sceneMs = (s: Scene) => s.beats.reduce((t, b) => t + beatMs(b), 0);
