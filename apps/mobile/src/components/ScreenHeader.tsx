import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WifiSlash } from 'phosphor-react-native';
import { PerytonMark } from '@/components/PerytonMark';
import { colors, fonts, radii } from '@/theme/tokens';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  offline?: boolean;
  right?: React.ReactNode;
}

export function ScreenHeader({ title, subtitle, offline, right }: ScreenHeaderProps) {
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.brandRow}>
          <PerytonMark size={30} showReticle={false} />
          <View>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
        </View>
        {right}
      </View>

      {offline ? (
        <View style={styles.offlineBanner}>
          <WifiSlash size={15} color={colors.alertText} weight="regular" />
          <Text style={styles.offlineText}>
            Backend unreachable — showing cached or empty state
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 22,
    letterSpacing: 1.5,
    color: colors.textPrimary,
  },
  subtitle: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.textMuted,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.input,
    backgroundColor: colors.alertBg,
    borderWidth: 1,
    borderColor: 'rgba(255, 77, 109, 0.35)',
  },
  offlineText: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.alertText,
    flex: 1,
  },
});
