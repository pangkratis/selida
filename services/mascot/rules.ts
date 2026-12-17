/**
 * All the friends' rules in one file: how often, how close together, where never.
 * The scheduler (services/mascot/scheduler.ts) reads these; nothing else hard-codes timing.
 */
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export type FriendsLevel = 'lively' | 'calm' | 'off';

export const Rules = {
    /** Ambient scenes (a friend walks in and does something, unasked). */
    ambient: {
        calm: { perLaunch: 1, cooldownMs: 6 * HOUR, sameSceneMs: 3 * DAY },
        lively: { perLaunch: 3, cooldownMs: 1 * HOUR, sameSceneMs: 1 * DAY },
    },
    /** No ambient scene within this long after a nudge played. */
    afterNudgeMs: 1 * MIN,
    /** Automatic reactions to the user's own actions (e.g. the friend in the save pop). Taps are never capped. */
    reactions: {
        calm: { perLaunch: 6, gapMs: 20 * 1000 },
        lively: { perLaunch: 12, gapMs: 8 * 1000 },
    },
    /** Overlay moments (a friend crossing the screen, a celebration), also counted as reactions. */
    overlay: { perLaunch: 2 },
    /** No touches for this long on a calm screen → user.idle. */
    idleMs: 45 * 1000,
    /**
     * Screens where friends never appear (pathname prefixes). Typing (keyboard up) and any
     * dialog (ui.quiet) are quiet too, wherever they happen.
     */
    quietScreens: ['/onboarding', '/login', '/signup', '/settings', '/catalog-ingestion', '/book-triage', '/book-tags-admin'],
    /** In development, cooldowns that span launches are skipped so a reload replays. */
    devSkipsCooldowns: true,
} as const;
