import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CurrencyDollar,
  Stack,
  WarningOctagon,
  CalendarCheck,
  ArrowRight,
  CaretRight,
  Sparkle,
} from '@phosphor-icons/react';
import { dashboardApi, getCached, subscribeRealtime, ApiRequestError } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import type { DashboardSummary } from '../lib/types';
import { DashboardCalendar } from '../components/DashboardCalendar';
import { GlassSkeleton } from '../components/GlassSkeleton';
import { StatusBadge } from '../components/StatusBadge';
import { TodayActions } from '../components/TodayActions';
import shared from '../styles/_shared.module.scss';
import styles from './DashboardPage.module.scss';

const CAT_PALETTE = ['#0AFFFF', '#007FFF', '#52E8FF', '#70B8FF', '#2438BD', '#99CCFF'];

export function DashboardPage() {
  const [mode, setMode] = useState<'overview' | 'calendar'>('overview');
  const [summary, setSummary] = useState<DashboardSummary | null>(
    () => getCached<DashboardSummary>('/dashboard/summary') ?? null
  );
  const [loading, setLoading] = useState(() => !getCached('/dashboard/summary'));
  const [, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = () => {
      dashboardApi
        .summary()
        .then((data) => {
          if (active) setSummary(data);
        })
        .catch((err) => {
          if (!active) return;
          setError(
            err instanceof ApiRequestError
              ? `${err.message} (Ref: ${err.requestId})`
              : 'Failed to load dashboard summary.',
          );
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    load();
    const unsub = subscribeRealtime(['/dashboard', '/invoices', '/projects', '/clients'], load);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const totalActiveBuilds = (summary?.active_builds_by_category ?? []).reduce(
    (acc, c) => acc + c.count,
    0,
  );
  const primaryRev = (summary?.revenue_by_currency ?? [])[0];

  return (
    <div>
      <header className={shared.pageHeader}>
        <div>
          <h1 className={shared.pageTitle}>Command Dashboard</h1>
          <p className={shared.pageSub}>Revenue, active builds, and upcoming milestone deadlines</p>
        </div>

        <div className={styles.headerRight}>
          <span className={styles.livePill} title="Real-time SSE sync active">
            <span className={styles.liveDot} />
            LIVE SYNC
          </span>

          <div className={styles.segmentWrap} role="tablist" aria-label="Dashboard view">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'overview'}
              className={`${styles.segmentBtn} ${mode === 'overview' ? styles.segmentActive : ''}`}
              onClick={() => setMode('overview')}
            >
              <Sparkle size={15} weight={mode === 'overview' ? 'fill' : 'regular'} />
              <span>Overview</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'calendar'}
              className={`${styles.segmentBtn} ${mode === 'calendar' ? styles.segmentActive : ''}`}
              onClick={() => setMode('calendar')}
            >
              <CalendarCheck size={15} weight={mode === 'calendar' ? 'fill' : 'regular'} />
              <span>Calendar</span>
            </button>
          </div>
        </div>
      </header>

      <div key={mode} className={styles.stageFade}>
        {mode === 'calendar' ? (
          <DashboardCalendar summary={summary} />
        ) : loading ? (
          <div className={styles.kpiGrid}>
            <GlassSkeleton variant="card" count={4} />
          </div>
        ) : summary ? (
          <>
            <section className={styles.bentoGrid}>
              {/* Hero Revenue Card */}
              <div className={styles.heroCard}>
                <div>
                  <div className={styles.kpiTop}>
                    <span className={styles.kpiLabel}>Monthly Revenue</span>
                    <CurrencyDollar size={22} weight="duotone" color="#0AFFFF" />
                  </div>
                  <div className={styles.heroAmount}>
                    {primaryRev
                      ? formatMoney(primaryRev.monthly_cents, primaryRev.currency)
                      : formatMoney(0, summary.default_currency)}
                  </div>
                  <div className={styles.kpiHint}>
                    {primaryRev
                      ? `YTD ${formatMoney(primaryRev.ytd_cents, primaryRev.currency)}`
                      : 'No recorded revenue yet'}
                  </div>
                </div>

                {(summary.revenue_by_currency ?? []).length > 1 && (
                  <div className={styles.currencyList}>
                    {summary.revenue_by_currency.map((row) => (
                      <div key={row.currency} className={styles.currencyRow}>
                        <span className="tech-id">{row.currency}</span>
                        <span className="tabular-nums">
                          {formatMoney(row.monthly_cents, row.currency)} / mo
                        </span>
                        <span className={`${styles.ytd} tabular-nums`}>
                          YTD {formatMoney(row.ytd_cents, row.currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Link to="/invoices" className={styles.panelLink}>
                    Open Invoices &amp; Receipts →
                  </Link>
                </div>
              </div>

              {/* Active Builds Bento */}
              <div className={`${styles.kpiCard} ${styles.kpiBuilds}`}>
                <div>
                  <div className={styles.kpiTop}>
                    <span className={styles.kpiLabel}>Active Builds</span>
                    <Stack size={22} weight="duotone" color="#007FFF" />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '1rem' }}>
                    <div className={styles.kpiValue}>{totalActiveBuilds}</div>
                    <Link to="/workflow" className={styles.panelLink}>
                      Open Pipeline →
                    </Link>
                  </div>

                  {totalActiveBuilds > 0 && (
                    <div className={styles.catBar} aria-hidden="true">
                      {(summary.active_builds_by_category ?? []).map((c, idx) => (
                        <div
                          key={c.category}
                          className={styles.catSegment}
                          style={{
                            width: `${Math.max(8, (c.count / totalActiveBuilds) * 100)}%`,
                            background: CAT_PALETTE[idx % CAT_PALETTE.length],
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className={styles.catChips}>
                  {(summary.active_builds_by_category ?? []).length === 0 ? (
                    <span className={styles.emptyText}>No active builds yet.</span>
                  ) : (
                    summary.active_builds_by_category.map((c, idx) => (
                      <Link
                        key={c.category}
                        to={`/workflow?category=${c.category}`}
                        className={styles.catChip}
                      >
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: 999,
                            background: CAT_PALETTE[idx % CAT_PALETTE.length],
                          }}
                        />
                        <span className="tech-id">{c.category}</span>
                        <strong>{c.count}</strong>
                      </Link>
                    ))
                  )}
                </div>
              </div>

              {/* Invoice Alerts */}
              <Link to="/invoices" className={`${styles.kpiCard} ${styles.kpiThird}`}>
                <div className={styles.kpiTop}>
                  <span className={styles.kpiLabel}>Invoice Alerts</span>
                  <WarningOctagon
                    size={22}
                    weight="duotone"
                    color={summary.overdue_invoices_count > 0 ? '#FF4D6D' : '#0AFFFF'}
                  />
                </div>
                <div className={styles.alertGrid}>
                  <div className={styles.alertBox}>
                    <span>Pending / Sent</span>
                    <strong>{summary.pending_invoices_count}</strong>
                  </div>
                  <div
                    className={`${styles.alertBox} ${
                      summary.overdue_invoices_count > 0 ? styles.alertBoxDanger : ''
                    }`}
                  >
                    <span>Overdue</span>
                    <strong
                      style={{
                        color: summary.overdue_invoices_count > 0 ? '#ff8ca1' : '#0AFFFF',
                      }}
                    >
                      {summary.overdue_invoices_count}
                    </strong>
                  </div>
                </div>
              </Link>

              {/* Deadlines & Milestones Summary */}
              <button
                type="button"
                onClick={() => setMode('calendar')}
                className={`${styles.kpiCard} ${styles.kpiThird}`}
                style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }}
              >
                <div className={styles.kpiTop}>
                  <span className={styles.kpiLabel}>Upcoming Deadlines</span>
                  <CalendarCheck size={22} weight="duotone" color="#70B8FF" />
                </div>
                <div className={styles.kpiValue}>{(summary.upcoming_deadlines ?? []).length}</div>
                <div className={styles.kpiHint}>
                  {(summary.upcoming_milestones ?? []).length} active milestones · Open Calendar →
                </div>
              </button>

              {/* Quick Pipeline Jump */}
              <Link to="/customers" className={`${styles.kpiCard} ${styles.kpiThird}`}>
                <div className={styles.kpiTop}>
                  <span className={styles.kpiLabel}>Client Workspaces</span>
                  <ArrowRight size={20} color="#52E8FF" />
                </div>
                <div className={styles.kpiValue} style={{ fontSize: '1.3rem' }}>
                  Manage Clients &amp; Vault
                </div>
                <div className={styles.kpiHint}>
                  Credentials, portal access, follow-ups &amp; billing →
                </div>
              </Link>
            </section>

            <section className={styles.splitGrid}>
              <div className={shared.glassCard}>
                <div className={styles.panelHead}>
                  <h2 className={styles.sectionTitle}>Project Deadlines</h2>
                  <Link to="/workflow" className={styles.panelLink}>
                    View All
                  </Link>
                </div>
                {(summary.upcoming_deadlines ?? []).length === 0 ? (
                  <p className={styles.emptyText}>No upcoming project deadlines.</p>
                ) : (
                  <div className={styles.list}>
                    {(summary.upcoming_deadlines ?? []).map((p) => (
                      <Link key={p.id} to={`/workflow?project=${p.id}`} className={styles.listRow}>
                        <div className={styles.rowTitle}>
                          <span className="tech-id">{p.code}</span>
                          <strong>{p.title}</strong>
                        </div>
                        <div className={styles.rowMeta}>
                          <StatusBadge value={p.stage} />
                          <span className="tabular-nums">{formatDate(p.deadline)}</span>
                          <CaretRight size={14} />
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <div className={shared.glassCard}>
                <div className={styles.panelHead}>
                  <h2 className={styles.sectionTitle}>Upcoming Milestones</h2>
                  <Link to="/workflow" className={styles.panelLink}>
                    Pipeline
                  </Link>
                </div>
                {(summary.upcoming_milestones ?? []).length === 0 ? (
                  <p className={styles.emptyText}>No upcoming milestones.</p>
                ) : (
                  <div className={styles.list}>
                    {(summary.upcoming_milestones ?? []).map((m) => (
                      <Link
                        key={m.id}
                        to={`/workflow?project=${m.project_id}&tab=milestones`}
                        className={styles.listRow}
                      >
                        <div className={styles.rowTitle}>
                          <strong>{m.title}</strong>
                        </div>
                        <div className={styles.rowMeta}>
                          <StatusBadge value={m.status} />
                          <span className="tabular-nums">{formatDate(m.due_date)}</span>
                          <CaretRight size={14} />
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <TodayActions />
          </>
        ) : null}
      </div>
    </div>
  );
}
