import { chromium, request } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const output = path.resolve('docs/review');
await mkdir(output, { recursive: true });
const api = await request.newContext({ baseURL: 'http://127.0.0.1:18080/api/v1/' });
async function call(method, endpoint, data) {
  const response = await api.fetch(endpoint, { method, data });
  if (!response.ok()) throw new Error(`${endpoint}: ${await response.text()}`);
  return response.status() === 204 ? null : response.json();
}
await call('POST', 'auth/login', { email: 'admin@peryton.test', password: 'Test-only-password-42' });
await call('PATCH', 'settings', { default_currency: 'INR', brand_name: 'Peryton', owner_name: 'Peryton Studio', owner_email: 'studio@example.com' });
const clients = [];
for (const [name, company, currency] of [
  ['Alex Morgan', 'Northstar Studio', 'INR'], ['Sam Rivera', 'Orbit Labs', 'USD'], ['Jamie Chen', 'Aster Commerce', 'EUR'],
]) clients.push(await call('POST', 'clients', { name, company, email: `${company.toLowerCase().replaceAll(' ', '-')}@example.com`, currency, status: 'ACTIVE', internal_notes: 'Demo record for project review.' }));
const projects = [];
for (const [i, [title, category, stage]] of [
  ['Brand website', 'WEBSITE', 'PROPOSAL'], ['Customer workspace', 'WEBAPP', 'ACTIVE'],
  ['Analytics database', 'DATABASE', 'ACTIVE'], ['Payments service', 'BACKEND', 'REVIEW'],
  ['Team sign-in', 'AUTH', 'REVIEW'], ['Desktop inventory', 'SOFTWARE', 'DELIVERED'], ['Field companion', 'MOBILE', 'LEAD'],
].entries()) {
  projects.push(await call('POST', 'projects', { client_id: clients[i % 3].id, code: `PRY-${String(i + 1).padStart(3, '0')}`, title, category, stage, budget_cents: 2500000, currency: clients[i % 3].currency, deadline: '2027-01-15' }));
}
await call('POST', `projects/${projects[1].id}/milestones`, { title: 'Portal delivery', amount_cents: 150000, due_date: '2027-01-12', status: 'IN_PROGRESS' });
await call('POST', `projects/${projects[1].id}/tasks`, { title: 'Review onboarding screens', priority: 'HIGH' });
await call('POST', `projects/${projects[1].id}/deployments`, { environment: 'STAGING', provider: 'Cloudflare Pages', deploy_url: 'https://example.com', version_tag: 'v0.8' });
const doc = await call('POST', `projects/${projects[1].id}/documents`, { doc_type: 'REQUIREMENTS', title: 'Customer workspace requirements', content_markdown: '# Delivery scope\nClient workspace, invoices and project updates.\n# Acceptance\nAll agreed workflows demonstrated at handover.', client_visible: true });
await call('PATCH', `documents/${doc.id}`, { status: 'SENT' });
for (const [i, client] of clients.entries()) {
  const invoice = await call('POST', 'invoices', { client_id: client.id, currency: client.currency, tax_bps: 0, due_at: i === 0 ? '2020-01-01' : '2027-01-15', items: [{ description: 'Project milestone', quantity: 1, unit_price_cents: 2500000 }] });
  await call('PATCH', `invoices/${invoice.id}`, { status: 'SENT' });
  if (i === 0) await call('POST', `invoices/${invoice.id}/payments`, { amount_cents: 1000000, method: 'UPI' });
}
await call('POST', `clients/${clients[1].id}/invite`, { password: 'Portal-review-password-42' });

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:15173/login');
  await page.getByLabel('Email', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.screenshot({ path: path.join(output, 'login.png') });
  await page.getByLabel('Email', { exact: true }).fill('admin@peryton.test');
  await page.getByLabel('Password', { exact: true }).fill('Test-only-password-42');
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.waitForURL('http://127.0.0.1:15173/');
  for (const [route, filename, heading] of [
    ['/', 'dashboard.png', 'Command Dashboard'], ['/customers', 'customers.png', 'Customers'],
    ['/workflow', 'workflow.png', 'Workflow & Pipeline'], ['/invoices', 'invoices.png', 'Invoices & Payments'],
  ]) {
    await page.goto(`http://127.0.0.1:15173${route}`);
    await page.waitForLoadState('networkidle');
    const readyText = route === '/' ? 'Project Deadlines'
      : route === '/customers' ? 'Northstar Studio'
        : route === '/workflow' ? 'Customer workspace' : 'Project milestone';
    if (route === '/invoices') {
      await page.locator('tbody tr').first().waitFor();
    } else {
      await page.getByText(readyText, { exact: true }).first().waitFor();
    }
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(output, filename), fullPage: true });
    console.log(`Captured ${heading}`);
  }
  await page.goto('http://127.0.0.1:15173/workflow');
  await page.getByText('Customer workspace', { exact: true }).click();
  await page.getByText('Portal delivery', { exact: true }).waitFor();
  await page.screenshot({ path: path.join(output, 'project-detail.png'), fullPage: true });
  const metadata = await page.evaluate(() => ({
    headingFont: getComputedStyle(document.querySelector('h1')).fontFamily,
    bodyFont: getComputedStyle(document.body).fontFamily,
    displayFontLoaded: document.fonts.check('20px Nevera'),
    viewport: { width: innerWidth, height: innerHeight },
  }));
  await writeFile(path.join(output, 'observations.json'), JSON.stringify(metadata, null, 2));

  const mark = await readFile('assets/brand/peryton-mark.svg', 'utf8');
  await page.setContent(`<html><body style="margin:0;background:#04060d;display:grid;place-items:center;height:640px">${mark}</body></html>`);
  await page.setViewportSize({ width: 640, height: 640 });
  await page.screenshot({ path: path.join(output, 'current-svg.png') });

  const portalPage = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  await portalPage.goto('http://127.0.0.1:15173/login');
  await portalPage.getByLabel('Email', { exact: true }).fill(clients[1].email);
  await portalPage.getByLabel('Password', { exact: true }).fill('Portal-review-password-42');
  await portalPage.getByRole('button', { name: 'Sign In', exact: true }).click();
  await portalPage.waitForURL('http://127.0.0.1:15173/portal');
  await portalPage.getByText('Customer workspace', { exact: true }).waitFor();
  await portalPage.screenshot({ path: path.join(output, 'portal.png'), fullPage: true });
} finally {
  await browser.close(); await api.dispose();
}
