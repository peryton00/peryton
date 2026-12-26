import React, { useCallback, useEffect, useState } from 'react';
import {
  Keyboard,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Link, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirmAction } from '@/components/ConfirmDialog';
import {
  ArrowLeft,
  Buildings,
  CaretRight,
  ClockCounterClockwise,
  CurrencyCircleDollar,
  Eye,
  EyeSlash,
  FileText,
  FloppyDisk,
  Key,
  Scales,
  ShieldCheck,
  SignOut,
  UserCircle,
} from 'phosphor-react-native';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { notify } from '@/components/DynamicIsland';
import { FadeSwitch, animateLayout, useBackStep } from '@/components/FadeSwitch';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StatusPill } from '@/components/StatusPill';
import {
  ApiError,
  apiFetch,
  type ActivityLogItem,
  type WorkspaceSettings,
  subscribeRealtime,
} from '@/lib/api';
import { SkeletonList } from '@/components/Skeleton';
import { useAuth } from '@/lib/auth';
import { CURRENCIES, formatDate } from '@/lib/format';
import { colors, fonts, radii } from '@/theme/tokens';

type Section = 'menu' | 'workspace' | 'billing' | 'legal' | 'security';

export default function SettingsScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [section, setSection] = useState<Section>('menu');
  const [settings, setSettings] = useState<WorkspaceSettings | null>(null);
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [saving, setSaving] = useState(false);

  // Workspace fields
  const [brandName, setBrandName] = useState('PERYTON');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');

  // Billing & Tax fields
  const [currency, setCurrency] = useState('USD');
  const [invoicePrefix, setInvoicePrefix] = useState('PRY');
  const [taxLabel, setTaxLabel] = useState('');
  const [taxId, setTaxId] = useState('');
  const [taxPercent, setTaxPercent] = useState('0');

  // Terms & Legal
  const [defaultTerms, setDefaultTerms] = useState('');

  // Security: Password
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [changingPw, setChangingPw] = useState(false);

  const load = useCallback(async () => {
    try {
      const [ws, activity] = await Promise.all([
        apiFetch<WorkspaceSettings>('/api/v1/settings'),
        apiFetch<ActivityLogItem[]>('/api/v1/activity-logs').catch(() => [] as ActivityLogItem[]),
      ]);
      setSettings(ws);
      setLogs(activity);
      setBrandName(ws.brand_name ?? 'PERYTON');
      setOwnerName(ws.owner_name ?? '');
      setOwnerEmail(ws.owner_email ?? '');
      setBusinessAddress(ws.business_address ?? '');
      setCurrency(ws.default_currency ?? 'USD');
      setInvoicePrefix(ws.invoice_prefix ?? 'PRY');
      setTaxLabel(ws.tax_label ?? '');
      setTaxId(ws.tax_id ?? '');
      setTaxPercent(((ws.default_tax_bps ?? 0) / 100).toFixed(2));
      setDefaultTerms(ws.default_terms_markdown ?? '');
      setOffline(false);
    } catch (err) {
      if (err instanceof ApiError && err.isOffline) setOffline(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return subscribeRealtime(['/settings'], () => { void load(); });
  }, [load]);

  const openSection = (next: Section) => {
    Keyboard.dismiss();
    animateLayout();
    setSection(next);
  };

  useBackStep(section !== 'menu', () => openSection('menu'));

  const saveWorkspaceSettings = async () => {
    setSaving(true);
    try {
      const bps = Math.max(0, Math.round((Number.parseFloat(taxPercent) || 0) * 100));
      const updated = await apiFetch<WorkspaceSettings>('/api/v1/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          brand_name: brandName.trim() || 'PERYTON',
          owner_name: ownerName.trim() || 'Owner',
          owner_email: ownerEmail.trim() || user?.email || '',
          business_address: businessAddress.trim() || null,
          default_currency: currency,
          invoice_prefix: invoicePrefix.trim() || 'PRY',
          tax_label: taxLabel.trim() || null,
          tax_id: taxId.trim() || null,
          default_tax_bps: bps,
          default_terms_markdown: defaultTerms.trim() || null,
        }),
      });
      setSettings(updated);
      Keyboard.dismiss();
      notify('Settings saved.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const submitPasswordChange = () => {
    if (!currentPw || newPw.length < 8) {
      notify('Enter current password and a new password (min 8 chars).', 'error');
      return;
    }
    confirmAction({
      title: 'Change Password',
      message: 'Update your account password now?',
      confirmLabel: 'Update Password',
      kind: 'action',
      onConfirm: async () => {
        setChangingPw(true);
        try {
          await apiFetch('/api/v1/auth/password', {
            method: 'POST',
            body: JSON.stringify({ current_password: currentPw, new_password: newPw }),
          });
          setCurrentPw('');
          setNewPw('');
          Keyboard.dismiss();
          notify('Password updated.', 'success');
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Password update failed.', 'error');
        } finally {
          setChangingPw(false);
        }
      },
    });
  };

  const handleSignOut = async () => {
    await signOut();
    router.replace('/login');
  };

  const sectionTitle =
    section === 'workspace'
      ? 'Workspace'
      : section === 'billing'
        ? 'Billing & Tax'
        : section === 'legal'
          ? 'Terms & Legal'
          : 'Security & Audit';

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load();
              }}
              tintColor={colors.blueAqua}
            />
          }
        >
          {section === 'menu' ? (
            <ScreenHeader title="SETTINGS" subtitle="Workspace, Billing & Security" offline={offline} />
          ) : (
            <View style={styles.subHeader}>
              <Pressable onPress={() => openSection('menu')} style={styles.backBtn}>
                <ArrowLeft size={18} color={colors.textPrimary} />
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text style={styles.subHeaderTitle}>{sectionTitle}</Text>
                <Text style={styles.subHeaderSub}>{settings?.brand_name ?? 'PERYTON'}</Text>
              </View>
            </View>
          )}

          {loading ? (
            <SkeletonList count={3} />
          ) : (
            <FadeSwitch animKey={section} style={{ gap: 18 }}>
              {section === 'menu' && (
                <>
                  {/* Clean Account Strip (no heavy box) */}
                  <View style={styles.profileStrip}>
                    <View style={styles.avatarRing}>
                      <UserCircle size={28} color={colors.blueAqua} weight="duotone" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.profileName}>{ownerName || settings?.brand_name || 'PERYTON'}</Text>
                      <Text style={styles.profileEmail}>{user?.email ?? 'Signed in'}</Text>
                    </View>
                    <StatusPill label={user?.role ?? 'ADMIN'} />
                  </View>

                  {/* Grouped Settings List */}
                  <View style={styles.group}>
                    <Text style={styles.groupLabel}>PREFERENCES</Text>
                    <View style={styles.listSurface}>
                      <Pressable onPress={() => openSection('workspace')} style={styles.listRow}>
                        <View style={[styles.rowIcon, { backgroundColor: 'rgba(0,127,255,0.2)' }]}>
                          <Buildings size={18} color={colors.blueAqua} weight="duotone" />
                        </View>
                        <View style={styles.rowText}>
                          <Text style={styles.rowTitle}>Workspace</Text>
                          <Text style={styles.rowSub}>Brand name, owner & business address</Text>
                        </View>
                        <CaretRight size={16} color={colors.textMuted} />
                      </Pressable>

                      <View style={styles.divider} />

                      <Pressable onPress={() => openSection('billing')} style={styles.listRow}>
                        <View style={[styles.rowIcon, { backgroundColor: 'rgba(82,232,255,0.16)' }]}>
                          <CurrencyCircleDollar size={18} color={colors.blueElectric} weight="duotone" />
                        </View>
                        <View style={styles.rowText}>
                          <Text style={styles.rowTitle}>Billing & Tax</Text>
                          <Text style={styles.rowSub}>
                            {currency} · {invoicePrefix} · {taxPercent}%
                          </Text>
                        </View>
                        <CaretRight size={16} color={colors.textMuted} />
                      </Pressable>

                      <View style={styles.divider} />

                      <Pressable onPress={() => openSection('legal')} style={styles.listRow}>
                        <View style={[styles.rowIcon, { backgroundColor: 'rgba(112,184,255,0.16)' }]}>
                          <FileText size={18} color={colors.blueArgentina} weight="duotone" />
                        </View>
                        <View style={styles.rowText}>
                          <Text style={styles.rowTitle}>Terms & Legal</Text>
                          <Text style={styles.rowSub}>Default invoice terms & privacy policy</Text>
                        </View>
                        <CaretRight size={16} color={colors.textMuted} />
                      </Pressable>

                      <View style={styles.divider} />

                      <Pressable onPress={() => openSection('security')} style={styles.listRow}>
                        <View style={[styles.rowIcon, { backgroundColor: 'rgba(10,255,255,0.14)' }]}>
                          <ShieldCheck size={18} color={colors.blueAqua} weight="duotone" />
                        </View>
                        <View style={styles.rowText}>
                          <Text style={styles.rowTitle}>Security & Audit</Text>
                          <Text style={styles.rowSub}>Password & activity logs ({logs.length})</Text>
                        </View>
                        <CaretRight size={16} color={colors.textMuted} />
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.group}>
                    <Text style={styles.groupLabel}>LEGAL & SESSION</Text>
                    <View style={styles.listSurface}>
                      <Link href="/terms" asChild>
                        <Pressable style={styles.listRow}>
                          <View style={[styles.rowIcon, { backgroundColor: 'rgba(153,204,255,0.14)' }]}>
                            <Scales size={18} color={colors.blueSky} weight="duotone" />
                          </View>
                          <View style={styles.rowText}>
                            <Text style={styles.rowTitle}>Terms & Privacy Policy</Text>
                            <Text style={styles.rowSub}>Read Peryton service terms</Text>
                          </View>
                          <CaretRight size={16} color={colors.textMuted} />
                        </Pressable>
                      </Link>
                      <View style={styles.divider} />
                      <Pressable onPress={handleSignOut} style={styles.listRow}>
                        <View style={[styles.rowIcon, { backgroundColor: colors.alertBg }]}>
                          <SignOut size={18} color={colors.alertText} weight="bold" />
                        </View>
                        <View style={styles.rowText}>
                          <Text style={[styles.rowTitle, { color: colors.alertText }]}>Sign Out</Text>
                          <Text style={styles.rowSub}>End current mobile session</Text>
                        </View>
                      </Pressable>
                    </View>
                  </View>
                </>
              )}

              {section === 'workspace' && (
                <View style={styles.formSection}>
                  <Text style={styles.fieldLabel}>Brand Name</Text>
                  <TextInput value={brandName} onChangeText={setBrandName} style={styles.input} />

                  <Text style={styles.fieldLabel}>Owner Name</Text>
                  <TextInput value={ownerName} onChangeText={setOwnerName} style={styles.input} />

                  <Text style={styles.fieldLabel}>Owner Email</Text>
                  <TextInput
                    value={ownerEmail}
                    onChangeText={setOwnerEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    style={styles.input}
                  />

                  <Text style={styles.fieldLabel}>Business Address</Text>
                  <TextInput
                    value={businessAddress}
                    onChangeText={setBusinessAddress}
                    placeholder="City, Country / Studio address"
                    placeholderTextColor={colors.textMuted}
                    multiline
                    style={[styles.input, { minHeight: 74, textAlignVertical: 'top' }]}
                  />

                  <Pressable
                    onPress={saveWorkspaceSettings}
                    disabled={saving}
                    style={styles.saveBtn}
                  >
                    <FloppyDisk size={16} color="#FFFFFF" weight="bold" />
                    <Text style={styles.saveBtnText}>
                      {saving ? 'Saving...' : 'Save Workspace'}
                    </Text>
                  </Pressable>
                </View>
              )}

              {section === 'billing' && (
                <View style={styles.formSection}>
                  <Text style={styles.fieldLabel}>Default Currency</Text>
                  <View style={styles.chipRow}>
                    {CURRENCIES.map((c) => (
                      <Pressable
                        key={c}
                        onPress={() => setCurrency(c)}
                        style={[styles.chip, currency === c && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, currency === c && styles.chipTextActive]}>
                          {c}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Invoice Prefix</Text>
                      <TextInput
                        value={invoicePrefix}
                        onChangeText={setInvoicePrefix}
                        autoCapitalize="characters"
                        style={styles.input}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Tax Rate (%)</Text>
                      <TextInput
                        value={taxPercent}
                        onChangeText={setTaxPercent}
                        keyboardType="decimal-pad"
                        style={styles.input}
                      />
                    </View>
                  </View>

                  <Text style={styles.fieldLabel}>Tax Label (e.g. GST, VAT)</Text>
                  <TextInput
                    value={taxLabel}
                    onChangeText={setTaxLabel}
                    placeholder="Optional"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />

                  <Text style={styles.fieldLabel}>Tax ID / GSTIN</Text>
                  <TextInput
                    value={taxId}
                    onChangeText={setTaxId}
                    placeholder="Optional registration number"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />

                  <Pressable
                    onPress={saveWorkspaceSettings}
                    disabled={saving}
                    style={styles.saveBtn}
                  >
                    <FloppyDisk size={16} color="#FFFFFF" weight="bold" />
                    <Text style={styles.saveBtnText}>
                      {saving ? 'Saving...' : 'Save Billing & Tax'}
                    </Text>
                  </Pressable>
                </View>
              )}

              {section === 'legal' && (
                <View style={styles.formSection}>
                  <Text style={styles.fieldLabel}>Default Invoice / Contract Terms</Text>
                  <TextInput
                    value={defaultTerms}
                    onChangeText={setDefaultTerms}
                    placeholder="Default payment terms, warranty, and conditions..."
                    placeholderTextColor={colors.textMuted}
                    multiline
                    style={[styles.input, { minHeight: 150, textAlignVertical: 'top' }]}
                  />

                  <Pressable
                    onPress={saveWorkspaceSettings}
                    disabled={saving}
                    style={styles.saveBtn}
                  >
                    <FloppyDisk size={16} color="#FFFFFF" weight="bold" />
                    <Text style={styles.saveBtnText}>
                      {saving ? 'Saving...' : 'Save Default Terms'}
                    </Text>
                  </Pressable>

                  <Link href="/terms" asChild>
                    <Pressable style={styles.linkBtn}>
                      <Scales size={16} color={colors.blueAqua} />
                      <Text style={styles.linkBtnText}>Open Full Terms & Privacy Policy</Text>
                    </Pressable>
                  </Link>
                </View>
              )}

              {section === 'security' && (
                <View style={styles.formSection}>
                  <View style={styles.inlineHead}>
                    <Key size={16} color={colors.blueAqua} weight="duotone" />
                    <Text style={styles.inlineTitle}>Change Password</Text>
                  </View>

                  <Text style={styles.fieldLabel}>Current Password</Text>
                  <View style={styles.pwRow}>
                    <TextInput
                      value={currentPw}
                      onChangeText={setCurrentPw}
                      secureTextEntry={!showCurrentPw}
                      style={[styles.input, { flex: 1 }]}
                    />
                    <Pressable
                      onPress={() => setShowCurrentPw((v) => !v)}
                      style={styles.eyeBtn}
                    >
                      {showCurrentPw ? (
                        <EyeSlash size={16} color={colors.textSecondary} />
                      ) : (
                        <Eye size={16} color={colors.textSecondary} />
                      )}
                    </Pressable>
                  </View>

                  <Text style={styles.fieldLabel}>New Password (min 8 chars)</Text>
                  <View style={styles.pwRow}>
                    <TextInput
                      value={newPw}
                      onChangeText={setNewPw}
                      secureTextEntry={!showNewPw}
                      style={[styles.input, { flex: 1 }]}
                    />
                    <Pressable
                      onPress={() => setShowNewPw((v) => !v)}
                      style={styles.eyeBtn}
                    >
                      {showNewPw ? (
                        <EyeSlash size={16} color={colors.textSecondary} />
                      ) : (
                        <Eye size={16} color={colors.textSecondary} />
                      )}
                    </Pressable>
                  </View>

                  <Pressable
                    onPress={submitPasswordChange}
                    disabled={changingPw}
                    style={styles.saveBtn}
                  >
                    <ShieldCheck size={16} color="#FFFFFF" weight="bold" />
                    <Text style={styles.saveBtnText}>
                      {changingPw ? 'Updating...' : 'Update Password'}
                    </Text>
                  </Pressable>

                  <View style={[styles.inlineHead, { marginTop: 22 }]}>
                    <ClockCounterClockwise size={16} color={colors.blueElectric} weight="duotone" />
                    <Text style={styles.inlineTitle}>Recent Activity ({logs.length})</Text>
                  </View>

                  <View style={styles.listSurface}>
                    {logs.length === 0 ? (
                      <Text style={styles.emptyText}>No recent activity logs.</Text>
                    ) : (
                      logs.slice(0, 20).map((log, i) => (
                        <React.Fragment key={log.id}>
                          {i > 0 && <View style={styles.divider} />}
                          <View style={styles.auditRow}>
                            <Text style={styles.auditAction}>
                              {log.action} · {log.entity_type}
                            </Text>
                            <Text style={styles.auditTime}>{formatDate(log.created_at)}</Text>
                          </View>
                        </React.Fragment>
                      ))
                    )}
                  </View>
                </View>
              )}
            </FadeSwitch>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgCanvas },
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingBottom: 120, gap: 14 },
  subHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 6, marginBottom: 4 },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  subHeaderTitle: { fontFamily: fonts.display, fontSize: 19, color: colors.textPrimary, letterSpacing: 1 },
  subHeaderSub: { fontFamily: fonts.tech, fontSize: 11, color: colors.blueAqua, marginTop: 1 },
  profileStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  avatarRing: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(0, 127, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(82, 232, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileName: { fontFamily: fonts.sansSemiBold, fontSize: 16, color: colors.textPrimary },
  profileEmail: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSecondary, marginTop: 1 },
  group: { gap: 8 },
  groupLabel: {
    fontFamily: fonts.tech,
    fontSize: 10,
    letterSpacing: 1.2,
    color: colors.textMuted,
    paddingLeft: 6,
  },
  listSurface: {
    borderRadius: radii.frosted,
    backgroundColor: 'rgba(8, 14, 34, 0.56)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.textPrimary },
  rowSub: { fontFamily: fonts.sans, fontSize: 11, color: colors.textSecondary, marginTop: 1 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.glassBorderSubtle, marginLeft: 60 },
  formSection: { gap: 4 },
  fieldLabel: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary, marginTop: 10, marginBottom: 4 },
  input: {
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(4,6,13,0.55)',
    color: colors.textPrimary,
    fontFamily: fonts.sans,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  twoCol: { flexDirection: 'row', gap: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  chipActive: { backgroundColor: colors.blueAzure, borderColor: colors.blueElectric },
  chipText: { fontFamily: fonts.tech, fontSize: 11, color: colors.textSecondary },
  chipTextActive: { color: '#FFFFFF' },
  saveBtn: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: radii.pill,
    backgroundColor: colors.blueAzure,
  },
  saveBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: '#FFFFFF' },
  linkBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0, 127, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(82, 232, 255, 0.28)',
  },
  linkBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.blueAqua },
  inlineHead: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 6 },
  inlineTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.textPrimary },
  pwRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyeBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.input,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  auditRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  auditAction: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textPrimary },
  auditTime: { fontFamily: fonts.tech, fontSize: 11, color: colors.textMuted },
  emptyText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted, padding: 14, textAlign: 'center' },
});
