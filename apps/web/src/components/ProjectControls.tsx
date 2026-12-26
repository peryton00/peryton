import { Children, isValidElement, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle,
  CheckSquare,
  Circle,
  CloudArrowUp,
  DownloadSimple,
  Eye,
  FilePdf,
  FileText,
  Flag,
  PencilSimple,
  Plus,
  Receipt,
  SlidersHorizontal,
  Trash,
  UsersThree,
  X,
} from '@phosphor-icons/react';
import { Link } from 'react-router-dom';
import { clientsApi, downloadPdf, projectsApi } from '../lib/api';
import {
  CURRENCIES,
  DOC_TYPES,
  PROJECT_CATEGORIES,
  PROJECT_STAGES,
  buildDocDefaultTitle,
  buildDocTemplate,
  formatDate,
  formatMoney,
} from '../lib/format';
import type {
  ClientCredential,
  DeploymentEnvironment,
  DeploymentStatus,
  DocumentType,
  Milestone,
  MilestoneStatus,
  Project,
  ProjectCategory,
  ProjectDeployment,
  ProjectDocument,
  ProjectStage,
  Task,
  TaskPriority,
  TaskStatus,
} from '../lib/types';
import { GlassActionMenu } from './GlassActionMenu';
import { GlassDialog } from './GlassDialog';
import { GlassSelect, type GlassOption } from './GlassSelect';
import { GlassSkeleton } from './GlassSkeleton';
import { SlideToDelete } from './SlideToDelete';
import { StatusBadge } from './StatusBadge';
import shared from '../styles/_shared.module.scss';
import styles from './Workspace.module.scss';

function collectSelectOptions(children: ReactNode, out: GlassOption[] = []): GlassOption[] {
  Children.forEach(children, (child) => {
    if (!isValidElement<{ value?: string | number; children?: ReactNode }>(child)) return;
    if (child.type === 'option') {
      const value = String(child.props.value ?? '');
      const label = typeof child.props.children === 'string'
        ? child.props.children
        : String(child.props.children ?? value);
      out.push({ value, label });
    } else if (child.props?.children) {
      collectSelectOptions(child.props.children, out);
    }
  });
  return out;
}

export function Field({ label, name, value = '', type = 'text', required = false, min, step }: {
  label: string; name: string; value?: string | number | null; type?: string; required?: boolean; min?: string; step?: string;
}) {
  return <label className={shared.field}><span className={shared.label}>{label}</span>
    <input className={shared.input} name={name} aria-label={label} placeholder={label} defaultValue={value ?? ''} type={type} required={required} min={min} step={step} />
  </label>;
}
export function SelectField({ label, name, value, children, onValueChange }: {
  label: string; name: string; value: string; children: ReactNode; onValueChange?: (next: string) => void;
}) {
  const opts = collectSelectOptions(children);
  const [selected, setSelected] = useState(value);
  useEffect(() => {
    setSelected(value);
  }, [value]);
  return (
    <div className={shared.field}>
      <span className={shared.label}>{label}</span>
      <input type="hidden" name={name} value={selected} />
      <GlassSelect
        value={selected}
        options={opts}
        onChange={(next) => {
          setSelected(next);
          onValueChange?.(next);
        }}
        ariaLabel={label}
      />
    </div>
  );
}

function DocumentPaper({
  project,
  docType,
  title,
  version,
  status,
  content,
}: {
  project: Project;
  docType: DocumentType;
  title: string;
  version: string;
  status: string;
  content: string;
}) {
  const typeLabel = DOC_TYPES.find((t) => t.value === docType)?.label ?? docType;
  const lines = content.split(/\r?\n/);
  return (
    <div className={styles.docPaper}>
      <div className={styles.docBanner}>
        <div>
          <div className={styles.docBrand}>PERYTON</div>
          <div className={styles.docBannerSub}>Project Documentation</div>
        </div>
        <span className={styles.docTypePill}>{typeLabel}</span>
      </div>
      <div className={styles.docAccent} />
      <div className={styles.docMetaCard}>
        <div>
          <div className={styles.docMetaKey}>Project</div>
          <div className={styles.docMetaVal}>{project.title} ({project.code})</div>
        </div>
        <div>
          <div className={styles.docMetaKey}>Version / Status</div>
          <div className={styles.docMetaVal}>{version || 'v1.0'} · {status}</div>
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <div className={styles.docMetaKey}>Document Title</div>
          <div className={styles.docMetaVal}>{title || 'Untitled Document'}</div>
        </div>
      </div>
      <div className={styles.docBody}>
        {lines.map((raw, idx) => {
          const line = raw.trimEnd();
          if (!line.trim()) return <div key={idx} style={{ height: '0.35rem' }} />;
          if (line.startsWith('# ')) return <h4 key={idx} className={styles.docH1}>{line.slice(2)}</h4>;
          if (line.startsWith('## ')) return <h5 key={idx} className={styles.docH2}>{line.slice(3)}</h5>;
          if (line.startsWith('- [ ] ') || line.startsWith('- [x] ')) {
            const checked = line.startsWith('- [x] ');
            return <p key={idx} className={styles.docBullet}>[{checked ? 'x' : ' '}] {line.slice(6)}</p>;
          }
          if (line.startsWith('- ')) return <p key={idx} className={styles.docBullet}>{line.slice(2)}</p>;
          return <p key={idx} className={styles.docPara}>{line}</p>;
        })}
      </div>
      <div className={styles.docFooter}>
        <span>PERYTON · {project.code}</span>
        <span>{version || 'v1.0'}</span>
      </div>
    </div>
  );
}

