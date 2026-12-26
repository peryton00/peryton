import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { colors, fonts } from '@/theme/tokens';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const RETICLE_RADIUS = 192;
const RETICLE_CIRCUMFERENCE = 2 * Math.PI * RETICLE_RADIUS;
const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);

interface PerytonSplashProps {
  ready: boolean;
  onFinish: () => void;
}

/**
 * 1.1s Peryton Logo Opening Animation (splash handoff into Reanimated + SVG).
 * Reticle traces via strokeDashoffset -> Emblem ignites -> Wordmark fades up -> Overlay dissolves.
 */
export function PerytonSplash({ ready, onFinish }: PerytonSplashProps) {
  const reducedMotion = useReducedMotion();

  const reticleDash = useSharedValue(RETICLE_CIRCUMFERENCE);
  const reticleOpacity = useSharedValue(0);
  const emblemOpacity = useSharedValue(0);
  const emblemScale = useSharedValue(0.92);
  const eyeScale = useSharedValue(0.8);
  const wordmarkOpacity = useSharedValue(0);
  const wordmarkY = useSharedValue(8);
  const containerOpacity = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) {
      reticleDash.value = 0;
      reticleOpacity.value = 0.6;
      emblemOpacity.value = 1;
      emblemScale.value = 1;
      wordmarkOpacity.value = 1;
      wordmarkY.value = 0;
      return;
    }

    // 1. Reticle trace (0-450ms)
    reticleOpacity.value = withTiming(0.65, { duration: 180, easing: EASE_OUT });
    reticleDash.value = withTiming(0, { duration: 450, easing: EASE_OUT });

    // 2. Emblem ignition (250-750ms)
    emblemOpacity.value = withDelay(250, withTiming(1, { duration: 450, easing: EASE_OUT }));
    emblemScale.value = withDelay(250, withTiming(1, { duration: 500, easing: EASE_OUT }));
    eyeScale.value = withDelay(
      400,
      withSequence(
        withTiming(1.25, { duration: 180, easing: EASE_OUT }),
        withTiming(1, { duration: 220, easing: EASE_OUT })
      )
    );

    // 3. Wordmark & mantra fade up (650-1100ms)
    wordmarkOpacity.value = withDelay(650, withTiming(1, { duration: 350, easing: EASE_OUT }));
    wordmarkY.value = withDelay(650, withTiming(0, { duration: 350, easing: EASE_OUT }));
  }, [reducedMotion, reticleDash, reticleOpacity, emblemOpacity, emblemScale, eyeScale, wordmarkOpacity, wordmarkY]);

  useEffect(() => {
    if (!ready) return;
    const delayMs = reducedMotion ? 150 : 1120;
    const fadeMs = reducedMotion ? 150 : 280;

    containerOpacity.value = withDelay(
      delayMs,
      withTiming(0, { duration: fadeMs, easing: EASE_OUT }, (finished) => {
        if (finished) {
          runOnJS(onFinish)();
        }
      })
    );
  }, [ready, reducedMotion, containerOpacity, onFinish]);

  const reticleProps = useAnimatedProps(() => ({
    strokeDashoffset: reticleDash.value,
    strokeOpacity: reticleOpacity.value,
  }));

  const emblemStyle = useAnimatedStyle(() => ({
    opacity: emblemOpacity.value,
    transform: [{ scale: emblemScale.value }],
  }));

  const wordmarkStyle = useAnimatedStyle(() => ({
    opacity: wordmarkOpacity.value,
    transform: [{ translateY: wordmarkY.value }],
  }));

  const containerStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
  }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.overlay, containerStyle]} pointerEvents="auto">
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <RadialGradient id="sp-glow" cx="50%" cy="46%" rx="55%" ry="40%">
            <Stop offset="0%" stopColor={colors.blueAzure} stopOpacity="0.28" />
            <Stop offset="55%" stopColor={colors.bgNavy} stopOpacity="0.35" />
            <Stop offset="100%" stopColor={colors.bgCanvas} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={colors.bgCanvas} />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#sp-glow)" />
      </Svg>

      <View style={styles.center}>
        <View style={styles.markBox}>
          <Svg width={180} height={180} viewBox="0 0 512 512" fill="none" style={StyleSheet.absoluteFill}>
            <AnimatedCircle
              cx={256}
              cy={256}
              r={RETICLE_RADIUS}
              stroke={colors.blueArgentina}
              strokeWidth={2}
              strokeDasharray={RETICLE_CIRCUMFERENCE}
              animatedProps={reticleProps}
            />
            <G opacity={0.55}>
              <Line x1={256} y1={36} x2={256} y2={112} stroke="#99CCFF" strokeWidth={1.5} />
              <Line x1={256} y1={400} x2={256} y2={476} stroke="#99CCFF" strokeWidth={1.5} />
              <Line x1={36} y1={256} x2={112} y2={256} stroke="#99CCFF" strokeWidth={1.5} />
              <Line x1={400} y1={256} x2={476} y2={256} stroke="#99CCFF" strokeWidth={1.5} />
              <Circle cx={256} cy={40} r={3.5} fill="#E8F1FF" />
              <Circle cx={256} cy={472} r={3.5} fill="#E8F1FF" />
              <Circle cx={40} cy={256} r={3.5} fill="#E8F1FF" />
              <Circle cx={472} cy={256} r={3.5} fill="#E8F1FF" />
            </G>
          </Svg>

          <Animated.View style={[StyleSheet.absoluteFill, styles.emblemCenter, emblemStyle]}>
            <Svg width={84} height={95} viewBox="365 145 625 705" fill="none">
              <Defs>
                <LinearGradient id="sp-metal" x1="390" y1="155" x2="860" y2="820" gradientUnits="userSpaceOnUse">
                  <Stop offset="0%" stopColor="#F2F7FF" />
                  <Stop offset="34%" stopColor="#99CCFF" />
                  <Stop offset="72%" stopColor="#0F52BA" />
                  <Stop offset="100%" stopColor="#000871" />
                </LinearGradient>
                <LinearGradient id="sp-rim" x1="380" y1="810" x2="960" y2="170" gradientUnits="userSpaceOnUse">
                  <Stop offset="0%" stopColor="#ADFFFF" />
                  <Stop offset="48%" stopColor="#52E8FF" />
                  <Stop offset="100%" stopColor="#007FFF" />
                </LinearGradient>
                <RadialGradient id="sp-eye" cx="50%" cy="50%" r="50%">
                  <Stop offset="0%" stopColor="#FFFFFF" />
                  <Stop offset="45%" stopColor="#0AFFFF" />
                  <Stop offset="100%" stopColor="#007FFF" />
                </RadialGradient>
              </Defs>
              <G fill="url(#sp-metal)" stroke="url(#sp-rim)" strokeWidth={2.8} strokeLinejoin="round">
                <Path d="M572 331 Q675 235 824 157 Q739 231 731 305 Z" />
                <Path d="M568 401 Q629 346 722 325 Q839 307 976 328 Q859 350 796 397 Q746 436 748 469 Q638 444 568 401 Z" />
                <Path d="M623 257 L544 350 L630 332 Q571 363 544 402 Q598 445 679 469 Q674 486 675 505 Q683 484 695 473 L851 514 Q745 537 722 600 L674 571 L687 594 L680 605 L698 602 Q728 624 760 638 L651 694 Q593 691 553 678 L586 638 L537 661 Q574 606 573 573 Q572 536 536 512 Q572 502 576 474 L588 456 L566 461 Q569 482 545 495 Q524 503 481 511 Q438 520 421 545 Q411 557 418 572 Q390 551 381 527 Q375 510 381 489 Q420 463 430 435 Q434 406 445 394 Q526 326 623 257 Z" />
                <Path d="M537 692 Q575 705 623 708 Q546 762 491 838 Q498 765 537 692 Z" />
              </G>
              <Path fill="#04060D" d="M445 450 L456 425 L512 398 L490 429 Q478 442 445 450 Z" />
              <Path fill="url(#sp-eye)" d="M464 437 Q475 425 494 420 Q489 438 464 437 Z" />
              <Path fill="#080D1A" d="M398 501 Q398 488 412 482 Q410 493 398 501 Z" />
            </Svg>
          </Animated.View>
        </View>

        <Animated.View style={[styles.wordmarkWrap, wordmarkStyle]}>
          <Text style={styles.wordmark}>PERYTON</Text>
          <Text style={styles.mantra}>FROM IDEA TO ALGORITHM</Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    zIndex: 100,
    backgroundColor: colors.bgCanvas,
    justifyContent: 'center',
    alignItems: 'center',
  },
  center: {
    alignItems: 'center',
    gap: 18,
  },
  markBox: {
    width: 180,
    height: 180,
  },
  emblemCenter: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  wordmarkWrap: {
    alignItems: 'center',
    gap: 6,
  },
  wordmark: {
    fontFamily: fonts.display,
    fontSize: 30,
    letterSpacing: 8,
    paddingLeft: 8,
    color: colors.textPrimary,
  },
  mantra: {
    fontFamily: fonts.tech,
    fontSize: 11,
    letterSpacing: 3,
    color: colors.blueElectric,
  },
});
