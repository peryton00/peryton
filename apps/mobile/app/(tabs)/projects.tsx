import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Animated,
  Keyboard,
  Modal,
  PanResponder,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  FadersHorizontal,
  Kanban,
  ListBullets,
  MagnifyingGlass,
  Plus,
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
  type ProjectItem,
  subscribeRealtime,
} from '@/lib/api';
import { SkeletonList } from '@/components/Skeleton';
import {
  CURRENCIES,
  PROJECT_CATEGORIES,
  PROJECT_STAGES,
  formatDate,
} from '@/lib/format';
import { colors, fonts, radii } from '@/theme/tokens';

const STAGE_FILTERS = ['ALL', ...PROJECT_STAGES] as const;

export default function ProjectsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    create?: string;
    createDoc?: string;
    client?: string;
    category?: string;
  }>();
  const [projects, setProjects] = useState<ProjectItem[]>(() => getCached<ProjectItem[]>('/api/v1/projects') ?? []);
  const [clients, setClients] = useState<ClientItem[]>(() => getCached<ClientItem[]>('/api/v1/clients') ?? []);
  const [loading, setLoading] = useState(() => !getCached('/api/v1/projects'));
  const [query, setQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [filterOpen, setFilterOpen] = useState(false);

  useBackStep(filterOpen, () => {
    animateLayout();
    setFilterOpen(false);
  });
  const [viewMode, setViewMode] = useState<'board' | 'list'>('board');
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Long-press drag-and-drop state
  const [dragProj, setDragProj] = useState<ProjectItem | null>(null);
  const [dropStage, setDropStage] = useState<ProjectItem['stage'] | null>(null);
  const dragPos = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const colRefs = useRef<Partial<Record<ProjectItem['stage'], ComponentRef<typeof View> | null>>>({});
  const colRectsRef = useRef<
    Partial<Record<ProjectItem['stage'], { x: number; y: number; w: number; h: number }>>
  >({});
  const dropStageRef = useRef<ProjectItem['stage'] | null>(null);
  const dragActiveRef = useRef(false);

  // Create project modal
  const [projFormOpen, setProjFormOpen] = useState(false);
  const [pClientId, setPClientId] = useState('');
  const [pTitle, setPTitle] = useState('');
  const [pCategory, setPCategory] = useState<string>('WEBAPP');
  const [pStage, setPStage] = useState<ProjectItem['stage']>('LEAD');
  const [pBudget, setPBudget] = useState('');
  const [pCurrency, setPCurrency] = useState('USD');
  const [pDeadline, setPDeadline] = useState('');
  const [pRepo, setPRepo] = useState('');
  const [pLive, setPLive] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [savingProj, setSavingProj] = useState(false);

  const load = useCallback(async () => {
    try {
      const [projList, clientList] = await Promise.all([
        apiFetch<ProjectItem[]>('/api/v1/projects'),
        apiFetch<ClientItem[]>('/api/v1/clients'),
      ]);
      setProjects(projList);
      setClients(clientList);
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
    return subscribeRealtime(['/projects', '/clients'], load);
  }, [load]);

  const openProjectForm = useCallback(
    (prefillClientId?: string) => {
      const targetClient =
        (prefillClientId ? clients.find((c) => c.id === prefillClientId) : undefined) ?? clients[0];
      setPClientId(targetClient?.id ?? '');
      setPTitle('');
      setPCategory('WEBAPP');
      setPStage('LEAD');
      setPBudget('');
      setPCurrency(targetClient?.currency ?? 'USD');
      setPDeadline('');
      setPRepo('');
      setPLive('');
      setPDesc('');
      setProjFormOpen(true);
    },
    [clients]
  );

  useEffect(() => {
    if (params.create === '1') {
      openProjectForm(params.client);
      router.setParams({ create: undefined, client: undefined });
    } else if (params.createDoc === '1' && projects.length > 0) {
      router.push({
        pathname: '/projects/[id]',
        params: { id: projects[0].id, tab: 'documents' },
      } as never);
      router.setParams({ createDoc: undefined });
    } else if (params.category) {
      setCategoryFilter(params.category);
      router.setParams({ category: undefined });
    }
  }, [params.create, params.createDoc, params.client, params.category, projects, router, openProjectForm]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (stageFilter !== 'ALL' && p.stage !== stageFilter) return false;
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.client_name ?? '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [projects, query, stageFilter, categoryFilter]);

  const projectsByStage = useMemo(() => {
    const grouped: Record<string, ProjectItem[]> = {};
    for (const st of PROJECT_STAGES) grouped[st] = [];
    for (const p of filtered) (grouped[p.stage] ??= []).push(p);
    return grouped;
  }, [filtered]);

  const updateStage = useCallback(async (proj: ProjectItem, nextStage: ProjectItem['stage']) => {
    if (proj.stage === nextStage) return;
    setProjects((prev) => prev.map((p) => (p.id === proj.id ? { ...p, stage: nextStage } : p)));
    try {
      const updated = await apiFetch<ProjectItem>(`/api/v1/projects/${proj.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage: nextStage }),
      });
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      notify(`Moved ${proj.code} to ${nextStage}.`, 'success');
    } catch (err) {
      setProjects((prev) => prev.map((p) => (p.id === proj.id ? proj : p)));
      notify(err instanceof Error ? err.message : 'Invalid stage transition.', 'error');
    }
  }, []);

  const measureColumns = useCallback(() => {
    PROJECT_STAGES.forEach((st) => {
      const node = colRefs.current[st];
      if (!node) return;
      node.measureInWindow((x: number, y: number, w: number, h: number) => {
        colRectsRef.current[st] = { x, y, w, h };
      });
    });
  }, []);

  const hitTestStage = useCallback((px: number, py: number): ProjectItem['stage'] | null => {
    for (const st of PROJECT_STAGES) {
      const r = colRectsRef.current[st];
      if (r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
        return st;
      }
    }
    return null;
  }, []);

  const beginLongPressDrag = useCallback(
    (proj: ProjectItem) => {
      measureColumns();
      dragActiveRef.current = true;
      dropStageRef.current = proj.stage;
      setDropStage(proj.stage);
      setDragProj(proj);
    },
    [measureColumns]
  );

  const makeCardResponder = useCallback(
    (proj: ProjectItem) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: () => dragActiveRef.current,
        onPanResponderTerminationRequest: () => !dragActiveRef.current,
        onPanResponderMove: (e) => {
          if (!dragActiveRef.current) return;
          const { pageX, pageY } = e.nativeEvent;
          dragPos.setValue({ x: pageX - 78, y: pageY - 38 });
          const next = hitTestStage(pageX, pageY);
          if (next !== dropStageRef.current) {
            dropStageRef.current = next;
            setDropStage(next);
          }
        },
        onPanResponderRelease: () => {
          if (!dragActiveRef.current) return;
          const target = dropStageRef.current;
          dragActiveRef.current = false;
          setDragProj(null);
          setDropStage(null);
          dropStageRef.current = null;
          if (target && target !== proj.stage) {
            void updateStage(proj, target);
          }
        },
        onPanResponderTerminate: () => {
          dragActiveRef.current = false;
          setDragProj(null);
          setDropStage(null);
          dropStageRef.current = null;
        },
      }),
    [dragPos, hitTestStage, updateStage]
  );

  const saveProject = async () => {
    if (!pTitle.trim() || !pClientId) {
      notify('Client and project title are required.', 'error');
      return;
    }
    setSavingProj(true);
    try {
      const budgetNum = Number.parseFloat(pBudget);
      const created = await apiFetch<ProjectItem>('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          client_id: pClientId,
          title: pTitle.trim(),
          category: pCategory,
          stage: pStage,
          currency: pCurrency,
          budget_cents:
            Number.isFinite(budgetNum) && budgetNum >= 0 ? Math.round(budgetNum * 100) : null,
          deadline: pDeadline.trim() || null,
          repo_url: pRepo.trim() || null,
          live_url: pLive.trim() || null,
          description: pDesc.trim() || null,
        }),
      });
      setProjFormOpen(false);
      Keyboard.dismiss();
      notify(`${created.title} created.`, 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create project.', 'error');
    } finally {
      setSavingProj(false);
    }
  };

  const openProjectScreen = (proj: ProjectItem) => {
    Keyboard.dismiss();
    router.push({ pathname: '/projects/[id]', params: { id: proj.id } } as never);
  };

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScrollView
          scrollEnabled={!dragProj}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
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
        >
          <ScreenHeader
            title="PROJECTS"
            subtitle="Hold card to drag · Tap to open"
            offline={offline}
            right={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Pressable
                  onPress={() => {
                    animateLayout();
                    setViewMode((m) => (m === 'board' ? 'list' : 'board'));
                  }}
                  style={styles.iconBtn}
                  accessibilityLabel="Toggle board or list view"
                >
                  {viewMode === 'board' ? (
                    <ListBullets size={16} color={colors.blueAqua} />
                  ) : (
                    <Kanban size={16} color={colors.blueAqua} />
                  )}
                </Pressable>
                <Pressable onPress={() => openProjectForm()} style={styles.addBtn}>
                  <Plus size={15} color={colors.textPrimary} weight="bold" />
                  <Text style={styles.addBtnText}>New</Text>
                </Pressable>
              </View>
            }
          />

          {/* Compact Search Pill with integrated Filter inside */}
          <View style={styles.searchPill}>
            <MagnifyingGlass size={16} color={colors.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search projects..."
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
                (stageFilter !== 'ALL' || categoryFilter !== 'ALL') && styles.insideFilterBtnActive,
              ]}
            >
              <FadersHorizontal
                size={14}
                color={stageFilter !== 'ALL' || categoryFilter !== 'ALL' ? '#FFFFFF' : colors.blueAqua}
              />
              {(stageFilter !== 'ALL' || categoryFilter !== 'ALL') && (
                <Text style={styles.insideFilterText}>
                  {stageFilter !== 'ALL' ? stageFilter : categoryFilter}
                </Text>
              )}
            </Pressable>
          </View>

          {filterOpen && (
            <View style={styles.filterDropdown}>
              {STAGE_FILTERS.map((st) => (
                <Pressable
                  key={st}
                  onPress={() => {
                    animateLayout();
                    setStageFilter(st);
                    setFilterOpen(false);
                  }}
                  style={[styles.chip, stageFilter === st && styles.chipActive]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      stageFilter === st && styles.chipTextActive,
                    ]}
                  >
                    {st}
                  </Text>
                </Pressable>
              ))}
              {categoryFilter !== 'ALL' && (
                <Pressable
                  onPress={() => {
                    animateLayout();
                    setCategoryFilter('ALL');
                    setFilterOpen(false);
                  }}
                  style={[styles.chip, styles.chipActive]}
                >
                  <Text style={[styles.chipText, styles.chipTextActive]}>
                    {categoryFilter} ×
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          <FadeSwitch animKey={viewMode} style={{ gap: 12 }}>
            {loading && projects.length === 0 ? (
              <SkeletonList count={4} />
            ) : viewMode === 'board' ? (
              <View style={styles.boardWrap}>
                {PROJECT_STAGES.filter((st) => stageFilter === 'ALL' || stageFilter === st).map(
                  (st) => {
                    const stageItems = projectsByStage[st] ?? [];
                    const isDropTarget = Boolean(dragProj) && dropStage === st;
                    return (
                      <View
                        key={st}
                        ref={(el) => {
                          colRefs.current[st] = el;
                        }}
                        collapsable={false}
                        style={styles.boardColSlot}
                      >
                        <GlassCard
                          variant="frosted"
                          style={[styles.boardCol, isDropTarget && styles.boardColDropActive]}
                        >
                          <View style={styles.boardColHead}>
                            <Text style={styles.boardColTitle}>{st}</Text>
                            <Text style={styles.boardColCount}>{stageItems.length}</Text>
                          </View>
                          {stageItems.length === 0 ? (
                            <Text style={styles.boardEmpty}>
                              {isDropTarget ? `Drop to ${st}` : 'No projects'}
                            </Text>
                          ) : (
                            stageItems.map((proj) => {
                              const isDragging = dragProj?.id === proj.id;
                              const responder = makeCardResponder(proj);
                              return (
                                <View
                                  key={proj.id}
                                  {...responder.panHandlers}
                                >
                                  <Pressable
                                    delayLongPress={200}
                                    onLongPress={(e) => {
                                      dragPos.setValue({
                                        x: e.nativeEvent.pageX - 78,
                                        y: e.nativeEvent.pageY - 38,
                                      });
                                      beginLongPressDrag(proj);
                                    }}
                                    onPress={() => openProjectScreen(proj)}
                                    style={[styles.boardCard, isDragging && styles.boardCardGhost]}
                                  >
                                    <View style={styles.cardTop}>
                                      <Text style={styles.codeText}>{proj.code}</Text>
                                      <Text style={styles.catTag}>{proj.category}</Text>
                                    </View>
                                    <Text style={styles.boardProjTitle} numberOfLines={1}>
                                      {proj.title}
                                    </Text>
                                    <Text style={styles.metaText}>
                                      {proj.budget_cents != null
                                        ? formatMoney(proj.budget_cents, proj.currency)
                                        : 'Scope TBD'}
                                    </Text>
                                  </Pressable>
                                </View>
                              );
                            })
                          )}
                        </GlassCard>
                      </View>
                    );
                  }
                )}
              </View>
            ) : (
              <>
                {filtered.map((proj) => (
                  <Pressable key={proj.id} onPress={() => openProjectScreen(proj)}>
                    <GlassCard>
                      <View style={styles.cardTop}>
                        <Text style={styles.codeText}>{proj.code}</Text>
                        <StatusPill label={proj.stage} />
                      </View>
                      <Text style={styles.projectTitle}>{proj.title}</Text>
                      <Text style={styles.clientSub}>
                        {proj.client_name ? `${proj.client_name} · ` : ''}
                        {proj.category}
                      </Text>
                      <View style={styles.cardFoot}>
                        <Text style={styles.metaText}>
                          {proj.budget_cents != null
                            ? formatMoney(proj.budget_cents, proj.currency)
                            : 'Scope TBD'}
                        </Text>
                        <Text style={styles.metaText}>
                          {proj.deadline ? `Due ${formatDate(proj.deadline)}` : 'No deadline'}
                        </Text>
                      </View>
                    </GlassCard>
                  </Pressable>
                ))}
                {filtered.length === 0 && (
                  <GlassCard>
                    <Text style={styles.emptyText}>No projects match your filter.</Text>
                  </GlassCard>
                )}
              </>
            )}
          </FadeSwitch>
        </ScrollView>

        {/* Floating Long-Press Drag Card */}
        {dragProj && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.floatingDragCard,
              {
                transform: [
                  ...dragPos.getTranslateTransform(),
                  { scale: 1.05 },
                  { rotate: '1.4deg' },
                ],
              },
            ]}
          >
            <Text style={styles.codeText}>{dragProj.code}</Text>
            <Text style={styles.boardProjTitle} numberOfLines={1}>
              {dragProj.title}
            </Text>
            <Text style={styles.metaText}>
              {dragProj.budget_cents != null
                ? formatMoney(dragProj.budget_cents, dragProj.currency)
                : 'Scope TBD'}
            </Text>
          </Animated.View>
        )}

        {/* Create Project Modal */}
        <Modal
          visible={projFormOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setProjFormOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <GlassCard variant="frosted" style={styles.modalCard}>
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>New Project</Text>
                <Pressable onPress={() => setProjFormOpen(false)} style={styles.iconBtn}>
                  <X size={18} color={colors.textPrimary} />
                </Pressable>
              </View>
              <ScrollView
                keyboardShouldPersistTaps="handled"
                style={styles.modalBody}
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.fieldLabel}>Client *</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.chipRow}>
                    {clients.map((c) => (
                      <Pressable
                        key={c.id}
                        onPress={() => {
                          setPClientId(c.id);
                          if (c.currency) setPCurrency(c.currency);
                        }}
                        style={[styles.chip, pClientId === c.id && styles.chipActive]}
                      >
                        <Text
                          style={[styles.chipText, pClientId === c.id && styles.chipTextActive]}
                        >
                          {c.name}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>
                <Text style={styles.fieldLabel}>Project Title *</Text>
                <TextInput
                  value={pTitle}
                  onChangeText={setPTitle}
                  placeholder="e.g. Hotel CRM & Booking Portal"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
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
                <Text style={styles.fieldLabel}>Stage</Text>
                <View style={styles.chipRow}>
                  {PROJECT_STAGES.map((st) => (
                    <Pressable
                      key={st}
                      onPress={() => setPStage(st)}
                      style={[styles.chip, pStage === st && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, pStage === st && styles.chipTextActive]}>
                        {st}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.fieldLabel}>Budget ({pCurrency})</Text>
                <TextInput
                  value={pBudget}
                  onChangeText={setPBudget}
                  placeholder="0.00"
                  placeholderTextColor={colors.textMuted}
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
                <TextInput
                  value={pDeadline}
                  onChangeText={setPDeadline}
                  placeholder="2026-12-31"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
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
                  onPress={saveProject}
                  disabled={savingProj}
                  style={[styles.primaryBtn, { marginTop: 14 }]}
                >
                  <Text style={styles.primaryBtnText}>
                    {savingProj ? 'Creating...' : 'Create Project'}
                  </Text>
                </Pressable>
              </ScrollView>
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
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  insideFilterBtnActive: { backgroundColor: colors.blueAzure },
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
  boardWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  boardColSlot: { flexGrow: 1, flexBasis: '47%', minWidth: 155 },
  boardCol: { flex: 1, padding: 12, gap: 8 },
  boardColDropActive: {
    borderColor: colors.blueElectric,
    backgroundColor: 'rgba(0, 127, 255, 0.18)',
  },
  boardColHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.glassBorder,
  },
  boardColTitle: { fontFamily: fonts.tech, fontSize: 10, color: colors.textSecondary },
  boardColCount: { fontFamily: fonts.tech, fontSize: 11, color: colors.blueElectric },
  boardEmpty: { fontFamily: fonts.sans, fontSize: 11, color: colors.textMuted, paddingVertical: 8 },
  boardCard: {
    padding: 10,
    borderRadius: radii.input,
    backgroundColor: 'rgba(4,6,13,0.52)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    gap: 4,
  },
  boardCardGhost: { opacity: 0.25, borderStyle: 'dashed' },
  boardProjTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textPrimary },
  catTag: { fontFamily: fonts.tech, fontSize: 9, color: colors.textMuted },
  floatingDragCard: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 164,
    zIndex: 999,
    padding: 10,
    borderRadius: radii.input,
    backgroundColor: 'rgba(6, 14, 36, 0.94)',
    borderWidth: 1.5,
    borderColor: colors.blueElectric,
    shadowColor: '#0015FF',
    shadowOpacity: 0.5,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
    gap: 4,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  codeText: { fontFamily: fonts.tech, fontSize: 11, color: colors.blueElectric },
  projectTitle: { fontFamily: fonts.sansSemiBold, fontSize: 16, color: colors.textPrimary, marginTop: 6 },
  clientSub: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  cardFoot: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  metaText: { fontFamily: fonts.tech, fontSize: 11, color: colors.textMuted },
  emptyText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: 12 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(4,6,13,0.78)', justifyContent: 'center', padding: 16 },
  modalCard: { width: '100%', maxHeight: '90%' },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  modalTitle: { fontFamily: fonts.sansSemiBold, fontSize: 17, color: colors.textPrimary },
  modalBody: { maxHeight: 480 },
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
  primaryBtn: {
    paddingVertical: 11,
    borderRadius: radii.pill,
    backgroundColor: colors.blueAzure,
    alignItems: 'center',
  },
  primaryBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: '#FFFFFF' },
});
