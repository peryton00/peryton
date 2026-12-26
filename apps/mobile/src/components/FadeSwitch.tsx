import React, { useEffect, useRef } from 'react';
import {
  BackHandler,
  LayoutAnimation,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

export function useBackStep(active: boolean, onBack: () => void) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBackRef.current();
      return true;
    });
    return () => sub.remove();
  }, [active]);
}

export function animateLayout() {
  LayoutAnimation.configureNext({
    duration: 210,
    create: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
    update: {
      type: LayoutAnimation.Types.easeInEaseOut,
    },
    delete: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
  });
}

export function FadeSwitch({
  animKey,
  children,
  style,
}: {
  animKey: string;
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const progress = useSharedValue(1);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, {
      duration: 190,
      easing: Easing.out(Easing.cubic),
    });
  }, [animKey, progress]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 6 }],
  }));

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
}