function DocumentPdfPreview({
  project,
  docType,
  title,
  version,
  status,
  content,
  onClose,
}: {
  project: Project;
  docType: DocumentType;
  title: string;
  version: string;
  status: string;
  content: string;
  onClose: () => void;
}) {
  return createPortal(
    <aside className={styles.docLeftFloating} aria-label="Live PDF Preview">
      <div className={styles.docLeftHeader}>
        <span className={styles.docPreviewLabel}>Live PDF Preview (1:1 Layout)</span>
        <button type="button" className={shared.iconBtn} onClick={onClose} aria-label="Close live PDF preview">
          <X size={15} />
        </button>
      </div>
      <DocumentPaper
        project={project}
        docType={docType}
        title={title}
        version={version}
        status={status}
        content={content}
      />
    </aside>,
    document.body,
  );
}
export function NotesField({ label = 'Notes', name = 'notes', value }: { label?: string; name?: string; value?: string | null }) {
  return <label className={shared.field}><span className={shared.label}>{label}</span>
    <textarea className={shared.textarea} name={name} defaultValue={value ?? ''} /></label>;
}
const options = (values: string[]) => values.map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>);
type Tab = 'milestones' | 'tasks' | 'deployments' | 'documents' | 'details';
const tabs: [Tab, string][] = [
  ['milestones', 'Milestones'],
  ['tasks', 'Tasks'],
  ['deployments', 'Deployments'],
  ['documents', 'Documents & SRS'],
  ['details', 'Details & Settings'],
];
type Data = { milestones: Milestone[]; tasks: Task[]; deployments: ProjectDeployment[]; documents: ProjectDocument[]; credentials: ClientCredential[] };

