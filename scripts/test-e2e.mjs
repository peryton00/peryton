import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, createWriteStream } from 'node:fs';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import net from 'node:net';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataRoot = path.join(root, '.test-data');
// Never accidentally run against a pre-existing service on a test port.
for (const port of [15432, 18080, 15173]) {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(port, '127.0.0.1', resolve);
  });
  await new Promise(resolve => probe.close(resolve));
}
await promisify(mkdir)(dataRoot, { recursive: true });
const runRoot = await promisify(mkdtemp)(path.join(dataRoot, 'run-'));
if (!runRoot.startsWith(dataRoot + path.sep)) throw new Error('Invalid test data directory');
const log = createWriteStream(path.join(runRoot, 'services.log'));
const db = new EmbeddedPostgres({
  databaseDir: path.join(runRoot, 'postgres'), user: 'postgres', password: 'peryton-test-only',
  port: 15432, persistent: true, postgresFlags: ['-h', '127.0.0.1'], autoRehydrateSymlinks: true,
  onLog: (message) => log.write(String(message) + '\n'), onError: (message) => log.write(String(message) + '\n'),
});
const children = [];
const databaseUrl = 'postgresql://postgres:peryton-test-only@127.0.0.1:15432/peryton_test';
const env = {
  ...process.env, DATABASE_URL: databaseUrl, DIRECT_URL: databaseUrl,
  PORT: '18080', CORS_ORIGIN: 'http://127.0.0.1:15173', COOKIE_SECURE: 'false', RUN_MIGRATIONS: 'true',
  JWT_SECRET: 'isolated-test-jwt-secret-at-least-32-characters', VAULT_ENCRYPTION_KEY: '42'.repeat(32),
  ADMIN_EMAIL: 'admin@peryton.test', ADMIN_PASSWORD: 'Test-only-password-42',
  PDF_STORAGE_DIR: path.join(runRoot, 'pdfs'), API_PROXY_TARGET: 'http://127.0.0.1:18080',
  TEST_DATABASE_URL: databaseUrl, TEST_PDF_DIR: path.join(runRoot, 'pdfs'),
};
function service(command, args) {
  const child = spawn(command, args, { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.pipe(log, { end: false }); child.stderr.pipe(log, { end: false });
  child.on('error', (error) => log.write(String(error)));
  children.push(child);
  return child;
}
async function ready(url) {
  for (let attempt = 0; attempt < 120; attempt++) {
    try { if ((await fetch(url)).ok) return; } catch { /* service starting */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Service did not start: ${url}. See ${runRoot}/services.log`);
}
try {
  await db.initialise(); await db.start(); await db.createDatabase('peryton_test');
  service(path.join(root, 'target', 'debug', process.platform === 'win32' ? 'peryton-api.exe' : 'peryton-api'), []);
  await ready('http://127.0.0.1:18080/health');
  service(process.execPath, ['apps/web/node_modules/vite/bin/vite.js', 'apps/web', '--host', '127.0.0.1', '--port', '15173', '--strictPort']);
  await ready('http://127.0.0.1:15173');
  const runnerArgs = process.argv.includes('--audit') ? ['scripts/capture-audit.mjs']
    : ['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)];
  const runner = spawn(process.execPath, runnerArgs, {
    cwd: root, env, windowsHide: true, stdio: 'inherit',
  });
  const [code] = await once(runner, 'exit');
  process.exitCode = code ?? 1;
} catch (error) {
  console.error(error); process.exitCode = 1;
} finally {
  for (const child of children.reverse()) {
    child.kill();
    if (child.exitCode === null) await Promise.race([once(child, 'exit'), new Promise(resolve => setTimeout(resolve, 3000))]);
  }
  await db.stop();
  log.end();
  console.log(`Test service logs: ${path.relative(root, runRoot)}/services.log`);
}
