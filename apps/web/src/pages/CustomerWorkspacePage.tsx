import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Briefcase,
  ChartLineUp,
  CheckCircle,
  ClockCounterClockwise,
  Copy,
  CurrencyDollar,
  Eye,
  EyeSlash,
  FilePdf,
  FileText,
  Key,
  PencilSimple,
  Plus,
  Receipt,
  RocketLaunch,
  Trash,
  UserCircle,
} from '@phosphor-icons/react';
import { clientsApi, downloadPdf, getCached, invoicesApi, projectsApi, subscribeRealtime } from '../lib/api';
import type { ClientCredential, ClientStatus, CustomerWorkspace, Followup, Project } from '../lib/types';
import { CURRENCIES, formatDate, formatMoney, PROJECT_STAGES } from '../lib/format';
import { notify } from '../components/DynamicIsland';
import { GlassActionMenu } from '../components/GlassActionMenu';
import { GlassDialog } from '../components/GlassDialog';
import { GlassDrawer } from '../components/GlassDrawer';
import { GlassSkeleton } from '../components/GlassSkeleton';
import { ProjectControls, Field, NotesField, SelectField } from '../components/ProjectControls';
import { SlideToDelete } from '../components/SlideToDelete';
import { StatusBadge } from '../components/StatusBadge';
import shared from '../styles/_shared.module.scss';
import styles from '../components/Workspace.module.scss';

type Tab = 'overview' | 'projects' | 'documents' | 'money' | 'contact' | 'vault' | 'activity';

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase() || 'CL';
}

