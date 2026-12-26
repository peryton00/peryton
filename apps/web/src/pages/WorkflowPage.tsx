import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  DotsSixVertical,
  Kanban,
  ListBullets,
  MagnifyingGlass,
  Plus,
  X,
  ArrowSquareOut,
  UsersThree,
} from '@phosphor-icons/react';
import { ApiRequestError, clientsApi, getCached, projectsApi, subscribeRealtime } from '../lib/api';
import {
  CURRENCIES,
  PROJECT_CATEGORIES,
  PROJECT_STAGES,
  buildDocTemplate,
  formatDate,
  formatMoney,
} from '../lib/format';
import type {
  Client,
  Project,
  ProjectCategory,
  ProjectStage,
} from '../lib/types';
import { GlassActionMenu } from '../components/GlassActionMenu';
import { GlassDrawer } from '../components/GlassDrawer';
import { GlassSelect } from '../components/GlassSelect';
import { GlassSkeleton } from '../components/GlassSkeleton';
import { StatusBadge } from '../components/StatusBadge';
import shared from '../styles/_shared.module.scss';
import styles from './WorkflowPage.module.scss';

import { ProjectControls } from '../components/ProjectControls';
import { useNavigate, useSearchParams } from 'react-router-dom';

const STAGE_DOT_COLOR: Record<ProjectStage, string> = {
  LEAD: '#99CCFF',
  PROPOSAL: '#70B8FF',
  ACTIVE: '#007FFF',
  REVIEW: '#52E8FF',
  DELIVERED: '#0AFFFF',
  MAINTENANCE: '#ADFFFF',
};

function nextProjectCode(list: Project[]): string {
  const max = list.reduce((acc, p) => {
    const m = /^PRY-(\d+)$/i.exec(p.code.trim());
    return m ? Math.max(acc, Number(m[1])) : acc;
  }, 0);
  return `PRY-${String(max + 1).padStart(3, '0')}`;
}

