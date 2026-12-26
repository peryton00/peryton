import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirmAction } from '@/components/ConfirmDialog';
import {
  CalendarBlank,
  CalendarCheck,
  CaretLeft,
  CaretRight,
  CheckCircle,
  Clock,
  CurrencyDollar,
  Plus,
  RocketLaunch,
  Trash,
  UsersThree,
  WarningCircle,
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
  type ClientItem,
  type DashboardSummary,
  type InvoiceItem,
  type ProjectItem,
  subscribeRealtime,
} from '@/lib/api';
import { SkeletonBox } from '@/components/Skeleton';
import { formatDate } from '@/lib/format';
import { colors, fonts, radii } from '@/theme/tokens';

interface ActionItem {
  id: string;
  kind: 'FOLLOW_UP' | 'TASK' | 'MILESTONE' | 'PAYMENT' | 'PROJECT';
  title: string;
  due_date: string;
  client_id: string;
  client_name: string;
  project_id: string | null;
}

interface CalendarEvent {
  id: string;
  kind: 'PAYMENT' | 'MEETING' | 'PROJECT' | 'MILESTONE';
  title: string;
  subtitle: string;
  date: string; // YYYY-MM-DD
  followupId?: string;
  onPress?: () => void;
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export default function DashboardScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<'overview' | 'calendar'>('overview');
  const [data, setData] = useState<DashboardSummary | null>(() => getCached<DashboardSummary>('/api/v1/dashboard/summary') ?? null);
  const [clients, setClients] = useState<ClientItem[]>(() => getCached<ClientItem[]>('/api/v1/clients') ?? []);
  const [projects, setProjects] = useState<ProjectItem[]>(() => getCached<ProjectItem[]>('/api/v1/projects') ?? []);
  const [invoices, setInvoices] = useState<InvoiceItem[]>(() => getCached<InvoiceItem[]>('/api/v1/invoices') ?? []);
  const [actions, setActions] = useState<ActionItem[]>(() => getCached<ActionItem[]>('/api/v1/dashboard/actions') ?? []);
  const [loading, setLoading] = useState(() => !getCached('/api/v1/dashboard/summary'));
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Calendar state
  const todayStr = useMemo(() => toYmd(new Date()), []);
  const [cursorMonth, setCursorMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  useBackStep(mode === 'calendar', () => {
    if (selectedDay) {
      animateLayout();
      setSelectedDay(null);
    } else {
      animateLayout();
      setMode('overview');
    }
  });

  // Schedule Client Meeting / Follow-up modal
  const [meetingOpen, setMeetingOpen] = useState(false);
  const [mClientId, setMClientId] = useState('');
  const [mTitle, setMTitle] = useState('');
  const [mDate, setMDate] = useState(todayStr);
  const [mNotes, setMNotes] = useState('');
  const [savingMeeting, setSavingMeeting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [summary, clientList, projList, invList, actionList] = await Promise.all([
        apiFetch<DashboardSummary>('/api/v1/dashboard/summary'),
        apiFetch<ClientItem[]>('/api/v1/clients'),
        apiFetch<ProjectItem[]>('/api/v1/projects'),
        apiFetch<InvoiceItem[]>('/api/v1/invoices'),
        apiFetch<ActionItem[]>('/api/v1/dashboard/actions').catch(() => [] as ActionItem[]),
      ]);
      setData(summary);
      setClients(clientList);
      setProjects(projList);
      setInvoices(invList);
      setActions(actionList);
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
    return subscribeRealtime(['/dashboard', '/projects', '/invoices', '/clients', '/followups'], load);
  }, [load]);

  const currency = data?.default_currency ?? 'USD';

  const upcomingDeadlines = useMemo(
    () =>
      projects
        .filter(
          (p) =>
            p.deadline &&
            p.stage !== 'DELIVERED' &&
            p.stage !== 'MAINTENANCE'
        )
        .sort((a, b) => (a.deadline ?? '').localeCompare(b.deadline ?? ''))
        .slice(0, 5),
    [projects]
  );

