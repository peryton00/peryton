import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  Linking,
  Modal,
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
  CheckSquare,
  CloudArrowUp,
  DotsThree,
  Eye,
  FilePdf,
  FileText,
  Flag,
  PencilSimple,
  Plus,
  Receipt,
  ShareNetwork,
  SlidersHorizontal,
  Square,
  Trash,
  UsersThree,
  X,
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
  type DeploymentItem,
  type DocumentItem,
  type DocumentType,
  type MilestoneItem,
  type ProjectItem,
  type TaskItem,
  subscribeRealtime,
} from '@/lib/api';
import {
  CURRENCIES,
  DOC_TYPES,
  PROJECT_CATEGORIES,
  PROJECT_STAGES,
  buildDocDefaultTitle,
  buildDocTemplate,
  formatDate,
} from '@/lib/format';
import { colors, fonts, radii } from '@/theme/tokens';

type ProjTab = 'milestones' | 'tasks' | 'deployments' | 'documents' | 'details';

const MENU_SECTIONS: Array<{
  key: ProjTab;
  label: string;
  renderIcon: (c: string) => React.ReactNode;
}> = [
  { key: 'milestones', label: 'Milestones', renderIcon: (c) => <Flag size={17} color={c} weight="duotone" /> },
  { key: 'tasks', label: 'Tasks', renderIcon: (c) => <CheckSquare size={17} color={c} weight="duotone" /> },
  { key: 'deployments', label: 'Deployments', renderIcon: (c) => <CloudArrowUp size={17} color={c} weight="duotone" /> },
  { key: 'documents', label: 'Documents & PRD', renderIcon: (c) => <FileText size={17} color={c} weight="duotone" /> },
  { key: 'details', label: 'Project Details & Stage', renderIcon: (c) => <SlidersHorizontal size={17} color={c} weight="duotone" /> },
];

function DocumentPaperView({
  project,
  docType,
  title,
  version,
  status,
  content,
}: {
  project: ProjectItem;
  docType: DocumentType;
  title: string;
  version: string;
  status: string;
  content: string;
}) {
  const typeLabel = DOC_TYPES.find((t) => t.value === docType)?.label ?? docType;
  const lines = content.split(/\r?\n/);
  return (
    <View style={paperStyles.paper}>
      <View style={paperStyles.banner}>
        <View style={{ flex: 1 }}>
          <Text style={paperStyles.brand}>PERYTON</Text>
          <Text style={paperStyles.bannerSub}>PROJECT DOCUMENTATION</Text>
        </View>
        <View style={paperStyles.pill}>
          <Text style={paperStyles.pillText}>{typeLabel}</Text>
        </View>
      </View>
      <View style={paperStyles.accent} />
      <View style={paperStyles.metaCard}>
        <View style={paperStyles.metaRow}>
          <View style={{ flex: 1 }}>
            <Text style={paperStyles.metaKey}>PROJECT</Text>
            <Text style={paperStyles.metaVal}>
              {project.title} ({project.code})
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={paperStyles.metaKey}>VERSION / STATUS</Text>
            <Text style={paperStyles.metaVal}>
              {version || 'v1.0'} · {status}
            </Text>
          </View>
        </View>
        <View style={{ marginTop: 6 }}>
          <Text style={paperStyles.metaKey}>DOCUMENT TITLE</Text>
          <Text style={paperStyles.metaVal}>{title || 'Untitled Document'}</Text>
        </View>
      </View>
      <View style={paperStyles.body}>
        {lines.map((raw, idx) => {
          const line = raw.trimEnd();
          if (!line.trim()) return <View key={idx} style={{ height: 6 }} />;
          if (line.startsWith('# ')) return <Text key={idx} style={paperStyles.h1}>{line.slice(2)}</Text>;
          if (line.startsWith('## ')) return <Text key={idx} style={paperStyles.h2}>{line.slice(3)}</Text>;
          if (line.startsWith('- [ ] ') || line.startsWith('- [x] ')) {
            const checked = line.startsWith('- [x] ');
            return <Text key={idx} style={paperStyles.bullet}>• [{checked ? 'x' : ' '}] {line.slice(6)}</Text>;
          }
          if (line.startsWith('- ')) return <Text key={idx} style={paperStyles.bullet}>• {line.slice(2)}</Text>;
          return <Text key={idx} style={paperStyles.para}>{line}</Text>;
        })}
      </View>
      <View style={paperStyles.footer}>
        <Text style={paperStyles.footerText}>PERYTON · {project.code}</Text>
        <Text style={paperStyles.footerText}>{version || 'v1.0'}</Text>
      </View>
    </View>
  );
}

