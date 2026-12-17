/**
 * Friends test mode (2026-12-17, the person wants to judge each friend in place).
 * true: the four other friends stand in fixed spots at the Home greeting friend's size, each
 * looping one clip (components/mascot/friend-spot.tsx): square on the Explore search field,
 * triangle beside the name on Profile, tall on the Reading shelf title, blob on the Finished
 * shelf title. Ignores cooldowns, budgets, Reduce Motion and the Friends setting; every other
 * friend moment keeps the real rules.
 * Switch off with false, or delete this file and the <FriendSpot /> lines to remove it.
 * Never on in release builds (__DEV__ is false there).
 */
export const FRIENDS_TEST_MODE = __DEV__ && true;
