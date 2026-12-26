import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import { AppState, Platform } from 'react-native';

const ACCESS_KEY = 'peryton_access_token';
const REFRESH_KEY = 'peryton_refresh_token';

function resolveDefaultBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
  if (envUrl) return envUrl;
  const hostUri = Constants.expoConfig?.hostUri;
  const host = hostUri?.split(':')[0];
  if (host && Platform.OS !== 'web') {
    return `http://${host}:8080`;
  }
  return 'http://localhost:8080';
}

const BASE_URL = resolveDefaultBaseUrl();

async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(key) : null;
  }
  return SecureStore.getItemAsync(key);
}

async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

let memAccess: string | null = null;
let memRefresh: string | null = null;
let memLoaded = false;

const MAX_CACHE_ENTRIES = 60;
const responseCache = new Map<string, { data: unknown; ts: number }>();
const inflightGets = new Map<string, Promise<unknown>>();
const moneyFormatters = new Map<string, Intl.NumberFormat>();
type ScopeListener = (scope: string) => void;
const scopeListeners = new Set<ScopeListener>();
let realtimeCleanup: (() => void) | null = null;

function notifyRealtime(scope: string): void {
  if (scope === '/all') {
    invalidateApiCache();
  } else {
    invalidateRelatedCache(`/api/v1${scope.startsWith('/') ? scope : `/${scope}`}`);
  }
  scopeListeners.forEach((fn) => fn(scope));
}

export function subscribeRealtime(scopes: string[], onEvent: () => void): () => void {
  const fn: ScopeListener = (scope) => {
    if (scope === '/all' || scopes.some((s) => scope.startsWith(s) || s === scope)) {
      onEvent();
    }
  };
  scopeListeners.add(fn);
  return () => { scopeListeners.delete(fn); };
}

export function disconnectRealtimeEvents(): void {
  if (realtimeCleanup) {
    realtimeCleanup();
    realtimeCleanup = null;
  }
}

export function connectRealtimeEvents(): () => void {
  if (realtimeCleanup) return realtimeCleanup;
  let closed = false;
  let xhr: XMLHttpRequest | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let lastIndex = 0;

  const openStream = async () => {
    if (closed || typeof XMLHttpRequest === 'undefined') return;
    const { access } = await tokenStore.getTokens();
    if (!access || closed) return;

    lastIndex = 0;
    const req = new XMLHttpRequest();
    xhr = req;
    req.open('GET', `${BASE_URL}/api/v1/events`, true);
    req.setRequestHeader('Authorization', `Bearer ${access}`);
    req.setRequestHeader('Accept', 'text/event-stream');

    req.onprogress = () => {
      const chunk = req.responseText.slice(lastIndex);
      lastIndex = req.responseText.length;
      for (const line of chunk.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        try {
          const payload = JSON.parse(trimmed.slice(5).trim()) as { scope?: string };
          notifyRealtime(payload.scope ?? '/all');
        } catch {
          // ignore malformed keepalive
        }
      }
    };

    const scheduleReconnect = () => {
      if (closed) return;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => { void openStream(); }, 5000);
    };

    req.onerror = scheduleReconnect;
    req.onloadend = scheduleReconnect;
    req.send();
  };

  const appStateSub = (AppState as { addEventListener?: typeof AppState.addEventListener } | undefined)
    ?.addEventListener?.('change', (nextState) => {
      if (nextState === 'active') {
        notifyRealtime('/all');
      }
    });

  void openStream();

  const cleanup = () => {
    closed = true;
    if (retryTimer) clearTimeout(retryTimer);
    if (xhr) xhr.abort();
    appStateSub?.remove();
    if (realtimeCleanup === cleanup) realtimeCleanup = null;
  };
  realtimeCleanup = cleanup;
  return cleanup;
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

