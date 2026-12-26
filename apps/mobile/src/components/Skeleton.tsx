import React, { useEffect } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { GlassCard } from '@/components/GlassCard';
import { colors, radii } from '@/theme/tokens';

export function SkeletonBox({
  width = '100%',
  height = 14,
  radius = 8,
  style,
}: {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const pulse = useSharedValue(0.38);

  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(0.78, { duration: 750, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
  }, [pulse]);

  const animStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: 'rgba(130, 170, 220, 0.16)',
        },
        animStyle,
        style,
      ]}
    />
  );
}

export function SkeletonList({ count = 4 }: { count?: number }) {
  return (
    <View style={styles.list}>
      {Array.from({ length: count }).map((_, i) => (
        <GlassCard key={i} style={styles.card}>
          <View style={styles.rowBetween}>
            <SkeletonBox width="52%" height={15} radius={7} />
            <SkeletonBox width={68} height={22} radius={999} />
          </View>
          <SkeletonBox width="36%" height={11} radius={6} style={{ marginTop: 10 }} />
          <View style={[styles.rowBetween, { marginTop: 14 }]}>
            <SkeletonBox width="28%" height={12} radius={6} />
            <SkeletonBox width="24%" height={12} radius={6} />
          </View>
        </GlassCard>
      ))}
    </View>
  );
}

export function PressScale({
  children,
  style,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  ...rest
}: PressableProps & {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
}) {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      {...rest}
      onPressIn={(e) => {
        scale.value = withSpring(scaleTo, { damping: 20, stiffness: 380, mass: 0.6 });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withSpring(1, { damping: 18, stiffness: 340, mass: 0.6 });
        onPressOut?.(e);
      }}
    >
      <Animated.View style={[style, animStyle]}>{children}</Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 10,
  },
  card: {
    padding: 14,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
});