export function ProjectControls({
  project,
  initialTab = 'milestones',
  onChange,
  onProjectUpdated,
  onProjectDeleted,
}: {
  project: Project;
  initialTab?: Tab;
  onChange?: () => void;
  onProjectUpdated?: (updated: Project) => void;
  onProjectDeleted?: () => void;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [data, setData] = useState<Data | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [revision, setRevision] = useState<ProjectDocument | null>(null);
  const [, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [docType, setDocType] = useState<DocumentType>('REQUIREMENTS');
  const [docTitle, setDocTitle] = useState(() => buildDocDefaultTitle('REQUIREMENTS', project.title));
  const [docVersion, setDocVersion] = useState('v1.0');
  const [docContent, setDocContent] = useState(() => buildDocTemplate('REQUIREMENTS', project.title, project.code));
  const [previewDoc, setPreviewDoc] = useState<ProjectDocument | null>(null);
  const [showLivePreview, setShowLivePreview] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ title: string; action: () => Promise<unknown> } | null>(null);

  const [pTitle, setPTitle] = useState(project.title);
  const [pCategory, setPCategory] = useState<ProjectCategory>(project.category);
  const [pStage, setPStage] = useState<ProjectStage>(project.stage);
  const [pCurrency, setPCurrency] = useState(project.currency);
  const [pBudget, setPBudget] = useState((project.budget_cents / 100).toFixed(2));
  const [pDeadline, setPDeadline] = useState(project.deadline || '');
  const [pRepo, setPRepo] = useState(project.repo_url || '');
  const [pLive, setPLive] = useState(project.live_url || '');
  useEffect(() => {
    setPTitle(project.title);
    setPCategory(project.category);
    setPStage(project.stage);
    setPCurrency(project.currency);
    setPBudget((project.budget_cents / 100).toFixed(2));
    setPDeadline(project.deadline || '');
    setPRepo(project.repo_url || '');
    setPLive(project.live_url || '');
  }, [project]);
  const pending = useRef(false);
  const load = async () => {
    const [milestones, tasks, deployments, documents, credentials] = await Promise.all([
      projectsApi.listMilestones(project.id), projectsApi.listTasks(project.id), projectsApi.listDeployments(project.id),
      projectsApi.listDocuments(project.id), clientsApi.listCredentials(project.client_id),
    ]);
    setData({ milestones, tasks, deployments, documents, credentials });
  };
  useEffect(() => { let active = true;
    Promise.all([projectsApi.listMilestones(project.id), projectsApi.listTasks(project.id), projectsApi.listDeployments(project.id), projectsApi.listDocuments(project.id), clientsApi.listCredentials(project.client_id)])
      .then(([milestones, tasks, deployments, documents, credentials]) => { if (active) setData({ milestones, tasks, deployments, documents, credentials }); })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : 'Unable to load project'); });
    return () => { active = false; };
  }, [project.id, project.client_id]);
  const run = async (action: () => Promise<unknown>, reset = false) => {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError('');
    try {
      await action(); await load(); onChange?.();
      if (reset) { setEditing(null); setRevision(null); setShowForm(false); setFormKey(n => n + 1); }
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save changes'); }
    finally { pending.current = false; setBusy(false); }
  };
  const remove = (title: string, action: () => Promise<unknown>) => {
    setDeleteTarget({ title, action });
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const f = new FormData(event.currentTarget);
    const text = (key: string) => String(f.get(key) ?? '').trim();
    const nullable = (key: string) => text(key) || null;
    void run(async () => {
      if (tab === 'details') return;
      if (tab === 'milestones') {
        const payload = { title: text('title'), description: nullable('description'), due_date: nullable('due_date'), amount_cents: Math.round(Number(text('amount')) * 100), status: text('status') as MilestoneStatus };
        if (editing) await projectsApi.updateMilestone(project.id, editing, payload);
        else await projectsApi.createMilestone(project.id, payload);
      } else if (tab === 'tasks') {
        const payload = { title: text('title'), notes: nullable('notes'), due_date: nullable('due_date'), milestone_id: nullable('milestone_id'), status: text('status') as TaskStatus, priority: text('priority') as TaskPriority };
        if (editing) await projectsApi.updateTask(project.id, editing, payload);
        else await projectsApi.createTask(project.id, payload);
      } else if (tab === 'deployments') {
        const payload = { environment: text('environment') as DeploymentEnvironment, provider: text('provider'), status: text('status') as DeploymentStatus, deploy_url: nullable('deploy_url'), branch: nullable('branch'), region: nullable('region'), version_tag: nullable('version_tag'), notes: nullable('notes'), credential_id: nullable('credential_id'), last_deployed_at: text('last_deployed_at') ? new Date(text('last_deployed_at')).toISOString() : null };
        if (editing) await projectsApi.updateDeployment(editing, payload);
        else await projectsApi.createDeployment(project.id, payload);
      } else {
        const payload = { title: text('title'), version: text('version'), content_markdown: text('content_markdown'), client_visible: f.get('client_visible') === 'on' };
        if (editing) await projectsApi.updateDocument(editing, payload);
        else await projectsApi.createDocument(project.id, { ...payload, doc_type: text('doc_type') as DocumentType });
      }
    }, true);
  };
  const doc = data?.documents.find(x => x.id === editing);

  useEffect(() => {
    if (doc) {
      setDocType(doc.doc_type);
      setDocTitle(doc.title);
      setDocVersion(doc.version);
      setDocContent(doc.content_markdown);
    } else if (!editing) {
      setDocType('REQUIREMENTS');
      setDocTitle(buildDocDefaultTitle('REQUIREMENTS', project.title));
      setDocVersion('v1.0');
      setDocContent(buildDocTemplate('REQUIREMENTS', project.title, project.code));
    }
  }, [editing, formKey, project.title, project.code, doc?.id]);

  const milestoneById = useMemo(
    () => new Map((data?.milestones ?? []).map((m) => [m.id, m])),
    [data?.milestones]
  );
  const docById = useMemo(
    () => new Map((data?.documents ?? []).map((d) => [d.id, d])),
    [data?.documents]
  );

  if (!data) {
    return (
      <div className={styles.wsDrawerShell} role="status" aria-label="Loading project workspace">
        <aside className={styles.wsRail} style={{ top: 0 }}>
          <GlassSkeleton variant="card" count={1} />
          <GlassSkeleton variant="row" count={4} />
        </aside>
        <div className={styles.wsMain}>
          <GlassSkeleton variant="card" count={3} />
        </div>
      </div>
    );
  }
  const ms = editing ? milestoneById.get(editing) : undefined;
  const task = data.tasks.find(x => x.id === editing);
  const dep = data.deployments.find(x => x.id === editing);
  const addLabel: Partial<Record<Tab, string>> = {
    milestones: 'Add Milestone',
    tasks: 'Add Task',
    deployments: 'Register Deployment',
    documents: 'New Document',
  };
  const tabIcons: Record<Tab, ReactNode> = {
    milestones: <Flag size={15} />,
    tasks: <CheckSquare size={15} />,
    deployments: <CloudArrowUp size={15} />,
    documents: <FileText size={15} />,
    details: <SlidersHorizontal size={15} />,
  };
  const formOpen = tab !== 'details' && (showForm || Boolean(editing) || Boolean(revision));
  const saveProjectDetails = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void run(async () => {
      const updated = await projectsApi.update(project.id, {
        title: pTitle.trim(),
        category: pCategory,
        stage: pStage,
        currency: pCurrency,
        budget_cents: Math.round(Number(pBudget || 0) * 100),
        deadline: pDeadline || null,
        repo_url: pRepo.trim() || null,
        live_url: pLive.trim() || null,
      });
      onProjectUpdated?.(updated);
    });
  };

  return <div className={styles.wsDrawerShell}>
    <aside className={styles.wsRail} aria-label="Project workspace navigation" style={{ top: 0 }}>
      <div style={{ paddingBottom: '0.75rem', borderBottom: '1px solid rgba(112, 184, 255, 0.16)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
          <span className="tech-id">{project.code}</span>
          <StatusBadge value={project.category} tone="active" />
        </div>
        <div style={{ marginTop: '0.5rem', fontSize: '0.9rem', fontWeight: 700, color: '#fff' }}>
          {formatMoney(project.budget_cents, project.currency)}
        </div>
        <div className={styles.muted} style={{ fontSize: '0.76rem', marginTop: '0.15rem' }}>
          {project.deadline ? `Due ${formatDate(project.deadline)}` : 'No deadline set'}
        </div>
      </div>

      <nav className={styles.wsRailNav}>
        {tabs.map(([key, label]) => (
          <button
            key={key}
            className={`${styles.wsRailBtn} ${tab === key ? styles.wsRailBtnActive : ''}`}
            onClick={() => { setTab(key); setEditing(null); setRevision(null); setShowForm(false); setError(''); }}
            type="button"
          >
            {tabIcons[key]}
            <span style={{ flex: 1 }}>{label}</span>
            {key !== 'details' && <span className={styles.wsTabCount}>{data[key].length}</span>}
          </button>
        ))}
      </nav>

      <div className={styles.wsRailActions}>
        <Link to={`/customers/${project.client_id}`} className={shared.btnSecondary} style={{ justifyContent: 'center' }}>
          <UsersThree size={15} /><span>Customer</span>
        </Link>
        <Link to={`/invoices?client=${project.client_id}&project=${project.id}&create=1`} className={shared.btnSecondary} style={{ justifyContent: 'center' }}>
          <Receipt size={15} /><span>+ Project Invoice</span>
        </Link>
      </div>
    </aside>

    <div className={styles.wsMain}>
      {tab !== 'details' && (
        <div className={styles.wsSectionHead}>
          <h2>{tabs.find(([k]) => k === tab)?.[1]}</h2>
          <button
            type="button"
            className={formOpen ? shared.btnSecondary : shared.btnPrimary}
            onClick={() => {
              if (formOpen) { setShowForm(false); setEditing(null); setRevision(null); }
              else setShowForm(true);
            }}
          >
            {formOpen ? <X size={15} /> : <Plus size={15} weight="bold" />}
            <span>{formOpen ? 'Close Form' : addLabel[tab]}</span>
          </button>
        </div>
      )}

      {tab === 'details' ? (
        <div key="details" className={styles.wsStageFade}>
          <form onSubmit={saveProjectDetails} className={styles.panel}>
            <fieldset disabled={busy} className={styles.fieldset}>
              <div className={styles.wsSectionHead}>
                <h2>Project Details &amp; Links</h2>
                <button type="submit" className={shared.btnPrimary}>Save Project</button>
              </div>
              <label className={shared.field}>
                <span className={shared.label}>Project Title</span>
                <input className={shared.input} required value={pTitle} onChange={(e) => setPTitle(e.target.value)} />
              </label>
              <div className={shared.formGrid}>
                <div className={shared.field}>
                  <span className={shared.label}>Category</span>
                  <GlassSelect value={pCategory} ariaLabel="Project Category" options={PROJECT_CATEGORIES} onChange={(v) => setPCategory(v as ProjectCategory)} />
                </div>
                <div className={shared.field}>
                  <span className={shared.label}>Stage</span>
                  <GlassSelect value={pStage} ariaLabel="Project Stage" options={PROJECT_STAGES.map((s) => ({ value: s.value, label: s.label }))} onChange={(v) => setPStage(v as ProjectStage)} />
                </div>
                <div className={shared.field}>
                  <span className={shared.label}>Currency</span>
                  <GlassSelect value={pCurrency} ariaLabel="Currency" options={CURRENCIES.map((c) => ({ value: c, label: c }))} onChange={setPCurrency} />
                </div>
                <label className={shared.field}>
                  <span className={shared.label}>Budget ({pCurrency})</span>
                  <input type="number" step="0.01" className={shared.input} value={pBudget} onChange={(e) => setPBudget(e.target.value)} />
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Deadline</span>
                  <input type="date" className={shared.input} value={pDeadline} onChange={(e) => setPDeadline(e.target.value)} />
                </label>
              </div>
              <div className={shared.formGrid}>
                <label className={shared.field}>
                  <span className={shared.label}>Repository URL</span>
                  <input type="url" className={shared.input} placeholder="https://github.com/..." value={pRepo} onChange={(e) => setPRepo(e.target.value)} />
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Live URL</span>
                  <input type="url" className={shared.input} placeholder="https://..." value={pLive} onChange={(e) => setPLive(e.target.value)} />
                </label>
              </div>
            </fieldset>
          </form>

          <div className={styles.wsDangerBox}>
            <div>
              <strong style={{ color: '#ff8fa3' }}>Delete Project</strong>
              <p className={styles.muted} style={{ fontSize: '0.82rem' }}>
                Permanently removes {project.code} ({project.title}) and its milestones, tasks, deployments, and drafts.
              </p>
            </div>
            <SlideToDelete
              label="Slide to Delete Project"
              busy={busy}
              onConfirm={async () => {
                await run(async () => {
                  await projectsApi.remove(project.id);
                  onProjectDeleted?.();
                });
              }}
            />
          </div>
        </div>
      ) : null}

    {tab !== 'details' && (revision ? <form className={styles.panel} onSubmit={e => { e.preventDefault(); const version = String(new FormData(e.currentTarget).get('version')); void run(async () => {
      const created = await projectsApi.reviseDocument(revision.id, version); setEditing(created.id); setRevision(null);
    }); }}>
      <h3>New draft revision of {revision.title}</h3><p>The previous version remains unchanged. The new draft starts private.</p>
      <Field label="New version" name="version" required />
      <div className={styles.actions}>
        <button className={shared.btnPrimary} disabled={busy}>Create Revision</button>
        <button type="button" className={shared.btnSecondary} onClick={() => setRevision(null)}>Cancel</button>
      </div>
    </form> : formOpen ? <form onSubmit={save} key={`${tab}-${editing}-${formKey}`} className={styles.panel} aria-label={`${editing ? 'Edit' : 'Add'} ${tab}`}>
      <fieldset disabled={busy} className={styles.fieldset}>
        <h3>{editing ? 'Edit' : 'Add'} {tab === 'documents' ? 'document' : tab.slice(0, -1)}</h3>
        {tab === 'milestones' && <><div className={shared.formGrid}>
          <Field label="Milestone title" name="title" value={ms?.title} required />
          <Field label={`Amount (${project.currency})`} name="amount" type="number" min="0" step="0.01" value={(ms?.amount_cents ?? 0) / 100} />
          <Field label="Milestone due date" name="due_date" type="date" value={ms?.due_date} />
          <SelectField label="Milestone status" name="status" value={ms?.status ?? 'PENDING'}>{options(['PENDING', 'IN_PROGRESS', 'COMPLETED'])}</SelectField>
        </div><NotesField label="Description" name="description" value={ms?.description} /></>}
        {tab === 'tasks' && <><div className={shared.formGrid}>
          <Field label="New internal task..." name="title" value={task?.title} required />
          <SelectField label="Task status" name="status" value={task?.status ?? 'TODO'}>{options(['TODO', 'DOING', 'DONE'])}</SelectField>
          <SelectField label="Priority" name="priority" value={task?.priority ?? 'MEDIUM'}>{options(['LOW', 'MEDIUM', 'HIGH'])}</SelectField>
          <Field label="Task due date" name="due_date" type="date" value={task?.due_date} />
          <SelectField label="Milestone" name="milestone_id" value={task?.milestone_id ?? ''}><option value="">No milestone</option>{data.milestones.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}</SelectField>
        </div><NotesField value={task?.notes} /></>}
        {tab === 'deployments' && <><p>Track hosting and releases here. Provider operations happen in the provider console.</p><div className={shared.formGrid}>
          <SelectField label="Environment" name="environment" value={dep?.environment ?? 'PROD'}>{options(['DEV', 'STAGING', 'PROD'])}</SelectField>
          <Field label="Provider" name="provider" value={dep?.provider} required />
          <Field label="Deployment URL" name="deploy_url" type="url" value={dep?.deploy_url} />
          <Field label="Branch" name="branch" value={dep?.branch ?? 'main'} />
          <Field label="Region" name="region" value={dep?.region} />
          <Field label="Version tag" name="version_tag" value={dep?.version_tag} />
          <SelectField label="Deployment status" name="status" value={dep?.status ?? 'ACTIVE'}>{options(['ACTIVE', 'MAINTENANCE', 'DOWN', 'ARCHIVED'])}</SelectField>
          <SelectField label="Credential" name="credential_id" value={dep?.credential_id ?? ''}><option value="">No credential</option>{data.credentials.map(c => <option value={c.id} key={c.id}>{c.label}</option>)}</SelectField>
          <Field label="Last deployed (local time)" name="last_deployed_at" type="datetime-local" value={dep?.last_deployed_at ? new Date(new Date(dep.last_deployed_at).getTime() - new Date(dep.last_deployed_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''} />
        </div><NotesField value={dep?.notes} /></>}
        {tab === 'documents' && <div className={styles.docFormCol}>
          <div className={shared.formGrid}>
            {!editing && (
              <SelectField
                label="Document type"
                name="doc_type"
                value={docType}
                onValueChange={(next) => {
                  const typed = next as DocumentType;
                  setDocType(typed);
                  setDocTitle(buildDocDefaultTitle(typed, project.title));
                  setDocContent(buildDocTemplate(typed, project.title, project.code));
                }}
              >
                {DOC_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </SelectField>
            )}
            <label className={shared.field}>
              <span className={shared.label}>Document Title</span>
              <input
                className={shared.input}
                name="title"
                aria-label="Document Title"
                placeholder="Document Title"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                required
              />
            </label>
            <label className={shared.field}>
              <span className={shared.label}>Version</span>
              <input
                className={shared.input}
                name="version"
                aria-label="Version"
                placeholder="Version"
                value={docVersion}
                onChange={(e) => setDocVersion(e.target.value)}
                required
              />
            </label>
          </div>
          <label className={shared.field}>
            <span className={shared.label}>Document content</span>
            <textarea
              className={shared.textarea}
              name="content_markdown"
              style={{ minHeight: '260px' }}
              value={docContent}
              onChange={(e) => setDocContent(e.target.value)}
            />
          </label>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.86rem', color: '#cfe3fb' }}>
              <input type="checkbox" name="client_visible" defaultChecked={doc?.client_visible ?? false} />
              <span>Visible in Client Portal</span>
            </label>
            <button type="button" className={shared.btnSecondary} onClick={() => setShowLivePreview((v) => !v)}>
              <Eye size={15} /><span>{showLivePreview ? 'Hide Left PDF Preview' : 'Open Left PDF Preview'}</span>
            </button>
          </div>
          <p style={{ margin: 0, fontSize: '0.8rem', color: '#8fb8e6' }}>Only drafts can be edited. Send the document when it is ready for customer acceptance.</p>
          {showLivePreview && (
            <DocumentPdfPreview
              project={project}
              docType={docType}
              title={docTitle}
              version={docVersion}
              status={doc?.status ?? 'DRAFT'}
              content={docContent}
              onClose={() => setShowLivePreview(false)}
            />
          )}
        </div>}
        <div className={styles.actions}><button className={shared.btnPrimary} type="submit">{editing ? 'Save Changes' : ({ milestones: 'Add Milestone', tasks: 'Add Task', deployments: 'Register Deployment', documents: 'Save Document' } as Partial<Record<Tab, string>>)[tab]}</button>
          <button type="button" className={shared.btnSecondary} onClick={() => { setEditing(null); setShowForm(false); }}>Cancel</button></div>
      </fieldset>
    </form> : null)}
    {tab !== 'details' && <div key={tab} className={styles.wsStageFade}>
      {tab === 'milestones' && data.milestones.map(m => <article key={m.id} className={styles.panel} aria-label={m.title}>
        <div className={styles.row}><h3>{m.title}</h3><StatusBadge value={m.status} /></div>
        <p>{formatMoney(m.amount_cents, project.currency)} · {m.due_date ? formatDate(m.due_date) : 'No due date'}</p>{m.description && <p>{m.description}</p>}
        <div className={styles.actions}>
          <button className={shared.btnSecondary} disabled={busy} onClick={() => void run(() => projectsApi.updateMilestone(project.id, m.id, { status: m.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED' }))}>{m.status === 'COMPLETED' ? 'Reopen' : 'Mark Complete'}</button>
          <GlassActionMenu ariaLabel={`Actions for ${m.title}`} items={[
            { label: 'Edit Milestone', icon: <PencilSimple size={15} />, onClick: () => setEditing(m.id) },
            { label: 'Delete Milestone', icon: <Trash size={15} />, danger: true, onClick: () => remove(m.title, () => projectsApi.deleteMilestone(m.id)) },
          ]} />
        </div>
      </article>)}
      {tab === 'tasks' && data.tasks.map(t => {
        const done = t.status === 'DONE';
        const msTitle = t.milestone_id ? milestoneById.get(t.milestone_id)?.title : undefined;
        return <article key={t.id} className={styles.wsFollowupRow} aria-label={t.title}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0, flex: 1 }}>
            <button
              type="button"
              className={shared.iconBtn}
              disabled={busy}
              aria-label={done ? 'Mark task todo' : 'Mark task done'}
              onClick={() => void run(() => projectsApi.updateTask(project.id, t.id, { status: done ? 'TODO' : 'DONE' }))}
            >
              {done ? <CheckCircle size={18} weight="fill" color="#0AFFFF" /> : <Circle size={18} color="#70B8FF" />}
            </button>
            <div style={{ minWidth: 0 }}>
              <strong style={{ color: '#fff', textDecoration: done ? 'line-through' : 'none', opacity: done ? 0.65 : 1 }}>{t.title}</strong>
              <p className={styles.muted} style={{ fontSize: '0.78rem' }}>
                {t.due_date ? formatDate(t.due_date) : 'No due date'}{msTitle ? ` · ${msTitle}` : ''}{t.notes ? ` · ${t.notes}` : ''}
              </p>
            </div>
          </div>
          <div className={styles.actions}>
            <StatusBadge value={t.status} />
            <StatusBadge value={t.priority} />
            <GlassActionMenu ariaLabel={`Actions for ${t.title}`} items={[
              { label: 'Edit Task', icon: <PencilSimple size={15} />, onClick: () => setEditing(t.id) },
              { label: 'Delete Task', icon: <Trash size={15} />, danger: true, onClick: () => remove(t.title, () => projectsApi.deleteTask(project.id, t.id)) },
            ]} />
          </div>
        </article>;
      })}
      {tab === 'deployments' && data.deployments.map(d => <article key={d.id} className={styles.panel} aria-label={d.provider}>
        <div className={styles.row}><h3>{d.provider}</h3><StatusBadge value={d.environment} /><StatusBadge value={d.status} /></div>
        <p>{[d.branch, d.region, d.version_tag].filter(Boolean).join(' · ') || 'No branch metadata'}</p>
        {d.deploy_url && <a href={d.deploy_url} target="_blank" rel="noreferrer">Open deployment ↗</a>}
        {d.notes && <p>{d.notes}</p>}
        <div className={styles.actions}>
          <GlassActionMenu ariaLabel={`Actions for ${d.provider}`} items={[
            { label: 'Edit Deployment', icon: <PencilSimple size={15} />, onClick: () => setEditing(d.id) },
            { label: d.status === 'ARCHIVED' ? 'Restore Deployment' : 'Archive Deployment', onClick: () => void run(() => projectsApi.updateDeployment(d.id, { status: d.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED' })) },
            { label: 'Delete Deployment', icon: <Trash size={15} />, danger: true, onClick: () => remove(d.provider, () => projectsApi.deleteDeployment(d.id)) },
          ]} />
        </div>
      </article>)}
      {tab === 'documents' && data.documents.map(d => <article key={d.id} className={styles.panel} aria-label={`${d.title} ${d.version}`}>
        <div className={styles.row}><h3>{d.title} · <span className="tech-id">{d.version}</span></h3><StatusBadge value={d.status} /></div>
        <p>{d.client_visible ? 'Shared in portal' : 'Private draft'}{d.parent_document_id ? ` · Revision of ${docById.get(d.parent_document_id)?.version ?? 'earlier version'}` : ''}</p>
        <details className={styles.detailsCard}><summary className={styles.detailsSummary}><span>Read document</span><span className="tech-id">{d.doc_type}</span></summary><div className={styles.wsPaperPreview} style={{ marginTop: '0.75rem' }}>{d.content_markdown}</div></details>
        <div className={styles.actions}>
          <button className={shared.btnSecondary} disabled={busy} onClick={() => setPreviewDoc(d)}><Eye size={15} /><span>Preview PDF</span></button>
          <button className={shared.btnPrimary} disabled={busy} onClick={() => void run(() => projectsApi.generateDocumentPdf(d.id))}><DownloadSimple size={15} /><span>Download PDF</span></button>
          <GlassActionMenu ariaLabel={`Actions for ${d.title}`} items={[
            { label: 'Edit Document', icon: <PencilSimple size={15} />, hidden: d.status !== 'DRAFT', onClick: () => setEditing(d.id) },
            { label: 'Mark Sent & Share', hidden: d.status !== 'DRAFT', onClick: () => void run(() => projectsApi.updateDocument(d.id, { status: 'SENT', client_visible: true })) },
            { label: 'New Revision', onClick: () => { setRevision(d); setEditing(null); } },
            { label: d.client_visible ? 'Hide from Portal' : 'Share in Portal', onClick: () => void run(() => projectsApi.updateDocument(d.id, { client_visible: !d.client_visible })) },
            { label: 'Archive Document', hidden: d.status === 'ARCHIVED', onClick: () => void run(() => projectsApi.updateDocument(d.id, { status: 'ARCHIVED' })) },
            { label: 'Delete Draft', icon: <Trash size={15} />, danger: true, hidden: d.status !== 'DRAFT', onClick: () => remove(d.title, () => projectsApi.deleteDocument(d.id)) },
          ]} />
        </div>
      </article>)}
      {data[tab].length === 0 && <p className={styles.muted}>No {tab} yet. Click “{addLabel[tab]}” above to create one.</p>}
    </div>}
    </div>
    <GlassDialog
      open={Boolean(previewDoc)}
      onClose={() => setPreviewDoc(null)}
      title={previewDoc ? `${previewDoc.title} (${previewDoc.version})` : 'Document PDF'}
      subtitle={previewDoc ? `${project.title} · ${project.code}` : undefined}
      icon={<FilePdf size={18} />}
      maxWidth={860}
      footer={previewDoc ? <>
        <button
          type="button"
          className={shared.btnSecondary}
          onClick={() => void downloadPdf(projectsApi.documentPdfUrl(previewDoc.id), `${previewDoc.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}-${previewDoc.version}.pdf`, 'POST')}
        >
          <DownloadSimple size={15} /><span>Download PDF</span>
        </button>
        <button type="button" className={shared.btnPrimary} onClick={() => setPreviewDoc(null)}>Close</button>
      </> : undefined}
    >
      {previewDoc && (
        <DocumentPaper
          project={project}
          docType={previewDoc.doc_type}
          title={previewDoc.title}
          version={previewDoc.version}
          status={previewDoc.status}
          content={previewDoc.content_markdown}
        />
      )}
    </GlassDialog>

    <GlassDialog
      open={Boolean(deleteTarget)}
      onClose={() => !busy && setDeleteTarget(null)}
      title="Confirm Deletion"
      subtitle={deleteTarget?.title}
    >
      <p style={{ marginBottom: '1rem', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
        Slide to permanently delete this item. This cannot be undone.
      </p>
      <SlideToDelete
        busy={busy}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await run(target.action, true);
        }}
      />
    </GlassDialog>
  </div>;
}