export function setCached<T>(path: string, data: T): void {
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

export const tokenStore = {
  async getTokens() {
    if (!memLoaded) {
      const [access, refresh] = await Promise.all([getItem(ACCESS_KEY), getItem(REFRESH_KEY)]);
      memAccess = access;
      memRefresh = refresh;
      memLoaded = true;
    }
    return { access: memAccess, refresh: memRefresh };
  },
  async setTokens(access: string, refresh: string) {
    memAccess = access;
    memRefresh = refresh;
    memLoaded = true;
    await Promise.all([setItem(ACCESS_KEY, access), setItem(REFRESH_KEY, refresh)]);
  },
  async clear() {
    memAccess = null;
    memRefresh = null;
    memLoaded = true;
    responseCache.clear();
    inflightGets.clear();
    disconnectRealtimeEvents();
    await Promise.all([deleteItem(ACCESS_KEY), deleteItem(REFRESH_KEY)]);
  },
};

export class ApiError extends Error {
  status: number;
  isOffline: boolean;
  constructor(message: string, status = 0, isOffline = false) {
    super(message);
    this.status = status;
    this.isOffline = isOffline;
  }
}

let refreshInFlight: Promise<string | null> | null = null;
function refreshAccessToken(): Promise<string | null> {
  refreshInFlight ??= performRefresh().finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}

async function performRefresh(): Promise<string | null> {
  const { refresh } = await tokenStore.getTokens();
  if (!refresh) return null;

  try {
    const res = await fetch(`${BASE_URL}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refresh }),
    });
    if (!res.ok) {
      await tokenStore.clear();
      return null;
    }
    const data = (await res.json()) as { access_token: string; refresh_token: string };
    await tokenStore.setTokens(data.access_token, data.refresh_token);
    return data.access_token;
  } catch {
    return null;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  retry = true
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const isGet = method === 'GET' && !options.signal;
  if (isGet && retry) {
    const existing = inflightGets.get(path);
    if (existing) return existing as Promise<T>;
  }

  const run = async (): Promise<T> => {
    const { access } = await tokenStore.getTokens();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    };
    if (access) {
      headers.Authorization = `Bearer ${access}`;
    }

    const ctrl = !options.signal ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;

    let res: Response;
    try {
      res = await fetch(`${BASE_URL}${path}`, {
        ...options,
        headers,
        signal: options.signal ?? ctrl?.signal,
      });
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError';
      throw new ApiError(
        aborted ? 'Request timed out. Check your connection.' : 'Backend API is unreachable. Check your connection.',
        0,
        true
      );
    } finally {
      if (timer) clearTimeout(timer);
    }

    if (res.status === 401 && retry) {
      const nextToken = await refreshAccessToken();
      if (nextToken) {
        return apiFetch<T>(path, options, false);
      }
    }

    if (!res.ok) {
      let msg = `Request failed (${res.status})`;
      try {
        const body = (await res.json()) as { error?: string; message?: string };
        msg = body.message || body.error || msg;
      } catch {
        // keep status fallback
      }
      throw new ApiError(msg, res.status, false);
    }

    if (res.status === 204) {
      if (!isGet) notifyRealtime(path.replace(/^\/api\/v1/, '') || '/all');
      return undefined as T;
    }

    const json = (await res.json()) as T;
    if (isGet) {
      setCached(path, json);
    } else {
      notifyRealtime(path.replace(/^\/api\/v1/, '') || '/all');
    }
    return json;
  };

  if (isGet && retry) {
    const p = run().finally(() => { inflightGets.delete(path); });
    inflightGets.set(path, p);
    return p;
  }
  return run();
}

function invalidateRelatedCache(path: string) {
  const seg = path.split('/').slice(0, 4).join('/');
  if (seg) invalidateApiCache(seg);
  if (
    path.includes('/invoices') ||
    path.includes('/projects') ||
    path.includes('/clients') ||
    path.includes('/followups') ||
    path.includes('/milestones')
  ) {
    invalidateApiCache('/api/v1/dashboard');
  }
}

export function formatMoney(cents: number, currency = 'USD'): string {
  const amount = cents / 100;
  try {
    let fmt = moneyFormatters.get(currency);
    if (!fmt) {
      fmt = new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency,
        maximumFractionDigits: 2,
      });
      moneyFormatters.set(currency, fmt);
    }
    return fmt.format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export interface UserProfile {
  id: string;
  email: string;
  role: 'ADMIN' | 'CLIENT';
}

export interface DashboardSummary {
  monthly_revenue_cents: number;
  ytd_revenue_cents: number;
  default_currency: string;
  active_projects_count: number;
  overdue_invoices_count: number;
  pending_invoices_count: number;
  category_breakdown: Array<{ category: string; count: number }>;
  upcoming_milestones: Array<{
    id: string;
    project_id: string;
    title: string;
    due_date: string | null;
  }>;
}

export interface ClientItem {
  id: string;
  name: string;
  company: string | null;
  email: string;
  phone?: string | null;
  notes?: string | null;
  status: 'LEAD' | 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
  currency: string | null;
  timezone: string | null;
  portal_enabled?: boolean;
}

export interface ClientPortalAccess {
  email: string;
  password: string;
  portal_url?: string;
}

export interface ClientCredential {
  id: string;
  label: string;
  username: string | null;
  url: string | null;
  notes?: string | null;
}

export interface ProjectItem {
  id: string;
  client_id: string;
  code: string;
  title: string;
  client_name?: string;
  category: string;
  stage: 'LEAD' | 'PROPOSAL' | 'ACTIVE' | 'REVIEW' | 'DELIVERED' | 'MAINTENANCE';
  description?: string | null;
  deadline: string | null;
  budget_cents: number | null;
  currency: string;
  repo_url?: string | null;
  live_url?: string | null;
}

export interface MilestoneItem {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  amount_cents: number;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
}

export interface DeploymentItem {
  id: string;
  project_id?: string;
  environment: 'DEV' | 'STAGING' | 'PROD';
  provider: string;
  status: 'ACTIVE' | 'MAINTENANCE' | 'DOWN' | 'ARCHIVED';
  deploy_url: string | null;
  branch: string | null;
  region?: string | null;
  version_tag: string | null;
  notes?: string | null;
  credential_id?: string | null;
  last_deployed_at?: string | null;
}

export interface TaskItem {
  id: string;
  project_id?: string;
  milestone_id?: string | null;
  title: string;
  notes?: string | null;
  due_date?: string | null;
  status: 'TODO' | 'DOING' | 'DONE';
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
}

export type DocumentType =
  | 'REQUIREMENTS'
  | 'PROPOSAL'
  | 'CONTRACT_SOW'
  | 'NDA'
  | 'ONBOARDING'
  | 'HANDOVER'
  | 'CUSTOM';

export interface DocumentItem {
  id: string;
  project_id: string;
  doc_type: DocumentType;
  title: string;
  version: string;
  status: 'DRAFT' | 'SENT' | 'SIGNED' | 'ARCHIVED';
  content_markdown: string;
  client_visible: boolean;
  parent_document_id: string | null;
  created_at: string;
}

export interface InvoiceLineItem {
  id: string;
  invoice_id: string;
  description: string;
  quantity: number;
  unit_price_cents: number;
}

export interface PaymentRecord {
  id: string;
  invoice_id: string;
  amount_cents: number;
  method: 'BANK' | 'CARD' | 'UPI' | 'PAYPAL' | 'CRYPTO' | 'OTHER';
  reference: string | null;
  paid_at: string;
  reversed_at: string | null;
  reversal_kind: string | null;
  reversal_reason: string | null;
}

export interface InvoiceItem {
  id: string;
  client_id: string;
  project_id: string | null;
  invoice_number: string;
  client_name?: string;
  currency: string;
  subtotal_cents: number;
  discount_cents: number;
  discount_label: string | null;
  tax_bps: number;
  total_cents: number;
  paid_cents: number;
  notes_markdown: string | null;
  status: 'DRAFT' | 'SENT' | 'PAID' | 'OVERDUE' | 'VOID';
  issued_at: string | null;
  due_at: string | null;
  items?: InvoiceLineItem[];
  payments?: PaymentRecord[];
}

export interface WorkspaceSettings {
  brand_name: string;
  owner_name: string;
  owner_email: string;
  business_address: string | null;
  tax_label: string | null;
  tax_id: string | null;
  default_currency: string;
  default_tax_bps: number;
  invoice_prefix: string;
  default_terms_markdown: string | null;
}

export interface ActivityLogItem {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  created_at: string;
}

export async function downloadAndSharePdf(path: string, filename: string): Promise<void> {
  const safeBase = filename.replace(/[^a-zA-Z0-9._-]/g, '_') || 'document.pdf';
  const safeName = safeBase.toLowerCase().endsWith('.pdf') ? safeBase : `${safeBase}.pdf`;
  const url = `${BASE_URL}${path}`;

  if (Platform.OS === 'web') {
    const fetchWeb = async (retry: boolean): Promise<Response> => {
      const { access } = await tokenStore.getTokens();
      const res = await fetch(url, {
        headers: access ? { Authorization: `Bearer ${access}` } : {},
      });
      if (res.status === 401 && retry) {
        const next = await refreshAccessToken();
        if (next) return fetchWeb(false);
      }
      return res;
    };
    const res = await fetchWeb(true);
    if (!res.ok) throw new ApiError(`PDF download failed (${res.status})`, res.status, false);
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objUrl);
    return;
  }

  const downloadNative = async (retry: boolean): Promise<File> => {
    const { access } = await tokenStore.getTokens();
    const dest = new File(Paths.cache, safeName);
    try {
      return await File.downloadFileAsync(url, dest, {
        headers: access ? { Authorization: `Bearer ${access}` } : undefined,
        idempotent: true,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (retry && msg.includes('401')) {
        const next = await refreshAccessToken();
        if (next) return downloadNative(false);
      }
      throw new ApiError(msg || 'Failed to download PDF.', 0, false);
    }
  };

  const file = await downloadNative(true);
  if (!(await Sharing.isAvailableAsync())) {
    throw new ApiError('Sharing is unavailable on this device.', 0, false);
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: safeName,
  });
}
