/**
 * Rendered clips of the clay friends (Blender, see Claude project files mascot/clips:
 * friends.py renders, pack2.py packs). Each sheet: 10 columns, frames of w x h px, each
 * cell padded by a 2px transparent gutter. Played by components/mascot-clip.tsx and
 * components/friend-guide.tsx. Only the clips a screen uses are bundled.
 * - peek / sleep: bottom edge is a straight cut through the body (sit it on a card or button edge).
 * - point: full body, feet at the bottom, points to the right (mirror for left).
 * - read: full body; walks in place, pulls out a book, reads, closes it, walks (see constants/friend-scenes.ts).
 */
export const ClipFPS = 24;
export const ClipCols = 10;

export type ClipSheet = { source: number; frames: number; rows: number; w: number; h: number };

export const FriendClips = {
    square: {
        peek: { source: require('@/assets/images/mascots/clips/square-peek-sheet.webp'), frames: 60, rows: 6, w: 213, h: 171 },
        sleep: { source: require('@/assets/images/mascots/clips/square-sleep-sheet.webp'), frames: 72, rows: 8, w: 213, h: 171 },
        point: { source: require('@/assets/images/mascots/clips/square-point-sheet.webp'), frames: 56, rows: 6, w: 204, h: 165 },
    },
    triangle: {
        point: { source: require('@/assets/images/mascots/clips/triangle-point-sheet.webp'), frames: 56, rows: 6, w: 172, h: 167 },
    },
    circle: {
        point: { source: require('@/assets/images/mascots/clips/circle-point-sheet.webp'), frames: 56, rows: 6, w: 195, h: 157 },
    },
    tall: {
        point: { source: require('@/assets/images/mascots/clips/tall-point-sheet.webp'), frames: 56, rows: 6, w: 108, h: 193 },
    },
    blob: {
        point: { source: require('@/assets/images/mascots/clips/blob-point-sheet.webp'), frames: 56, rows: 6, w: 181, h: 163 },
        read: { source: require('@/assets/images/mascots/clips/blob-read-sheet.webp'), frames: 120, rows: 12, w: 160, h: 169 },
    },
} as const satisfies Record<string, Record<string, ClipSheet>>;