export function CustomerWorkspacePage() {
  const { id = '' } = useParams();
  const [data, setData] = useState<CustomerWorkspace | null>(() =>
    id ? getCached<CustomerWorkspace>(`/clients/${id}/workspace`) ?? null : null
  );
  const [tab, setTab] = useState<Tab>('overview');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [selected, setSelected] = useState<Project | null>(null);
  const [projectTab, setProjectTab] = useState<'milestones' | 'tasks' | 'documents'>('milestones');
  const [followup, setFollowup] = useState<Followup | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [credentials, setCredentials] = useState<ClientCredential[]>([]);
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [showCredSecret, setShowCredSecret] = useState(false);
  const [showPortalPw, setShowPortalPw] = useState(false);
  const [issuedPortal, setIssuedPortal] = useState<{ email: string; password: string } | null>(null);
  const [deleteFollowupTarget, setDeleteFollowupTarget] = useState<Followup | null>(null);
  const [deleteCredTarget, setDeleteCredTarget] = useState<ClientCredential | null>(null);
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    if (!id) return;
    setData(await clientsApi.workspace(id));
  }, [id]);

  useEffect(() => {
    let active = true;
    const cached = id ? getCached<CustomerWorkspace>(`/clients/${id}/workspace`) ?? null : null;
    setData(cached);
    clientsApi
      .workspace(id)
      .then((value) => {
        if (active) setData(value);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    const unsub = subscribeRealtime(['/clients', '/projects', '/invoices'], () => {
      if (active) void refresh();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [id, refresh]);

  useEffect(() => {
    setSecrets({});
    if (tab === 'vault') {
      clientsApi.listCredentials(id).then(setCredentials).catch((err) => setError(err.message));
    }
  }, [tab, id]);

  const run = async (fn: () => Promise<unknown>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save changes');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const openProject = (projectId: string, section: typeof projectTab = 'milestones') => {
    setProjectTab(section);
    setSelected(data?.projects.find((p) => p.id === projectId) ?? null);
  };

  const saveFollowup = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const payload = {
      title: String(f.get('title')).trim(),
      due_date: String(f.get('due_date')),
      notes: String(f.get('notes') ?? '').trim() || null,
    };
    void run(async () => {
      if (followup) {
        await clientsApi.updateFollowup(followup.id, {
          ...payload,
          completed: !!followup.completed_at,
        });
      } else {
        await clientsApi.createFollowup(id, payload);
      }
      setFollowup(null);
      setFormKey((n) => n + 1);
    });
  };

  const { projectById, invoiceById, openTasksByProject, depsByProject } = useMemo(() => {
    const pMap = new Map<string, Project>();
    const iMap = new Map<string, CustomerWorkspace['invoices'][number]>();
    const tCounts = new Map<string, number>();
    const dCounts = new Map<string, number>();
    if (data) {
      for (const p of data.projects) pMap.set(p.id, p);
      for (const inv of data.invoices) iMap.set(inv.id, inv);
      for (const t of data.tasks) {
        if (t.status !== 'DONE') tCounts.set(t.project_id, (tCounts.get(t.project_id) ?? 0) + 1);
      }
      for (const d of data.deployments) {
        dCounts.set(d.project_id, (dCounts.get(d.project_id) ?? 0) + 1);
      }
    }
    return {
      projectById: pMap,
      invoiceById: iMap,
      openTasksByProject: tCounts,
      depsByProject: dCounts,
    };
  }, [data]);

  if (!data) {
    if (error) {
      return (
        <div className={styles.panel} role="alert" style={{ color: '#ff8ca1' }}>
          {error}
        </div>
      );
    }
    return (
      <div className={styles.wsShell} role="status" aria-label="Loading customer workspace">
        <aside className={styles.wsRail}>
          <GlassSkeleton variant="card" count={1} />
          <GlassSkeleton variant="row" count={5} />
        </aside>
        <div className={styles.wsMain}>
          <div className={styles.wsKpiGrid}>
            <GlassSkeleton variant="card" count={3} />
          </div>
          <GlassSkeleton variant="row" count={4} />
        </div>
      </div>
    );
  }

  const c = data.client;
  const currencies = [...new Set(data.invoices.map((i) => i.currency))];
  const totalTasks = data.tasks.length;
  const doneTasks = data.tasks.filter((t) => t.status === 'DONE').length;
  const taskProgress = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const next = [
    ...data.followups
      .filter((f) => !f.completed_at)
      .map((f) => ({
        id: f.id,
        title: f.title,
        date: f.due_date,
        label: 'Follow-up',
        open: () => setTab('overview'),
      })),
    ...data.tasks
      .filter((t) => t.status !== 'DONE' && t.due_date)
      .map((t) => ({
        id: t.id,
        title: t.title,
        date: t.due_date!,
        label: 'Task',
        open: () => openProject(t.project_id, 'tasks'),
      })),
    ...data.milestones
      .filter((m) => m.status !== 'COMPLETED' && m.due_date)
      .map((m) => ({
        id: m.id,
        title: m.title,
        date: m.due_date!,
        label: 'Milestone',
        open: () => openProject(m.project_id, 'milestones'),
      })),
    ...data.invoices
      .filter((i) => ['SENT', 'OVERDUE'].includes(i.status) && i.due_at)
      .map((i) => ({
        id: i.id,
        title: i.invoice_number,
        date: i.due_at!,
        label: 'Invoice due',
        open: () => setTab('money'),
      })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const tabs: Array<{ key: Tab; label: string; icon: React.ReactNode; count?: number }> = [
    { key: 'overview', label: 'Overview', icon: <ChartLineUp size={16} /> },
    { key: 'projects', label: 'Projects', icon: <Briefcase size={16} />, count: data.projects.length },
    { key: 'documents', label: 'Documents', icon: <FileText size={16} />, count: data.documents.length },
    { key: 'money', label: 'Invoices & Money', icon: <Receipt size={16} />, count: data.invoices.length },
    { key: 'contact', label: 'Contact', icon: <UserCircle size={16} /> },
    { key: 'vault', label: 'Vault & Portal', icon: <Key size={16} /> },
    { key: 'activity', label: 'Activity', icon: <ClockCounterClockwise size={16} />, count: data.activity.length },
  ];

  return (
    <div className={styles.wsShell}>
      {/* Left Sticky Workspace Sidebar */}
      <aside className={styles.wsRail} aria-label="Customer workspace navigation">
        <Link to="/customers" className={styles.wsBackLink}>
          <ArrowLeft size={14} />
          <span>Customers</span>
        </Link>

        <div className={styles.wsRailIdentity}>
          <span className={styles.wsAvatar}>{initialsOf(c.name)}</span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h1 className={styles.wsRailName}>{c.name}</h1>
            <p className={styles.wsRailSub}>{c.company || c.email}</p>
            <div style={{ marginTop: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <StatusBadge value={c.status} />
              {c.currency && <span className="tech-id">{c.currency}</span>}
            </div>
          </div>
        </div>

        <nav className={styles.wsRailNav}>
          {tabs.map((item) => (
            <button
              type="button"
              key={item.key}
              className={`${styles.wsRailBtn} ${tab === item.key ? styles.wsRailBtnActive : ''}`}
              onClick={() => {
                setTab(item.key);
                setError('');
              }}
            >
              {item.icon}
              <span style={{ flex: 1 }}>{item.label}</span>
              {item.count !== undefined && <span className={styles.wsTabCount}>{item.count}</span>}
            </button>
          ))}
        </nav>

        <div className={styles.wsRailActions}>
          <Link className={shared.btnPrimary} to={`/workflow?client=${id}&create=1`} style={{ justifyContent: 'center' }}>
            <Plus size={15} weight="bold" />
            <span>New Project</span>
          </Link>
          <Link className={shared.btnSecondary} to={`/invoices?client=${id}&create=1`} style={{ justifyContent: 'center' }}>
            <Plus size={15} weight="bold" />
            <span>New Invoice</span>
          </Link>
        </div>
      </aside>

      {/* Right Content Canvas */}
      <div className={styles.wsMain}>
        {notice && <p role="status" style={{ color: '#0AFFFF', margin: 0 }}>{notice}</p>}
        {error && <p role="alert" style={{ color: '#ff8ca1', margin: 0 }}>{error}</p>}

        <div key={tab} className={styles.wsStageFade}>
          {tab === 'overview' && (
            <>
              <div className={styles.wsKpiGrid}>
                <section className={styles.wsKpiCard}>
                  <span className={styles.wsKpiLabel}>
                    <span>Next Action</span>
                    <ClockCounterClockwise size={16} color="#52E8FF" />
                  </span>
                  {next.length ? (
                    <>
                      <strong style={{ fontSize: '1.05rem', color: '#fff' }}>{next[0].title}</strong>
                      <p className={styles.muted}>
                        {next[0].label} · {formatDate(next[0].date)}
                      </p>
                      <button type="button" className={shared.btnPrimary} onClick={next[0].open}>
                        Open Action
                      </button>
                    </>
                  ) : (
                    <p className={styles.muted}>No dated actions pending.</p>
                  )}
                </section>

                <section className={styles.wsKpiCard}>
                  <span className={styles.wsKpiLabel}>
                    <span>Delivery Pulse</span>
                    <RocketLaunch size={16} color="#007FFF" />
                  </span>
                  <strong className={styles.amount} style={{ color: '#fff' }}>
                    {data.projects.filter((p) => ['ACTIVE', 'REVIEW'].includes(p.stage)).length} active builds
                  </strong>
                  <div>
                    <p className={styles.muted}>
                      {doneTasks}/{totalTasks} tasks done · {data.milestones.filter((m) => m.status !== 'COMPLETED').length} milestones open
                    </p>
                    <div className={styles.wsProgressTrack}>
                      <div className={styles.wsProgressFill} style={{ width: `${taskProgress}%` }} />
                    </div>
                  </div>
                </section>

                <section className={styles.wsKpiCard}>
                  <span className={styles.wsKpiLabel}>
                    <span>Outstanding Balance</span>
                    <CurrencyDollar size={16} color="#0AFFFF" />
                  </span>
                  {currencies.length ? (
                    currencies.map((currency) => (
                      <strong className={styles.amount} key={currency} style={{ color: '#fff' }}>
                        {formatMoney(
                          data.invoices
                            .filter((i) => i.currency === currency && ['SENT', 'OVERDUE'].includes(i.status))
                            .reduce((sum, i) => sum + Math.max(0, i.total_cents - i.paid_cents), 0),
                          currency,
                        )}
                      </strong>
                    ))
                  ) : (
                    <strong className={styles.amount} style={{ color: '#fff' }}>{formatMoney(0, c.currency ?? 'USD')}</strong>
                  )}
                  <button type="button" className={shared.btnSecondary} onClick={() => setTab('money')}>
                    View Ledger
                  </button>
                </section>
              </div>

              <section className={styles.panel}>
                <div className={styles.wsSectionHead}>
                  <h2>Follow-ups ({data.followups.length})</h2>
                </div>
                <form onSubmit={saveFollowup} key={`${followup?.id}-${formKey}`} className={styles.stack}>
                  <fieldset disabled={busy} className={styles.fieldset}>
                    <div className={shared.formGrid}>
                      <Field label="Follow-up title" name="title" required value={followup?.title} />
                      <Field label="Follow-up date" name="due_date" type="date" required value={followup?.due_date} />
                    </div>
                    <NotesField value={followup?.notes} />
                    <div className={styles.actions}>
                      <button className={shared.btnPrimary}>
                        {followup ? 'Save Follow-up' : 'Add Follow-up'}
                      </button>
                      {followup && (
                        <button type="button" className={shared.btnSecondary} onClick={() => setFollowup(null)}>
                          Cancel Edit
                        </button>
                      )}
                    </div>
                  </fieldset>
                </form>

                {data.followups.map((f) => (
                  <div key={f.id} className={styles.wsFollowupRow}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                      <span
                        className={styles.wsDot}
                        style={{ background: f.completed_at ? '#0AFFFF' : '#007FFF' }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ color: '#fff' }}>{f.title}</strong>
                        <p className={styles.muted} style={{ fontSize: '0.78rem' }}>
                          {formatDate(f.due_date)}{f.notes ? ` · ${f.notes}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className={styles.actions}>
                      <StatusBadge value={f.completed_at ? 'COMPLETED' : 'PENDING'} />
                      <GlassActionMenu
                        ariaLabel={`Actions for ${f.title}`}
                        items={[
                          {
                            label: f.completed_at ? 'Reopen' : 'Mark Complete',
                            icon: <CheckCircle size={15} />,
                            onClick: () =>
                              void run(() =>
                                clientsApi.updateFollowup(f.id, {
                                  title: f.title,
                                  due_date: f.due_date,
                                  notes: f.notes,
                                  completed: !f.completed_at,
                                }),
                              ),
                          },
                          {
                            label: 'Edit',
                            icon: <PencilSimple size={15} />,
                            onClick: () => setFollowup(f),
                          },
                          {
                            label: 'Delete',
                            icon: <Trash size={15} />,
                            danger: true,
                            onClick: () => setDeleteFollowupTarget(f),
                          },
                        ]}
                      />
                    </div>
                  </div>
                ))}
              </section>
            </>
          )}

          {tab === 'projects' && (
            <>
              <div className={styles.wsSectionHead}>
                <h2>Projects &amp; Delivery ({data.projects.length})</h2>
                <Link className={shared.btnPrimary} to={`/workflow?client=${id}&create=1`}>
                  <Plus size={15} />
                  <span>New Project</span>
                </Link>
              </div>
              <div className={styles.grid}>
                {data.projects.map((p) => (
                  <article className={styles.panel} key={p.id}>
                    <div className={styles.row}>
                      <span className="tech-id">{p.code}</span>
                      <StatusBadge value={p.stage} />
                    </div>
                    <h3 style={{ fontSize: '1.05rem', color: '#fff' }}>{p.title}</h3>
                    <p>
                      {formatMoney(p.budget_cents, p.currency)} ·{' '}
                      {p.deadline ? `Due ${formatDate(p.deadline)}` : 'No deadline'}
                    </p>
                    <p>
                      {openTasksByProject.get(p.id) ?? 0} open tasks · {depsByProject.get(p.id) ?? 0}{' '}
                      deployments
                    </p>
                    <div className={styles.actions}>
                      <button type="button" className={shared.btnPrimary} onClick={() => openProject(p.id)}>
                        Manage Project
                      </button>
                      <Link className={shared.btnSecondary} to={`/workflow?project=${p.id}`}>
                        Pipeline
                      </Link>
                    </div>
                  </article>
                ))}
                {!data.projects.length && <p className={styles.muted}>No projects yet.</p>}
              </div>
            </>
          )}

          {tab === 'documents' && (
            <>
              <div className={styles.wsSectionHead}>
                <h2>Documents ({data.documents.length})</h2>
              </div>
              <section className={styles.stack}>
                {data.documents.map((d) => (
                  <article key={d.id} className={styles.panel}>
                    <div className={styles.row}>
                      <h3 style={{ color: '#fff' }}>
                        {d.title} · <span className="tech-id">{d.version}</span>
                      </h3>
                      <StatusBadge value={d.status} />
                    </div>
                    <p>
                      {projectById.get(d.project_id)?.title} ·{' '}
                      {d.client_visible ? 'Shared in Client Portal' : 'Internal Only'}
                    </p>
                    <details className={styles.detailsCard}>
                      <summary className={styles.detailsSummary}>
                        <span>Preview Document Content</span>
                        <span className="tech-id">{d.doc_type}</span>
                      </summary>
                      <div className={styles.wsPaperPreview} style={{ marginTop: '0.75rem' }}>
                        {d.content_markdown}
                      </div>
                    </details>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className={shared.btnSecondary}
                        onClick={() => openProject(d.project_id, 'documents')}
                      >
                        Manage Versions
                      </button>
                      <button
                        type="button"
                        className={shared.btnPrimary}
                        disabled={busy}
                        onClick={() => void run(() => projectsApi.generateDocumentPdf(d.id))}
                      >
                        <FilePdf size={15} />
                        <span>Download PDF</span>
                      </button>
                    </div>
                  </article>
                ))}
                {!data.documents.length && (
                  <p className={styles.muted}>No documents yet. Open a project to generate PRDs or SOWs.</p>
                )}
              </section>
            </>
          )}

          {tab === 'money' && (
            <>
              <div className={styles.wsSectionHead}>
                <h2>Invoices &amp; Payment Ledger</h2>
                <Link className={shared.btnPrimary} to={`/invoices?client=${id}&create=1`}>
                  <Plus size={15} />
                  <span>New Invoice</span>
                </Link>
              </div>

              <section className={styles.stack}>
                {data.invoices.map((i) => {
                  const pct = i.total_cents > 0 ? Math.min(100, Math.round((i.paid_cents / i.total_cents) * 100)) : 0;
                  return (
                    <article key={i.id} className={styles.panel} aria-label={i.invoice_number}>
                      <div className={styles.row}>
                        <strong style={{ color: '#fff', fontSize: '1rem' }}>{i.invoice_number}</strong>
                        <StatusBadge value={i.status} />
                      </div>
                      <p>
                        Total {formatMoney(i.total_cents, i.currency)} · Paid{' '}
                        {formatMoney(i.paid_cents, i.currency)} · Balance{' '}
                        {formatMoney(i.status === 'VOID' ? 0 : Math.max(0, i.total_cents - i.paid_cents), i.currency)}
                      </p>
                      <div className={styles.wsProgressTrack}>
                        <div className={styles.wsProgressFill} style={{ width: `${pct}%` }} />
                      </div>
                      <p style={{ fontSize: '0.78rem' }}>
                        {i.due_at ? `Due ${formatDate(i.due_at)}` : 'Due on receipt'}
                        {i.project_id ? ` · ${projectById.get(i.project_id)?.title}` : ''}
                      </p>
                      <div className={styles.actions}>
                        <Link className={shared.btnPrimary} to={`/invoices?invoice=${i.id}&client=${id}`}>
                          Open Invoice &amp; Receipts
                        </Link>
                        <button
                          type="button"
                          className={shared.btnSecondary}
                          disabled={busy}
                          onClick={() => void run(() => downloadPdf(invoicesApi.pdfUrl(i.id), `${i.invoice_number}.pdf`))}
                        >
                          <FilePdf size={15} />
                          <span>PDF</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
                {!data.invoices.length && <p className={styles.muted}>No invoices yet.</p>}
              </section>

              <section className={styles.panel}>
                <h3>Payment History ({data.payments.length})</h3>
                {data.payments.length === 0 ? (
                  <p className={styles.muted}>No payments recorded.</p>
                ) : (
                  <div className={styles.wsTimeline}>
                    {data.payments.map((p) => {
                      const inv = invoiceById.get(p.invoice_id);
                      return (
                        <div className={styles.wsTimelineItem} key={p.id}>
                          <strong style={{ color: '#fff' }}>
                            {formatMoney(p.amount_cents, inv?.currency ?? c.currency ?? 'USD')} · {p.method}
                          </strong>
                          <p style={{ fontSize: '0.8rem' }}>
                            {inv?.invoice_number} · {formatDate(p.paid_at)}
                            {p.reference ? ` · ${p.reference}` : ''}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {tab === 'contact' && (
            <form
              className={styles.panel}
              key={c.updated_at}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const text = (name: string) => String(f.get(name) ?? '').trim();
                void run(async () => {
                  await clientsApi.update(id, {
                    name: text('name'),
                    email: text('email'),
                    company: text('company') || null,
                    phone: text('phone') || null,
                    timezone: text('timezone') || null,
                    currency: text('currency') || null,
                    billing_address: text('billing_address') || null,
                    internal_notes: text('internal_notes') || null,
                    status: text('status') as ClientStatus,
                  });
                  setNotice('Customer details saved.');
                });
              }}
            >
              <fieldset className={styles.fieldset} disabled={busy}>
                <div className={styles.wsSectionHead}>
                  <h2>Contact &amp; Billing Profile</h2>
                  <button className={shared.btnPrimary}>Save Changes</button>
                </div>
                <div className={shared.formGrid}>
                  <Field label="Contact name" name="name" value={c.name} required />
                  <Field label="Email" name="email" type="email" value={c.email} required />
                  <Field label="Company" name="company" value={c.company} />
                  <Field label="Phone" name="phone" value={c.phone} />
                  <Field label="Timezone" name="timezone" value={c.timezone} />
                  <SelectField label="Currency" name="currency" value={c.currency ?? ''}>
                    <option value="">Workspace default</option>
                    {CURRENCIES.map((cur) => (
                      <option key={cur}>{cur}</option>
                    ))}
                  </SelectField>
                  <SelectField label="Customer status" name="status" value={c.status}>
                    {['LEAD', 'ACTIVE', 'PAUSED', 'ARCHIVED'].map((status) => (
                      <option key={status}>{status}</option>
                    ))}
                  </SelectField>
                </div>
                <NotesField label="Billing address" name="billing_address" value={c.billing_address} />
                <NotesField label="Internal notes" name="internal_notes" value={c.internal_notes} />
              </fieldset>
            </form>
          )}

          {tab === 'vault' && (
            <div className={styles.wsVaultSplit}>
              <section className={styles.panel}>
                <h3>Encrypted Vault (AES-256-GCM)</h3>
                <form
                  className={styles.stack}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const f = new FormData(form);
                    void run(async () => {
                      await clientsApi.createCredential(id, {
                        label: String(f.get('label')),
                        username: String(f.get('username')),
                        url: String(f.get('url')),
                        secret: String(f.get('secret')),
                      });
                      setCredentials(await clientsApi.listCredentials(id));
                      form.reset();
                    });
                  }}
                >
                  <fieldset className={styles.fieldset} disabled={busy}>
                    <div className={shared.formGrid}>
                      <Field label="Label" name="label" required />
                      <Field label="Service URL" name="url" type="url" />
                      <Field label="Username" name="username" />
                      <label className={shared.field}>
                        <span className={shared.label}>Secret</span>
                        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                          <input
                            name="secret"
                            type={showCredSecret ? 'text' : 'password'}
                            required
                            className={shared.input}
                            style={{ width: '100%', paddingRight: '2.4rem' }}
                          />
                          <button
                            type="button"
                            className={shared.iconBtn}
                            style={{ position: 'absolute', right: '0.3rem', border: 'none' }}
                            onClick={() => setShowCredSecret((v) => !v)}
                            aria-label={showCredSecret ? 'Hide secret' : 'Show secret'}
                          >
                            {showCredSecret ? <EyeSlash size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </label>
                    </div>
                    <button className={shared.btnPrimary}>Encrypt &amp; Save</button>
                  </fieldset>
                </form>

                {credentials.map((cred) => (
                  <div className={styles.wsFollowupRow} key={cred.id} style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                    <div className={styles.row}>
                      <strong style={{ color: '#fff' }}>{cred.label}</strong>
                      {cred.username && <span className={styles.muted}>{cred.username}</span>}
                    </div>
                    {secrets[cred.id] && <pre className={styles.document}>{secrets[cred.id]}</pre>}
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className={shared.btnSecondary}
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            if (secrets[cred.id]) {
                              setSecrets((prev) => {
                                const nextSecrets = { ...prev };
                                delete nextSecrets[cred.id];
                                return nextSecrets;
                              });
                            } else {
                              const result = await clientsApi.revealCredential(cred.id);
                              setSecrets((prev) => ({ ...prev, [cred.id]: result.secret }));
                            }
                          })
                        }
                      >
                        {secrets[cred.id] ? <EyeSlash size={15} /> : <Eye size={15} />}
                        <span>{secrets[cred.id] ? 'Hide' : 'Reveal'}</span>
                      </button>
                      <button
                        type="button"
                        className={shared.btnSecondary}
                        disabled={busy}
                        onClick={() => setDeleteCredTarget(cred)}
                      >
                        <Trash size={15} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </section>

              <section className={styles.panel}>
                <h3>Client Portal Access</h3>
                <p>Issue or reset portal credentials for {c.email}.</p>
                <form
                  className={styles.stack}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const password = String(new FormData(form).get('password'));
                    void run(async () => {
                      await clientsApi.invitePortal(id, password);
                      setIssuedPortal({ email: c.email.trim().toLowerCase(), password });
                      form.reset();
                      setNotice('Portal account updated.');
                    });
                  }}
                >
                  <label className={shared.field}>
                    <span className={shared.label}>Portal Password</span>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <input
                        name="password"
                        type={showPortalPw ? 'text' : 'password'}
                        required
                        minLength={8}
                        className={shared.input}
                        style={{ width: '100%', paddingRight: '2.4rem' }}
                        placeholder="Minimum 8 characters"
                      />
                      <button
                        type="button"
                        className={shared.iconBtn}
                        style={{ position: 'absolute', right: '0.3rem', border: 'none' }}
                        onClick={() => setShowPortalPw((v) => !v)}
                        aria-label={showPortalPw ? 'Hide password' : 'Show password'}
                      >
                        {showPortalPw ? <EyeSlash size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </label>
                  <button className={shared.btnPrimary} disabled={busy}>
                    Save Portal Login
                  </button>
                </form>

                {issuedPortal && (
                  <div className={styles.wsPortalBox}>
                    <div>
                      <div style={{ fontSize: '0.76rem', color: '#70B8FF' }}>Issued Portal Credentials</div>
                      <strong>{issuedPortal.email}</strong> · <code>{issuedPortal.password}</code>
                    </div>
                    <button
                      type="button"
                      className={shared.btnSecondary}
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          `Email: ${issuedPortal.email}\nPassword: ${issuedPortal.password}`,
                        );
                        notify.info('Portal credentials copied');
                      }}
                    >
                      <Copy size={15} />
                      <span>Copy</span>
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === 'activity' && (
            <section className={styles.panel}>
              <div className={styles.wsSectionHead}>
                <h2>Activity Timeline ({data.activity.length})</h2>
              </div>
              {data.activity.length === 0 ? (
                <p className={styles.muted}>No activity yet.</p>
              ) : (
                <div className={styles.wsTimeline}>
                  {data.activity.map((event) => (
                    <div key={event.id} className={styles.wsTimelineItem}>
                      <strong style={{ color: '#fff', textTransform: 'capitalize' }}>
                        {event.action.replaceAll('_', ' ').toLowerCase()}
                      </strong>
                      <p style={{ fontSize: '0.8rem' }}>
                        {new Date(event.created_at).toLocaleString()}
                        {typeof event.metadata_json.title === 'string'
                          ? ` · ${event.metadata_json.title}`
                          : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      <GlassDrawer
        open={!!selected}
        onClose={() => {
          setSelected(null);
          void refresh().catch((err) => setError(err.message));
        }}
        title={selected?.title ?? 'Project'}
        width={760}
        headerExtra={
          selected && (
            <select
              className={shared.select}
              aria-label="Project stage"
              value={selected.stage}
              disabled={busy}
              onChange={(e) => {
                const stage = e.target.value as Project['stage'];
                void run(async () => {
                  setSelected(await projectsApi.update(selected.id, { stage }));
                });
              }}
            >
              {PROJECT_STAGES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          )
        }
      >
        {selected && <ProjectControls key={`${selected.id}-${projectTab}`} project={selected} initialTab={projectTab} />}
      </GlassDrawer>

      <GlassDialog
        open={Boolean(deleteFollowupTarget)}
        onClose={() => !busy && setDeleteFollowupTarget(null)}
        title="Delete Follow-up"
        subtitle={deleteFollowupTarget?.title}
      >
        <p style={{ marginBottom: '1rem', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Slide to permanently delete this follow-up.
        </p>
        <SlideToDelete
          busy={busy}
          onConfirm={async () => {
            if (!deleteFollowupTarget) return;
            const target = deleteFollowupTarget;
            setDeleteFollowupTarget(null);
            await run(() => clientsApi.deleteFollowup(target.id));
          }}
        />
      </GlassDialog>

      <GlassDialog
        open={Boolean(deleteCredTarget)}
        onClose={() => !busy && setDeleteCredTarget(null)}
        title="Delete Vault Credential"
        subtitle={deleteCredTarget?.label}
      >
        <p style={{ marginBottom: '1rem', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Slide to permanently delete this encrypted credential.
        </p>
        <SlideToDelete
          busy={busy}
          onConfirm={async () => {
            if (!deleteCredTarget) return;
            const target = deleteCredTarget;
            setDeleteCredTarget(null);
            await run(async () => {
              await clientsApi.deleteCredential(target.id);
              setCredentials(await clientsApi.listCredentials(id));
              setSecrets({});
            });
          }}
        />
      </GlassDialog>
    </div>
  );
}
