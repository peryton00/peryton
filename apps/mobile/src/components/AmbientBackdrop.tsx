import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '@/theme/tokens';

/**
 * Obsidian canvas (#04060D) with two soft radial blue orbs behind glass layers
 * so BlurView produces authentic iOS-style refraction and depth.
 */
export function AmbientBackdrop() {
  return (
    <View style={[StyleSheet.absoluteFill, styles.container]} pointerEvents="none">
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <RadialGradient id="orb-navy" cx="18%" cy="14%" rx="62%" ry="45%">
            <Stop offset="0%" stopColor={colors.bgNavy} stopOpacity="0.45" />
            <Stop offset="100%" stopColor={colors.bgCanvas} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="orb-azure" cx="85%" cy="78%" rx="58%" ry="45%">
            <Stop offset="0%" stopColor={colors.blueAzure} stopOpacity="0.22" />
            <Stop offset="60%" stopColor={colors.bgMidnight} stopOpacity="0.12" />
            <Stop offset="100%" stopColor={colors.bgCanvas} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={colors.bgCanvas} />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#orb-navy)" />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#orb-azure)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.bgCanvas,
  },
});
