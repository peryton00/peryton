import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { confirmAction } from '@/components/ConfirmDialog';
import {
  ArrowLeft,
  Briefcase,
  CalendarCheck,
  ChartLineUp,
  CheckCircle,
  ClockCounterClockwise,
  CurrencyDollar,
  DotsThree,
  Eye,
  EyeSlash,
  FilePdf,
  FileText,
  Key,
  LockKey,
  PencilSimple,
  Receipt,
  RocketLaunch,
  ShareNetwork,
  Trash,
  UserCircle,
} from 'phosphor-react-native';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { notify } from '@/components/DynamicIsland';
import { FadeSwitch, animateLayout, useBackStep } from '@/components/FadeSwitch';
import { GlassCard } from '@/components/GlassCard';
import { StatusPill } from '@/components/StatusPill';
import {
  ApiError,
  apiFetch,
  downloadAndSharePdf,
  formatMoney,
  getCached,
  type ClientCredential,
  type ClientItem,
  type DeploymentItem,
  type DocumentItem,
  type InvoiceItem,
  type MilestoneItem,
  type PaymentRecord,
  type ProjectItem,
  type TaskItem,
  subscribeRealtime,
} from '@/lib/api';
import { CLIENT_STATUSES, CURRENCIES, formatDate } from '@/lib/format';
import { colors, fonts, radii } from '@/theme/tokens';

interface FollowupItem {
  id: string;
  title: string;
  due_date: string;
  notes: string | null;
  completed_at: string | null;
}

interface ActivityItem {
  id: string;
  action: string;
  entity_type: string;
  created_at: string;
}

interface WorkspacePayload {
  client: ClientItem & { billing_address?: string | null; internal_notes?: string | null };
  projects: ProjectItem[];
  milestones: MilestoneItem[];
  tasks: TaskItem[];
  deployments: DeploymentItem[];
  documents: DocumentItem[];
  invoices: InvoiceItem[];
  payments: PaymentRecord[];
  followups: FollowupItem[];
  activity: ActivityItem[];
}

type WsTab = 'overview' | 'projects' | 'documents' | 'money' | 'contact' | 'vault' | 'activity';

const MENU_SECTIONS: Array<{
  key: WsTab;
  label: string;
  renderIcon: (c: string) => React.ReactNode;
}> = [
  { key: 'overview', label: 'Overview', renderIcon: (c) => <ChartLineUp size={17} color={c} weight="duotone" /> },
  { key: 'projects', label: 'Projects', renderIcon: (c) => <Briefcase size={17} color={c} weight="duotone" /> },
  { key: 'documents', label: 'Documents', renderIcon: (c) => <FileText size={17} color={c} weight="duotone" /> },
  { key: 'money', label: 'Invoices & Money', renderIcon: (c) => <Receipt size={17} color={c} weight="duotone" /> },
  { key: 'vault', label: 'Vault & Portal', renderIcon: (c) => <Key size={17} color={c} weight="duotone" /> },
  { key: 'contact', label: 'Contact Details', renderIcon: (c) => <UserCircle size={17} color={c} weight="duotone" /> },
  { key: 'activity', label: 'Activity Log', renderIcon: (c) => <ClockCounterClockwise size={17} color={c} weight="duotone" /> },
];