  const projectById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  // Build unified calendar events from payments, project deadlines, milestones, and client meetings
  const calendarEvents = useMemo<CalendarEvent[]>(() => {
    const out: CalendarEvent[] = [];
    invoices.forEach((inv) => {
      if (!inv.due_at || inv.status === 'PAID' || inv.status === 'VOID') return;
      const balance = Math.max(0, inv.total_cents - inv.paid_cents);
      out.push({
        id: `inv-${inv.id}`,
        kind: 'PAYMENT',
        title: `Collect ${formatMoney(balance, inv.currency)} (${inv.invoice_number})`,
        subtitle: inv.client_name ? `${inv.client_name} · ${inv.status}` : inv.status,
        date: inv.due_at.slice(0, 10),
        onPress: () => router.navigate(`/(tabs)/invoices?invoice=${inv.id}` as never),
      });
    });
    projects.forEach((p) => {
      if (!p.deadline || p.stage === 'DELIVERED') return;
      out.push({
        id: `proj-${p.id}`,
        kind: 'PROJECT',
        title: `${p.code}: ${p.title}`,
        subtitle: `${p.client_name ? `${p.client_name} · ` : ''}${p.stage}`,
        date: p.deadline.slice(0, 10),
        onPress: () => router.push({ pathname: '/projects/[id]', params: { id: p.id } } as never),
      });
    });
    (data?.upcoming_milestones ?? []).forEach((m) => {
      if (!m.due_date) return;
      const proj = projectById.get(m.project_id);
      out.push({
        id: `ms-${m.id}`,
        kind: 'MILESTONE',
        title: m.title,
        subtitle: proj ? `Milestone · ${proj.code} (${proj.title})` : `Milestone · ${m.project_id.slice(0, 8)}`,
        date: m.due_date.slice(0, 10),
        onPress: () => router.push({ pathname: '/projects/[id]', params: { id: m.project_id } } as never),
      });
    });
    actions
      .filter((a) => a.kind === 'FOLLOW_UP')
      .forEach((a) => {
        out.push({
          id: `fu-${a.id}`,
          kind: 'MEETING',
          title: a.title,
          subtitle: `Client Meeting · ${a.client_name}`,
          date: a.due_date.slice(0, 10),
          followupId: a.id,
          onPress: () => router.push({ pathname: '/clients/[id]', params: { id: a.client_id } } as never),
        });
      });
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }, [invoices, projects, projectById, data?.upcoming_milestones, actions, router]);

  const { eventsByDate, eventsByMonth } = useMemo(() => {
    const byDate: Record<string, CalendarEvent[]> = {};
    const byMonth: Record<string, CalendarEvent[]> = {};
    calendarEvents.forEach((ev) => {
      (byDate[ev.date] ??= []).push(ev);
      (byMonth[ev.date.slice(0, 7)] ??= []).push(ev);
    });
    return { eventsByDate: byDate, eventsByMonth: byMonth };
  }, [calendarEvents]);

