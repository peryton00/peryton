import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Scales, ShieldCheck, X } from 'phosphor-react-native';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { GlassCard } from '@/components/GlassCard';
import { colors, fonts } from '@/theme/tokens';

export default function TermsScreen() {
  const router = useRouter();

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safe}>
        <View style={styles.topBar}>
          <Text style={styles.title}>TERMS & PRIVACY</Text>
          <Pressable onPress={() => router.back()} style={styles.closeBtn} hitSlop={10}>
            <X size={20} color={colors.textPrimary} weight="regular" />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <GlassCard>
            <View style={styles.sectionHead}>
              <Scales size={18} color={colors.blueElectric} weight="duotone" />
              <Text style={styles.sectionTitle}>Terms & Conditions</Text>
            </View>
            <Text style={styles.body}>
              All statements of work, milestone schedules, and invoices issued through Peryton
              govern project scope, intellectual property transfer upon full settlement, and
              revision cycles. Overdue invoices may pause active deployments until settled.
            </Text>
          </GlassCard>

          <GlassCard variant="frosted">
            <View style={styles.sectionHead}>
              <ShieldCheck size={18} color={colors.blueAqua} weight="duotone" />
              <Text style={styles.sectionTitle}>Privacy & Vault Security</Text>
            </View>
            <Text style={styles.body}>
              Client credentials are encrypted at rest with AES-256-GCM and audited on every
              reveal event. Mobile authentication tokens are stored exclusively in the device
              SecureStore / Keychain and never shared with third-party analytics.
            </Text>
          </GlassCard>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgCanvas },
  safe: { flex: 1, paddingHorizontal: 18, paddingTop: 12 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 20,
    letterSpacing: 1.5,
    color: colors.textPrimary,
  },
  closeBtn: {
    padding: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(153, 204, 255, 0.12)',
  },
  scroll: { gap: 14, paddingBottom: 32 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  body: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSecondary,
  },
});
