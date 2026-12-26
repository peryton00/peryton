import { notify } from '../components/DynamicIsland';
import type {
  ActivityLog,
  ActionItem,
  CustomerWorkspace,
  Followup,
  Client,
  ClientCredential,
  DashboardSummary,
  Invoice,
  Milestone,
  PaymentMethod,
  PortalProjectBundle,
  PortalDocument,
  PortalInvoice,
  Project,
  ProjectDeployment,
  ProjectDocument,
  Task,
  User,
  WorkspaceSettings,
} from './types';
import { apiTransport, apiUrl, clearOfflineCache } from './transport';

export class ApiRequestError extends Error {
  status: number;
  requestId: string;

  constructor(message: string, status: number, requestId = 'unknown') {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.requestId = requestId;
  }
}

type LoadingListener = (active: boolean) => void;
const listeners = new Set<LoadingListener>();
let inFlight = 0;

export const loadingBar = {
  subscribe(fn: LoadingListener): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  start() {
    inFlight += 1;
    if (inFlight === 1) listeners.forEach((fn) => fn(true));
  },
  done() {
    inFlight = Math.max(0, inFlight - 1);
    if (inFlight === 0) listeners.forEach((fn) => fn(false));
  },
};

let refreshing: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  refreshing ??= apiTransport('/api/v1/auth/refresh', { method: 'POST' })
    .then((res) => res.ok)
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

async function authenticatedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  let res = await apiTransport(path, init);
  if (res.status === 401 && !path.endsWith('/auth/login') && !path.endsWith('/auth/logout')) {
    if (await refreshSession()) res = await apiTransport(path, init);
  }
  return res;
}

function notifyMutation(method: string, path: string) {
  const m = method.toUpperCase();
  if (m === 'GET' || path.startsWith('/auth/login') || path.startsWith('/auth/logout') || path.startsWith('/auth/refresh') || path.endsWith('/reveal')) {
    return;
  }
  const map: [RegExp, string][] = [
    [/\/settings/, 'Workspace settings'],
    [/\/auth\/password/, 'Password'],
    [/\/followups/, 'Follow-up'],
    [/\/milestones/, 'Milestone'],
    [/\/tasks/, 'Task'],
    [/\/deployments/, 'Deployment'],
    [/\/documents.*\/sign/, 'Document signed'],
    [/\/documents/, 'Document'],
    [/\/credentials/, 'Vault credential'],
    [/\/invite/, 'Portal invite sent'],
    [/\/payments.*\/reverse/, 'Payment reversed'],
    [/\/payments/, 'Payment recorded'],
    [/\/invoices/, 'Invoice'],
    [/\/projects/, 'Project'],
    [/\/clients/, 'Customer'],
  ];
  const match = map.find(([re]) => re.test(path));
  if (!match) {
    notify.success('Changes saved');
    return;
  }
  const [, subject] = match;
  if (subject.endsWith('sent') || subject.endsWith('signed') || subject.endsWith('reversed') || subject.endsWith('recorded')) {
    notify.success(subject);
  } else if (m === 'DELETE') {
    notify.delete(`${subject} deleted`);
  } else if (m === 'PATCH') {
    notify.update(`${subject} updated`);
  } else {
    notify.create(`${subject} created`);
  }
}

const MAX_CACHE_ENTRIES = 60;
const responseCache = new Map<string, { data: unknown; ts: number }>();
const inflightGets = new Map<string, Promise<unknown>>();
type ScopeListener = (scope: string) => void;
const scopeListeners = new Set<ScopeListener>();
let eventSource: EventSource | null = null;

export function subscribeRealtime(scopes: string[], onEvent: () => void): () => void {
  const fn: ScopeListener = (scope) => {
    if (scope === '/all' || scopes.some((s) => scope.startsWith(s) || s === scope)) {
      onEvent();
    }
  };
  scopeListeners.add(fn);
  return () => { scopeListeners.delete(fn); };
}