  const monthCells = useMemo(() => {
    const { year, month } = cursorMonth;
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; ymd: string | null }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, ymd: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, ymd: `${year}-${pad2(month + 1)}-${pad2(d)}` });
    }
    while (cells.length % 7 !== 0) cells.push({ day: null, ymd: null });
    return cells;
  }, [cursorMonth]);

  const visibleEvents = useMemo(() => {
    if (selectedDay) return eventsByDate[selectedDay] ?? [];
    const prefix = `${cursorMonth.year}-${pad2(cursorMonth.month + 1)}`;
    return eventsByMonth[prefix] ?? [];
  }, [selectedDay, eventsByDate, eventsByMonth, cursorMonth]);

  const openMeetingModal = () => {
    setMClientId(clients[0]?.id ?? '');
    setMTitle('');
    setMDate(selectedDay ?? todayStr);
    setMNotes('');
    setMeetingOpen(true);
  };

  const saveMeeting = async () => {
    if (!mClientId || !mTitle.trim() || !mDate.trim()) {
      notify('Client, title, and date are required.', 'error');
      return;
    }
    setSavingMeeting(true);
    try {
      await apiFetch(`/api/v1/clients/${mClientId}/followups`, {
        method: 'POST',
        body: JSON.stringify({
          title: mTitle.trim(),
          due_date: mDate.trim(),
          notes: mNotes.trim() || null,
        }),
      });
      setMeetingOpen(false);
      notify('Meeting / follow-up scheduled.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to schedule meeting.', 'error');
    } finally {
      setSavingMeeting(false);
    }
  };

  const completeMeeting = async (followupId: string, title: string) => {
    try {
      await apiFetch(`/api/v1/followups/${followupId}`, {
        method: 'PATCH',
        body: JSON.stringify({ title, due_date: todayStr, completed: true }),
      });
      notify('Marked completed.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  };

  const deleteMeeting = (followupId: string) => {
    confirmAction({
      title: 'Delete Meeting',
      message: 'Slide to permanently remove this meeting from the calendar.',
      confirmLabel: 'Slide to Delete',
      kind: 'delete',
      onConfirm: async () => {
        const snapshot = actions;
        setActions((prev) => prev.filter((a) => a.id !== followupId));
        try {
          await apiFetch(`/api/v1/followups/${followupId}`, { method: 'DELETE' });
          notify('Meeting removed.', 'delete');
          void load();
        } catch (err) {
          setActions(snapshot);
          notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
        }
      },
    });
  };

  const shiftMonth = (delta: number) => {
    animateLayout();
    setSelectedDay(null);
    setCursorMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const activeClientsCount = clients.filter((c) => c.status === 'ACTIVE').length;

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
              tintColor={colors.blueElectric}
            />
          }
        >
          <ScreenHeader
            title="PERYTON"
            subtitle="BUILD • EXPERIMENT • LEARN • REPEAT"
            offline={offline}
            right={
              <Pressable
                onPress={() => setMode((m) => (m === 'overview' ? 'calendar' : 'overview'))}
                style={styles.calToggleBtn}
              >
                <CalendarBlank size={15} color={colors.blueAqua} weight="duotone" />
                <Text style={styles.calToggleText}>
                  {mode === 'overview' ? 'Calendar' : 'Overview'}
                </Text>
              </Pressable>
            }
          />

          {/* Segmented Mode Pill */}
          <View style={styles.segmentWrap}>
            <Pressable
              onPress={() => setMode('overview')}
              style={[styles.segmentBtn, mode === 'overview' && styles.segmentActive]}
            >
              <Text
                style={[styles.segmentText, mode === 'overview' && styles.segmentTextActive]}
              >
                Overview
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setMode('calendar')}
              style={[styles.segmentBtn, mode === 'calendar' && styles.segmentActive]}
            >
              <Text
                style={[styles.segmentText, mode === 'calendar' && styles.segmentTextActive]}
              >
                Calendar{loading && !data ? '' : ` (${calendarEvents.length})`}
              </Text>
            </Pressable>
          </View>

          <FadeSwitch animKey={mode} style={{ gap: 14 }}>
          {mode === 'overview' ? (
            <>
              {/* Hero Revenue Card */}
              <GlassCard variant="frosted">
                <View style={styles.heroRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.heroLabel}>MONTHLY REVENUE</Text>
                    {loading && !data ? (
                      <SkeletonBox width={124} height={26} radius={8} style={{ marginTop: 6 }} />
                    ) : (
                      <Text style={styles.heroValue}>
                        {formatMoney(data?.monthly_revenue_cents ?? 0, currency)}
                      </Text>
                    )}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.heroLabel}>YTD REVENUE</Text>
                    {loading && !data ? (
                      <SkeletonBox width={92} height={20} radius={7} style={{ marginTop: 6 }} />
                    ) : (
                      <Text style={styles.heroSubValue}>
                        {formatMoney(data?.ytd_revenue_cents ?? 0, currency)}
                      </Text>
                    )}
                  </View>
                </View>
              </GlassCard>

              {/* 4 Key Operational KPIs */}
              <View style={styles.kpiGrid}>
                <Pressable
                  style={styles.kpiCard}
                  onPress={() => router.navigate('/(tabs)/clients' as never)}
                >
                  <GlassCard>
                    <UsersThree size={20} color={colors.blueAqua} weight="duotone" />
                    <Text style={styles.kpiLabel}>Total Clients</Text>
                    {loading && !data ? (
                      <>
                        <SkeletonBox width={42} height={24} radius={8} style={{ marginTop: 6 }} />
                        <SkeletonBox width={62} height={11} radius={5} style={{ marginTop: 6 }} />
                      </>
                    ) : (
                      <>
                        <Text style={styles.kpiValue}>{clients.length}</Text>
                        <Text style={styles.kpiSub}>{activeClientsCount} active</Text>
                      </>
                    )}
                  </GlassCard>
                </Pressable>

                <Pressable
                  style={styles.kpiCard}
                  onPress={() => router.navigate('/(tabs)/projects' as never)}
                >
                  <GlassCard>
                    <RocketLaunch size={20} color={colors.blueAzure} weight="duotone" />
                    <Text style={styles.kpiLabel}>Active Builds</Text>
                    {loading && !data ? (
                      <>
                        <SkeletonBox width={42} height={24} radius={8} style={{ marginTop: 6 }} />
                        <SkeletonBox width={58} height={11} radius={5} style={{ marginTop: 6 }} />
                      </>
                    ) : (
                      <>
                        <Text style={styles.kpiValue}>{data?.active_projects_count ?? 0}</Text>
                        <Text style={styles.kpiSub}>{projects.length} total</Text>
                      </>
                    )}
                  </GlassCard>
                </Pressable>
              </View>

              <View style={styles.kpiGrid}>
                <Pressable
                  style={styles.kpiCard}
                  onPress={() => router.navigate('/(tabs)/invoices' as never)}
                >
                  <GlassCard variant="frosted">
                    <CurrencyDollar size={20} color={colors.blueElectric} weight="duotone" />
                    <Text style={styles.kpiLabel}>Pending Invoices</Text>
                    {loading && !data ? (
                      <SkeletonBox width={42} height={24} radius={8} style={{ marginTop: 6 }} />
                    ) : (
                      <Text style={styles.kpiValue}>{data?.pending_invoices_count ?? 0}</Text>
                    )}
                    <Text style={styles.kpiSub}>Awaiting payment</Text>
                  </GlassCard>
                </Pressable>

                <Pressable
                  style={styles.kpiCard}
                  onPress={() => router.navigate('/(tabs)/invoices' as never)}
                >
                  <GlassCard variant="frosted">
                    <WarningCircle size={20} color={colors.alertText} weight="duotone" />
                    <Text style={styles.kpiLabel}>Overdue Invoices</Text>
                    {loading && !data ? (
                      <SkeletonBox width={42} height={24} radius={8} style={{ marginTop: 6 }} />
                    ) : (
                      <Text
                        style={[
                          styles.kpiValue,
                          (data?.overdue_invoices_count ?? 0) > 0 && styles.alertVal,
                        ]}
                      >
                        {data?.overdue_invoices_count ?? 0}
                      </Text>
                    )}
                    <Text style={styles.kpiSub}>Needs follow-up</Text>
                  </GlassCard>
                </Pressable>
              </View>

              {/* Project Deadlines */}
              <GlassCard variant="frosted">
                <View style={styles.sectionHead}>
                  <CalendarBlank size={18} color={colors.blueAqua} weight="duotone" />
                  <Text style={styles.sectionTitle}>Project Deadlines</Text>
                </View>
                {loading && !data ? (
                  <View style={{ gap: 10 }}>
                    <SkeletonBox width="78%" height={15} radius={6} />
                    <SkeletonBox width="56%" height={13} radius={6} />
                  </View>
                ) : upcomingDeadlines.length === 0 ? (
                  <Text style={styles.emptyText}>No upcoming project deadlines.</Text>
                ) : (
                  upcomingDeadlines.map((p) => (
                    <Pressable
                      key={p.id}
                      onPress={() =>
                        router.push({ pathname: '/projects/[id]', params: { id: p.id } } as never)
                      }
                      style={styles.milestoneRow}
                    >
                      <View style={styles.milestoneLeft}>
                        <Text style={styles.code}>
                          {p.code} · {p.stage}
                        </Text>
                        <Text style={styles.milestoneTitle}>{p.title}</Text>
                      </View>
                      <Text style={styles.dueText}>{formatDate(p.deadline)}</Text>
                    </Pressable>
                  ))
                )}
              </GlassCard>

              {/* Upcoming Milestones */}
              <GlassCard>
                <View style={styles.sectionHead}>
                  <CalendarCheck size={18} color={colors.blueArgentina} weight="duotone" />
                  <Text style={styles.sectionTitle}>Upcoming Milestones</Text>
                </View>
                {loading && !data ? (
                  <View style={{ gap: 10 }}>
                    <SkeletonBox width="74%" height={15} radius={6} />
                    <SkeletonBox width="52%" height={13} radius={6} />
                  </View>
                ) : (data?.upcoming_milestones ?? []).length === 0 ? (
                  <Text style={styles.emptyText}>No upcoming milestone deadlines.</Text>
                ) : (
                  data?.upcoming_milestones.map((m) => {
                    const proj = projectById.get(m.project_id);
                    return (
                      <Pressable
                        key={m.id}
                        onPress={() =>
                          router.push({
                            pathname: '/projects/[id]',
                            params: { id: m.project_id },
                          } as never)
                        }
                        style={styles.milestoneRow}
                      >
                        <View style={styles.milestoneLeft}>
                          <Text style={styles.code}>
                            {proj ? `${proj.code} · ${proj.title}` : m.project_id.slice(0, 8)}
                          </Text>
                          <Text style={styles.milestoneTitle}>{m.title}</Text>
                        </View>
                        <Text style={styles.dueText}>
                          {m.due_date ? formatDate(m.due_date) : 'No due date'}
                        </Text>
                      </Pressable>
                    );
                  })
                )}
              </GlassCard>

              {/* Today & Next 7 Days Actions */}
              <GlassCard>
                <View style={styles.sectionHead}>
                  <Clock size={18} color={colors.blueElectric} weight="duotone" />
                  <Text style={styles.sectionTitle}>Today & Next 7 Days</Text>
                </View>
                {loading && !data ? (
                  <View style={{ gap: 10 }}>
                    <SkeletonBox width="80%" height={15} radius={6} />
                    <SkeletonBox width="58%" height={13} radius={6} />
                  </View>
                ) : actions.length === 0 ? (
                  <Text style={styles.emptyText}>No dated actions due in the next 7 days.</Text>
                ) : (
                  actions.slice(0, 8).map((item) => (
                    <Pressable
                      key={`${item.kind}-${item.id}`}
                      onPress={() => {
                        if (item.kind === 'PAYMENT') {
                          router.navigate(`/(tabs)/invoices?invoice=${item.id}` as never);
                        } else if (item.project_id) {
                          router.push({
                            pathname: '/projects/[id]',
                            params: {
                              id: item.project_id,
                              tab: item.kind === 'TASK' ? 'tasks' : 'milestones',
                            },
                          } as never);
                        } else {
                          router.push({
                            pathname: '/clients/[id]',
                            params: { id: item.client_id },
                          } as never);
                        }
                      }}
                      style={styles.milestoneRow}
                    >
                      <View style={styles.milestoneLeft}>
                        <Text style={styles.code}>
                          {item.kind.replaceAll('_', ' ')} · {item.client_name}
                        </Text>
                        <Text style={styles.milestoneTitle}>{item.title}</Text>
                      </View>
                      <Text style={styles.dueText}>{formatDate(item.due_date)}</Text>
                    </Pressable>
                  ))
                )}
              </GlassCard>

              {/* Builds by Category */}
              <GlassCard>
                <Text style={[styles.sectionTitle, { marginBottom: 8 }]}>
                  Builds by Category
                </Text>
                <View style={styles.tagWrap}>
                  {(data?.category_breakdown ?? []).length === 0 ? (
                    <Text style={styles.emptyText}>No active builds recorded yet.</Text>
                  ) : (
                    data?.category_breakdown.map((item) => (
                      <Pressable
                        key={item.category}
                        onPress={() =>
                          router.navigate(`/(tabs)/projects?category=${item.category}` as never)
                        }
                        style={styles.catRow}
                      >
                        <StatusPill label={item.category} tone="active" />
                        <Text style={styles.catCount}>{item.count}</Text>
                      </Pressable>
                    ))
                  )}
                </View>
              </GlassCard>
            </>
          ) : (
            <>
              {/* Calendar Card */}
              <GlassCard variant="frosted">
                <View style={styles.calHeader}>
                  <Pressable onPress={() => shiftMonth(-1)} style={styles.navBtn}>
                    <CaretLeft size={16} color={colors.textPrimary} />
                  </Pressable>
                  <Text style={styles.calMonthTitle}>
                    {MONTH_NAMES[cursorMonth.month]} {cursorMonth.year}
                  </Text>
                  <Pressable onPress={() => shiftMonth(1)} style={styles.navBtn}>
                    <CaretRight size={16} color={colors.textPrimary} />
                  </Pressable>
                </View>

                <View style={styles.weekRow}>
                  {WEEKDAYS.map((w, i) => (
                    <Text key={i} style={styles.weekLabel}>
                      {w}
                    </Text>
                  ))}
                </View>

                <View style={styles.daysGrid}>
                  {monthCells.map((cell, idx) => {
                    if (!cell.day || !cell.ymd) {
                      return <View key={idx} style={styles.dayCell} />;
                    }
                    const dayEvs = eventsByDate[cell.ymd] ?? [];
                    const isToday = cell.ymd === todayStr;
                    const isSelected = cell.ymd === selectedDay;
                    const hasPay = dayEvs.some((e) => e.kind === 'PAYMENT');
                    const hasMeeting = dayEvs.some((e) => e.kind === 'MEETING');
                    const hasProj = dayEvs.some(
                      (e) => e.kind === 'PROJECT' || e.kind === 'MILESTONE'
                    );
                    return (
                      <Pressable
                        key={cell.ymd}
                        onPress={() => {
                          animateLayout();
                          setSelectedDay((prev) => (prev === cell.ymd ? null : cell.ymd));
                        }}
                        style={[
                          styles.dayCell,
                          isToday && styles.dayToday,
                          isSelected && styles.daySelected,
                        ]}
                      >
                        <View style={styles.dayNumSlot}>
                          <Text
                            style={[
                              styles.dayNum,
                              (isToday || isSelected) && styles.dayNumActive,
                            ]}
                          >
                            {cell.day}
                          </Text>
                        </View>
                        <View style={styles.dotRow}>
                          {hasPay && <View style={[styles.dot, { backgroundColor: colors.blueAqua }]} />}
                          {hasMeeting && (
                            <View style={[styles.dot, { backgroundColor: colors.blueElectric }]} />
                          )}
                          {hasProj && (
                            <View style={[styles.dot, { backgroundColor: colors.blueAzure }]} />
                          )}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.legendRow}>
                  <View style={styles.legendItem}>
                    <View style={[styles.dot, { backgroundColor: colors.blueAqua }]} />
                    <Text style={styles.legendText}>Payment</Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.dot, { backgroundColor: colors.blueElectric }]} />
                    <Text style={styles.legendText}>Meeting</Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.dot, { backgroundColor: colors.blueAzure }]} />
                    <Text style={styles.legendText}>Deadline</Text>
                  </View>
                </View>
              </GlassCard>

              {/* Schedule & Agenda List */}
              <GlassCard>
                <View style={styles.agendaHead}>
                  <Text style={styles.sectionTitle}>
                    {selectedDay
                      ? `Schedule · ${formatDate(selectedDay)}`
                      : `Month Schedule (${visibleEvents.length})`}
                  </Text>
                  <Pressable onPress={openMeetingModal} style={styles.addBtn}>
                    <Plus size={14} color={colors.textPrimary} weight="bold" />
                    <Text style={styles.addBtnText}>Meeting</Text>
                  </Pressable>
                </View>

                {visibleEvents.length === 0 ? (
                  <Text style={styles.emptyText}>
                    No payments, meetings, or deadlines on this date.
                  </Text>
                ) : (
                  visibleEvents.map((ev) => (
                    <Pressable key={ev.id} onPress={ev.onPress} style={styles.eventRow}>
                      <View
                        style={[
                          styles.eventStripe,
                          {
                            backgroundColor:
                              ev.kind === 'PAYMENT'
                                ? colors.blueAqua
                                : ev.kind === 'MEETING'
                                  ? colors.blueElectric
                                  : colors.blueAzure,
                          },
                        ]}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.code}>
                          {ev.kind} · {formatDate(ev.date)}
                        </Text>
                        <Text style={styles.milestoneTitle}>{ev.title}</Text>
                        <Text style={styles.eventSub}>{ev.subtitle}</Text>
                      </View>
                      {ev.followupId && (
                        <View style={styles.evActions}>
                          <Pressable
                            onPress={() => completeMeeting(ev.followupId!, ev.title)}
                            style={styles.iconBtn}
                          >
                            <CheckCircle size={16} color={colors.healthyText} />
                          </Pressable>
                          <Pressable
                            onPress={() => deleteMeeting(ev.followupId!)}
                            style={styles.iconBtn}
                          >
                            <Trash size={15} color={colors.alertText} />
                          </Pressable>
                        </View>
                      )}
                    </Pressable>
                  ))
                )}
              </GlassCard>
            </>
          )}
          </FadeSwitch>
        </ScrollView>

        {/* Schedule Client Meeting Modal */}
        <Modal
          visible={meetingOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setMeetingOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <GlassCard variant="frosted" style={styles.modalCard}>
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>Schedule Client Meeting</Text>
                <Pressable onPress={() => setMeetingOpen(false)} style={styles.iconBtn}>
                  <X size={18} color={colors.textPrimary} />
                </Pressable>
              </View>
              <Text style={styles.fieldLabel}>Client *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.chipRow}>
                  {clients.map((c) => (
                    <Pressable
                      key={c.id}
                      onPress={() => setMClientId(c.id)}
                      style={[styles.chip, mClientId === c.id && styles.chipActive]}
                    >
                      <Text
                        style={[styles.chipText, mClientId === c.id && styles.chipTextActive]}
                      >
                        {c.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
              <Text style={styles.fieldLabel}>Meeting / Follow-up Title *</Text>
              <TextInput
                value={mTitle}
                onChangeText={setMTitle}
                placeholder="e.g. Sprint Review Call"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <Text style={styles.fieldLabel}>Date (YYYY-MM-DD) *</Text>
              <TextInput
                value={mDate}
                onChangeText={setMDate}
                placeholder="2026-12-28"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <Text style={styles.fieldLabel}>Notes (optional)</Text>
              <TextInput
                value={mNotes}
                onChangeText={setMNotes}
                placeholder="Zoom / Google Meet link or agenda"
                placeholderTextColor={colors.textMuted}
                multiline
                style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
              />
              <Pressable
                onPress={saveMeeting}
                disabled={savingMeeting}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>
                  {savingMeeting ? 'Scheduling...' : 'Save to Calendar'}
                </Text>
              </Pressable>
            </GlassCard>
          </View>
        </Modal>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgCanvas },
  safe: { flex: 1 },
  scroll: { padding: 18, gap: 14, paddingBottom: 120 },
  calToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0, 127, 255, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(82, 232, 255, 0.32)',
  },
  calToggleText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.blueAqua },
  segmentWrap: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(8, 14, 34, 0.68)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radii.pill,
    alignItems: 'center',
  },
  segmentActive: { backgroundColor: colors.blueAzure },
  segmentText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textSecondary },
  segmentTextActive: { color: colors.textPrimary },
  heroRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  heroLabel: { fontFamily: fonts.tech, fontSize: 10, color: colors.textSecondary, letterSpacing: 1 },
  heroValue: {
    fontFamily: fonts.sansBold,
    fontSize: 24,
    color: colors.textPrimary,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  heroSubValue: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 17,
    color: colors.blueAqua,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  kpiGrid: { flexDirection: 'row', gap: 12 },
  kpiCard: { flex: 1 },
  kpiLabel: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSecondary, marginTop: 8 },
  kpiValue: {
    fontFamily: fonts.sansBold,
    fontSize: 22,
    color: colors.textPrimary,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  kpiSub: { fontFamily: fonts.tech, fontSize: 10, color: colors.textMuted, marginTop: 2 },
  alertVal: { color: colors.alertText },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  sectionTitle: { fontFamily: fonts.sansSemiBold, fontSize: 15, color: colors.textPrimary },
  tagWrap: { gap: 10 },
  catRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  catCount: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.textPrimary },
  milestoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.glassBorderSubtle,
  },
  milestoneLeft: { flex: 1, paddingRight: 10 },
  code: { fontFamily: fonts.tech, fontSize: 10, color: colors.blueElectric },
  milestoneTitle: { fontFamily: fonts.sansMedium, fontSize: 14, color: colors.textPrimary, marginTop: 2 },
  dueText: { fontFamily: fonts.tech, fontSize: 11, color: colors.textSecondary },
  emptyText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted, paddingVertical: 6 },
  calHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  calMonthTitle: { fontFamily: fonts.sansSemiBold, fontSize: 16, color: colors.textPrimary },
  navBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekRow: { flexDirection: 'row', marginBottom: 6 },
  weekLabel: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.tech,
    fontSize: 10,
    color: colors.textMuted,
  },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: {
    width: '14.285%',
    height: 48,
    paddingVertical: 5,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  dayToday: {
    borderColor: 'rgba(82, 232, 255, 0.55)',
    backgroundColor: 'rgba(82, 232, 255, 0.08)',
  },
  daySelected: {
    backgroundColor: colors.blueAzure,
    borderColor: 'rgba(173, 255, 255, 0.6)',
  },
  dayNumSlot: {
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNum: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  dayNumActive: { color: '#FFFFFF' },
  dotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    height: 8,
  },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  legendRow: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendText: { fontFamily: fonts.tech, fontSize: 10, color: colors.textSecondary },
  agendaHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.blueAzure,
  },
  addBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 11, color: colors.textPrimary },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.glassBorderSubtle,
  },
  eventStripe: { width: 3, height: 34, borderRadius: 2 },
  eventSub: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  evActions: { flexDirection: 'row', gap: 6 },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(4,6,13,0.78)', justifyContent: 'center', padding: 16 },
  modalCard: { width: '100%' },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  modalTitle: { fontFamily: fonts.sansSemiBold, fontSize: 17, color: colors.textPrimary },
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
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: radii.pill,
    backgroundColor: colors.blueAzure,
    alignItems: 'center',
  },
  primaryBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.textPrimary },
});
