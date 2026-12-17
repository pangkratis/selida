import { Easing, Keyframe, ReduceMotion } from 'react-native-reanimated';

/**
 * Motion tokens. One set of curves and durations for the whole app, so press
 * feedback, fades and sheets all feel like the same hand made them.
 *
 * Rules (from Emil Kowalski's animation guidance, adapted to RN):
 * - Never ease-in on UI; enter/exit uses ease-out, on-screen moves ease-in-out.
 * - Frequent interactions stay under ~150ms; nothing in the UI goes past 300ms.
 * - Only transform and opacity animate.
 * - Reduced motion drops movement and scale, keeps short opacity fades.
 */
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
/** iOS sheet curve. */
export const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);

export const Duration = {
  /** Press-in / press-out feedback. */
  press: 120,
  /** Content replacing a skeleton. */
  fade: 220,
  /** A bottom sheet's panel rising into place. */
  sheet: 300,
} as const;

/** How far a pressed card or button shrinks. Subtle on purpose. */
export const PRESS_SCALE = 0.97;

/** Durations for the few "delight" moments (saving a book, rating). Kept short. */
export const RewardDuration = {
  /** Whole reward, from first frame to gone. */
  total: 600,
} as const;

/**
 * Centered card appearing (dialogs, the rating prompt): fades in from 95%.
 * Never from 0 scale. Reduce motion: fade only.
 */
export const POP_IN = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.95 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: EASE_OUT },
}).duration(200).reduceMotion(ReduceMotion.System);
