import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { confirmAction } from '@/components/ConfirmDialog';
import {
  Eye,
  EyeSlash,
  FadersHorizontal,
  Key,
  LockKey,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  ShareNetwork,
  Trash,
  X,
} from 'phosphor-react-native';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { notify } from '@/components/DynamicIsland';
import { FadeSwitch, animateLayout, useBackStep } from '@/components/FadeSwitch';
import { GlassCard } from '@/components/GlassCard';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StatusPill } from '@/components/StatusPill';
import {
  ApiError,
  apiFetch,
  getCached,
  formatMoney,
  type ClientCredential,
  type ClientItem,
  type InvoiceItem,
  type ProjectItem,
  subscribeRealtime,
} from '@/lib/api';
import { PressScale, SkeletonList } from '@/components/Skeleton';
import { CLIENT_STATUSES, CURRENCIES, formatDate } from '@/lib/format';
import { colors, fonts, radii } from '@/theme/tokens';

interface FollowupItem {
  id: string;
  title: string;
  due_date: string;
  notes: string | null;
  completed_at: string | null;
}

interface CustomerWorkspaceData {
  client: ClientItem;
  projects: ProjectItem[];
  invoices: InvoiceItem[];
  followups: FollowupItem[];
}

export default function ClientsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ create?: string }>();
  const [clients, setClients] = useState<ClientItem[]>(() => getCached<ClientItem[]>('/api/v1/clients') ?? []);
  const [loading, setLoading] = useState(() => !getCached('/api/v1/clients'));
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ClientItem['status']>('ALL');
  const [filterOpen, setFilterOpen] = useState(false);

  useBackStep(filterOpen, () => {
    animateLayout();
    setFilterOpen(false);
  });
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Full Customer Workspace Modal (tapping a client card)
  const [workspaceClient, setWorkspaceClient] = useState<ClientItem | null>(null);
  const [workspace, setWorkspace] = useState<CustomerWorkspaceData | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [wsTab, setWsTab] = useState<'overview' | 'projects' | 'invoices' | 'portal'>('overview');

  // Vault-only Modal (tapping the Vault button on a client card)
  const [vaultClient, setVaultClient] = useState<ClientItem | null>(null);
  const [creds, setCreds] = useState<ClientCredential[]>([]);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [loadingCreds, setLoadingCreds] = useState(false);
  const [showAddCred, setShowAddCred] = useState(false);
  const [credLabel, setCredLabel] = useState('');
  const [credUser, setCredUser] = useState('');
  const [credUrl, setCredUrl] = useState('');
  const [credSecret, setCredSecret] = useState('');
  const [savingCred, setSavingCred] = useState(false);

  // Portal password form inside Workspace
  const [portalPassword, setPortalPassword] = useState('');
  const [showPortalPw, setShowPortalPw] = useState(false);
  const [savingPortal, setSavingPortal] = useState(false);
  const [lastIssuedPw, setLastIssuedPw] = useState<Record<string, string>>({});

  // Create / Edit client modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientItem | null>(null);
  const [cName, setCName] = useState('');
  const [cCompany, setCCompany] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cStatus, setCStatus] = useState<ClientItem['status']>('LEAD');
  const [cCurrency, setCCurrency] = useState('USD');
  const [cTimezone, setCTimezone] = useState('UTC');
  const [cNotes, setCNotes] = useState('');
  const [savingClient, setSavingClient] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await apiFetch<ClientItem[]>('/api/v1/clients');
      setClients(list);
      setOffline(false);
    } catch (err) {
      if (err instanceof ApiError && err.isOffline) setOffline(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
    return subscribeRealtime(['/clients'], load);
  }, [load]);

  useEffect(() => {
    if (params.create === '1') {
      openClientForm();
      router.setParams({ create: undefined });
    }
  }, [params.create, router]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.company ?? '').toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
      );
    });
  }, [clients, query, statusFilter]);

  const _openWorkspace = async (client: ClientItem) => {
    Keyboard.dismiss();
    setWorkspaceClient(client);
    setWorkspace(null);
    setWsTab('overview');
    setPortalPassword('');
    setLoadingWorkspace(true);
    try {
      const data = await apiFetch<CustomerWorkspaceData>(
        `/api/v1/clients/${client.id}/workspace`
      );
      setWorkspace(data);
    } catch {
      notify('Unable to load customer workspace.', 'error');
    } finally {
      setLoadingWorkspace(false);
    }
  };

  const openVault = async (client: ClientItem) => {
    Keyboard.dismiss();
    setVaultClient(client);
    setRevealed({});
    setShowAddCred(false);
    setLoadingCreds(true);
    try {
      const list = await apiFetch<ClientCredential[]>(
        `/api/v1/clients/${client.id}/credentials`
      );
      setCreds(list);
    } catch {
      setCreds([]);
    } finally {
      setLoadingCreds(false);
    }
  };

  const revealSecret = async (credId: string) => {
    try {
      const res = await apiFetch<{ secret: string }>(
        `/api/v1/credentials/${credId}/reveal`,
        { method: 'POST' }
      );
      animateLayout();
      setRevealed((prev) => ({ ...prev, [credId]: res.secret }));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to reveal secret', 'error');
    }
  };

  const createCredential = async () => {
    if (!vaultClient || !credLabel.trim() || !credSecret.trim()) {
      notify('Label and secret are required.', 'error');
      return;
    }
    setSavingCred(true);
    try {
      const created = await apiFetch<ClientCredential>(
        `/api/v1/clients/${vaultClient.id}/credentials`,
        {
          method: 'POST',
          body: JSON.stringify({
            label: credLabel.trim(),
            username: credUser.trim() || undefined,
            url: credUrl.trim() || undefined,
            secret: credSecret,
          }),
        }
      );
      animateLayout();
      setCreds((prev) => [created, ...prev]);
      setCredLabel('');
      setCredUser('');
      setCredUrl('');
      setCredSecret('');
      setShowAddCred(false);
      Keyboard.dismiss();
      notify('Vault credential saved.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save credential.', 'error');
    } finally {
      setSavingCred(false);
    }
  };

  const deleteCredential = (cred: ClientCredential) => {
    confirmAction({
      title: 'Delete Credential',
      message: `Slide to permanently remove "${cred.label}" from vault.`,
      confirmLabel: 'Slide to Delete',
      kind: 'delete',
      onConfirm: async () => {
        const prevCreds = creds;
        setCreds((prev) => prev.filter((c) => c.id !== cred.id));
        try {
          await apiFetch(`/api/v1/credentials/${cred.id}`, { method: 'DELETE' });
          notify(`Deleted "${cred.label}".`, 'delete');
        } catch (err) {
          setCreds(prevCreds);
          notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
        }
      },
    });
  };

  const savePortalAccess = async () => {
    if (!workspaceClient) return;
    if (portalPassword.trim().length < 8) {
      notify('Portal password must be at least 8 characters.', 'error');
      return;
    }
    setSavingPortal(true);
    try {
      await apiFetch(`/api/v1/clients/${workspaceClient.id}/invite`, {
        method: 'POST',
        body: JSON.stringify({ password: portalPassword.trim() }),
      });
      const pw = portalPassword.trim();
      setLastIssuedPw((prev) => ({ ...prev, [workspaceClient.id]: pw }));
      setPortalPassword('');
      Keyboard.dismiss();
      notify('Client portal login updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update portal access.', 'error');
    } finally {
      setSavingPortal(false);
    }
  };

  const openClientForm = (client?: ClientItem) => {
    setEditingClient(client ?? null);
    setCName(client?.name ?? '');
    setCCompany(client?.company ?? '');
    setCEmail(client?.email ?? '');
    setCPhone(client?.phone ?? '');
    setCStatus(client?.status ?? 'LEAD');
    setCCurrency(client?.currency ?? 'USD');
    setCTimezone(client?.timezone ?? 'UTC');
    setCNotes(client?.notes ?? '');
    setFormOpen(true);
  };

  const saveClient = async () => {
    if (!cName.trim() || !cEmail.trim()) {
      notify('Client name and email are required.', 'error');
      return;
    }
    setSavingClient(true);
    try {
      const payload = {
        name: cName.trim(),
        company: cCompany.trim() || null,
        email: cEmail.trim(),
        phone: cPhone.trim() || null,
        status: cStatus,
        currency: cCurrency,
        timezone: cTimezone.trim() || 'UTC',
        notes: cNotes.trim() || null,
      };
      if (editingClient) {
        const updated = await apiFetch<ClientItem>(`/api/v1/clients/${editingClient.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        if (workspaceClient?.id === updated.id) setWorkspaceClient(updated);
        notify(`${updated.name} updated.`, 'success');
      } else {
        const created = await apiFetch<ClientItem>('/api/v1/clients', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify(`${created.name} added.`, 'success');
      }
      setFormOpen(false);
      Keyboard.dismiss();
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save client.', 'error');
    } finally {
      setSavingClient(false);
    }
  };

  const deleteClient = (client: ClientItem) => {
    confirmAction({
      title: 'Delete Client',
      message: `Slide to permanently delete ${client.name}. This cannot be undone.`,
      confirmLabel: 'Slide to Delete',
      kind: 'delete',
      onConfirm: async () => {
        const snapshot = clients;
        setClients((prev) => prev.filter((c) => c.id !== client.id));
        setWorkspaceClient(null);
        try {
          await apiFetch(`/api/v1/clients/${client.id}`, { method: 'DELETE' });
          notify(`Deleted ${client.name}.`, 'delete');
          void load();
        } catch (err) {
          setClients(snapshot);
          notify(err instanceof Error ? err.message : 'Unable to delete client.', 'error');
        }
      },
    });
  };

  return (
    <View style={styles.root}>
        <AmbientBackdrop />
        <SafeAreaView style={styles.safe} edges={['top']}>
          <FlatList
            data={loading && clients.length === 0 ? [] : filtered}
            keyExtractor={(client) => client.id}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={styles.scroll}
            showsVerticalScrollIndicator={false}
            initialNumToRender={10}
            windowSize={5}
            maxToRenderPerBatch={8}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  load();
                }}
                tintColor={colors.blueAqua}
              />
            }
            ListHeaderComponent={
              <View style={{ gap: 12 }}>
                <ScreenHeader
                  title="CLIENTS"
                  subtitle="Workspaces, Portal & Vault"
                  offline={offline}
                  right={
                    <Pressable onPress={() => openClientForm()} style={styles.addBtn}>
                      <Plus size={15} color={colors.textPrimary} weight="bold" />
                      <Text style={styles.addBtnText}>New</Text>
                    </Pressable>
                  }
                />

                {/* Compact Search Pill with integrated Filter button inside */}
                <View style={styles.searchPill}>
                  <MagnifyingGlass size={16} color={colors.textMuted} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search clients..."
                    placeholderTextColor={colors.textMuted}
                    returnKeyType="search"
                    onSubmitEditing={Keyboard.dismiss}
                    style={styles.searchInput}
                  />
                  {query.length > 0 && (
                    <Pressable onPress={() => setQuery('')} hitSlop={8}>
                      <X size={14} color={colors.textMuted} />
                    </Pressable>
                  )}
                  <Pressable
                    onPress={() => {
                      Keyboard.dismiss();
                      animateLayout();
                      setFilterOpen((v) => !v);
                    }}
                    style={[
                      styles.insideFilterBtn,
                      statusFilter !== 'ALL' && styles.insideFilterBtnActive,
                    ]}
                  >
                    <FadersHorizontal
                      size={14}
                      color={statusFilter !== 'ALL' ? '#FFFFFF' : colors.blueAqua}
                    />
                    {statusFilter !== 'ALL' && (
                      <Text style={styles.insideFilterText}>{statusFilter}</Text>
                    )}
                  </Pressable>
                </View>

                {filterOpen && (
                  <View style={styles.filterDropdown}>
                    {(['ALL', ...CLIENT_STATUSES] as const).map((st) => (
                      <Pressable
                        key={st}
                        onPress={() => {
                          animateLayout();
                          setStatusFilter(st);
                          setFilterOpen(false);
                        }}
                        style={[styles.chip, statusFilter === st && styles.chipActive]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            statusFilter === st && styles.chipTextActive,
                          ]}
                        >
                          {st}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            }
            ListEmptyComponent={
              loading && clients.length === 0 ? (
                <SkeletonList count={4} />
              ) : (
                <GlassCard>
                  <Text style={styles.emptyText}>No clients match your search.</Text>
                </GlassCard>
              )
            }
            renderItem={({ item: client }) => (
              <PressScale
                onPress={() => {
                  Keyboard.dismiss();
                  router.push({ pathname: '/clients/[id]', params: { id: client.id } } as never);
                }}
              >
                <GlassCard>
                  <View style={styles.cardTop}>
                    <View style={styles.clientInfo}>
                      <Text style={styles.clientName}>{client.name}</Text>
                      <Text style={styles.clientSub}>
                        {client.company ? `${client.company} · ` : ''}
                        {client.email}
                      </Text>
                    </View>
                    <StatusPill label={client.status} />
                  </View>
                  <View style={styles.cardBottom}>
                    <Text style={styles.metaText}>
                      {client.currency ?? 'USD'} · {client.timezone ?? 'UTC'}
                    </Text>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        void openVault(client);
                      }}
                      hitSlop={8}
                      style={styles.vaultBtn}
                    >
                      <Key size={13} color={colors.blueAqua} />
                      <Text style={styles.vaultBtnText}>Vault</Text>
                    </Pressable>
                  </View>
                </GlassCard>
              </PressScale>
            )}
          />

          {/* Full Customer Workspace Modal (on tapping a customer card) */}
          <Modal
            visible={Boolean(workspaceClient)}
            transparent
            animationType="slide"
            onRequestClose={() => setWorkspaceClient(null)}
          >
            <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
              <View style={styles.modalBackdrop}>
                <GlassCard variant="frosted" style={styles.modalCard}>
                  <View style={styles.modalHead}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalTitle}>{workspaceClient?.name}</Text>
                      <Text style={styles.modalSub}>{workspaceClient?.email}</Text>
                    </View>
                    <View style={styles.headActions}>
                      {workspaceClient && (
                        <>
                          <Pressable
                            onPress={() => openClientForm(workspaceClient)}
                            style={styles.iconBtn}
                          >
                            <PencilSimple size={15} color={colors.blueSky} />
                          </Pressable>
                          <Pressable
                            onPress={() => deleteClient(workspaceClient)}
                            style={styles.iconBtn}
                          >
                            <Trash size={15} color={colors.alertText} />
                          </Pressable>
                        </>
                      )}
                      <Pressable
                        onPress={() => setWorkspaceClient(null)}
                        style={styles.iconBtn}
                      >
                        <X size={18} color={colors.textPrimary} />
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.wsTabRow}>
                    {(
                      [
                        ['overview', 'Overview'],
                        ['projects', 'Projects'],
                        ['invoices', 'Invoices'],
                        ['portal', 'Portal'],
                      ] as const
                    ).map(([k, label]) => (
                      <Pressable
                        key={k}
                        onPress={() => setWsTab(k)}
                        style={[styles.wsTabBtn, wsTab === k && styles.wsTabActive]}
                      >
                        <Text
                          style={[
                            styles.wsTabText,
                            wsTab === k && styles.wsTabTextActive,
                          ]}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  {loadingWorkspace ? (
                    <ActivityIndicator color={colors.blueAqua} style={{ marginVertical: 20 }} />
                  ) : (
                    <ScrollView
                      keyboardShouldPersistTaps="handled"
                      style={styles.modalBody}
                      showsVerticalScrollIndicator={false}
                    >
                      <FadeSwitch animKey={wsTab}>
                        {wsTab === 'overview' && workspace && (
                          <View style={styles.sectionBox}>
                            <Text style={styles.sectionTitle}>Customer Summary</Text>
                            <Text style={styles.credMeta}>
                              Status: {workspace.client.status} · Currency:{' '}
                              {workspace.client.currency ?? 'USD'}
                            </Text>
                            <Text style={styles.credMeta}>
                              Projects: {workspace.projects.length} · Invoices:{' '}
                              {workspace.invoices.length} · Meetings:{' '}
                              {workspace.followups.length}
                            </Text>
                            {workspace.client.notes ? (
                              <Text style={styles.credMeta}>{workspace.client.notes}</Text>
                            ) : null}
                            <Pressable
                              onPress={() => {
                                const c = workspace.client;
                                setWorkspaceClient(null);
                                void openVault(c);
                              }}
                              style={styles.primaryBtn}
                            >
                              <Text style={styles.primaryBtnText}>
                                Open Credential Vault
                              </Text>
                            </Pressable>
                          </View>
                        )}

                        {wsTab === 'projects' &&
                          (workspace?.projects.length ? (
                            workspace.projects.map((p) => (
                              <View key={p.id} style={styles.wsItemCard}>
                                <View style={styles.cardTop}>
                                  <Text style={styles.codeText}>{p.code}</Text>
                                  <StatusPill label={p.stage} />
                                </View>
                                <Text style={styles.credLabel}>{p.title}</Text>
                                <Text style={styles.credMeta}>
                                  {p.category} ·{' '}
                                  {p.budget_cents != null
                                    ? formatMoney(p.budget_cents, p.currency)
                                    : 'Scope TBD'}
                                </Text>
                              </View>
                            ))
                          ) : (
                            <Text style={styles.emptyText}>No projects for this client.</Text>
                          ))}

                        {wsTab === 'invoices' &&
                          (workspace?.invoices.length ? (
                            workspace.invoices.map((inv) => (
                              <View key={inv.id} style={styles.wsItemCard}>
                                <View style={styles.cardTop}>
                                  <Text style={styles.codeText}>{inv.invoice_number}</Text>
                                  <StatusPill label={inv.status} />
                                </View>
                                <Text style={styles.credLabel}>
                                  {formatMoney(inv.total_cents, inv.currency)}
                                </Text>
                                <Text style={styles.credMeta}>
                                  Paid: {formatMoney(inv.paid_cents, inv.currency)} · Due:{' '}
                                  {formatDate(inv.due_at)}
                                </Text>
                              </View>
                            ))
                          ) : (
                            <Text style={styles.emptyText}>No invoices for this client.</Text>
                          ))}

                        {wsTab === 'portal' && (
                          <View style={styles.sectionBox}>
                            <View style={styles.sectionHead}>
                              <LockKey size={15} color={colors.blueAqua} weight="duotone" />
                              <Text style={styles.sectionTitle}>Client Portal Login</Text>
                            </View>
                            {workspaceClient && lastIssuedPw[workspaceClient.id] && (
                              <View style={styles.issuedBox}>
                                <View style={{ flex: 1 }}>
                                  <Text style={styles.issuedLabel}>Saved Portal Password</Text>
                                  <Text style={styles.issuedVal}>
                                    {lastIssuedPw[workspaceClient.id]}
                                  </Text>
                                </View>
                                <Pressable
                                  style={styles.smallBtn}
                                  onPress={() =>
                                    Share.share({
                                      message: `Peryton Client Portal\nEmail: ${workspaceClient.email}\nPassword: ${lastIssuedPw[workspaceClient.id]}`,
                                    })
                                  }
                                >
                                  <ShareNetwork size={14} color={colors.blueAqua} />
                                  <Text style={styles.smallBtnText}>Share</Text>
                                </Pressable>
                              </View>
                            )}
                            <View style={styles.pwRow}>
                              <TextInput
                                value={portalPassword}
                                onChangeText={setPortalPassword}
                                placeholder="Set / reset password (min 8 chars)"
                                placeholderTextColor={colors.textMuted}
                                secureTextEntry={!showPortalPw}
                                returnKeyType="done"
                                onSubmitEditing={Keyboard.dismiss}
                                style={[styles.input, { flex: 1 }]}
                              />
                              <Pressable
                                style={styles.iconBtn}
                                onPress={() => setShowPortalPw((v) => !v)}
                              >
                                {showPortalPw ? (
                                  <EyeSlash size={16} color={colors.textSecondary} />
                                ) : (
                                  <Eye size={16} color={colors.textSecondary} />
                                )}
                              </Pressable>
                            </View>
                            <Pressable
                              onPress={savePortalAccess}
                              disabled={savingPortal}
                              style={styles.primaryBtn}
                            >
                              <Text style={styles.primaryBtnText}>
                                {savingPortal ? 'Saving...' : 'Save Portal Password'}
                              </Text>
                            </Pressable>
                          </View>
                        )}
                      </FadeSwitch>
                    </ScrollView>
                  )}
                </GlassCard>
              </View>
            </TouchableWithoutFeedback>
          </Modal>

          {/* Vault-Only Modal (on tapping Vault button on customer card) */}
          <Modal
            visible={Boolean(vaultClient)}
            transparent
            animationType="slide"
            onRequestClose={() => setVaultClient(null)}
          >
            <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
              <View style={styles.modalBackdrop}>
                <GlassCard variant="frosted" style={styles.modalCard}>
                  <View style={styles.modalHead}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalTitle}>{vaultClient?.name} · Vault</Text>
                      <Text style={styles.modalSub}>Encrypted AES-256-GCM Credentials</Text>
                    </View>
                    <View style={styles.headActions}>
                      <Pressable
                        style={styles.smallBtn}
                        onPress={() => {
                          animateLayout();
                          setShowAddCred((v) => !v);
                        }}
                      >
                        <Plus size={13} color={colors.blueAqua} />
                        <Text style={styles.smallBtnText}>
                          {showAddCred ? 'Cancel' : 'Add'}
                        </Text>
                      </Pressable>
                      <Pressable onPress={() => setVaultClient(null)} style={styles.iconBtn}>
                        <X size={18} color={colors.textPrimary} />
                      </Pressable>
                    </View>
                  </View>

                  <ScrollView
                    keyboardShouldPersistTaps="handled"
                    style={styles.modalBody}
                    showsVerticalScrollIndicator={false}
                  >
                    {showAddCred && (
                      <View style={styles.inlineForm}>
                        <TextInput
                          value={credLabel}
                          onChangeText={setCredLabel}
                          placeholder="Label (e.g. Supabase, Vercel)"
                          placeholderTextColor={colors.textMuted}
                          returnKeyType="next"
                          style={styles.input}
                        />
                        <TextInput
                          value={credUser}
                          onChangeText={setCredUser}
                          placeholder="Username / Email (optional)"
                          placeholderTextColor={colors.textMuted}
                          autoCapitalize="none"
                          returnKeyType="next"
                          style={styles.input}
                        />
                        <TextInput
                          value={credUrl}
                          onChangeText={setCredUrl}
                          placeholder="URL (optional)"
                          placeholderTextColor={colors.textMuted}
                          autoCapitalize="none"
                          returnKeyType="next"
                          style={styles.input}
                        />
                        <TextInput
                          value={credSecret}
                          onChangeText={setCredSecret}
                          placeholder="Password / API Key"
                          placeholderTextColor={colors.textMuted}
                          secureTextEntry
                          returnKeyType="done"
                          onSubmitEditing={Keyboard.dismiss}
                          style={styles.input}
                        />
                        <Pressable
                          onPress={createCredential}
                          disabled={savingCred}
                          style={styles.primaryBtn}
                        >
                          <Text style={styles.primaryBtnText}>
                            {savingCred ? 'Encrypting...' : 'Save to Vault'}
                          </Text>
                        </Pressable>
                      </View>
                    )}

                    {loadingCreds ? (
                      <ActivityIndicator color={colors.blueAqua} style={{ marginVertical: 16 }} />
                    ) : creds.length === 0 ? (
                      <Text style={styles.emptyText}>No credentials stored yet.</Text>
                    ) : (
                      creds.map((cred) => (
                        <View key={cred.id} style={styles.credRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.credLabel}>{cred.label}</Text>
                            {cred.username ? (
                              <Text style={styles.credMeta}>{cred.username}</Text>
                            ) : null}
                            {cred.url ? <Text style={styles.credMeta}>{cred.url}</Text> : null}
                            {revealed[cred.id] ? (
                              <Text style={styles.secretText} selectable>
                                {revealed[cred.id]}
                              </Text>
                            ) : null}
                          </View>
                          <View style={styles.credActions}>
                            <Pressable
                              onPress={() => revealSecret(cred.id)}
                              style={styles.revealBtn}
                            >
                              <Eye size={14} color={colors.blueAqua} />
                              <Text style={styles.revealText}>
                                {revealed[cred.id] ? 'Revealed' : 'Reveal'}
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
                      ))
                    )}
                  </ScrollView>
                </GlassCard>
              </View>
            </TouchableWithoutFeedback>
          </Modal>

          {/* Create / Edit Client Modal */}
          <Modal
            visible={formOpen}
            transparent
            animationType="slide"
            onRequestClose={() => setFormOpen(false)}
          >
            <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
              <View style={styles.modalBackdrop}>
                <GlassCard variant="frosted" style={styles.modalCard}>
                  <View style={styles.modalHead}>
                    <Text style={styles.modalTitle}>
                      {editingClient ? `Edit ${editingClient.name}` : 'New Client'}
                    </Text>
                    <Pressable onPress={() => setFormOpen(false)} style={styles.iconBtn}>
                      <X size={18} color={colors.textPrimary} />
                    </Pressable>
                  </View>
                  <ScrollView
                    keyboardShouldPersistTaps="handled"
                    style={styles.modalBody}
                    showsVerticalScrollIndicator={false}
                  >
                    <Text style={styles.fieldLabel}>Full Name *</Text>
                    <TextInput
                      value={cName}
                      onChangeText={setCName}
                      placeholder="Client name"
                      placeholderTextColor={colors.textMuted}
                      returnKeyType="next"
                      style={styles.input}
                    />
                    <Text style={styles.fieldLabel}>Company</Text>
                    <TextInput
                      value={cCompany}
                      onChangeText={setCCompany}
                      placeholder="Company / Studio"
                      placeholderTextColor={colors.textMuted}
                      returnKeyType="next"
                      style={styles.input}
                    />
                    <Text style={styles.fieldLabel}>Email *</Text>
                    <TextInput
                      value={cEmail}
                      onChangeText={setCEmail}
                      placeholder="client@company.com"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      returnKeyType="next"
                      style={styles.input}
                    />
                    <Text style={styles.fieldLabel}>Phone</Text>
                    <TextInput
                      value={cPhone}
                      onChangeText={setCPhone}
                      placeholder="+1 555 0100"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="phone-pad"
                      returnKeyType="done"
                      onSubmitEditing={Keyboard.dismiss}
                      style={styles.input}
                    />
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
                    <Text style={styles.fieldLabel}>Currency</Text>
                    <View style={styles.chipRow}>
                      {CURRENCIES.map((cur) => (
                        <Pressable
                          key={cur}
                          onPress={() => setCCurrency(cur)}
                          style={[styles.chip, cCurrency === cur && styles.chipActive]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              cCurrency === cur && styles.chipTextActive,
                            ]}
                          >
                            {cur}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <Text style={styles.fieldLabel}>Timezone</Text>
                    <TextInput
                      value={cTimezone}
                      onChangeText={setCTimezone}
                      placeholder="UTC"
                      placeholderTextColor={colors.textMuted}
                      returnKeyType="done"
                      onSubmitEditing={Keyboard.dismiss}
                      style={styles.input}
                    />
                    <Text style={styles.fieldLabel}>Notes</Text>
                    <TextInput
                      value={cNotes}
                      onChangeText={setCNotes}
                      placeholder="Client preferences & notes"
                      placeholderTextColor={colors.textMuted}
                      multiline
                      style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
                    />
                    <Pressable
                      onPress={saveClient}
                      disabled={savingClient}
                      style={[styles.primaryBtn, { marginTop: 14 }]}
                    >
                      <Text style={styles.primaryBtnText}>
                        {savingClient
                          ? 'Saving...'
                          : editingClient
                            ? 'Save Changes'
                            : 'Create Client'}
                      </Text>
                    </Pressable>
                  </ScrollView>
                </GlassCard>
              </View>
            </TouchableWithoutFeedback>
          </Modal>
        </SafeAreaView>
      </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgCanvas },
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingBottom: 120, gap: 12 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: colors.blueAzure,
  },
  addBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textPrimary },
  searchPill: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 14,
    paddingRight: 6,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(8, 14, 34, 0.72)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  searchInput: {
    flex: 1,
    color: colors.textPrimary,
    fontFamily: fonts.sans,
    fontSize: 14,
    paddingVertical: 0,
  },
  insideFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0, 127, 255, 0.16)',
  },
  insideFilterBtnActive: {
    backgroundColor: colors.blueAzure,
  },
  insideFilterText: { fontFamily: fonts.tech, fontSize: 10, color: '#FFFFFF' },
  filterDropdown: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    padding: 10,
    borderRadius: radii.frosted,
    backgroundColor: 'rgba(8, 14, 34, 0.88)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  clientInfo: { flex: 1 },
  clientName: { fontFamily: fonts.sansSemiBold, fontSize: 15, color: colors.textPrimary },
  clientSub: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  metaText: { fontFamily: fonts.tech, fontSize: 11, color: colors.textMuted },
  vaultBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0, 127, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(82, 232, 255, 0.28)',
  },
  vaultBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 11, color: colors.blueAqua },
  emptyText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: 10 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(4,6,13,0.78)', justifyContent: 'center', padding: 16 },
  modalCard: { width: '100%', maxHeight: '88%' },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8 },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: { fontFamily: fonts.sansSemiBold, fontSize: 17, color: colors.textPrimary },
  modalSub: { fontFamily: fonts.tech, fontSize: 11, color: colors.blueElectric, marginTop: 2 },
  modalBody: { maxHeight: 500 },
  wsTabRow: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  wsTabBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: radii.input,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
  },
  wsTabActive: { backgroundColor: colors.blueAzure },
  wsTabText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary },
  wsTabTextActive: { color: '#FFFFFF' },
  wsItemCard: {
    padding: 10,
    borderRadius: radii.input,
    backgroundColor: 'rgba(4,6,13,0.48)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    marginBottom: 8,
    gap: 3,
  },
  codeText: { fontFamily: fonts.tech, fontSize: 11, color: colors.blueElectric },
  sectionBox: {
    padding: 12,
    borderRadius: radii.frosted,
    backgroundColor: 'rgba(4,6,13,0.45)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    marginBottom: 12,
    gap: 8,
  },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textPrimary },
  issuedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: radii.input,
    backgroundColor: 'rgba(10, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(10, 255, 255, 0.25)',
  },
  issuedLabel: { fontFamily: fonts.tech, fontSize: 10, color: colors.blueAqua },
  issuedVal: { fontFamily: fonts.tech, fontSize: 13, color: colors.textPrimary, marginTop: 2 },
  pwRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  inlineForm: { gap: 8, paddingBottom: 12 },
  fieldLabel: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary, marginTop: 8, marginBottom: 4 },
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
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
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
  chipTextActive: { color: colors.textPrimary },
  primaryBtn: {
    paddingVertical: 11,
    borderRadius: radii.pill,
    backgroundColor: colors.blueAzure,
    alignItems: 'center',
  },
  primaryBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textPrimary },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0,127,255,0.18)',
  },
  smallBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 11, color: colors.blueAqua },
  credRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.glassBorder,
  },
  credLabel: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textPrimary },
  credMeta: { fontFamily: fonts.sans, fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  secretText: { fontFamily: fonts.tech, fontSize: 12, color: colors.blueAqua, marginTop: 6 },
  credActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  revealBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0, 127, 255, 0.16)',
  },
  revealText: { fontFamily: fonts.sansSemiBold, fontSize: 11, color: colors.blueAqua },
});
