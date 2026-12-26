type DesktopResponse = { status: number; body: number[]; content_type: string };
type DesktopWindow = Window & {
  __TAURI_INTERNALS__?: { invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> };
};

const cache = new Map<string, { body: string; contentType: string }>();
const baseUrl = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
export const apiUrl = (path: string) => `${baseUrl}${path}`;
let offline = false;

export function clearOfflineCache() { cache.clear(); }

function setOffline(value: boolean) {
  if (offline === value) return;
  offline = value;
  window.dispatchEvent(new CustomEvent('peryton:offline', { detail: value }));
}

export async function apiTransport(path: string, init: RequestInit = {}): Promise<Response> {
  const desktop = (window as DesktopWindow).__TAURI_INTERNALS__;
  // Only retain non-secret list data in memory for this desktop session.
  const cacheable = !!desktop && (!init.method || init.method === 'GET') &&
    /^\/api\/v1\/(auth\/me|dashboard\/summary|clients|projects|invoices|settings)$/.test(path);
  try {
    let response: Response;
    if (desktop) {
      const result = await desktop.invoke<DesktopResponse>('api_request', {
        path, method: init.method ?? 'GET', body: typeof init.body === 'string' ? init.body : null,
      });
      response = new Response(result.status === 204 ? null : new Uint8Array(result.body), {
        status: result.status, headers: { 'Content-Type': result.content_type },
      });
    } else {
      response = await fetch(`${baseUrl}${path}`, { ...init, credentials: 'include', signal: AbortSignal.timeout(20000) });
    }
    setOffline(false);
    if (response.status === 401 || response.status === 403) clearOfflineCache();
    if (response.ok && cacheable) cache.set(path, {
      body: await response.clone().text(), contentType: response.headers.get('content-type') ?? 'application/json',
    });
    if (response.ok && init.method && init.method !== 'GET' && !path.includes('/auth/refresh')) clearOfflineCache();
    return response;
  } catch (error) {
    setOffline(true);
    const saved = cacheable ? cache.get(path) : undefined;
    if (saved) return new Response(saved.body, { headers: { 'Content-Type': saved.contentType } });
    throw error;
  }
}