export function WorkflowPage() {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [projects, setProjects] = useState<Project[]>(() => getCached<Project[]>('/projects') ?? []);
  const [clients, setClients] = useState<Client[]>(() => getCached<Client[]>('/clients') ?? []);
  const [loading, setLoading] = useState(() => !getCached('/projects'));
  const [, setError] = useState('');
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [stageFilter, setStageFilter] = useState<'ALL' | ProjectStage>('ALL');
  const [query, setQuery] = useState('');
  const [dragState, setDragState] = useState<{
    project: Project;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    width: number;
    active: boolean;
  } | null>(null);
  const [dragOverStage, setDragOverStage] = useState<ProjectStage | null>(null);

  // Create project
  const [showCreate, setShowCreate] = useState(false);
  const [clientId, setClientId] = useState('');
  const [code, setCode] = useState('PRY-001');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ProjectCategory>('WEBAPP');
  const [currency, setCurrency] = useState('USD');
  const [budgetDollars, setBudgetDollars] = useState('0');
  const [deadline, setDeadline] = useState('');
  const [autoGeneratePrd, setAutoGeneratePrd] = useState(true);

  // Selected project workspace
  const [selected, setSelected] = useState<Project | null>(null);
  useEffect(() => {
    const load = () => {
      Promise.all([projectsApi.list(), clientsApi.list()])
        .then(([pList, cList]) => {
          setProjects(pList);
          setClients(cList);
          setCode(nextProjectCode(pList));
          const customer = cList.find(c => c.id === search.get('client')) ?? cList[0];
          if (customer) { setClientId(customer.id); setCurrency(customer.currency ?? 'USD'); }
          const requested = pList.find(p => p.id === search.get('project'));
          if (requested) setSelected(requested);
          if (search.get('create') === '1') setShowCreate(true);
          if (search.get('createDoc') === '1' && pList[0]) setSelected(pList[0]);
        })
        .catch((err) => {
          setError(err instanceof ApiRequestError ? err.message : 'Failed to load projects.');
        })
        .finally(() => setLoading(false));
    };
    load();
    return subscribeRealtime(['/projects', '/clients'], load);
  }, []);

  const openProject = (proj: Project) => setSelected(proj);

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const created = await projectsApi.create({
        client_id: clientId,
        code,
        title,
        category,
        currency,
        budget_cents: Math.round(Number(budgetDollars || 0) * 100),
        deadline: deadline || null,
      });
      const updatedList = [created, ...projects];
      setProjects(updatedList);
      setShowCreate(false);
      setTitle('');
      setCode(nextProjectCode(updatedList));
      if (autoGeneratePrd) {
        const prd = await projectsApi.createDocument(created.id, {
          doc_type: 'REQUIREMENTS',
          title: `${created.title} — PRD`,
          version: 'v1.0',
          content_markdown: buildDocTemplate('REQUIREMENTS', created.title, created.code),
          client_visible: true,
        });
        await projectsApi.generateDocumentPdf(prd.id);
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to create project.');
    }
  };

  const handleStageChange = async (projId: string, stage: ProjectStage) => {
    const prevProject = projects.find((p) => p.id === projId);
    if (!prevProject || prevProject.stage === stage) return;
    setProjects((prev) => prev.map((p) => (p.id === projId ? { ...p, stage } : p)));
    if (selected?.id === projId) setSelected({ ...prevProject, stage });
    try {
      const updated = await projectsApi.update(projId, { stage });
      setProjects((prev) => prev.map((p) => (p.id === projId ? updated : p)));
      if (selected?.id === projId) setSelected(updated);
    } catch (err) {
      setProjects((prev) => prev.map((p) => (p.id === projId ? prevProject : p)));
      if (selected?.id === projId) setSelected(prevProject);
      setError(err instanceof ApiRequestError ? err.message : 'Failed to update stage.');
    }
  };

  useEffect(() => {
    if (!dragState) return;
    const startX = dragState.x;
    const startY = dragState.y;
    const findStageAt = (cx: number, cy: number): ProjectStage | null => {
      const els = document.elementsFromPoint(cx, cy);
      for (const el of els) {
        const st = el.getAttribute?.('data-stage');
        if (st) return st as ProjectStage;
      }
      return null;
    };
    const onMove = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - startX, e.clientY - startY);
      setDragState((prev) =>
        prev
          ? {
              ...prev,
              x: e.clientX,
              y: e.clientY,
              active: prev.active || moved >= 6,
            }
          : null
      );
      if (dragState.active || moved >= 6) {
        setDragOverStage(findStageAt(e.clientX, e.clientY));
      }
    };
    const onUp = (e: PointerEvent) => {
      const targetStage = findStageAt(e.clientX, e.clientY);
      setDragState((prev) => {
        if (prev) {
          if (prev.active) {
            if (targetStage && targetStage !== prev.project.stage) {
              void handleStageChange(prev.project.id, targetStage);
            }
          } else {
            openProject(prev.project);
          }
        }
        return null;
      });
      setDragOverStage(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [Boolean(dragState)]);

  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (catFilter !== 'ALL' && p.category !== catFilter) return false;
      if (stageFilter !== 'ALL' && p.stage !== stageFilter) return false;
      if (!q) return true;
      const cName = clientById.get(p.client_id)?.name ?? '';
      return (
        p.title.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        cName.toLowerCase().includes(q)
      );
    });
  }, [projects, catFilter, stageFilter, query, clientById]);

  const projectsByStage = useMemo(() => {
    const grouped: Record<string, Project[]> = {};
    for (const s of PROJECT_STAGES) grouped[s.value] = [];
    for (const p of filtered) (grouped[p.stage] ??= []).push(p);
    return grouped;
  }, [filtered]);

  const visibleStages =
    stageFilter === 'ALL'
      ? PROJECT_STAGES
      : PROJECT_STAGES.filter((s) => s.value === stageFilter);

  return (
    <div>
      <header className={shared.pageHeader}>
        <div>
          <h1 className={shared.pageTitle}>Workflow &amp; Pipeline</h1>
          <p className={shared.pageSub}>
            Kanban delivery stages, milestones, deployment registry, and document generator
          </p>
        </div>
        <div className={shared.actions}>
          <div className={styles.searchWrap}>
            <MagnifyingGlass size={15} className={styles.searchIcon} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects…"
              className={styles.searchInput}
              aria-label="Search projects"
            />
            {query && (
              <button
                type="button"
                className={styles.clearSearch}
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div style={{ minWidth: 165 }}>
            <GlassSelect
              value={catFilter}
              ariaLabel="Filter by category"
              options={[
                { value: 'ALL', label: 'All Categories' },
                ...PROJECT_CATEGORIES.map((c) => ({ value: c.value, label: c.label })),
              ]}
              onChange={(val) => setCatFilter(val)}
            />
          </div>

          <div className={styles.viewSwitch} role="group" aria-label="View mode">
            <button
              type="button"
              className={`${styles.viewBtn} ${view === 'kanban' ? styles.viewBtnActive : ''}`}
              onClick={() => setView('kanban')}
              aria-label="Kanban view"
            >
              <Kanban size={16} />
            </button>
            <button
              type="button"
              className={`${styles.viewBtn} ${view === 'list' ? styles.viewBtnActive : ''}`}
              onClick={() => setView('list')}
              aria-label="List view"
            >
              <ListBullets size={16} />
            </button>
          </div>

          <button
            type="button"
            className={shared.btnPrimary}
            onClick={() => {
              setCode(nextProjectCode(projects));
              setShowCreate(true);
            }}
          >
            <Plus size={17} />
            <span>New Project</span>
          </button>
        </div>
      </header>

      {!loading && projects.length > 0 && (
        <div className={styles.pipelineStrip} role="tablist" aria-label="Filter by stage">
          <button
            type="button"
            role="tab"
            aria-selected={stageFilter === 'ALL'}
            onClick={() => setStageFilter('ALL')}
            className={`${styles.stageChip} ${stageFilter === 'ALL' ? styles.stageChipActive : ''}`}
          >
            <span>All Stages</span>
            <strong>{projects.length}</strong>
          </button>
          {PROJECT_STAGES.map((st) => {
            const count = projects.filter((p) => p.stage === st.value).length;
            return (
              <button
                key={st.value}
                type="button"
                role="tab"
                aria-selected={stageFilter === st.value}
                onClick={() => setStageFilter(stageFilter === st.value ? 'ALL' : st.value)}
                className={`${styles.stageChip} ${stageFilter === st.value ? styles.stageChipActive : ''}`}
              >
                <span
                  className={styles.stageDot}
                  style={{ background: STAGE_DOT_COLOR[st.value] }}
                />
                <span>{st.label}</span>
                <strong>{count}</strong>
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <div className={styles.kanbanGrid}>
          <GlassSkeleton variant="kanban" count={4} />
        </div>
      ) : view === 'kanban' ? (
        <>
          <div className={styles.kanbanGrid}>
            {visibleStages.map((stage) => {
              const items = projectsByStage[stage.value] ?? [];
              const isOver = dragOverStage === stage.value;
              return (
                <div
                  key={stage.value}
                  data-stage={stage.value}
                  className={`${styles.column} ${isOver ? styles.columnDropActive : ''}`}
                >
                  <div className={styles.colHeader}>
                    <span className={styles.colTitleGroup}>
                      <span
                        className={styles.stageDot}
                        style={{ background: STAGE_DOT_COLOR[stage.value] }}
                      />
                      <span>{stage.label}</span>
                    </span>
                    <span className={styles.colCount}>{items.length}</span>
                  </div>
                  <div className={styles.colBody}>
                    {items.map((proj) => {
                      const isGhost = dragState?.active && dragState.project.id === proj.id;
                      return (
                        <button
                          key={proj.id}
                          type="button"
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            const rect = e.currentTarget.getBoundingClientRect();
                            setDragState({
                              project: proj,
                              x: e.clientX,
                              y: e.clientY,
                              offsetX: e.clientX - rect.left,
                              offsetY: e.clientY - rect.top,
                              width: rect.width,
                              active: false,
                            });
                          }}
                          className={`${styles.projCard} ${isGhost ? styles.projCardGhost : ''}`}
                        >
                          <div className={styles.projTop}>
                            <span className={styles.projGrip}>
                              <DotsSixVertical size={14} weight="bold" />
                              <span className="tech-id">{proj.code}</span>
                            </span>
                            <StatusBadge value={proj.category} tone="active" />
                          </div>
                          <div className={styles.projTitle}>{proj.title}</div>
                          <div className={styles.projClient}>
                            {clientById.get(proj.client_id)?.name ?? 'Client'}
                          </div>
                          <div className={styles.projFoot}>
                            <span className="tabular-nums">
                              {formatMoney(proj.budget_cents, proj.currency)}
                            </span>
                            <span>{formatDate(proj.deadline)}</span>
                          </div>
                        </button>
                      );
                    })}
                    {items.length === 0 && (
                      <div className={styles.colEmptyDrop}>
                        {isOver ? `Drop to ${stage.label}` : 'Drop here'}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {dragState?.active &&
            createPortal(
              <div
                className={styles.projCardFloating}
                style={{
                  width: dragState.width,
                  transform: `translate3d(${dragState.x - dragState.offsetX}px, ${dragState.y - dragState.offsetY}px, 0) scale(1.03) rotate(1.2deg)`,
                }}
              >
                <div className={styles.projTop}>
                  <span className={styles.projGrip}>
                    <DotsSixVertical size={14} weight="bold" />
                    <span className="tech-id">{dragState.project.code}</span>
                  </span>
                  <StatusBadge value={dragState.project.category} tone="active" />
                </div>
                <div className={styles.projTitle}>{dragState.project.title}</div>
                <div className={styles.projFoot}>
                  <span className="tabular-nums">
                    {formatMoney(dragState.project.budget_cents, dragState.project.currency)}
                  </span>
                  <span>{formatDate(dragState.project.deadline)}</span>
                </div>
              </div>,
              document.body
            )}
        </>
      ) : (
        <div className={shared.tableWrap}>
          <table className={shared.table}>
            <thead>
              <tr>
                <th>Code</th>
                <th>Project</th>
                <th>Client</th>
                <th>Category</th>
                <th>Stage</th>
                <th>Budget</th>
                <th>Deadline</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((proj) => (
                <tr key={proj.id} onClick={() => openProject(proj)} style={{ cursor: 'pointer' }}>
                  <td>
                    <span className="tech-id">{proj.code}</span>
                  </td>
                  <td>
                    <strong>{proj.title}</strong>
                  </td>
                  <td>{clientById.get(proj.client_id)?.name ?? '—'}</td>
                  <td>{proj.category}</td>
                  <td>
                    <StatusBadge value={proj.stage} />
                  </td>
                  <td className="tabular-nums">{formatMoney(proj.budget_cents, proj.currency)}</td>
                  <td>{formatDate(proj.deadline)}</td>
                  <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'right' }}>
                    <GlassActionMenu
                      ariaLabel={`Actions for ${proj.title}`}
                      items={[
                        {
                          label: 'Open Project',
                          icon: <ArrowSquareOut size={15} />,
                          onClick: () => openProject(proj),
                        },
                        {
                          label: 'Client Workspace',
                          icon: <UsersThree size={15} />,
                          onClick: () => navigate(`/customers/${proj.client_id}`),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showCreate && (
        <div className={shared.modalBackdrop}>
          <div className={shared.modalCard}>
            <div className={shared.modalHeader}>
              <h2>New Project</h2>
              <button
                type="button"
                className={shared.iconBtn}
                onClick={() => setShowCreate(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateProject} className={styles.stack}>
              <div className={shared.formGrid}>
                <label className={shared.field}>
                  <span className={shared.label}>Client</span>
                  <select
                    className={shared.select}
                    required
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.company ? `(${c.company})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Project Code</span>
                  <input
                    className={shared.input}
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Title</span>
                  <input
                    className={shared.input}
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Category</span>
                  <select
                    className={shared.select}
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ProjectCategory)}
                  >
                    {PROJECT_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Currency</span>
                  <select
                    className={shared.select}
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                  >
                    {CURRENCIES.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Budget</span>
                  <input
                    type="number"
                    step="0.01"
                    className={shared.input}
                    value={budgetDollars}
                    onChange={(e) => setBudgetDollars(e.target.value)}
                  />
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Deadline</span>
                  <input
                    type="date"
                    className={shared.input}
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                  />
                </label>
              </div>
              <label className={styles.checkbox}>
                <input
                  type="checkbox"
                  checked={autoGeneratePrd}
                  onChange={(e) => setAutoGeneratePrd(e.target.checked)}
                />
                <span>Auto-generate PRD (Product Requirement Doc) &amp; render PDF</span>
              </label>
              <button type="submit" className={shared.btnPrimary}>
                Create Project
              </button>
            </form>
          </div>
        </div>
      )}

      <GlassDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title || 'Project'}
        subtitle={
          selected
            ? `${selected.category} · ${formatMoney(selected.budget_cents, selected.currency)}${
                selected.deadline ? ` · Due ${formatDate(selected.deadline)}` : ''
              }`
            : undefined
        }
        badge={selected ? <span className="tech-id">{selected.code}</span> : undefined}
        headerExtra={
          selected && (
            <div style={{ minWidth: 165 }}>
              <GlassSelect
                value={selected.stage}
                ariaLabel="Project Stage"
                options={PROJECT_STAGES.map((s) => ({ value: s.value, label: s.label }))}
                onChange={(val) => handleStageChange(selected.id, val as ProjectStage)}
              />
            </div>
          )
        }
        width={940}
      >
        {selected && (
          <ProjectControls
            key={selected.id}
            project={selected}
            initialTab={search.get('tab') === 'tasks' ? 'tasks' : search.get('tab') === 'documents' ? 'documents' : 'milestones'}
            onProjectUpdated={(updated) => {
              setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
              setSelected(updated);
            }}
            onProjectDeleted={() => {
              setProjects((prev) => prev.filter((p) => p.id !== selected.id));
              setSelected(null);
            }}
          />
        )}
      </GlassDrawer>
    </div>
  );
}
