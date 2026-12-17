import { Duration, EASE_OUT, PRESS_SCALE } from '@/constants/motion';
import { forwardRef } from 'react';
import { Pressable, type GestureResponderEvent, type PressableProps, type StyleProp, type View, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** Scale while held. Default 0.97; use 0.98 for wide elements like buttons. */
  pressedScale?: number;
};

/**
 * A Pressable that shrinks slightly while the finger is down, so cards, tiles
 * and buttons feel physical. Feedback starts on press-in (not on release),
 * runs on the UI thread, and is skipped when the system's reduce-motion
 * setting is on (the press still works, it just doesn't move).
 */
export const PressableScale = forwardRef<View, Props>(function PressableScale(
  { style, pressedScale = PRESS_SCALE, onPressIn, onPressOut, disabled, ...rest },
  ref,
) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  const to = (value: number) =>
    withTiming(value, { duration: Duration.press, easing: EASE_OUT, reduceMotion: ReduceMotion.System });

  return (
    <AnimatedPressable
      ref={ref}
      disabled={disabled}
      pressRetentionOffset={{ top: 20, left: 20, right: 20, bottom: 20 }}
      onPressIn={(e: GestureResponderEvent) => {
        if (!disabled) scale.set(to(pressedScale));
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        scale.set(to(1));
        onPressOut?.(e);
      }}
      style={[style, animatedStyle]}
      {...rest}
    />
  );
});
