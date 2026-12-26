import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { colors, radii } from '@/theme/tokens';

interface GlassCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  variant?: 'clear' | 'frosted';
  intensity?: number;
}

export function GlassCard({
  children,
  style,
  variant = 'clear',
  intensity = 55,
}: GlassCardProps) {
  const isFrosted = variant === 'frosted';

  return (
    <View
      style={[
        styles.wrapper,
        isFrosted ? styles.frostedWrapper : styles.clearWrapper,
        style,
      ]}
    >
      <BlurView
        tint="dark"
        intensity={Platform.OS === 'android' ? Math.min(intensity, 40) : intensity}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          styles.tintOverlay,
          isFrosted ? styles.frostedOverlay : styles.clearOverlay,
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    overflow: 'hidden',
    borderWidth: 1,
  },
  clearWrapper: {
    borderRadius: radii.card,
    borderColor: colors.glassBorder,
  },
  frostedWrapper: {
    borderRadius: radii.frosted,
    borderColor: colors.glassBorderSubtle,
  },
  tintOverlay: {
    padding: 16,
  },
  clearOverlay: {
    backgroundColor: colors.glassSurface,
  },
  frostedOverlay: {
    backgroundColor: colors.glassFrosted,
  },
});
