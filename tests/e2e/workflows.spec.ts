import { test, expect, request, type APIRequestContext, type Page } from '@playwright/test';
import { Client } from 'pg';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';

const adminEmail = 'admin@peryton.test';
const password = 'Test-only-password-42';
const baseURL = 'http://127.0.0.1:18080';
let admin: APIRequestContext;

async function json(api: APIRequestContext, method: string, endpoint: string, data?: unknown) {
  const response = await api.fetch(`/api/v1${endpoint}`, { method, data });
  expect(response.ok(), `${method} ${endpoint}: ${await response.text()}`).toBeTruthy();
  return response.status() === 204 ? undefined : response.json();
}

async function fixture() {
  const tag = crypto.randomUUID().slice(0, 8);
  const client = await json(admin, 'POST', '/clients', {
    name: `Client ${tag}`, email: `${tag}@peryton.test`, currency: 'USD', internal_notes: 'PRIVATE CLIENT NOTES',
  });
  await json(admin, 'POST', `/clients/${client.id}/invite`, { password });
  const project = await json(admin, 'POST', '/projects', {
    client_id: client.id, code: `E2E-${tag}`, title: `Build ${tag}`, category: 'WEBAPP', budget_cents: 20000,
  });
  const document = await json(admin, 'POST', `/projects/${project.id}/documents`, {
    doc_type: 'CONTRACT_SOW', title: `Agreement ${tag}`, content_markdown: 'Build a client portal. Acceptance: working delivery.', client_visible: true,
  });
  await json(admin, 'PATCH', `/documents/${document.id}`, { status: 'SENT' });
  const invoice = await json(admin, 'POST', '/invoices', {
    client_id: client.id, project_id: project.id, currency: 'USD', tax_bps: 1800, due_at: '2020-01-01',
    items: [{ description: 'Portal implementation', quantity: 2, unit_price_cents: 10000 }],
  });
  return { client, project, document, invoice };
}

async function login(page: Page, email = adminEmail) {
  await page.goto('/login');
  await page.keyboard.press('Escape');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
}

test.beforeAll(async () => {
  admin = await request.newContext({ baseURL });
  const auth = await json(admin, 'POST', '/auth/login', { email: adminEmail, password });
  expect(auth.user.role).toBe('ADMIN');
});
test.afterAll(async () => { await admin.dispose(); });

test('CRM lifecycle, partial payments, overdue status, PDFs and audit events', async () => {
  const { client, project, document, invoice } = await fixture();
  await json(admin, 'PATCH', `/clients/${client.id}`, { company: 'E2E Company' });
  await json(admin, 'PATCH', `/projects/${project.id}`, { stage: 'ACTIVE' });
  const milestone = await json(admin, 'POST', `/projects/${project.id}/milestones`, { title: 'Delivery', amount_cents: 20000 });
  expect((await json(admin, 'PATCH', `/milestones/${milestone.id}`, { status: 'COMPLETED' })).status).toBe('COMPLETED');
  const task = await json(admin, 'POST', `/projects/${project.id}/tasks`, { title: 'Internal task', milestone_id: milestone.id });
  expect((await json(admin, 'PATCH', `/tasks/${task.id}`, { status: 'DONE' })).status).toBe('DONE');
  const credential = await json(admin, 'POST', `/clients/${client.id}/credentials`, { label: 'Test hosting', secret: 'test-fixture-only' });
  expect((await json(admin, 'POST', `/credentials/${credential.id}/reveal`)).secret).toBe('test-fixture-only');
  const deployment = await json(admin, 'POST', `/projects/${project.id}/deployments`, {
    environment: 'PROD', provider: 'Test', deploy_url: 'https://example.com', notes: 'PRIVATE DEPLOYMENT NOTES', credential_id: credential.id,
  });
  await json(admin, 'PATCH', `/deployments/${deployment.id}`, { version_tag: 'v2' });

  const detail = await json(admin, 'GET', `/invoices/${invoice.id}`);
  expect(detail.id).toBe(invoice.id); // Serde flatten is part of the wire contract.
  expect(detail.items).toHaveLength(1);
  expect(detail.total_cents).toBe(23600);
  expect(detail.paid_cents).toBe(0);
  await json(admin, 'PATCH', `/invoices/${invoice.id}`, { status: 'SENT' });
  let list = await json(admin, 'GET', '/invoices');
  expect(list.find((item: { id: string }) => item.id === invoice.id).status).toBe('OVERDUE');
  const before = await json(admin, 'GET', '/dashboard/summary');
  const partial = await json(admin, 'POST', `/invoices/${invoice.id}/payments`, { amount_cents: 10000, method: 'BANK', idempotency_key: 'e2e-pay-1' });
  expect(partial.status).toBe('OVERDUE');
  expect(partial.paid_cents).toBe(10000);
  const after = await json(admin, 'GET', '/dashboard/summary');
  expect(after.monthly_revenue_cents - before.monthly_revenue_cents).toBe(10000);
  const paid = await json(admin, 'POST', `/invoices/${invoice.id}/payments`, { amount_cents: 13600, method: 'CARD', idempotency_key: 'e2e-pay-2' });
  expect(paid.status).toBe('PAID');
  expect(paid.paid_cents).toBe(23600);

  for (const [endpoint, method] of [[`/invoices/${invoice.id}/pdf`, 'GET'], [`/documents/${document.id}/pdf`, 'POST']]) {
    const response = await admin.fetch(`/api/v1${endpoint}`, { method });
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/pdf');
    expect((await response.body()).subarray(0, 5).toString()).toBe('%PDF-');
  }
  list = await json(admin, 'GET', '/invoices');
  const key = list.find((item: { id: string }) => item.id === invoice.id).r2_pdf_key;
  expect((await readFile(path.join(process.env.TEST_PDF_DIR!, key))).subarray(0, 5).toString()).toBe('%PDF-');
  const logs = await json(admin, 'GET', '/activity-logs');
  expect(logs.some((log: { action: string }) => log.action === 'CREDENTIAL_REVEALED')).toBeTruthy();
  await json(admin, 'DELETE', `/tasks/${task.id}`);
  await json(admin, 'DELETE', `/milestones/${milestone.id}`);
  await json(admin, 'DELETE', `/deployments/${deployment.id}`);
  await json(admin, 'DELETE', `/credentials/${credential.id}`);
});

