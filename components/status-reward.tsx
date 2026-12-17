import { Icons3D } from '@/constants/icons3d';
import { Mascots, ShelfFriends } from '@/constants/mascots';
import { EASE_IN_OUT, EASE_OUT } from '@/constants/motion';
import { AccentPalette } from '@/constants/theme';
import { Image } from 'expo-image';
import { allowReaction } from '@/services/mascot/scheduler';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

export type RewardKind = 'wishlist' | 'reading' | 'completed';

const ICON = { wishlist: Icons3D.heart, reading: Icons3D.books, completed: Icons3D.check } as const;
const SIZE = 44;
const FRIEND = 40;
const DOTS = 8;
const DOT_COLORS = [AccentPalette[0], AccentPalette[3], AccentPalette[1], AccentPalette[2]];
// Every timing here ends inside ~600ms; the icon then fades away so it never lingers.
const t = (toValue: number, duration: number, easing = EASE_OUT) =>
  withTiming(toValue, { duration, easing, reduceMotion: ReduceMotion.Never });

/**
 * A small one-off reward when a book is saved to a list from the book page,
 * using that list's clay icon:
 * - Wishlist: the heart pops (overshoots a little, settles) and floats off.
 * - Reading: the books drop in, tilt and settle onto the shelf.
 * - Finished: the check grows in with a gentle ring of dots bursting out.
 * - Wishlist and Reading: that shelf's clay friend (yellow circle / green tall one)
 *   pops up beside the icon, says hi for a moment and ducks away (~1.1s in all).
 *   Finished has no friend here: the rating card's triangle takes over.
 * Rare moment (a few times per book), so it may be a touch playful; still short.
 * Reduce motion: the icon (and friend) just fade in and out, nothing moves or scales.
 * Render it absolutely positioned; it ignores touches. Bump `playKey` to play.
 */
export function StatusReward({ kind, playKey }: { kind: RewardKind | null; playKey: number }) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(0);
  const scale = useSharedValue(1);
  const y = useSharedValue(0);
  const rotate = useSharedValue(0);
  const burst = useSharedValue(0);
  const fOpacity = useSharedValue(0);
  const fY = useSharedValue(0);
  const fScale = useSharedValue(1);
  // The friend is an automatic reaction: the scheduler's reaction budget (and the Friends setting) decides.
  const [friendOn, setFriendOn] = useState(false);

  useEffect(() => {
    if (!kind || playKey === 0) return;
    burst.set(0);
    const friend = kind !== 'completed' && allowReaction();
    setFriendOn(friend);
    if (reduced) {
      scale.set(1); y.set(0); rotate.set(0);
      opacity.set(withSequence(t(1, 150), withDelay(300, t(0, 150))));
      fY.set(0); fScale.set(1);
      fOpacity.set(friend ? withSequence(t(1, 150), withDelay(600, t(0, 200))) : 0);
      return;
    }
    if (friend) {
      // Pops up from below with a little overshoot, holds, then ducks back down.
      fOpacity.set(0); fY.set(12); fScale.set(0.6);
      fOpacity.set(withDelay(80, withSequence(t(1, 120), withDelay(650, t(0, 220)))));
      fY.set(withDelay(80, withSequence(t(-4, 220), t(0, 160, EASE_IN_OUT), withDelay(410, t(8, 220)))));
      fScale.set(withDelay(80, withSequence(t(1.08, 220), t(1, 160, EASE_IN_OUT))));
    } else {
      fOpacity.set(0);
    }
    if (kind === 'wishlist') {
      scale.set(0.6); y.set(0); rotate.set(0);
      opacity.set(withSequence(t(1, 120), withDelay(280, t(0, 200))));
      scale.set(withSequence(t(1.15, 180), t(1, 140, EASE_IN_OUT)));
      y.set(withDelay(400, t(-14, 200)));
    } else if (kind === 'reading') {
      scale.set(1); y.set(-16); rotate.set(-10);
      opacity.set(withSequence(t(1, 120), withDelay(280, t(0, 200))));
      y.set(withSequence(t(3, 220), t(0, 120, EASE_IN_OUT)));
      rotate.set(withSequence(t(4, 220), t(0, 140, EASE_IN_OUT)));
    } else {
      scale.set(0.7); y.set(0); rotate.set(0);
      opacity.set(withSequence(t(1, 120), withDelay(280, t(0, 200))));
      scale.set(t(1, 240));
      burst.set(withDelay(60, t(1, 480)));
    }
  }, [kind, playKey, reduced, opacity, scale, y, rotate, burst, fOpacity, fY, fScale]);

  const iconStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: y.get() }, { scale: scale.get() }, { rotate: `${rotate.get()}deg` }],
  }));

  const friendStyle = useAnimatedStyle(() => ({
    opacity: fOpacity.get(),
    transform: [{ translateY: fY.get() + FRIEND / 2 }, { scale: fScale.get() }, { translateY: -FRIEND / 2 }],
  }));

  if (!kind) return null;
  const friend = kind === 'completed' || !friendOn ? null : ShelfFriends[kind];
  return (
    <View style={styles.wrap} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {kind === 'completed' && Array.from({ length: DOTS }, (_, i) => <Dot key={i} index={i} burst={burst} />)}
      <Animated.View style={iconStyle}>
        <Image source={ICON[kind]} style={styles.icon} contentFit="contain" />
      </Animated.View>
      {friend ? (
        <Animated.View style={[styles.friend, friendStyle]}>
          <Image source={Mascots[friend.friend][friend.pose as never]} style={styles.friendImage} contentFit="contain" transition={0} />
        </Animated.View>
      ) : null}
    </View>
  );
}

function Dot({ index, burst }: { index: number; burst: SharedValue<number> }) {
  const angle = (index / DOTS) * Math.PI * 2 - Math.PI / 2;
  const style = useAnimatedStyle(() => {
    const p = burst.get();
    const r = 14 + p * 22;
    return {
      opacity: p === 0 ? 0 : 1 - p,
      transform: [{ translateX: Math.cos(angle) * r }, { translateY: Math.sin(angle) * r }, { scale: 1 - p * 0.5 }],
    };
  });
  return <Animated.View style={[styles.dot, { backgroundColor: DOT_COLORS[index % DOT_COLORS.length] }, style]} />;
}

const styles = StyleSheet.create({
  wrap: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  icon: { width: SIZE, height: SIZE },
  dot: { position: 'absolute', width: 5, height: 5, borderRadius: 2.5 },
  friend: { position: 'absolute', left: SIZE - 2, bottom: 0, width: FRIEND, height: FRIEND },
  friendImage: { width: FRIEND, height: FRIEND },
});
