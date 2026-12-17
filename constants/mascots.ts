/**
 * The Selida friends: five clay characters, one per logo colour (see project
 * notes). Only the poses the app uses are bundled; the full set lives outside
 * the repo until a screen needs it.
 * - circle (yellow): the big, warm host. Home greeting, wishlist.
 * - square (blue): steady helper. Search.
 * - triangle (red): the smallest, curious. Rating after finishing a book.
 * - tall (green): shy. Reading shelf.
 * - blob (purple): dreamy. Finished shelf, quiet moments.
 */
export const Mascots = {
    triangle: {
        idle: require('@/assets/images/mascots/triangle-idle.png'),
        hop: require('@/assets/images/mascots/triangle-hop.png'),
        point: require('@/assets/images/mascots/triangle-point.png'),
        please: require('@/assets/images/mascots/triangle-please.png'),
        aww: require('@/assets/images/mascots/triangle-aww.png'),
    },
    circle: {
        idle: require('@/assets/images/mascots/circle-idle.png'),
        welcome: require('@/assets/images/mascots/circle-welcome.png'),
        sleepy: require('@/assets/images/mascots/circle-sleepy.png'),
    },
    square: {
        idle: require('@/assets/images/mascots/square-idle.png'),
        proud: require('@/assets/images/mascots/square-proud.png'),
    },
    tall: {
        idle: require('@/assets/images/mascots/tall-idle.png'),
        wave: require('@/assets/images/mascots/tall-wave.png'),
    },
    blob: {
        idle: require('@/assets/images/mascots/blob-idle.png'),
        sleepy: require('@/assets/images/mascots/blob-sleepy.png'),
    },
} as const;

export type Friend = keyof typeof Mascots;
export type TrianglePose = keyof typeof Mascots.triangle;
/** A friend plus one of its own poses, e.g. { friend: 'circle', pose: 'sleepy' }. */
export type MascotPick = { [F in Friend]: { friend: F; pose: keyof (typeof Mascots)[F] } }[Friend];

/** Logo colours, used for the little sparkle bursts around the friends. */
export const FriendColors = ['#2D8FD5', '#34C759', '#F7C81F', '#C07ED6', '#F25577'] as const;

/** Which friend keeps each personal shelf company when it's empty. */
export const ShelfFriends = {
    reading: { friend: 'tall', pose: 'wave' },
    wishlist: { friend: 'circle', pose: 'welcome' },
    completed: { friend: 'blob', pose: 'sleepy' },
} as const satisfies Record<'reading' | 'wishlist' | 'completed', MascotPick>;