export default function CustomerWorkspaceScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<WorkspacePayload | null>(() =>
    id ? getCached<WorkspacePayload>(`/api/v1/clients/${id}/workspace`) ?? null : null
  );
  const [tab, setTab] = useState<WsTab>('overview');
  const [loading, setLoading] = useState(() =>
    id ? !getCached(`/api/v1/clients/${id}/workspace`) : true
  );
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const menuAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s = Keyboard.addListener(showEv, () => setKeyboardOpen(true));
    const h = Keyboard.addListener(hideEv, () => setKeyboardOpen(false));
    return () => {
      s.remove();
      h.remove();
    };
  }, []);

  const toggleMenu = (next?: boolean) => {
    const target = next ?? !menuOpen;
    setMenuOpen(target);
    Animated.spring(menuAnim, {
      toValue: target ? 1 : 0,
      useNativeDriver: true,
      tension: 140,
      friction: 14,
    }).start();
  };

  const selectTab = (next: WsTab) => {
    animateLayout();
    setTab(next);
    if (menuOpen) toggleMenu(false);
  };

  useBackStep(menuOpen, () => toggleMenu(false));

  // Follow-up form
  const [editingFollowup, setEditingFollowup] = useState<FollowupItem | null>(null);
  const [fuTitle, setFuTitle] = useState('');
  const [fuDate, setFuDate] = useState(new Date().toISOString().slice(0, 10));
  const [fuNotes, setFuNotes] = useState('');
  const [savingFu, setSavingFu] = useState(false);

  // Expanded document preview
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);

  // Contact form
  const [cName, setCName] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cCompany, setCCompany] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cTimezone, setCTimezone] = useState('UTC');
  const [cCurrency, setCCurrency] = useState('USD');
  const [cStatus, setCStatus] = useState<ClientItem['status']>('LEAD');
  const [cBillingAddr, setCBillingAddr] = useState('');
  const [cInternalNotes, setCInternalNotes] = useState('');
  const [savingContact, setSavingContact] = useState(false);

  // Vault & Portal
  const [creds, setCreds] = useState<ClientCredential[]>(() =>
    id ? getCached<ClientCredential[]>(`/api/v1/clients/${id}/credentials`) ?? [] : []
  );
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [credLabel, setCredLabel] = useState('');
  const [credUrl, setCredUrl] = useState('');
  const [credUser, setCredUser] = useState('');
  const [credSecret, setCredSecret] = useState('');
  const [savingCred, setSavingCred] = useState(false);
  const [portalPw, setPortalPw] = useState('');
  const [showPortalPw, setShowPortalPw] = useState(false);
  const [issuedPw, setIssuedPw] = useState<string | null>(null);
  const [savingPortal, setSavingPortal] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [ws, credList] = await Promise.all([
        apiFetch<WorkspacePayload>(`/api/v1/clients/${id}/workspace`),
        apiFetch<ClientCredential[]>(`/api/v1/clients/${id}/credentials`).catch(() => []),
      ]);
      setData(ws);
      setCreds(credList);
      setCName(ws.client.name);
      setCEmail(ws.client.email);
      setCCompany(ws.client.company ?? '');
      setCPhone(ws.client.phone ?? '');
      setCTimezone(ws.client.timezone ?? 'UTC');
      setCCurrency(ws.client.currency ?? 'USD');
      setCStatus(ws.client.status);
      setCBillingAddr(ws.client.billing_address ?? '');
      setCInternalNotes(ws.client.internal_notes ?? '');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load workspace.', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
    return subscribeRealtime([`/clients/${id}`, '/clients', '/projects', '/invoices', '/followups'], () => { void load(); });
  }, [id, load]);

  const upcoming = useMemo(() => {
    if (!data) return [];
    return [
      ...data.followups
        .filter((f) => !f.completed_at)
        .map((f) => ({ id: f.id, title: f.title, date: f.due_date, label: 'Follow-up', open: () => selectTab('overview') })),
      ...data.tasks
        .filter((t) => t.status !== 'DONE' && t.due_date)
        .map((t) => ({
          id: t.id,
          title: t.title,
          date: t.due_date!,
          label: 'Task',
          open: () =>
            t.project_id
              ? router.push({ pathname: '/projects/[id]', params: { id: t.project_id, tab: 'tasks' } } as never)
              : selectTab('projects'),
        })),
      ...data.milestones
        .filter((m) => m.status !== 'COMPLETED' && m.due_date)
        .map((m) => ({
          id: m.id,
          title: m.title,
          date: m.due_date!,
          label: 'Milestone',
          open: () =>
            router.push({ pathname: '/projects/[id]', params: { id: m.project_id } } as never),
        })),
      ...data.invoices
        .filter((i) => ['SENT', 'OVERDUE'].includes(i.status) && i.due_at)
        .map((i) => ({
          id: i.id,
          title: i.invoice_number,
          date: i.due_at!,
          label: 'Payment Due',
          open: () => router.navigate(`/(tabs)/invoices?invoice=${i.id}` as never),
        })),
    ].sort((a, b) => a.date.localeCompare(b.date));
  }, [data]);

  const { projectById, invoiceById, openTasksByProject, depsByProject } = useMemo(() => {
    const pMap = new Map<string, ProjectItem>();
    const iMap = new Map<string, InvoiceItem>();
    const tCounts = new Map<string, number>();
    const dCounts = new Map<string, number>();
    if (data) {
      for (const p of data.projects) pMap.set(p.id, p);
      for (const inv of data.invoices) iMap.set(inv.id, inv);
      for (const t of data.tasks) {
        if (t.project_id && t.status !== 'DONE') {
          tCounts.set(t.project_id, (tCounts.get(t.project_id) ?? 0) + 1);
        }
      }
      for (const d of data.deployments) {
        if (d.project_id) dCounts.set(d.project_id, (dCounts.get(d.project_id) ?? 0) + 1);
      }
    }
    return { projectById: pMap, invoiceById: iMap, openTasksByProject: tCounts, depsByProject: dCounts };
  }, [data]);

  const saveFollowup = async () => {
    if (!fuTitle.trim() || !fuDate.trim()) {
      notify('Follow-up title and date are required.', 'error');
      return;
    }
    setSavingFu(true);
    try {
      const payload = {
        title: fuTitle.trim(),
        due_date: fuDate.trim(),
        notes: fuNotes.trim() || null,
      };
      if (editingFollowup) {
        await apiFetch(`/api/v1/followups/${editingFollowup.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ ...payload, completed: Boolean(editingFollowup.completed_at) }),
        });
        notify('Follow-up updated.', 'success');
      } else {
        await apiFetch(`/api/v1/clients/${id}/followups`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify('Follow-up scheduled.', 'success');
      }
      setEditingFollowup(null);
      setFuTitle('');
      setFuNotes('');
      Keyboard.dismiss();
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save follow-up.', 'error');
    } finally {
      setSavingFu(false);
    }
  };

  const toggleFollowup = async (f: FollowupItem) => {
    try {
      await apiFetch(`/api/v1/followups/${f.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: f.title,
          due_date: f.due_date,
          notes: f.notes,
          completed: !f.completed_at,
        }),
      });
      notify(f.completed_at ? 'Follow-up reopened.' : 'Follow-up completed.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const deleteFollowup = (f: FollowupItem) => {
    confirmAction({
      title: 'Delete Follow-up',
      message: `Slide to remove "${f.title}".`,
      confirmLabel: 'Slide to Delete',
      kind: 'delete',
      onConfirm: async () => {
        try {
          await apiFetch(`/api/v1/followups/${f.id}`, { method: 'DELETE' });
          notify('Follow-up deleted.', 'delete');
          await load();
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
        }
      },
    });
  };

  const saveContact = async () => {
    if (!cName.trim() || !cEmail.trim()) {
      notify('Name and email are required.', 'error');
      return;
    }
    setSavingContact(true);
    try {
      await apiFetch(`/api/v1/clients/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: cName.trim(),
          email: cEmail.trim(),
          company: cCompany.trim() || null,
          phone: cPhone.trim() || null,
          timezone: cTimezone.trim() || 'UTC',
          currency: cCurrency || null,
          status: cStatus,
          billing_address: cBillingAddr.trim() || null,
          internal_notes: cInternalNotes.trim() || null,
        }),
      });
      Keyboard.dismiss();
      notify('Customer details saved.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save details.', 'error');
    } finally {
      setSavingContact(false);
    }
  };

  const saveCredential = async () => {
    if (!credLabel.trim() || !credSecret.trim()) {
      notify('Label and secret are required.', 'error');
      return;
    }
    setSavingCred(true);
    try {
      await apiFetch(`/api/v1/clients/${id}/credentials`, {
        method: 'POST',
        body: JSON.stringify({
          label: credLabel.trim(),
          url: credUrl.trim() || undefined,
          username: credUser.trim() || undefined,
          secret: credSecret,
        }),
      });
      setCredLabel('');
      setCredUrl('');
      setCredUser('');
      setCredSecret('');
      Keyboard.dismiss();
      notify('Credential encrypted & saved.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save credential.', 'error');
    } finally {
      setSavingCred(false);
    }
  };

  const revealSecret = async (credId: string) => {
    if (secrets[credId]) {
      animateLayout();
      setSecrets((prev) => {
        const next = { ...prev };
        delete next[credId];
        return next;
      });
      return;
    }
    try {
      const res = await apiFetch<{ secret: string }>(`/api/v1/credentials/${credId}/reveal`, {
        method: 'POST',
      });
      animateLayout();
      setSecrets((prev) => ({ ...prev, [credId]: res.secret }));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to reveal secret.', 'error');
    }
  };

  const deleteCredential = (cred: ClientCredential) => {
    confirmAction({
      title: 'Delete Credential',
      message: `Slide to permanently delete "${cred.label}".`,
      confirmLabel: 'Slide to Delete',
      kind: 'delete',
      onConfirm: async () => {
        try {
          await apiFetch(`/api/v1/credentials/${cred.id}`, { method: 'DELETE' });
          notify(`Deleted "${cred.label}".`, 'delete');
          await load();
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
        }
      },
    });
  };

  const savePortal = async () => {
    if (portalPw.trim().length < 8) {
      notify('Password must be at least 8 characters.', 'error');
      return;
    }
    setSavingPortal(true);
    try {
      await apiFetch(`/api/v1/clients/${id}/invite`, {
        method: 'POST',
        body: JSON.stringify({ password: portalPw.trim() }),
      });
      setIssuedPw(portalPw.trim());
      setPortalPw('');
      Keyboard.dismiss();
      notify('Portal login created.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create portal login.', 'error');
    } finally {
      setSavingPortal(false);
    }
  };

  const deleteClient = () => {
    if (!data) return;
    confirmAction({
      title: 'Delete Customer',
      message: `Slide to permanently delete ${data.client.name}. This cannot be undone.`,
      confirmLabel: 'Slide to Delete',
      kind: 'delete',
      onConfirm: async () => {
        try {
          await apiFetch(`/api/v1/clients/${id}`, { method: 'DELETE' });
          notify(`Deleted ${data.client.name}.`, 'delete');
          router.back();
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
        }
      },
    });
  };

  const client = data?.client;
  const activeProjectsCount =
    data?.projects.filter((p) => ['ACTIVE', 'REVIEW'].includes(p.stage)).length ?? 0;
  const openTasksCount = data?.tasks.filter((t) => t.status !== 'DONE').length ?? 0;
  const openMilestonesCount =
    data?.milestones.filter((m) => m.status !== 'COMPLETED').length ?? 0;
  const currencies = [...new Set((data?.invoices ?? []).map((i) => i.currency))];

  return (
    <View style={styles.root}>
        <AmbientBackdrop />
        <SafeAreaView style={styles.safe} edges={['top']}>
          {/* Top Navigation Bar */}
          <View style={styles.topBar}>
            <Pressable onPress={() => router.back()} style={styles.backBtn}>
              <ArrowLeft size={18} color={colors.textPrimary} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={1}>
                {client?.name ?? 'Customer Workspace'}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {client ? `${client.company || 'Independent'} · ${client.email}` : 'Loading...'}
              </Text>
            </View>
            {client && <StatusPill label={client.status} />}
          </View>

          {loading ? (
            <ActivityIndicator color={colors.blueAqua} style={{ marginTop: 40 }} />
          ) : !data ? (
            <GlassCard style={{ margin: 18 }}>
              <Text style={styles.emptyText}>Customer workspace not found.</Text>
            </GlassCard>
          ) : (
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
              <FadeSwitch animKey={tab} style={{ gap: 12 }}>
                {tab === 'overview' && (
                  <>
                    {/* Quick Action Bar */}
                    <View style={styles.quickActions}>
                      <Pressable
                        onPress={() =>
                          router.navigate(`/(tabs)/projects?create=1&client=${id}` as never)
                        }
                        style={styles.quickBtn}
                      >
                        <Briefcase size={15} color={colors.blueAqua} />
                        <Text style={styles.quickBtnText}>New Project</Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          router.navigate(`/(tabs)/invoices?create=1&client=${id}` as never)
                        }
                        style={styles.quickBtn}
                      >
                        <Receipt size={15} color={colors.blueElectric} />
                        <Text style={styles.quickBtnText}>New Invoice</Text>
                      </Pressable>
                    </View>

                    {/* Next Action & Delivery & Outstanding */}
                    <Pressable
                      disabled={upcoming.length === 0}
                      onPress={() => upcoming[0]?.open()}
                    >
                      <GlassCard variant="frosted">
                        <Text style={styles.cardEyebrow}>NEXT ACTION</Text>
                        {upcoming.length > 0 ? (
                          <>
                            <Text style={styles.heroTitle}>{upcoming[0].title}</Text>
                            <Text style={styles.metaText}>
                              {upcoming[0].label} · {formatDate(upcoming[0].date)} · Tap to open
                            </Text>
                          </>
                        ) : (
                          <Text style={styles.emptyText}>No pending dated actions.</Text>
                        )}
                      </GlassCard>
                    </Pressable>

                    <View style={styles.twoCol}>
                      <GlassCard style={{ flex: 1 }}>
                        <RocketLaunch size={18} color={colors.blueAzure} weight="duotone" />
                        <Text style={styles.kpiLabel}>Active Delivery</Text>
                        <Text style={styles.kpiVal}>{activeProjectsCount}</Text>
                        <Text style={styles.metaText}>
                          {openTasksCount} tasks · {openMilestonesCount} milestones
                        </Text>
                      </GlassCard>
                      <GlassCard style={{ flex: 1 }}>
                        <CurrencyDollar size={18} color={colors.blueAqua} weight="duotone" />
                        <Text style={styles.kpiLabel}>Outstanding</Text>
                        {currencies.length > 0 ? (
                          currencies.map((cur) => {
                            const bal = data.invoices
                              .filter(
                                (i) =>
                                  i.currency === cur && ['SENT', 'OVERDUE'].includes(i.status)
                              )
                              .reduce(
                                (s, i) => s + Math.max(0, i.total_cents - i.paid_cents),
                                0
                              );
                            return (
                              <Text key={cur} style={styles.kpiVal}>
                                {formatMoney(bal, cur)}
                              </Text>
                            );
                          })
                        ) : (
                          <Text style={styles.kpiVal}>0</Text>
                        )}
                      </GlassCard>
                    </View>

                    {/* Follow-ups CRUD */}
                    <GlassCard variant="frosted">
                      <View style={styles.sectionHead}>
                        <CalendarCheck size={17} color={colors.blueAqua} weight="duotone" />
                        <Text style={styles.sectionTitle}>Follow-ups & Meetings</Text>
                      </View>
                      <TextInput
                        value={fuTitle}
                        onChangeText={setFuTitle}
                        placeholder="Follow-up title"
                        placeholderTextColor={colors.textMuted}
                        style={styles.input}
                      />
                      <TextInput
                        value={fuDate}
                        onChangeText={setFuDate}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor={colors.textMuted}
                        style={styles.input}
                      />
                      <TextInput
                        value={fuNotes}
                        onChangeText={setFuNotes}
                        placeholder="Notes (optional)"
                        placeholderTextColor={colors.textMuted}
                        multiline
                        style={[styles.input, { minHeight: 58, textAlignVertical: 'top' }]}
                      />
                      <View style={styles.rowActions}>
                        <Pressable
                          onPress={saveFollowup}
                          disabled={savingFu}
                          style={[styles.primaryBtn, { flex: 1 }]}
                        >
                          <Text style={styles.primaryBtnText}>
                            {savingFu
                              ? 'Saving...'
                              : editingFollowup
                                ? 'Save Follow-up'
                                : 'Add Follow-up'}
                          </Text>
                        </Pressable>
                        {editingFollowup && (
                          <Pressable
                            onPress={() => {
                              setEditingFollowup(null);
                              setFuTitle('');
                              setFuNotes('');
                            }}
                            style={styles.smallBtn}
                          >
                            <Text style={styles.smallBtnText}>Cancel</Text>
                          </Pressable>
                        )}
                      </View>

                      {data.followups.map((f) => (
                        <View key={f.id} style={styles.listRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.itemTitle}>{f.title}</Text>
                            <Text style={styles.metaText}>
                              {formatDate(f.due_date)} · {f.completed_at ? 'Completed' : 'Pending'}
                            </Text>
                            {f.notes ? <Text style={styles.noteText}>{f.notes}</Text> : null}
                          </View>
                          <View style={styles.rowActions}>
                            <Pressable onPress={() => toggleFollowup(f)} style={styles.iconBtn}>
                              <CheckCircle
                                size={16}
                                color={f.completed_at ? colors.healthyText : colors.textSecondary}
                              />
                            </Pressable>
                            <Pressable
                              onPress={() => {
                                setEditingFollowup(f);
                                setFuTitle(f.title);
                                setFuDate(f.due_date.slice(0, 10));
                                setFuNotes(f.notes ?? '');
                              }}
                              style={styles.iconBtn}
                            >
                              <PencilSimple size={15} color={colors.blueSky} />
                            </Pressable>
                            <Pressable onPress={() => deleteFollowup(f)} style={styles.iconBtn}>
                              <Trash size={15} color={colors.alertText} />
                            </Pressable>
                          </View>
                        </View>
                      ))}
                    </GlassCard>
                  </>
                )}

                {tab === 'projects' &&
                  (data.projects.length === 0 ? (
                    <GlassCard>
                      <Text style={styles.emptyText}>No projects yet.</Text>
                    </GlassCard>
                  ) : (
                    data.projects.map((p) => {
                      const openT = openTasksByProject.get(p.id) ?? 0;
                      const deps = depsByProject.get(p.id) ?? 0;
                      return (
                        <Pressable
                          key={p.id}
                          onPress={() =>
                            router.push({
                              pathname: '/projects/[id]',
                              params: { id: p.id },
                            } as never)
                          }
                        >
                          <GlassCard>
                            <View style={styles.rowBetween}>
                              <Text style={styles.code}>{p.code}</Text>
                              <StatusPill label={p.stage} />
                            </View>
                            <Text style={styles.heroTitle}>{p.title}</Text>
                            <Text style={styles.metaText}>
                              {formatMoney(p.budget_cents ?? 0, p.currency)} ·{' '}
                              {p.deadline ? `Due ${formatDate(p.deadline)}` : 'No deadline'}
                            </Text>
                            <Text style={styles.metaText}>
                              {openT} open tasks · {deps} deployments
                            </Text>
                          </GlassCard>
                        </Pressable>
                      );
                    })
                  ))}

                {tab === 'documents' &&
                  (data.documents.length === 0 ? (
                    <GlassCard>
                      <Text style={styles.emptyText}>No documents yet.</Text>
                    </GlassCard>
                  ) : (
                    data.documents.map((doc) => {
                      const open = expandedDocId === doc.id;
                      const projTitle = projectById.get(doc.project_id)?.title ?? '';
                      return (
                        <GlassCard key={doc.id}>
                          <View style={styles.rowBetween}>
                            <Text style={styles.itemTitle}>
                              {doc.title} · {doc.version}
                            </Text>
                            <StatusPill label={doc.status} />
                          </View>
                          <Text style={styles.metaText}>
                            {projTitle} · {doc.client_visible ? 'Shared in Portal' : 'Private'}
                          </Text>
                          <View style={[styles.rowActions, { marginTop: 8 }]}>
                            <Pressable
                              onPress={() => {
                                animateLayout();
                                setExpandedDocId(open ? null : doc.id);
                              }}
                              style={styles.smallBtn}
                            >
                              <FileText size={13} color={colors.blueAqua} />
                              <Text style={styles.smallBtnText}>
                                {open ? 'Hide Content' : 'Read Document'}
                              </Text>
                            </Pressable>
                            <Pressable
                              onPress={() =>
                                router.push({
                                  pathname: '/projects/[id]',
                                  params: { id: doc.project_id, tab: 'documents' },
                                } as never)
                              }
                              style={styles.smallBtn}
                            >
                              <Briefcase size={13} color={colors.blueAqua} />
                              <Text style={styles.smallBtnText}>Manage</Text>
                            </Pressable>
                            <Pressable
                              onPress={() =>
                                void downloadAndSharePdf(
                                  `/api/v1/documents/${doc.id}/pdf`,
                                  `${doc.title}-${doc.version}.pdf`
                                ).catch((err) =>
                                  notify(err instanceof ApiError ? err.message : 'PDF download failed.', 'error')
                                )
                              }
                              style={styles.smallBtn}
                            >
                              <FilePdf size={13} color={colors.blueAqua} />
                              <Text style={styles.smallBtnText}>PDF</Text>
                            </Pressable>
                            <Pressable
                              onPress={() =>
                                Share.share({
                                  title: doc.title,
                                  message: doc.content_markdown,
                                })
                              }
                              style={styles.smallBtn}
                            >
                              <ShareNetwork size={13} color={colors.blueAqua} />
                              <Text style={styles.smallBtnText}>Share</Text>
                            </Pressable>
                          </View>
                          {open && (
                            <Text style={styles.docContent} selectable>
                              {doc.content_markdown}
                            </Text>
                          )}
                        </GlassCard>
                      );
                    })
                  ))}

                {tab === 'money' && (
                  <>
                    <GlassCard variant="frosted">
                      <Text style={styles.sectionTitle}>Invoices ({data.invoices.length})</Text>
                      {data.invoices.length === 0 ? (
                        <Text style={styles.emptyText}>No invoices yet.</Text>
                      ) : (
                        data.invoices.map((inv) => {
                          const bal =
                            inv.status === 'VOID'
                              ? 0
                              : Math.max(0, inv.total_cents - inv.paid_cents);
                          return (
                            <Pressable
                              key={inv.id}
                              onPress={() =>
                                router.navigate(`/(tabs)/invoices?invoice=${inv.id}` as never)
                              }
                              style={styles.listRow}
                            >
                              <View style={{ flex: 1 }}>
                                <Text style={styles.itemTitle}>{inv.invoice_number}</Text>
                                <Text style={styles.metaText}>
                                  Total {formatMoney(inv.total_cents, inv.currency)} · Balance{' '}
                                  {formatMoney(bal, inv.currency)}
                                </Text>
                              </View>
                              <StatusPill label={inv.status} />
                              <Pressable
                                onPress={() =>
                                  void downloadAndSharePdf(
                                    `/api/v1/invoices/${inv.id}/pdf`,
                                    `${inv.invoice_number}.pdf`
                                  ).catch((err) =>
                                    notify(err instanceof ApiError ? err.message : 'PDF download failed.', 'error')
                                  )
                                }
                                style={styles.smallBtn}
                              >
                                <FilePdf size={13} color={colors.blueAqua} />
                              </Pressable>
                            </Pressable>
                          );
                        })
                      )}
                    </GlassCard>

                    <GlassCard>
                      <Text style={styles.sectionTitle}>
                        Payment History ({data.payments.length})
                      </Text>
                      {data.payments.length === 0 ? (
                        <Text style={styles.emptyText}>No payments recorded.</Text>
                      ) : (
                        data.payments.map((p) => {
                          const inv = invoiceById.get(p.invoice_id);
                          return (
                            <View key={p.id} style={styles.listRow}>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.itemTitle}>
                                  {formatMoney(p.amount_cents, inv?.currency ?? cCurrency)} ·{' '}
                                  {p.method}
                                </Text>
                                <Text style={styles.metaText}>
                                  {inv?.invoice_number} · {formatDate(p.paid_at)}
                                  {p.reference ? ` · ${p.reference}` : ''}
                                </Text>
                              </View>
                            </View>
                          );
                        })
                      )}
                    </GlassCard>
                  </>
                )}

                {tab === 'contact' && (
                  <GlassCard variant="frosted">
                    <View style={styles.sectionHead}>
                      <UserCircle size={17} color={colors.blueAqua} weight="duotone" />
                      <Text style={styles.sectionTitle}>Customer Details</Text>
                    </View>
                    <Text style={styles.fieldLabel}>Name *</Text>
                    <TextInput value={cName} onChangeText={setCName} style={styles.input} />
                    <Text style={styles.fieldLabel}>Email *</Text>
                    <TextInput
                      value={cEmail}
                      onChangeText={setCEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      style={styles.input}
                    />
                    <Text style={styles.fieldLabel}>Company</Text>
                    <TextInput value={cCompany} onChangeText={setCCompany} style={styles.input} />
                    <Text style={styles.fieldLabel}>Phone</Text>
                    <TextInput
                      value={cPhone}
                      onChangeText={setCPhone}
                      keyboardType="phone-pad"
                      style={styles.input}
                    />
                    <Text style={styles.fieldLabel}>Timezone</Text>
                    <TextInput value={cTimezone} onChangeText={setCTimezone} style={styles.input} />
                    <Text style={styles.fieldLabel}>Currency</Text>
                    <View style={styles.chipRow}>
                      {CURRENCIES.map((cur) => (
                        <Pressable
                          key={cur}
                          onPress={() => setCCurrency(cur)}
                          style={[styles.chip, cCurrency === cur && styles.chipActive]}
                        >
                          <Text
                            style={[styles.chipText, cCurrency === cur && styles.chipTextActive]}
                          >
                            {cur}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <Text style={styles.fieldLabel}>Status</Text>
                    <View style={styles.chipRow}>
                      {CLIENT_STATUSES.map((st) => (
                        <Pressable
                          key={st}
                          onPress={() => setCStatus(st)}
                          style={[styles.chip, cStatus === st && styles.chipActive]}
                        >
                          <Text
                            style={[styles.chipText, cStatus === st && styles.chipTextActive]}
                          >
                            {st}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <Text style={styles.fieldLabel}>Billing Address</Text>
                    <TextInput
                      value={cBillingAddr}
                      onChangeText={setCBillingAddr}
                      multiline
                      style={[styles.input, { minHeight: 60, textAlignVertical: 'top' }]}
                    />
                    <Text style={styles.fieldLabel}>Internal Notes</Text>
                    <TextInput
                      value={cInternalNotes}
                      onChangeText={setCInternalNotes}
                      multiline
                      style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
                    />
                    <Pressable
                      onPress={saveContact}
                      disabled={savingContact}
                      style={[styles.primaryBtn, { marginTop: 14 }]}
                    >
                      <Text style={styles.primaryBtnText}>
                        {savingContact ? 'Saving...' : 'Save Customer'}
                      </Text>
                    </Pressable>
                    <Pressable onPress={deleteClient} style={styles.dangerBtn}>
                      <Trash size={15} color={colors.alertText} />
                      <Text style={styles.dangerBtnText}>Delete Customer</Text>
                    </Pressable>
                  </GlassCard>
                )}

                {tab === 'vault' && (
                  <>
                    <GlassCard variant="frosted">
                      <View style={styles.sectionHead}>
                        <Key size={17} color={colors.blueAqua} weight="duotone" />
                        <Text style={styles.sectionTitle}>Add Credential</Text>
                      </View>
                      <TextInput
                        value={credLabel}
                        onChangeText={setCredLabel}
                        placeholder="Label (e.g. Supabase, Hosting)"
                        placeholderTextColor={colors.textMuted}
                        style={styles.input}
                      />
                      <TextInput
                        value={credUrl}
                        onChangeText={setCredUrl}
                        placeholder="Service URL (optional)"
                        placeholderTextColor={colors.textMuted}
                        autoCapitalize="none"
                        style={styles.input}
                      />
                      <TextInput
                        value={credUser}
                        onChangeText={setCredUser}
                        placeholder="Username (optional)"
                        placeholderTextColor={colors.textMuted}
                        autoCapitalize="none"
                        style={styles.input}
                      />
                      <TextInput
                        value={credSecret}
                        onChangeText={setCredSecret}
                        placeholder="Secret / Password *"
                        placeholderTextColor={colors.textMuted}
                        secureTextEntry
                        style={styles.input}
                      />
                      <Pressable
                        onPress={saveCredential}
                        disabled={savingCred}
                        style={[styles.primaryBtn, { marginTop: 10 }]}
                      >
                        <Text style={styles.primaryBtnText}>
                          {savingCred ? 'Encrypting...' : 'Save Credential'}
                        </Text>
                      </Pressable>

                      {creds.map((cred) => (
                        <View key={cred.id} style={styles.listRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.itemTitle}>{cred.label}</Text>
                            {cred.username ? (
                              <Text style={styles.metaText}>{cred.username}</Text>
                            ) : null}
                            {secrets[cred.id] ? (
                              <Text style={styles.secretText} selectable>
                                {secrets[cred.id]}
                              </Text>
                            ) : null}
                          </View>
                          <View style={styles.rowActions}>
                            <Pressable
                              onPress={() => revealSecret(cred.id)}
                              style={styles.smallBtn}
                            >
                              <Eye size={13} color={colors.blueAqua} />
                              <Text style={styles.smallBtnText}>
                                {secrets[cred.id] ? 'Hide' : 'Reveal'}
                              </Text>
                            </Pressable>
                            <Pressable
                              onPress={() => deleteCredential(cred)}
                              style={styles.iconBtn}
                            >
                              <Trash size={14} color={colors.alertText} />
                            </Pressable>
                          </View>
                        </View>
                      ))}
                    </GlassCard>

                    <GlassCard>
                      <View style={styles.sectionHead}>
                        <LockKey size={17} color={colors.blueElectric} weight="duotone" />
                        <Text style={styles.sectionTitle}>Client Portal Login</Text>
                      </View>
                      {issuedPw && (
                        <View style={styles.issuedBox}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.cardEyebrow}>SAVED PORTAL PASSWORD</Text>
                            <Text style={styles.secretText} selectable>
                              {issuedPw}
                            </Text>
                          </View>
                          <Pressable
                            onPress={() =>
                              Share.share({
                                message: `Peryton Client Portal\nEmail: ${client?.email}\nPassword: ${issuedPw}`,
                              })
                            }
                            style={styles.smallBtn}
                          >
                            <ShareNetwork size={13} color={colors.blueAqua} />
                            <Text style={styles.smallBtnText}>Share</Text>
                          </Pressable>
                        </View>
                      )}
                      <View style={styles.pwRow}>
                        <TextInput
                          value={portalPw}
                          onChangeText={setPortalPw}
                          placeholder="Initial / reset password (min 8 chars)"
                          placeholderTextColor={colors.textMuted}
                          secureTextEntry={!showPortalPw}
                          style={[styles.input, { flex: 1 }]}
                        />
                        <Pressable
                          onPress={() => setShowPortalPw((v) => !v)}
                          style={styles.iconBtn}
                        >
                          {showPortalPw ? (
                            <EyeSlash size={16} color={colors.textSecondary} />
                          ) : (
                            <Eye size={16} color={colors.textSecondary} />
                          )}
                        </Pressable>
                      </View>
                      <Pressable
                        onPress={savePortal}
                        disabled={savingPortal}
                        style={[styles.primaryBtn, { marginTop: 10 }]}
                      >
                        <Text style={styles.primaryBtnText}>
                          {savingPortal ? 'Saving...' : 'Create / Reset Portal Login'}
                        </Text>
                      </Pressable>
                    </GlassCard>
                  </>
                )}

                {tab === 'activity' && (
                  <GlassCard>
                    <View style={styles.sectionHead}>
                      <ClockCounterClockwise size={17} color={colors.blueAqua} weight="duotone" />
                      <Text style={styles.sectionTitle}>Activity Log</Text>
                    </View>
                    {data.activity.length === 0 ? (
                      <Text style={styles.emptyText}>No activity recorded yet.</Text>
                    ) : (
                      data.activity.map((a) => (
                        <View key={a.id} style={styles.listRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.itemTitle}>
                              {a.action} · {a.entity_type}
                            </Text>
                            <Text style={styles.metaText}>{formatDate(a.created_at)}</Text>
                          </View>
                        </View>
                      ))
                    )}
                  </GlassCard>
                )}
              </FadeSwitch>
            </ScrollView>
          )}
        </SafeAreaView>

        {/* Bottom-Right Three-Dots Menu for All Workspace Sections */}
        {!keyboardOpen && menuOpen && (
          <Pressable style={styles.menuBackdrop} onPress={() => toggleMenu(false)} />
        )}
        {!keyboardOpen && (
          <View
            pointerEvents="box-none"
            style={[styles.menuCluster, { bottom: Math.max(insets.bottom, 16) }]}
          >
            {menuOpen && (
              <Animated.View
                style={[
                  styles.menuCard,
                  {
                    opacity: menuAnim,
                    transform: [
                      {
                        translateY: menuAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [12, 0],
                        }),
                      },
                      {
                        scale: menuAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.92, 1],
                        }),
                      },
                    ],
                  },
                ]}
              >
                {MENU_SECTIONS.map((item) => {
                  const active = tab === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      style={[styles.menuItem, active && styles.menuItemActive]}
                      onPress={() => selectTab(item.key)}
                    >
                      {item.renderIcon(active ? '#FFFFFF' : colors.blueAqua)}
                      <Text style={styles.menuItemText}>{item.label}</Text>
                    </Pressable>
                  );
                })}
                <View style={styles.menuDivider} />
                <Pressable
                  style={styles.menuItem}
                  onPress={() => {
                    toggleMenu(false);
                    router.navigate(`/(tabs)/projects?create=1&client=${id}` as never);
                  }}
                >
                  <Briefcase size={17} color={colors.blueSky} weight="duotone" />
                  <Text style={styles.menuItemText}>New Project</Text>
                </Pressable>
                <Pressable
                  style={styles.menuItem}
                  onPress={() => {
                    toggleMenu(false);
                    router.navigate(`/(tabs)/invoices?create=1&client=${id}` as never);
                  }}
                >
                  <Receipt size={17} color={colors.blueArgentina} weight="duotone" />
                  <Text style={styles.menuItemText}>New Invoice</Text>
                </Pressable>
              </Animated.View>
            )}

            <Pressable
              onPress={() => toggleMenu()}
              accessibilityLabel="Workspace menu"
              style={[styles.menuFab, menuOpen && styles.menuFabActive]}
            >
              <DotsThree size={24} color="#FFFFFF" weight="bold" />
            </Pressable>
          </View>
        )}
      </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgCanvas },
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: fonts.display, fontSize: 18, color: colors.textPrimary, letterSpacing: 1 },
  subtitle: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSecondary, marginTop: 1 },
  tabScroll: { maxHeight: 42, marginBottom: 8 },
  tabRow: { paddingHorizontal: 18, gap: 6, alignItems: 'center' },
  tabPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  tabPillActive: { backgroundColor: colors.blueAzure, borderColor: colors.blueElectric },
  tabText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary },
  tabTextActive: { color: '#FFFFFF', fontFamily: fonts.sansSemiBold },
  scroll: { paddingHorizontal: 18, paddingBottom: 120, gap: 12 },
  menuBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(4, 6, 13, 0.35)',
  },
  menuCluster: {
    position: 'absolute',
    right: 22,
    alignItems: 'flex-end',
    gap: 10,
  },
  menuCard: {
    minWidth: 192,
    padding: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(8, 18, 44, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(153, 204, 255, 0.32)',
    shadowColor: '#0015FF',
    shadowOpacity: 0.38,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
    gap: 4,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  menuItemActive: {
    backgroundColor: 'rgba(0, 127, 255, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(82, 232, 255, 0.4)',
  },
  menuItemText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: '#F2F7FF' },
  menuDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.glassBorder,
    marginVertical: 4,
  },
  menuFab: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(10, 26, 68, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(153, 204, 255, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0015FF',
    shadowOpacity: 0.4,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  menuFabActive: {
    backgroundColor: colors.blueAzure,
    borderColor: colors.blueAqua,
  },
  quickActions: { flexDirection: 'row', gap: 10 },
  quickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0, 127, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(82, 232, 255, 0.3)',
  },
  quickBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.blueAqua },
  cardEyebrow: { fontFamily: fonts.tech, fontSize: 10, color: colors.blueAqua, letterSpacing: 1 },
  heroTitle: { fontFamily: fonts.sansSemiBold, fontSize: 16, color: colors.textPrimary, marginTop: 4 },
  twoCol: { flexDirection: 'row', gap: 12 },
  kpiLabel: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSecondary, marginTop: 6 },
  kpiVal: { fontFamily: fonts.sansBold, fontSize: 20, color: colors.textPrimary, marginTop: 2 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 8 },
  sectionTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.textPrimary },
  metaText: { fontFamily: fonts.tech, fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  noteText: { fontFamily: fonts.sans, fontSize: 12, color: colors.textPrimary, marginTop: 4 },
  emptyText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted, paddingVertical: 8 },
  input: {
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(4,6,13,0.55)',
    color: colors.textPrimary,
    fontFamily: fonts.sans,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 6,
  },
  fieldLabel: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary, marginTop: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  chipActive: { backgroundColor: colors.blueAzure, borderColor: colors.blueElectric },
  chipText: { fontFamily: fonts.tech, fontSize: 11, color: colors.textSecondary },
  chipTextActive: { color: '#FFFFFF' },
  primaryBtn: {
    marginTop: 8,
    paddingVertical: 11,
    borderRadius: radii.pill,
    backgroundColor: colors.blueAzure,
    alignItems: 'center',
  },
  primaryBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: '#FFFFFF' },
  dangerBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: radii.pill,
    backgroundColor: colors.alertBg,
    borderWidth: 1,
    borderColor: 'rgba(255, 77, 109, 0.35)',
  },
  dangerBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.alertText },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.glassBorder,
    marginTop: 8,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  itemTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textPrimary },
  code: { fontFamily: fonts.tech, fontSize: 11, color: colors.blueElectric },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0,127,255,0.18)',
  },
  smallBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 11, color: colors.blueAqua },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  docContent: {
    marginTop: 10,
    padding: 10,
    borderRadius: radii.input,
    backgroundColor: 'rgba(4,6,13,0.6)',
    color: colors.textPrimary,
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 18,
  },
  secretText: { fontFamily: fonts.tech, fontSize: 12, color: colors.blueAqua, marginTop: 4 },
  issuedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: radii.input,
    backgroundColor: 'rgba(10, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(10, 255, 255, 0.25)',
    marginBottom: 8,
  },
  pwRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