test('portal uses scoped data, signs documents atomically and downloads PDFs', async ({ page }) => {
  const own = await fixture();
  const other = await fixture();
  const privateDoc = await json(admin, 'POST', `/projects/${own.project.id}/documents`, {
    doc_type: 'CUSTOM', title: 'Internal only', content_markdown: 'PRIVATE DOCUMENT', client_visible: false,
  });
  const portal = await request.newContext({ baseURL });
  await json(portal, 'POST', '/auth/login', { email: own.client.email, password });
  const projects = await json(portal, 'GET', '/portal/projects');
  expect(projects.map((p: { id: string }) => p.id)).toEqual([own.project.id]);
  expect(projects[0].title).toBe(own.project.title);
  expect(projects[0]).not.toHaveProperty('tasks');
  expect((await portal.get('/api/v1/clients')).status()).toBe(403);
  for (const id of [other.document.id, privateDoc.id]) {
    expect((await portal.post(`/api/v1/portal/documents/${id}/sign`)).status()).toBe(404);
    expect((await portal.get(`/api/v1/portal/documents/${id}/pdf`)).status()).toBe(404);
  }
  expect((await portal.get(`/api/v1/portal/invoices/${other.invoice.id}/pdf`)).status()).toBe(404);

  await login(page, own.client.email);
  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByText(own.project.title, { exact: true })).toBeVisible();
  await expect(page.getByText(other.project.title, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Accept & Sign' }).click();
  await page.getByRole('button', { name: 'Confirm & Sign' }).click();
  await expect(page.getByRole('button', { name: 'Accept & Sign' })).toHaveCount(0);
  const signed = await json(portal, 'POST', `/portal/documents/${own.document.id}/sign`);
  expect(signed.status).toBe('SIGNED');
  expect(signed.signed_at).toBeTruthy();
  const signingLogs = (await json(admin, 'GET', '/activity-logs'))
    .filter((log: { action: string; entity_id: string }) => log.action === 'DOCUMENT_SIGNED' && log.entity_id === own.document.id);
  expect(signingLogs).toHaveLength(1);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PDF', exact: true }).first().click();
  expect(await (await download).failure()).toBeNull();
  await portal.dispose();
});

test('admin web renders invoice detail and updates tasks using real API routes', async ({ page }) => {
  const { project, invoice } = await fixture();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page);
  await expect(page).toHaveURL('http://127.0.0.1:15173/');
  await page.goto('/workflow');
  await page.getByText(project.title, { exact: true }).click();
  await page.getByRole('button', { name: /^Tasks\b/ }).click();
  await page.getByRole('button', { name: 'Add Task', exact: true }).click();
  await page.getByPlaceholder('New internal task...').fill('Browser task');
  await page.getByRole('dialog').locator('form').getByRole('button', { name: 'Add Task', exact: true }).click();
  await expect(page.getByText('Browser task', { exact: true })).toBeVisible();
  const task = (await json(admin, 'GET', `/projects/${project.id}/tasks`))[0];
  const taskUpdate = page.waitForResponse((response) => response.url().endsWith(`/tasks/${task.id}`) && response.request().method() === 'PATCH');
  await page.getByRole('article', { name: 'Browser task' }).getByRole('button', { name: 'Mark task done', exact: true }).click();
  expect((await taskUpdate).status()).toBe(200);
  expect((await json(admin, 'GET', `/projects/${project.id}/tasks`))[0].status).toBe('DONE');
  await page.getByRole('button', { name: /^Documents & SRS\b/ }).click();
  await page.getByRole('button', { name: 'New Document', exact: true }).click();
  await page.getByPlaceholder('Document Title').fill('Browser requirement');
  await page.getByRole('dialog').locator('textarea').fill('Requirements generated through the browser.');
  const documentCreated = page.waitForResponse((response) => response.url().endsWith(`/projects/${project.id}/documents`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Save Document', exact: true }).click();
  expect((await documentCreated).status()).toBe(201);
  const pdfDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF', exact: true }).first().click();
  expect(await (await pdfDownload).failure()).toBeNull();
  await page.goto('/invoices');
  await page.getByText(invoice.invoice_number, { exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Portal implementation');
  await expect(page.getByRole('dialog')).toContainText('236.00');
  expect(errors).toEqual([]);
});

test('expired web access renews via HttpOnly refresh cookie; logout revokes refresh', async ({ page, context }) => {
  await login(page);
  await expect(page).toHaveURL('http://127.0.0.1:15173/');
  const refresh = (await context.cookies()).find((cookie) => cookie.name === 'peryton_refresh');
  expect(refresh?.httpOnly).toBe(true);
  await context.clearCookies({ name: 'peryton_access' });
  await page.reload();
  await expect(page.getByRole('heading', { name: /Dashboard/i })).toBeVisible();
  await page.evaluate(async () => { const api = await import('/src/lib/api.ts'); await api.authApi.logout(); });
  expect((await context.cookies()).some((cookie) => cookie.name === 'peryton_refresh')).toBe(false);
  const api = await request.newContext({ baseURL });
  expect((await api.post('/api/v1/auth/refresh', { data: { refresh_token: refresh!.value } })).status()).toBe(401);
  await api.dispose();
});

test('password changes invalidate existing access and refresh tokens', async () => {
  const { client } = await fixture();
  const api = await request.newContext({ baseURL });
  const auth = await json(api, 'POST', '/auth/login', { email: client.email, password });
  await json(api, 'POST', '/auth/password', { current_password: password, new_password: 'Replacement-test-password-42' });
  expect((await api.get('/api/v1/auth/me', { headers: { Authorization: `Bearer ${auth.access_token}` } })).status()).toBe(401);
  expect((await api.post('/api/v1/auth/refresh', { data: { refresh_token: auth.refresh_token } })).status()).toBe(401);
  expect((await api.post('/api/v1/auth/login', { data: { email: client.email, password } })).status()).toBe(401);
  expect((await json(api, 'POST', '/auth/login', { email: client.email, password: 'Replacement-test-password-42' })).user.id).toBe(auth.user.id);
  expect((await json(api, 'GET', '/auth/me')).id).toBe(auth.user.id);
  await api.dispose();
});

test('login rate limit applies after repeated failed attempts', async () => {
  const api = await request.newContext({ baseURL });
  for (let i = 0; i < 10; i++) {
    expect((await api.post('/api/v1/auth/login', { data: { email: 'missing@peryton.test', password: 'incorrect' } })).status()).toBe(401);
  }
  expect((await api.post('/api/v1/auth/login', { data: { email: 'missing@peryton.test', password: 'incorrect' } })).status()).toBe(429);
  await api.dispose();
});

test('schema constraints and migration match the API money contract', async () => {
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await db.connect();
  const result = await db.query("SELECT count(*)::integer AS count FROM _sqlx_migrations WHERE success = true");
  expect(result.rows[0].count).toBeGreaterThanOrEqual(2);
  const columns = await db.query("SELECT data_type FROM information_schema.columns WHERE table_name = 'invoice_items' AND column_name = 'unit_price_cents'");
  expect(columns.rows[0].data_type).toBe('bigint');
  await db.end();
});

test('mobile transport reads actual contracts and serializes concurrent refreshes', async () => {
  const { project, invoice } = await fixture();
  const bundle = await build({
    entryPoints: ['apps/mobile/src/lib/api.ts'], bundle: true, platform: 'node', format: 'esm', write: false,
    define: { 'process.env.EXPO_PUBLIC_API_URL': JSON.stringify(baseURL) },
    plugins: [{ name: 'native-storage-adapter', setup(builder: {
      onResolve: (filter: unknown, callback: (args: { path: string }) => unknown) => void;
      onLoad: (filter: unknown, callback: (args: { path: string }) => unknown) => void;
    }) {
      builder.onResolve({ filter: /^(expo-secure-store|react-native|expo-constants|expo-file-system|expo-sharing)$/ }, args => ({ path: args.path, namespace: 'native' }));
      builder.onLoad({ filter: /.*/, namespace: 'native' }, args => ({ contents: args.path === 'react-native'
        ? "export const Platform = { OS: 'android' }; export const AppState = { addEventListener: () => ({ remove: () => {} }) };"
        : args.path === 'expo-constants'
          ? 'export default { expoConfig: { hostUri: undefined } };'
          : args.path === 'expo-file-system'
            ? 'export const Paths = { cache: "/tmp" }; export class File { static async downloadFileAsync() { return new File(); } }'
            : args.path === 'expo-sharing'
              ? 'export async function isAvailableAsync() { return false; } export async function shareAsync() {}'
              : 'const values = new Map(); export async function getItemAsync(k) { return values.get(k) ?? null; } export async function setItemAsync(k,v) { values.set(k,v); } export async function deleteItemAsync(k) { values.delete(k); }', loader: 'js' }));
    } }],
  });
  const mobile = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
  const auth = await mobile.apiFetch('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ email: adminEmail, password }) });
  await mobile.tokenStore.setTokens(auth.access_token, auth.refresh_token);
  const projects = await mobile.apiFetch('/api/v1/projects');
  expect(projects.find((p: { id: string }) => p.id === project.id).title).toBe(project.title);
  expect(projects.find((p: { id: string }) => p.id === project.id).stage).toBe('LEAD');
  const invoices = await mobile.apiFetch('/api/v1/invoices');
  expect(invoices.find((i: { id: string }) => i.id === invoice.id).paid_cents).toBe(0);
  expect(invoices.find((i: { id: string }) => i.id === invoice.id).due_at).toBe('2020-01-01');
  await mobile.tokenStore.setTokens('expired-test-access-token', auth.refresh_token);
  const [clients, settings] = await Promise.all([
    mobile.apiFetch('/api/v1/clients'), mobile.apiFetch('/api/v1/settings'),
  ]);
  expect(clients.length).toBeGreaterThan(0);
  expect(settings.default_tax_bps).toBe(0);
  const tokens = await mobile.tokenStore.getTokens();
  expect(tokens.refresh).not.toBe(auth.refresh_token);
  expect((await mobile.apiFetch('/api/v1/auth/me')).role).toBe('ADMIN');
});

test('settings audit view and password change work through the web UI', async ({ page }) => {
  const email = `admin-${crypto.randomUUID().slice(0, 8)}@peryton.test`;
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await db.connect();
  await db.query("INSERT INTO users(email, password_hash, role) SELECT $1, password_hash, 'ADMIN' FROM users WHERE email = $2", [email, adminEmail]);
  await db.end();
  await login(page, email);
  await expect(page).toHaveURL('http://127.0.0.1:15173/');
  await page.goto('/settings');
  await page.getByRole('button', { name: /Security & Audit/ }).click();
  await expect(page.getByRole('heading', { name: 'Audit Trail' })).toBeVisible();
  await expect(page.getByText('No audit events recorded yet.')).toHaveCount(0);
  await page.getByLabel('Current Password', { exact: true }).fill(password);
  await page.getByLabel('New Password (8+ chars)', { exact: true }).fill('New-web-password-42');
  await page.getByRole('button', { name: 'Update Password', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm Update', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('New-web-password-42');
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Command Dashboard' })).toBeVisible();
});