export default function ProjectWorkspaceScreen() {
  const { id = '', tab: initialTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [project, setProject] = useState<ProjectItem | null>(() =>
    id ? getCached<ProjectItem>(`/api/v1/projects/${id}`) ?? null : null
  );
  const [tab, setTab] = useState<ProjTab>(
    initialTab === 'documents' || initialTab === 'tasks' || initialTab === 'deployments' || initialTab === 'details'
      ? initialTab
      : 'milestones'
  );
  const [milestones, setMilestones] = useState<MilestoneItem[]>(() =>
    id ? getCached<MilestoneItem[]>(`/api/v1/projects/${id}/milestones`) ?? [] : []
  );
  const [tasks, setTasks] = useState<TaskItem[]>(() =>
    id ? getCached<TaskItem[]>(`/api/v1/projects/${id}/tasks`) ?? [] : []
  );
  const [deployments, setDeployments] = useState<DeploymentItem[]>(() =>
    id ? getCached<DeploymentItem[]>(`/api/v1/projects/${id}/deployments`) ?? [] : []
  );
  const [documents, setDocuments] = useState<DocumentItem[]>(() =>
    id ? getCached<DocumentItem[]>(`/api/v1/projects/${id}/documents`) ?? [] : []
  );
  const [credentials, setCredentials] = useState<ClientCredential[]>([]);
  const [loading, setLoading] = useState(() =>
    id ? !getCached(`/api/v1/projects/${id}`) : true
  );
  const [refreshing, setRefreshing] = useState(false);

  // Menu & Keyboard
  const [menuOpen, setMenuOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const menuAnim = useRef(new Animated.Value(0)).current;

  // Edit Project fields (Details tab)
  const [pTitle, setPTitle] = useState('');
  const [pCategory, setPCategory] = useState('WEBAPP');
  const [pBudget, setPBudget] = useState('');
  const [pCurrency, setPCurrency] = useState('USD');
  const [pDeadline, setPDeadline] = useState('');
  const [pRepo, setPRepo] = useState('');
  const [pLive, setPLive] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [savingProj, setSavingProj] = useState(false);

  // Sub-item Modal (Milestone / Task / Deployment / Document)
  const [subModal, setSubModal] = useState<'milestones' | 'tasks' | 'deployments' | 'documents' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingSub, setSavingSub] = useState(false);

  const [mTitle, setMTitle] = useState('');
  const [mAmount, setMAmount] = useState('0');
  const [mDue, setMDue] = useState('');
  const [mStatus, setMStatus] = useState<MilestoneItem['status']>('PENDING');
  const [mDesc, setMDesc] = useState('');

  const [tTitle, setTTitle] = useState('');
  const [tStatus, setTStatus] = useState<TaskItem['status']>('TODO');
  const [tPriority, setTPriority] = useState<TaskItem['priority']>('MEDIUM');
  const [tDue, setTDue] = useState('');
  const [tMilestoneId, setTMilestoneId] = useState('');
  const [tNotes, setTNotes] = useState('');

  const [dEnv, setDEnv] = useState<DeploymentItem['environment']>('PROD');
  const [dProvider, setDProvider] = useState('');
  const [dStatus, setDStatus] = useState<DeploymentItem['status']>('ACTIVE');
  const [dUrl, setDUrl] = useState('');
  const [dBranch, setDBranch] = useState('main');
  const [dRegion, setDRegion] = useState('');
  const [dTag, setDTag] = useState('');
  const [dCredId, setDCredId] = useState('');
  const [dNotes, setDNotes] = useState('');

  const [docType, setDocType] = useState<DocumentType>('REQUIREMENTS');
  const [docTitle, setDocTitle] = useState('');
  const [docVersion, setDocVersion] = useState('v1.0');
  const [docContent, setDocContent] = useState('');
  const [docVisible, setDocVisible] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);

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

  const milestoneById = useMemo(
    () => new Map(milestones.map((m) => [m.id, m])),
    [milestones]
  );
  const credById = useMemo(
    () => new Map(credentials.map((c) => [c.id, c])),
    [credentials]
  );

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const proj = await apiFetch<ProjectItem>(`/api/v1/projects/${id}`);
      const [ms, ts, deps, docs, creds] = await Promise.all([
        apiFetch<MilestoneItem[]>(`/api/v1/projects/${id}/milestones`),
        apiFetch<TaskItem[]>(`/api/v1/projects/${id}/tasks`),
        apiFetch<DeploymentItem[]>(`/api/v1/projects/${id}/deployments`),
        apiFetch<DocumentItem[]>(`/api/v1/projects/${id}/documents`),
        apiFetch<ClientCredential[]>(`/api/v1/clients/${proj.client_id}/credentials`).catch(() => []),
      ]);
      setProject(proj);
      setMilestones(ms);
      setTasks(ts);
      setDeployments(deps);
      setDocuments(docs);
      setCredentials(creds);

      setPTitle(proj.title);
      setPCategory(proj.category);
      setPBudget(proj.budget_cents != null ? (proj.budget_cents / 100).toFixed(2) : '');
      setPCurrency(proj.currency);
      setPDeadline(proj.deadline?.slice(0, 10) ?? '');
      setPRepo(proj.repo_url ?? '');
      setPLive(proj.live_url ?? '');
      setPDesc(proj.description ?? '');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load project.', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
    return subscribeRealtime([`/projects/${id}`, '/projects', '/milestones', '/tasks', '/deployments', '/documents', '/credentials'], () => { void load(); });
  }, [id, load]);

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

  const selectTab = (next: ProjTab) => {
    animateLayout();
    setTab(next);
    if (menuOpen) toggleMenu(false);
  };

  useBackStep(menuOpen, () => toggleMenu(false));

  const updateStage = async (nextStage: ProjectItem['stage']) => {
    if (!project || project.stage === nextStage) return;
    try {
      const updated = await apiFetch<ProjectItem>(`/api/v1/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage: nextStage }),
      });
      setProject(updated);
      notify(`Stage updated to ${nextStage}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invalid stage transition.', 'error');
    }
  };

  const saveProjectDetails = async () => {
    if (!project || !pTitle.trim()) {
      notify('Project title is required.', 'error');
      return;
    }
    setSavingProj(true);
    try {
      const budgetNum = Number.parseFloat(pBudget);
      const updated = await apiFetch<ProjectItem>(`/api/v1/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: pTitle.trim(),
          category: pCategory,
          currency: pCurrency,
          budget_cents: Number.isFinite(budgetNum) && budgetNum >= 0 ? Math.round(budgetNum * 100) : null,
          deadline: pDeadline.trim() || null,
          repo_url: pRepo.trim() || null,
          live_url: pLive.trim() || null,
          description: pDesc.trim() || null,
        }),
      });
      setProject(updated);
      Keyboard.dismiss();
      notify('Project details saved.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save project.', 'error');
    } finally {
      setSavingProj(false);
    }
  };

  const deleteProject = () => {
    if (!project) return;
    confirmAction({
      title: 'Delete Project',
      message: `Slide to permanently delete ${project.title}. This cannot be undone.`,
      confirmLabel: 'Slide to Delete',
      kind: 'delete',
      onConfirm: async () => {
        try {
          await apiFetch(`/api/v1/projects/${project.id}`, { method: 'DELETE' });
          notify(`Deleted ${project.title}.`, 'delete');
          router.back();
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
        }
      },
    });
  };

  const openSubForm = (
    kind: 'milestones' | 'tasks' | 'deployments' | 'documents',
    item?: MilestoneItem | TaskItem | DeploymentItem | DocumentItem
  ) => {
    if (!project) return;
    setEditingId(item?.id ?? null);
    if (kind === 'milestones') {
      const m = item as MilestoneItem | undefined;
      setMTitle(m?.title ?? '');
      setMAmount(m ? (m.amount_cents / 100).toFixed(2) : '0');
      setMDue(m?.due_date?.slice(0, 10) ?? '');
      setMStatus(m?.status ?? 'PENDING');
      setMDesc(m?.description ?? '');
    } else if (kind === 'tasks') {
      const t = item as TaskItem | undefined;
      setTTitle(t?.title ?? '');
      setTStatus(t?.status ?? 'TODO');
      setTPriority(t?.priority ?? 'MEDIUM');
      setTDue(t?.due_date?.slice(0, 10) ?? '');
      setTMilestoneId(t?.milestone_id ?? '');
      setTNotes(t?.notes ?? '');
    } else if (kind === 'deployments') {
      const d = item as DeploymentItem | undefined;
      setDEnv(d?.environment ?? 'PROD');
      setDProvider(d?.provider ?? '');
      setDStatus(d?.status ?? 'ACTIVE');
      setDUrl(d?.deploy_url ?? '');
      setDBranch(d?.branch ?? 'main');
      setDRegion(d?.region ?? '');
      setDTag(d?.version_tag ?? '');
      setDCredId(d?.credential_id ?? '');
      setDNotes(d?.notes ?? '');
    } else {
      const doc = item as DocumentItem | undefined;
      const dt = doc?.doc_type ?? 'REQUIREMENTS';
      setDocType(dt);
      setDocTitle(doc?.title ?? buildDocDefaultTitle(dt, project.title));
      setDocVersion(doc?.version ?? 'v1.0');
      setDocContent(doc?.content_markdown ?? buildDocTemplate(dt, project.title, project.code));
      setDocVisible(doc?.client_visible ?? false);
    }
    setSubModal(kind);
  };

  const saveSubItem = async () => {
    if (!project || !subModal) return;
    setSavingSub(true);
    try {
      if (subModal === 'milestones') {
        if (!mTitle.trim()) {
          notify('Milestone title is required.', 'error');
          setSavingSub(false);
          return;
        }
        const payload = {
          title: mTitle.trim(),
          description: mDesc.trim() || null,
          due_date: mDue.trim() || null,
          amount_cents: Math.round((Number.parseFloat(mAmount) || 0) * 100),
          status: mStatus,
        };
        if (editingId) {
          await apiFetch(`/api/v1/projects/${project.id}/milestones/${editingId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          });
        } else {
          await apiFetch(`/api/v1/projects/${project.id}/milestones`, {
            method: 'POST',
            body: JSON.stringify(payload),
          });
        }
        notify('Milestone saved.', 'success');
      } else if (subModal === 'tasks') {
        if (!tTitle.trim()) {
          notify('Task title is required.', 'error');
          setSavingSub(false);
          return;
        }
        const payload = {
          title: tTitle.trim(),
          status: tStatus,
          priority: tPriority,
          due_date: tDue.trim() || null,
          milestone_id: tMilestoneId || null,
          notes: tNotes.trim() || null,
        };
        if (editingId) {
          await apiFetch(`/api/v1/projects/${project.id}/tasks/${editingId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          });
        } else {
          await apiFetch(`/api/v1/projects/${project.id}/tasks`, {
            method: 'POST',
            body: JSON.stringify(payload),
          });
        }
        notify('Task saved.', 'success');
      } else if (subModal === 'deployments') {
        if (!dProvider.trim()) {
          notify('Provider is required.', 'error');
          setSavingSub(false);
          return;
        }
        const payload = {
          environment: dEnv,
          provider: dProvider.trim(),
          status: dStatus,
          deploy_url: dUrl.trim() || null,
          branch: dBranch.trim() || null,
          region: dRegion.trim() || null,
          version_tag: dTag.trim() || null,
          credential_id: dCredId || null,
          notes: dNotes.trim() || null,
        };
        if (editingId) {
          await apiFetch(`/api/v1/deployments/${editingId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          });
        } else {
          await apiFetch(`/api/v1/projects/${project.id}/deployments`, {
            method: 'POST',
            body: JSON.stringify(payload),
          });
        }
        notify('Deployment saved.', 'success');
      } else {
        if (!docTitle.trim()) {
          notify('Document title is required.', 'error');
          setSavingSub(false);
          return;
        }
        const payload = {
          title: docTitle.trim(),
          version: docVersion.trim() || 'v1.0',
          content_markdown: docContent,
          client_visible: docVisible,
        };
        if (editingId) {
          await apiFetch(`/api/v1/documents/${editingId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          });
        } else {
          await apiFetch(`/api/v1/projects/${project.id}/documents`, {
            method: 'POST',
            body: JSON.stringify({ ...payload, doc_type: docType }),
          });
        }
        notify('Document saved.', 'success');
      }
      setSubModal(null);
      Keyboard.dismiss();
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save item.', 'error');
    } finally {
      setSavingSub(false);
    }
  };

  const toggleTask = async (t: TaskItem) => {
    if (!project) return;
    const nextStatus = t.status === 'DONE' ? 'TODO' : 'DONE';
    try {
      await apiFetch(`/api/v1/projects/${project.id}/tasks/${t.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, status: nextStatus } : x)));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update task.', 'error');
    }
  };

  const deleteSubItem = (label: string, endpoint: string) => {
    confirmAction({
      title: 'Delete Item',
      message: `Slide to permanently delete ${label}.`,
      confirmLabel: 'Slide to Delete',
      kind: 'delete',
      onConfirm: async () => {
        try {
          await apiFetch(endpoint, { method: 'DELETE' });
          notify(`Deleted ${label}.`, 'delete');
          await load();
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
        }
      },
    });
  };

  const updateDocumentAction = async (
    doc: DocumentItem,
    body: Record<string, unknown>,
    msg: string
  ) => {
    try {
      await apiFetch(`/api/v1/documents/${doc.id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      notify(msg, 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  };

  const currentSectionLabel = MENU_SECTIONS.find((m) => m.key === tab)?.label ?? 'Milestones';

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <ArrowLeft size={18} color={colors.textPrimary} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>
              {project?.title ?? 'Project Workspace'}
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {project
                ? `${project.code} · ${currentSectionLabel} · ${formatMoney(project.budget_cents ?? 0, project.currency)}`
                : 'Loading...'}
            </Text>
          </View>
          {project && <StatusPill label={project.stage} />}
        </View>

        {loading ? (
          <ActivityIndicator color={colors.blueAqua} style={{ marginTop: 40 }} />
        ) : !project ? (
          <GlassCard style={{ margin: 18 }}>
            <Text style={styles.emptyText}>Project not found.</Text>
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
              {tab !== 'details' && (
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionHeaderTitle}>{currentSectionLabel}</Text>
                  <Pressable onPress={() => openSubForm(tab)} style={styles.addBtn}>
                    <Plus size={14} color="#FFFFFF" weight="bold" />
                    <Text style={styles.addBtnText}>Add</Text>
                  </Pressable>
                </View>
              )}

              {tab === 'milestones' &&
                (milestones.length === 0 ? (
                  <GlassCard>
                    <Text style={styles.emptyText}>No milestones yet.</Text>
                  </GlassCard>
                ) : (
                  milestones.map((m) => (
                    <GlassCard key={m.id}>
                      <View style={styles.rowBetween}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemTitle}>{m.title}</Text>
                          <Text style={styles.metaText}>
                            {formatMoney(m.amount_cents, project.currency)}
                            {m.due_date ? ` · Due ${formatDate(m.due_date)}` : ''}
                          </Text>
                        </View>
                        <StatusPill label={m.status} />
                      </View>
                      {m.description ? <Text style={styles.noteText}>{m.description}</Text> : null}
                      <View style={styles.itemActions}>
                        <Pressable
                          style={styles.smallBtn}
                          onPress={() => openSubForm('milestones', m)}
                        >
                          <PencilSimple size={12} color={colors.blueAqua} />
                          <Text style={styles.smallBtnText}>Edit</Text>
                        </Pressable>
                        <Pressable
                          style={styles.smallBtn}
                          onPress={() =>
                            deleteSubItem(
                              m.title,
                              `/api/v1/projects/${project.id}/milestones/${m.id}`
                            )
                          }
                        >
                          <Trash size={12} color={colors.alertText} />
                          <Text style={[styles.smallBtnText, { color: colors.alertText }]}>
                            Delete
                          </Text>
                        </Pressable>
                      </View>
                    </GlassCard>
                  ))
                ))}

              {tab === 'tasks' &&
                (tasks.length === 0 ? (
                  <GlassCard>
                    <Text style={styles.emptyText}>No tasks yet.</Text>
                  </GlassCard>
                ) : (
                  tasks.map((t) => {
                    const done = t.status === 'DONE';
                    const msName = t.milestone_id ? milestoneById.get(t.milestone_id)?.title : undefined;
                    return (
                      <GlassCard key={t.id}>
                        <Pressable onPress={() => toggleTask(t)} style={styles.taskRow}>
                          {done ? (
                            <CheckSquare size={20} color={colors.healthyText} weight="fill" />
                          ) : (
                            <Square size={20} color={colors.blueAqua} />
                          )}
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.itemTitle, done && styles.taskDone]}>
                              {t.title}
                            </Text>
                            <Text style={styles.metaText}>
                              {t.priority} · {t.status}
                              {msName ? ` · ${msName}` : ''}
                              {t.due_date ? ` · Due ${formatDate(t.due_date)}` : ''}
                            </Text>
                          </View>
                        </Pressable>
                        <View style={styles.itemActions}>
                          <Pressable style={styles.smallBtn} onPress={() => openSubForm('tasks', t)}>
                            <PencilSimple size={12} color={colors.blueAqua} />
                            <Text style={styles.smallBtnText}>Edit</Text>
                          </Pressable>
                          <Pressable
                            style={styles.smallBtn}
                            onPress={() =>
                              deleteSubItem(t.title, `/api/v1/projects/${project.id}/tasks/${t.id}`)
                            }
                          >
                            <Trash size={12} color={colors.alertText} />
                            <Text style={[styles.smallBtnText, { color: colors.alertText }]}>
                              Delete
                            </Text>
                          </Pressable>
                        </View>
                      </GlassCard>
                    );
                  })
                ))}

              {tab === 'deployments' &&
                (deployments.length === 0 ? (
                  <GlassCard>
                    <Text style={styles.emptyText}>No deployments registered.</Text>
                  </GlassCard>
                ) : (
                  deployments.map((dep) => {
                    const linkedCred = dep.credential_id ? credById.get(dep.credential_id) : undefined;
                    return (
                      <GlassCard key={dep.id}>
                        <View style={styles.rowBetween}>
                          <Text style={styles.itemTitle}>
                            {dep.provider} · {dep.environment}
                          </Text>
                          <StatusPill label={dep.status} />
                        </View>
                        <Text style={styles.metaText}>
                          {[dep.branch, dep.region, dep.version_tag].filter(Boolean).join(' · ') ||
                            'No branch metadata'}
                        </Text>
                        {linkedCred && (
                          <Pressable
                            onPress={() =>
                              router.push({
                                pathname: '/clients/[id]',
                                params: { id: project.client_id },
                              } as never)
                            }
                          >
                            <Text style={styles.linkText}>Vault: {linkedCred.label}</Text>
                          </Pressable>
                        )}
                        {dep.deploy_url ? (
                        <Pressable onPress={() => Linking.openURL(dep.deploy_url!)}>
                          <Text style={styles.linkText}>{dep.deploy_url}</Text>
                        </Pressable>
                      ) : null}
                      <View style={styles.itemActions}>
                        <Pressable
                          style={styles.smallBtn}
                          onPress={() => openSubForm('deployments', dep)}
                        >
                          <PencilSimple size={12} color={colors.blueAqua} />
                          <Text style={styles.smallBtnText}>Edit</Text>
                        </Pressable>
                        <Pressable
                          style={styles.smallBtn}
                          onPress={() =>
                            deleteSubItem(dep.provider, `/api/v1/deployments/${dep.id}`)
                          }
                        >
                          <Trash size={12} color={colors.alertText} />
                          <Text style={[styles.smallBtnText, { color: colors.alertText }]}>
                            Delete
                          </Text>
                        </Pressable>
                      </View>
                    </GlassCard>
                    );
                  })
                ))}

              {tab === 'documents' &&
                (documents.length === 0 ? (
                  <GlassCard>
                    <Text style={styles.emptyText}>
                      No documents yet. Tap Add to create a PRD, Proposal, SOW, or NDA.
                    </Text>
                  </GlassCard>
                ) : (
                  documents.map((doc) => (
                    <GlassCard key={doc.id}>
                      <View style={styles.rowBetween}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemTitle}>
                            {doc.title} · {doc.version}
                          </Text>
                          <Text style={styles.metaText}>
                            {doc.client_visible ? 'Shared in Portal' : 'Private Draft'}
                          </Text>
                        </View>
                        <StatusPill label={doc.status} />
                      </View>
                      <View style={styles.itemActions}>
                        <Pressable style={styles.smallBtn} onPress={() => setPreviewDoc(doc)}>
                          <Eye size={13} color={colors.blueAqua} />
                          <Text style={styles.smallBtnText}>Preview</Text>
                        </Pressable>
                        <Pressable
                          style={styles.smallBtn}
                          onPress={() =>
                            void downloadAndSharePdf(
                              `/api/v1/documents/${doc.id}/pdf`,
                              `${doc.title}-${doc.version}.pdf`
                            ).catch((err) =>
                              notify(err instanceof ApiError ? err.message : 'PDF download failed.', 'error')
                            )
                          }
                        >
                          <FilePdf size={13} color={colors.blueAqua} />
                          <Text style={styles.smallBtnText}>PDF</Text>
                        </Pressable>
                        {doc.status === 'DRAFT' && (
                          <>
                            <Pressable
                              style={styles.smallBtn}
                              onPress={() => openSubForm('documents', doc)}
                            >
                              <Text style={styles.smallBtnText}>Edit</Text>
                            </Pressable>
                            <Pressable
                              style={styles.smallBtn}
                              onPress={() =>
                                updateDocumentAction(
                                  doc,
                                  { status: 'SENT', client_visible: true },
                                  'Document sent & shared.'
                                )
                              }
                            >
                              <Text style={styles.smallBtnText}>Mark Sent</Text>
                            </Pressable>
                            <Pressable
                              style={styles.smallBtn}
                              onPress={() => deleteSubItem(doc.title, `/api/v1/documents/${doc.id}`)}
                            >
                              <Text style={[styles.smallBtnText, { color: colors.alertText }]}>
                                Delete
                              </Text>
                            </Pressable>
                          </>
                        )}
                        <Pressable
                          style={styles.smallBtn}
                          onPress={() =>
                            updateDocumentAction(
                              doc,
                              { client_visible: !doc.client_visible },
                              doc.client_visible ? 'Hidden from portal.' : 'Shared to portal.'
                            )
                          }
                        >
                          <Text style={styles.smallBtnText}>
                            {doc.client_visible ? 'Hide' : 'Share'}
                          </Text>
                        </Pressable>
                      </View>
                    </GlassCard>
                  ))
                ))}

              {tab === 'details' && (
                <>
                  <View style={styles.quickActions}>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/clients/[id]',
                          params: { id: project.client_id },
                        } as never)
                      }
                      style={styles.quickBtn}
                    >
                      <UsersThree size={15} color={colors.blueAqua} />
                      <Text style={styles.quickBtnText}>Customer Workspace</Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        router.navigate(
                          `/(tabs)/invoices?create=1&client=${project.client_id}&project=${project.id}` as never
                        )
                      }
                      style={styles.quickBtn}
                    >
                      <Receipt size={15} color={colors.blueElectric} />
                      <Text style={styles.quickBtnText}>Create Invoice</Text>
                    </Pressable>
                  </View>

                  <GlassCard variant="frosted">
                    <Text style={styles.fieldLabel}>Pipeline Stage</Text>
                    <View style={styles.chipRow}>
                      {PROJECT_STAGES.map((st) => (
                        <Pressable
                          key={st}
                          onPress={() => updateStage(st)}
                          style={[styles.chip, project.stage === st && styles.chipActive]}
                        >
                          <Text
                            style={[styles.chipText, project.stage === st && styles.chipTextActive]}
                          >
                            {st}
                          </Text>
                        </Pressable>
                      ))}
                    </View>

                    <Text style={styles.fieldLabel}>Title *</Text>
                    <TextInput value={pTitle} onChangeText={setPTitle} style={styles.input} />
                    <Text style={styles.fieldLabel}>Category</Text>
                    <View style={styles.chipRow}>
                      {PROJECT_CATEGORIES.map((cat) => (
                        <Pressable
                          key={cat}
                          onPress={() => setPCategory(cat)}
                          style={[styles.chip, pCategory === cat && styles.chipActive]}
                        >
                          <Text
                            style={[styles.chipText, pCategory === cat && styles.chipTextActive]}
                          >
                            {cat}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <Text style={styles.fieldLabel}>Budget ({pCurrency})</Text>
                    <TextInput
                      value={pBudget}
                      onChangeText={setPBudget}
                      keyboardType="decimal-pad"
                      style={styles.input}
                    />
                    <Text style={styles.fieldLabel}>Currency</Text>
                    <View style={styles.chipRow}>
                      {CURRENCIES.map((cur) => (
                        <Pressable
                          key={cur}
                          onPress={() => setPCurrency(cur)}
                          style={[styles.chip, pCurrency === cur && styles.chipActive]}
                        >
                          <Text
                            style={[styles.chipText, pCurrency === cur && styles.chipTextActive]}
                          >
                            {cur}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <Text style={styles.fieldLabel}>Deadline (YYYY-MM-DD)</Text>
                    <TextInput value={pDeadline} onChangeText={setPDeadline} style={styles.input} />
                    <Text style={styles.fieldLabel}>Repository URL</Text>
                    <TextInput
                      value={pRepo}
                      onChangeText={setPRepo}
                      autoCapitalize="none"
                      style={styles.input}
                    />
                    <Text style={styles.fieldLabel}>Live URL</Text>
                    <TextInput
                      value={pLive}
                      onChangeText={setPLive}
                      autoCapitalize="none"
                      style={styles.input}
                    />
                    <Text style={styles.fieldLabel}>Description</Text>
                    <TextInput
                      value={pDesc}
                      onChangeText={setPDesc}
                      multiline
                      style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
                    />

                    <Pressable
                      onPress={saveProjectDetails}
                      disabled={savingProj}
                      style={[styles.primaryBtn, { marginTop: 14 }]}
                    >
                      <Text style={styles.primaryBtnText}>
                        {savingProj ? 'Saving...' : 'Save Project Details'}
                      </Text>
                    </Pressable>
                    <Pressable onPress={deleteProject} style={styles.dangerBtn}>
                      <Trash size={15} color={colors.alertText} />
                      <Text style={styles.dangerBtnText}>Delete Project</Text>
                    </Pressable>
                  </GlassCard>
                </>
              )}
            </FadeSwitch>
          </ScrollView>
        )}
      </SafeAreaView>

      {/* Bottom-Right Three-Dots Menu for All Project Sections */}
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
            </Animated.View>
          )}
          <Pressable
            onPress={() => toggleMenu()}
            accessibilityLabel="Project menu"
            style={[styles.menuFab, menuOpen && styles.menuFabActive]}
          >
            <DotsThree size={24} color="#FFFFFF" weight="bold" />
          </Pressable>
        </View>
      )}

      {/* Sub-Item Add / Edit Modal */}
      <Modal
        visible={Boolean(subModal)}
        transparent
        animationType="slide"
        onRequestClose={() => setSubModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <GlassCard variant="frosted" style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>
                {editingId ? 'Edit' : 'Add'}{' '}
                {subModal === 'milestones'
                  ? 'Milestone'
                  : subModal === 'tasks'
                    ? 'Task'
                    : subModal === 'deployments'
                      ? 'Deployment'
                      : 'Document'}
              </Text>
              <Pressable onPress={() => setSubModal(null)} style={styles.iconBtn}>
                <X size={18} color={colors.textPrimary} />
              </Pressable>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              style={styles.modalBody}
              showsVerticalScrollIndicator={false}
            >
              {subModal === 'milestones' && (
                <>
                  <Text style={styles.fieldLabel}>Title *</Text>
                  <TextInput value={mTitle} onChangeText={setMTitle} style={styles.input} />
                  <Text style={styles.fieldLabel}>Amount ({project?.currency ?? 'USD'})</Text>
                  <TextInput
                    value={mAmount}
                    onChangeText={setMAmount}
                    keyboardType="decimal-pad"
                    style={styles.input}
                  />
                  <Text style={styles.fieldLabel}>Due Date (YYYY-MM-DD)</Text>
                  <TextInput value={mDue} onChangeText={setMDue} style={styles.input} />
                  <Text style={styles.fieldLabel}>Status</Text>
                  <View style={styles.chipRow}>
                    {(['PENDING', 'IN_PROGRESS', 'COMPLETED'] as const).map((st) => (
                      <Pressable
                        key={st}
                        onPress={() => setMStatus(st)}
                        style={[styles.chip, mStatus === st && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, mStatus === st && styles.chipTextActive]}>
                          {st}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.fieldLabel}>Description</Text>
                  <TextInput
                    value={mDesc}
                    onChangeText={setMDesc}
                    multiline
                    style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
                  />
                </>
              )}

              {subModal === 'tasks' && (
                <>
                  <Text style={styles.fieldLabel}>Title *</Text>
                  <TextInput value={tTitle} onChangeText={setTTitle} style={styles.input} />
                  <Text style={styles.fieldLabel}>Status</Text>
                  <View style={styles.chipRow}>
                    {(['TODO', 'DOING', 'DONE'] as const).map((st) => (
                      <Pressable
                        key={st}
                        onPress={() => setTStatus(st)}
                        style={[styles.chip, tStatus === st && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, tStatus === st && styles.chipTextActive]}>
                          {st}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.fieldLabel}>Priority</Text>
                  <View style={styles.chipRow}>
                    {(['LOW', 'MEDIUM', 'HIGH'] as const).map((pr) => (
                      <Pressable
                        key={pr}
                        onPress={() => setTPriority(pr)}
                        style={[styles.chip, tPriority === pr && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, tPriority === pr && styles.chipTextActive]}>
                          {pr}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.fieldLabel}>Due Date (YYYY-MM-DD)</Text>
                  <TextInput value={tDue} onChangeText={setTDue} style={styles.input} />
                  {milestones.length > 0 && (
                    <>
                      <Text style={styles.fieldLabel}>Milestone</Text>
                      <View style={styles.chipRow}>
                        <Pressable
                          onPress={() => setTMilestoneId('')}
                          style={[styles.chip, !tMilestoneId && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, !tMilestoneId && styles.chipTextActive]}>
                            None
                          </Text>
                        </Pressable>
                        {milestones.map((m) => (
                          <Pressable
                            key={m.id}
                            onPress={() => setTMilestoneId(m.id)}
                            style={[styles.chip, tMilestoneId === m.id && styles.chipActive]}
                          >
                            <Text
                              style={[
                                styles.chipText,
                                tMilestoneId === m.id && styles.chipTextActive,
                              ]}
                            >
                              {m.title}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </>
                  )}
                  <Text style={styles.fieldLabel}>Notes</Text>
                  <TextInput
                    value={tNotes}
                    onChangeText={setTNotes}
                    multiline
                    style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
                  />
                </>
              )}

              {subModal === 'deployments' && (
                <>
                  <Text style={styles.fieldLabel}>Environment</Text>
                  <View style={styles.chipRow}>
                    {(['DEV', 'STAGING', 'PROD'] as const).map((env) => (
                      <Pressable
                        key={env}
                        onPress={() => setDEnv(env)}
                        style={[styles.chip, dEnv === env && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, dEnv === env && styles.chipTextActive]}>
                          {env}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.fieldLabel}>Provider *</Text>
                  <TextInput value={dProvider} onChangeText={setDProvider} style={styles.input} />
                  <Text style={styles.fieldLabel}>Status</Text>
                  <View style={styles.chipRow}>
                    {(['ACTIVE', 'MAINTENANCE', 'DOWN', 'ARCHIVED'] as const).map((st) => (
                      <Pressable
                        key={st}
                        onPress={() => setDStatus(st)}
                        style={[styles.chip, dStatus === st && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, dStatus === st && styles.chipTextActive]}>
                          {st}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.fieldLabel}>Deployment URL</Text>
                  <TextInput
                    value={dUrl}
                    onChangeText={setDUrl}
                    autoCapitalize="none"
                    style={styles.input}
                  />
                  <Text style={styles.fieldLabel}>Branch</Text>
                  <TextInput value={dBranch} onChangeText={setDBranch} style={styles.input} />
                  <Text style={styles.fieldLabel}>Region</Text>
                  <TextInput value={dRegion} onChangeText={setDRegion} style={styles.input} />
                  <Text style={styles.fieldLabel}>Version Tag</Text>
                  <TextInput value={dTag} onChangeText={setDTag} style={styles.input} />
                  {credentials.length > 0 && (
                    <>
                      <Text style={styles.fieldLabel}>Linked Vault Credential</Text>
                      <View style={styles.chipRow}>
                        <Pressable
                          onPress={() => setDCredId('')}
                          style={[styles.chip, !dCredId && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, !dCredId && styles.chipTextActive]}>
                            None
                          </Text>
                        </Pressable>
                        {credentials.map((c) => (
                          <Pressable
                            key={c.id}
                            onPress={() => setDCredId(c.id)}
                            style={[styles.chip, dCredId === c.id && styles.chipActive]}
                          >
                            <Text
                              style={[
                                styles.chipText,
                                dCredId === c.id && styles.chipTextActive,
                              ]}
                            >
                              {c.label}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </>
                  )}
                  <Text style={styles.fieldLabel}>Notes</Text>
                  <TextInput
                    value={dNotes}
                    onChangeText={setDNotes}
                    multiline
                    style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
                  />
                </>
              )}

              {subModal === 'documents' && project && (
                <>
                  {!editingId && (
                    <>
                      <Text style={styles.fieldLabel}>Document Type</Text>
                      <View style={styles.chipRow}>
                        {DOC_TYPES.map((dt) => (
                          <Pressable
                            key={dt.value}
                            onPress={() => {
                              setDocType(dt.value);
                              setDocTitle(buildDocDefaultTitle(dt.value, project.title));
                              setDocContent(
                                buildDocTemplate(dt.value, project.title, project.code)
                              );
                            }}
                            style={[styles.chip, docType === dt.value && styles.chipActive]}
                          >
                            <Text
                              style={[
                                styles.chipText,
                                docType === dt.value && styles.chipTextActive,
                              ]}
                            >
                              {dt.label}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </>
                  )}
                  <Text style={styles.fieldLabel}>Document Title *</Text>
                  <TextInput value={docTitle} onChangeText={setDocTitle} style={styles.input} />
                  <Text style={styles.fieldLabel}>Version *</Text>
                  <TextInput value={docVersion} onChangeText={setDocVersion} style={styles.input} />
                  <Text style={styles.fieldLabel}>Content (Markdown)</Text>
                  <TextInput
                    value={docContent}
                    onChangeText={setDocContent}
                    multiline
                    style={[styles.input, { minHeight: 150, textAlignVertical: 'top' }]}
                  />
                  <Pressable
                    onPress={() => setDocVisible((v) => !v)}
                    style={styles.checkRow}
                  >
                    {docVisible ? (
                      <CheckSquare size={18} color={colors.blueAqua} weight="fill" />
                    ) : (
                      <Square size={18} color={colors.textSecondary} />
                    )}
                    <Text style={styles.checkLabel}>Visible in Client Portal</Text>
                  </Pressable>
                  <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Live 1:1 Paper Preview</Text>
                  <DocumentPaperView
                    project={project}
                    docType={docType}
                    title={docTitle}
                    version={docVersion}
                    status="DRAFT"
                    content={docContent}
                  />
                </>
              )}

              <Pressable
                onPress={saveSubItem}
                disabled={savingSub}
                style={[styles.primaryBtn, { marginTop: 14 }]}
              >
                <Text style={styles.primaryBtnText}>
                  {savingSub ? 'Saving...' : 'Save Changes'}
                </Text>
              </Pressable>
            </ScrollView>
          </GlassCard>
        </View>
      </Modal>

      {/* Saved Document 1:1 Preview Modal */}
      <Modal
        visible={Boolean(previewDoc && project)}
        transparent
        animationType="slide"
        onRequestClose={() => setPreviewDoc(null)}
      >
        <View style={styles.modalBackdrop}>
          <GlassCard variant="frosted" style={styles.modalCard}>
            <View style={styles.modalHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  {previewDoc?.title} ({previewDoc?.version})
                </Text>
                <Text style={styles.modalSub}>{project?.code} · 1:1 Document Preview</Text>
              </View>
              <View style={styles.rowActions}>
                {previewDoc && (
                  <Pressable
                    onPress={() =>
                      Share.share({
                        title: previewDoc.title,
                        message: previewDoc.content_markdown,
                      })
                    }
                    style={styles.iconBtn}
                  >
                    <ShareNetwork size={15} color={colors.blueAqua} />
                  </Pressable>
                )}
                <Pressable onPress={() => setPreviewDoc(null)} style={styles.iconBtn}>
                  <X size={18} color={colors.textPrimary} />
                </Pressable>
              </View>
            </View>
            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              {previewDoc && project && (
                <DocumentPaperView
                  project={project}
                  docType={previewDoc.doc_type}
                  title={previewDoc.title}
                  version={previewDoc.version}
                  status={previewDoc.status}
                  content={previewDoc.content_markdown}
                />
              )}
            </ScrollView>
          </GlassCard>
        </View>
      </Modal>
    </View>
  );
}

const paperStyles = StyleSheet.create({
  paper: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(112, 184, 255, 0.35)',
  },
  banner: {
    backgroundColor: '#060E24',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  brand: { fontFamily: fonts.display, fontSize: 15, letterSpacing: 2, color: '#FFFFFF' },
  bannerSub: { fontFamily: fonts.tech, fontSize: 9, color: '#99CCFF', marginTop: 2 },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(0, 127, 255, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(112, 184, 255, 0.45)',
  },
  pillText: { fontFamily: fonts.sansSemiBold, fontSize: 10, color: '#CFE8FF' },
  accent: { height: 4, backgroundColor: '#007FFF' },
  metaCard: {
    margin: 12,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#F4F7FC',
    borderWidth: 1,
    borderColor: '#D9E4F5',
  },
  metaRow: { flexDirection: 'row', gap: 10 },
  metaKey: { fontFamily: fonts.sansSemiBold, fontSize: 9, color: '#5B6C88' },
  metaVal: { fontFamily: fonts.sansSemiBold, fontSize: 11, color: '#060E24', marginTop: 2 },
  body: { paddingHorizontal: 12, paddingBottom: 12 },
  h1: {
    fontFamily: fonts.sansBold,
    fontSize: 14,
    color: '#060E24',
    borderBottomWidth: 1.5,
    borderBottomColor: '#007FFF',
    paddingBottom: 4,
    marginBottom: 6,
  },
  h2: { fontFamily: fonts.sansBold, fontSize: 12, color: '#0F52BA', marginTop: 8, marginBottom: 3 },
  bullet: { fontFamily: fonts.sans, fontSize: 11, color: '#1C273D', lineHeight: 16, paddingLeft: 6 },
  para: { fontFamily: fonts.sans, fontSize: 11, color: '#1C273D', lineHeight: 16 },
  footer: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#F9FBFF',
    borderTopWidth: 1,
    borderTopColor: '#E6EDF8',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  footerText: { fontFamily: fonts.tech, fontSize: 9, color: '#6B7C98' },
});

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
  scroll: { paddingHorizontal: 18, paddingBottom: 100, gap: 12 },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionHeaderTitle: { fontFamily: fonts.sansSemiBold, fontSize: 15, color: colors.textPrimary },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.blueAzure,
  },
  addBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: '#FFFFFF' },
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
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  itemTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.textPrimary },
  metaText: { fontFamily: fonts.tech, fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  noteText: { fontFamily: fonts.sans, fontSize: 12, color: colors.textPrimary, marginTop: 6 },
  linkText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.blueAqua, marginTop: 4 },
  emptyText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: 10 },
  itemActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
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
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  taskDone: { textDecorationLine: 'line-through', color: colors.textMuted },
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
  chipTextActive: { color: '#FFFFFF' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  checkLabel: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textPrimary },
  primaryBtn: {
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
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(4, 6, 13, 0.35)',
  },
  menuCluster: { position: 'absolute', right: 22, alignItems: 'flex-end', gap: 10 },
  menuCard: {
    minWidth: 204,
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
  menuFabActive: { backgroundColor: colors.blueAzure, borderColor: colors.blueAqua },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(4,6,13,0.78)', justifyContent: 'center', padding: 16 },
  modalCard: { width: '100%', maxHeight: '90%' },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 },
  modalTitle: { fontFamily: fonts.sansSemiBold, fontSize: 17, color: colors.textPrimary },
  modalSub: { fontFamily: fonts.tech, fontSize: 10, color: colors.blueAqua, marginTop: 2 },
  modalBody: { maxHeight: 480 },
});