export function connectRealtimeEvents(): () => void {
  if (typeof EventSource === 'undefined' || eventSource) return () => undefined;
  const es = new EventSource(apiUrl('/api/v1/events'), { withCredentials: true });
  es.onmessage = (ev) => {
    try {
      const payload = JSON.parse(ev.data) as { scope?: string };
      const scope = payload.scope ?? '/all';
      if (scope === '/all') invalidateApiCache();
      else invalidateRelatedCache(scope);
      scopeListeners.forEach((fn) => fn(scope));
    } catch {
      // ignore malformed keepalive
    }
  };
  eventSource = es;
  return () => {
    es.close();
    if (eventSource === es) eventSource = null;
  };
}

export function disconnectRealtimeEvents() {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
}

export function getCached<T>(path: string, maxAgeMs = 5 * 60_000): T | undefined {
  const hit = responseCache.get(path);
  if (!hit) return undefined;
  if (Date.now() - hit.ts > maxAgeMs) {
    responseCache.delete(path);
    return undefined;
  }
  return hit.data as T;
}

function setCached<T>(path: string, data: T): void {
  responseCache.delete(path);
  responseCache.set(path, { data, ts: Date.now() });
  if (responseCache.size > MAX_CACHE_ENTRIES) {
    const oldest = responseCache.keys().next().value;
    if (oldest !== undefined) responseCache.delete(oldest);
  }
}

export function invalidateApiCache(prefix?: string): void {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) responseCache.delete(key);
  }
}

