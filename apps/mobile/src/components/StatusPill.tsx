import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radii } from '@/theme/tokens';

type Tone = 'healthy' | 'active' | 'pending' | 'alert';

const TONE_MAP: Record<Tone, { bg: string; fg: string }> = {
  healthy: { bg: colors.healthyBg, fg: colors.healthyText },
  active: { bg: colors.activeBg, fg: colors.activeText },
  pending: { bg: colors.pendingBg, fg: colors.pendingText },
  alert: { bg: colors.alertBg, fg: colors.alertText },
};

export function statusTone(status: string): Tone {
  switch (status.toUpperCase()) {
    case 'PAID':
    case 'DELIVERED':
    case 'ACTIVE':
    case 'DONE':
    case 'PROD':
      return 'healthy';
    case 'ACTIVE_BUILD':
    case 'DOING':
    case 'SENT':
    case 'PARTIAL':
    case 'STAGING':
      return 'active';
    case 'OVERDUE':
    case 'ARCHIVED':
      return 'alert';
    default:
      return 'pending';
  }
}

export function StatusPill({ label, tone }: { label: string; tone?: Tone }) {
  const resolved = TONE_MAP[tone ?? statusTone(label)];
  return (
    <View style={[styles.pill, { backgroundColor: resolved.bg, borderColor: resolved.fg + '44' }]}>
      <Text style={[styles.text, { color: resolved.fg }]}>{label.replace(/_/g, ' ')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  text: {
    fontFamily: fonts.tech,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
});
