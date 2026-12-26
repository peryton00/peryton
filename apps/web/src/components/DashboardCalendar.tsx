import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CaretLeft, CaretRight, Plus, Trash } from '@phosphor-icons/react';
import { clientsApi, dashboardApi, invoicesApi, projectsApi, subscribeRealtime } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import type { ActionItem, Client, DashboardSummary, Invoice, Project } from '../lib/types';
import { notify } from './DynamicIsland';
import { GlassDialog } from './GlassDialog';
import { GlassSelect } from './GlassSelect';
import { SlideToDelete } from './SlideToDelete';
import shared from '../styles/_shared.module.scss';
import styles from './DashboardCalendar.module.scss';

type EventKind = 'PAYMENT' | 'PROJECT' | 'MILESTONE' | 'MEETING';

interface CalendarEvent {
  id: string;
  kind: EventKind;
  title: string;
  subtitle: string;
  date: string;
  to: string;
  followupId?: string;
}

const KIND_COLOR: Record<EventKind, string> = {
  PAYMENT: '#0AFFFF',
  PROJECT: '#007FFF',
  MILESTONE: '#70B8FF',
  MEETING: '#52E8FF',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad2 = (n: number) => String(n).padStart(2, '0');
const toYmd = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export function DashboardCalendar({ summary }: { summary: DashboardSummary | null }) {
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [actions, setActions] = useState<ActionItem[]>([]);
  const [loading, setLoading] = useState(true);

  const todayStr = useMemo(() => toYmd(new Date()), []);
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  // Schedule meeting dialog
  const [meetingOpen, setMeetingOpen] = useState(false);
  const [mClientId, setMClientId] = useState('');
  const [mTitle, setMTitle] = useState('');
  const [mDate, setMDate] = useState(todayStr);
  const [mNotes, setMNotes] = useState('');
  const [savingMeeting, setSavingMeeting] = useState(false);

  // Delete meeting dialog (Slide-to-Delete)
  const [deleteTarget, setDeleteTarget] = useState<CalendarEvent | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [c, p, i, a] = await Promise.all([
        clientsApi.list(),
        projectsApi.list(),
        invoicesApi.list(),
        dashboardApi.actions().catch(() => [] as ActionItem[]),
      ]);
      setClients(c);
      setProjects(p);
      setInvoices(i);
      setActions(a);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return subscribeRealtime(['/dashboard', '/clients', '/projects', '/invoices'], () => {
      void load();
    });
  }, [load]);

  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c.name])), [clients]);

  const events = useMemo<CalendarEvent[]>(() => {
    const out: CalendarEvent[] = [];
    for (const inv of invoices) {
      if (!inv.due_at || inv.status === 'PAID' || inv.status === 'VOID') continue;
      const balance = Math.max(0, inv.total_cents - (inv.paid_cents ?? 0));
      const cName = clientById.get(inv.client_id);
      out.push({
        id: `inv-${inv.id}`,
        kind: 'PAYMENT',
        title: `Collect ${formatMoney(balance, inv.currency)} (${inv.invoice_number})`,
        subtitle: cName ? `${cName} · ${inv.status}` : inv.status,
        date: inv.due_at.slice(0, 10),
        to: `/invoices?invoice=${inv.id}`,
      });
    }
    for (const p of projects) {
      if (!p.deadline || p.stage === 'DELIVERED') continue;
      const cName = clientById.get(p.client_id);
      out.push({
        id: `proj-${p.id}`,
        kind: 'PROJECT',
        title: `${p.code}: ${p.title}`,
        subtitle: `${cName ? `${cName} · ` : ''}${p.stage}`,
        date: p.deadline.slice(0, 10),
        to: `/workflow?project=${p.id}`,
      });
    }
    for (const m of summary?.upcoming_milestones ?? []) {
      if (!m.due_date) continue;
      const proj = projectById.get(m.project_id);
      out.push({
        id: `ms-${m.id}`,
        kind: 'MILESTONE',
        title: m.title,
        subtitle: proj ? `Milestone · ${proj.code} (${proj.title})` : 'Milestone',
        date: m.due_date.slice(0, 10),
        to: `/workflow?project=${m.project_id}&tab=milestones`,
      });
    }
    for (const a of actions) {
      if (a.kind !== 'FOLLOW_UP') continue;
      out.push({
        id: `fu-${a.id}`,
        kind: 'MEETING',
        title: a.title,
        subtitle: `Client Meeting · ${a.client_name}`,
        date: a.due_date.slice(0, 10),
        to: `/customers/${a.client_id}`,
        followupId: a.id,
      });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }, [invoices, projects, summary?.upcoming_milestones, projectById, clientById, actions]);

  const { byDate, byMonth } = useMemo(() => {
    const dMap: Record<string, CalendarEvent[]> = {};
    const mMap: Record<string, CalendarEvent[]> = {};
    for (const ev of events) {
      (dMap[ev.date] ??= []).push(ev);
      (mMap[ev.date.slice(0, 7)] ??= []).push(ev);
    }
    return { byDate: dMap, byMonth: mMap };
  }, [events]);

  const monthCells = useMemo(() => {
    const firstDay = new Date(cursor.year, cursor.month, 1).getDay();
    const days = new Date(cursor.year, cursor.month + 1, 0).getDate();
    const cells: Array<{ day: number | null; ymd: string | null }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, ymd: null });
    for (let d = 1; d <= days; d++) {
      cells.push({ day: d, ymd: `${cursor.year}-${pad2(cursor.month + 1)}-${pad2(d)}` });
    }
    while (cells.length % 7 !== 0) cells.push({ day: null, ymd: null });
    return cells;
  }, [cursor]);

  const monthPrefix = `${cursor.year}-${pad2(cursor.month + 1)}`;
  const visibleEvents = selectedDay ? byDate[selectedDay] ?? [] : byMonth[monthPrefix] ?? [];
  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const shiftMonth = (delta: number) => {
    setSelectedDay(null);
    setCursor((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const openMeeting = () => {
    setMClientId(clients[0]?.id ?? '');
    setMTitle('');
    setMDate(selectedDay ?? todayStr);
    setMNotes('');
    setMeetingOpen(true);
  };

  const saveMeeting = async (e: FormEvent) => {
    e.preventDefault();
    if (!mClientId || !mTitle.trim() || !mDate.trim()) return;
    setSavingMeeting(true);
    try {
      await clientsApi.createFollowup(mClientId, {
        title: mTitle.trim(),
        due_date: mDate.trim(),
        notes: mNotes.trim() || null,
      });
      setMeetingOpen(false);
      notify.success('Meeting scheduled', mTitle.trim());
      await load();
    } catch (err) {
      notify.error('Could not schedule meeting', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingMeeting(false);
    }
  };

  const confirmDeleteMeeting = async () => {
    if (!deleteTarget?.followupId) return;
    setDeleting(true);
    try {
      await clientsApi.deleteFollowup(deleteTarget.followupId);
      setActions((prev) => prev.filter((a) => a.id !== deleteTarget.followupId));
      notify.delete('Meeting removed');
      setDeleteTarget(null);
    } catch (err) {
      notify.error('Delete failed', err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className={styles.gridLayout}>
      <div className={shared.glassCard}>
        <div className={styles.calHeader}>
          <span className={styles.monthTitle}>{monthLabel.toUpperCase()}</span>
          <div className={styles.navBtns}>
            <button type="button" className={styles.iconBtn} onClick={() => shiftMonth(-1)} aria-label="Previous month">
              <CaretLeft size={16} />
            </button>
            <button type="button" className={styles.iconBtn} onClick={() => shiftMonth(1)} aria-label="Next month">
              <CaretRight size={16} />
            </button>
            <button
              type="button"
              className={shared.btnSecondary}
              onClick={() => {
                const now = new Date();
                setCursor({ year: now.getFullYear(), month: now.getMonth() });
                setSelectedDay(todayStr);
              }}
            >
              Today
            </button>
            <button type="button" className={shared.btnPrimary} onClick={openMeeting}>
              <Plus size={15} weight="bold" />
              <span>Meeting</span>
            </button>
          </div>
        </div>

        <div className={styles.weekdays}>
          {WEEKDAYS.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>

        <div className={styles.cells}>
          {monthCells.map((cell, idx) => {
            if (!cell.ymd) return <div key={idx} className={styles.cellEmpty} />;
            const dayEvs = byDate[cell.ymd] ?? [];
            const isSelected = selectedDay === cell.ymd;
            const isToday = cell.ymd === todayStr;
            return (
              <button
                key={cell.ymd}
                type="button"
                onClick={() => setSelectedDay(isSelected ? null : cell.ymd)}
                className={`${styles.cell} ${isToday ? styles.cellToday : ''} ${isSelected ? styles.cellSelected : ''}`}
              >
                <span className={styles.dayNum}>{cell.day}</span>
                <span className={styles.dotRow}>
                  {dayEvs.slice(0, 3).map((ev) => (
                    <span
                      key={ev.id}
                      className={styles.dot}
                      style={{ background: KIND_COLOR[ev.kind] }}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>

        <div className={styles.legend}>
          {(['PAYMENT', 'PROJECT', 'MILESTONE', 'MEETING'] as const).map((k) => (
            <span key={k} className={styles.legendItem}>
              <span className={styles.dot} style={{ background: KIND_COLOR[k] }} />
              <span>{k}</span>
            </span>
          ))}
        </div>
      </div>

      <div className={shared.glassCard}>
        <div className={styles.eventsHead}>
          <h2 style={{ fontSize: '0.98rem', margin: 0 }}>
            {selectedDay ? `Schedule · ${formatDate(selectedDay)}` : `${monthLabel} Events (${visibleEvents.length})`}
          </h2>
          {selectedDay && (
            <button type="button" className={shared.btnSecondary} onClick={() => setSelectedDay(null)}>
              All Month
            </button>
          )}
        </div>

        {loading ? (
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Loading calendar…</p>
        ) : visibleEvents.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>No events scheduled.</p>
        ) : (
          <div className={styles.eventList}>
            {visibleEvents.map((ev) => (
              <div key={ev.id} className={styles.eventCard}>
                <span className={styles.dot} style={{ background: KIND_COLOR[ev.kind], width: 8, height: 8 }} />
                <Link to={ev.to} className={styles.eventBody}>
                  <div className={styles.eventTitle}>{ev.title}</div>
                  <div className={styles.eventSub}>
                    {ev.subtitle} · {formatDate(ev.date)}
                  </div>
                </Link>
                <span className={styles.kindTag} style={{ color: KIND_COLOR[ev.kind] }}>
                  {ev.kind}
                </span>
                {ev.followupId && (
                  <button
                    type="button"
                    className={styles.delBtn}
                    aria-label="Delete meeting"
                    onClick={() => setDeleteTarget(ev)}
                  >
                    <Trash size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <GlassDialog
        open={meetingOpen}
        onClose={() => setMeetingOpen(false)}
        title="Schedule Client Meeting"
        subtitle="Adds a follow-up event to your command calendar"
      >
        <form onSubmit={saveMeeting} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <label className={shared.field}>
            <span className={shared.label}>Client</span>
            <GlassSelect
              value={mClientId}
              onChange={setMClientId}
              options={clients.map((c) => ({ value: c.id, label: c.name }))}
            />
          </label>
          <label className={shared.field}>
            <span className={shared.label}>Title</span>
            <input
              className={shared.input}
              value={mTitle}
              onChange={(e) => setMTitle(e.target.value)}
              placeholder="Sprint review / Design check-in"
              required
            />
          </label>
          <label className={shared.field}>
            <span className={shared.label}>Date</span>
            <input
              type="date"
              className={shared.input}
              value={mDate}
              onChange={(e) => setMDate(e.target.value)}
              required
            />
          </label>
          <label className={shared.field}>
            <span className={shared.label}>Notes (optional)</span>
            <textarea
              className={shared.textarea}
              value={mNotes}
              onChange={(e) => setMNotes(e.target.value)}
              placeholder="Agenda or call link…"
            />
          </label>
          <div className={shared.actions} style={{ justifyContent: 'flex-end' }}>
            <button type="button" className={shared.btnSecondary} onClick={() => setMeetingOpen(false)}>
              Cancel
            </button>
            <button type="submit" className={shared.btnPrimary} disabled={savingMeeting}>
              {savingMeeting ? 'Scheduling…' : 'Schedule Meeting'}
            </button>
          </div>
        </form>
      </GlassDialog>

      <GlassDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete Meeting"
        subtitle={deleteTarget?.title}
      >
        <p style={{ marginBottom: '1rem', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Slide to permanently remove this meeting from the calendar.
        </p>
        <SlideToDelete busy={deleting} onConfirm={confirmDeleteMeeting} />
      </GlassDialog>
    </div>
  );
}