function invalidateRelatedCache(path: string) {
  const seg = '/' + path.split('/').filter(Boolean).slice(0, 2).join('/');
  if (seg !== '/') invalidateApiCache(seg);
  if (
    path.includes('/invoices') ||
    path.includes('/projects') ||
    path.includes('/clients') ||
    path.includes('/followups') ||
    path.includes('/milestones')
  ) {
    invalidateApiCache('/dashboard');
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const isGet = method === 'GET' && !init.signal;
  if (isGet) {
    const cached = getCached<T>(path, eventSource ? 30 * 60_000 : 5 * 60_000);
    if (cached !== undefined) return cached;
    const existing = inflightGets.get(path);
    if (existing) return existing as Promise<T>;
  }

  const run = async (): Promise<T> => {
    loadingBar.start();
    const ctrl = !init.signal ? new AbortController() : null;
    const timer = ctrl ? window.setTimeout(() => ctrl.abort(), 15_000) : null;
    try {
      const res = await authenticatedFetch(`/api/v1${path}`, {
        ...init,
        signal: init.signal ?? ctrl?.signal,
        headers: {
          'Content-Type': 'application/json',
          ...init.headers,
        },
      });

      const requestId = res.headers.get('x-request-id') ?? 'N/A';

      if (!res.ok) {
        let msg = `Request failed (${res.status})`;
        try {
          const body = (await res.json()) as { error?: string; message?: string; request_id?: string };
          msg = body.message || body.error || msg;
          if (res.status !== 401) notify.error('Action failed', msg);
          throw new ApiRequestError(msg, res.status, body.request_id || requestId);
        } catch (err) {
          if (err instanceof ApiRequestError) throw err;
          if (res.status !== 401) notify.error('Action failed', msg);
          throw new ApiRequestError(msg, res.status, requestId);
        }
      }

      notifyMutation(method, path);
      if (res.status === 204) {
        if (!isGet) invalidateRelatedCache(path);
        return undefined as T;
      }
      const json = (await res.json()) as T;
      if (isGet) {
        setCached(path, json);
      } else {
        invalidateRelatedCache(path);
      }
      return json;
    } finally {
      if (timer !== null) window.clearTimeout(timer);
      loadingBar.done();
    }
  };

  if (isGet) {
    const p = run().finally(() => { inflightGets.delete(path); });
    inflightGets.set(path, p);
    return p;
  }
  return run();
}

export async function fetchPdfBlobUrl(url: string, method = 'GET'): Promise<string> {
  loadingBar.start();
  try {
    const res = await authenticatedFetch(url, { method });
    if (!res.ok) {
      throw new ApiRequestError(
        `PDF fetch failed (${res.status})`,
        res.status,
        res.headers.get('x-request-id') ?? 'N/A',
      );
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } finally {
    loadingBar.done();
  }
}

export async function downloadPdf(url: string, filename: string, method = 'GET'): Promise<void> {
  const objectUrl = await fetchPdfBlobUrl(url, method);
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const authApi = {
  me: () => request<User>('/auth/me'),
  login: async (email: string, password: string) => {
    clearOfflineCache();
    responseCache.clear();
    inflightGets.clear();
    const response = await request<{ user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return response.user;
  },
  logout: async () => {
    disconnectRealtimeEvents();
    try { await request<void>('/auth/logout', { method: 'POST' }); }
    finally {
      clearOfflineCache();
      responseCache.clear();
      inflightGets.clear();
    }
  },
  changePassword: (current_password: string, new_password: string) =>
    request<void>('/auth/password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    }),
};

export const dashboardApi = {
  actions: () => request<ActionItem[]>('/dashboard/actions'),
  summary: () => request<DashboardSummary>('/dashboard/summary'),
};

export const settingsApi = {
  get: () => request<WorkspaceSettings>('/settings'),
  update: (payload: Partial<WorkspaceSettings>) =>
    request<WorkspaceSettings>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  activityLogs: () => request<ActivityLog[]>('/activity-logs'),
};

export const clientsApi = {
  workspace: (id: string) => request<CustomerWorkspace>(`/clients/${id}/workspace`),
  createFollowup: (id: string, payload: { title: string; due_date: string; notes: string | null }) =>
    request<Followup>(`/clients/${id}/followups`, { method: 'POST', body: JSON.stringify(payload) }),
  updateFollowup: (id: string, payload: { title: string; due_date: string; notes: string | null; completed: boolean }) =>
    request<Followup>(`/followups/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteFollowup: (id: string) => request<void>(`/followups/${id}`, { method: 'DELETE' }),
  list: () => request<Client[]>('/clients'),
  create: (payload: Partial<Client>) =>
    request<Client>('/clients', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id: string, payload: Partial<Client>) =>
    request<Client>(`/clients/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  remove: (id: string) => request<void>(`/clients/${id}`, { method: 'DELETE' }),
  invitePortal: (id: string, password: string) =>
    request<{ user_id: string; email: string; client_id: string }>(`/clients/${id}/invite`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  listCredentials: (clientId: string) =>
    request<ClientCredential[]>(`/clients/${clientId}/credentials`),
  createCredential: (
    clientId: string,
    payload: { label: string; url?: string; username?: string; secret: string },
  ) =>
    request<ClientCredential>(`/clients/${clientId}/credentials`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  revealCredential: (credentialId: string) =>
    request<{ secret: string }>(`/credentials/${credentialId}/reveal`, { method: 'POST' }),
  deleteCredential: (credentialId: string) =>
    request<void>(`/credentials/${credentialId}`, { method: 'DELETE' }),
};

export const projectsApi = {
  deleteMilestone: (id: string) => request<void>(`/milestones/${id}`, { method: 'DELETE' }),
  deleteDocument: (id: string) => request<void>(`/documents/${id}`, { method: 'DELETE' }),
  reviseDocument: (id: string, version: string) => request<ProjectDocument>(`/documents/${id}/revisions`, { method: 'POST', body: JSON.stringify({ version }) }),
  list: () => request<Project[]>('/projects'),
  create: (payload: Partial<Project>) =>
    request<Project>('/projects', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id: string, payload: Partial<Project>) =>
    request<Project>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  remove: (id: string) => request<void>(`/projects/${id}`, { method: 'DELETE' }),

  listMilestones: (projectId: string) =>
    request<Milestone[]>(`/projects/${projectId}/milestones`),
  createMilestone: (projectId: string, payload: Partial<Milestone>) =>
    request<Milestone>(`/projects/${projectId}/milestones`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMilestone: (_projectId: string, milestoneId: string, payload: Partial<Milestone>) =>
    request<Milestone>(`/milestones/${milestoneId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listTasks: (projectId: string) => request<Task[]>(`/projects/${projectId}/tasks`),
  createTask: (projectId: string, payload: Partial<Task>) =>
    request<Task>(`/projects/${projectId}/tasks`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTask: (_projectId: string, taskId: string, payload: Partial<Task>) =>
    request<Task>(`/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTask: (_projectId: string, taskId: string) =>
    request<void>(`/tasks/${taskId}`, { method: 'DELETE' }),

  listDeployments: (projectId: string) =>
    request<ProjectDeployment[]>(`/projects/${projectId}/deployments`),
  createDeployment: (projectId: string, payload: Partial<ProjectDeployment>) =>
    request<ProjectDeployment>(`/projects/${projectId}/deployments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateDeployment: (deploymentId: string, payload: Partial<ProjectDeployment>) =>
    request<ProjectDeployment>(`/deployments/${deploymentId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteDeployment: (deploymentId: string) =>
    request<void>(`/deployments/${deploymentId}`, { method: 'DELETE' }),

  listDocuments: (projectId: string) =>
    request<ProjectDocument[]>(`/projects/${projectId}/documents`),
  createDocument: (projectId: string, payload: Pick<ProjectDocument, 'doc_type' | 'title' | 'content_markdown'> & Partial<Pick<ProjectDocument, 'version' | 'client_visible'>>) =>
    request<ProjectDocument>(`/projects/${projectId}/documents`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateDocument: (documentId: string, payload: Partial<ProjectDocument>) =>
    request<ProjectDocument>(`/documents/${documentId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  generateDocumentPdf: (documentId: string) =>
    downloadPdf(`/api/v1/documents/${documentId}/pdf`, `document-${documentId}.pdf`, 'POST'),
  documentPdfUrl: (documentId: string) => `/api/v1/documents/${documentId}/pdf`,
};

export const invoicesApi = {
  list: () => request<Invoice[]>('/invoices'),
  get: (id: string) => request<Invoice>(`/invoices/${id}`),
  create: (payload: {
    client_id: string;
    project_id?: string | null;
    currency: string;
    discount_cents?: number;
    discount_label?: string;
    tax_bps: number;
    issued_at?: string;
    due_at?: string;
    notes_markdown?: string;
    items: { description: string; quantity: number; unit_price_cents: number }[];
  }) => request<Invoice>('/invoices', { method: 'POST', body: JSON.stringify(payload) }),
  updateStatus: (id: string, status: Invoice['status']) =>
    request<Invoice>(`/invoices/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  update: (
    id: string,
    payload: {
      status?: Invoice['status'];
      currency?: string;
      discount_cents?: number;
      discount_label?: string | null;
      tax_bps?: number;
      issued_at?: string | null;
      due_at?: string | null;
      notes_markdown?: string | null;
      items?: { description: string; quantity: number; unit_price_cents: number }[];
    },
  ) => request<Invoice>(`/invoices/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  recordPayment: (
    id: string,
    payload: { amount_cents: number; method: PaymentMethod; reference?: string; notes?: string; idempotency_key: string },
  ) =>
    request<Invoice>(`/invoices/${id}/payments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  pdfUrl: (id: string) => `/api/v1/invoices/${id}/pdf`,
  receiptPdfUrl: (paymentId: string) => `/api/v1/payments/${paymentId}/receipt/pdf`,
  reversePayment: (invoiceId: string, paymentId: string, reason: string, kind: 'CORRECTION' | 'REFUND') =>
    request<Invoice>(`/invoices/${invoiceId}/payments/${paymentId}/reverse`, { method: 'POST', body: JSON.stringify({ reason, kind }) }),
  remove: (id: string) => request<void>(`/invoices/${id}`, { method: 'DELETE' }),
};

export const portalApi = {
  projects: () => request<PortalProjectBundle[]>('/portal/projects'),
  documents: () => request<PortalDocument[]>('/portal/documents'),
  signDocument: (documentId: string) =>
    request<PortalDocument>(`/portal/documents/${documentId}/sign`, { method: 'POST' }),
  documentPdfUrl: (documentId: string) => `/api/v1/portal/documents/${documentId}/pdf`,
  invoices: () => request<PortalInvoice[]>('/portal/invoices'),
  invoicePdfUrl: (invoiceId: string) => `/api/v1/portal/invoices/${invoiceId}/pdf`,
  receiptPdfUrl: (paymentId: string) => `/api/v1/portal/payments/${paymentId}/receipt/pdf`,
};
