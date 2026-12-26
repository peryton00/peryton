# Peryton — Local Running Guide

## 1. Environment (`.env`)
Install web/test dependencies with `pnpm install`, and mobile dependencies with `npm --prefix apps/mobile ci`.
Copy `.env.example` to `.env` and replace its example secrets before running the app.
Ensure `.env` in the repository root has:
- `DATABASE_URL` — Your Supabase Postgres URI (`postgresql://...`)
- `PORT=8080`
- `CORS_ORIGIN=http://localhost:5173`
- `COOKIE_SECURE=false`
- `RUN_MIGRATIONS=true`
- `JWT_SECRET` (at least 32 characters)
- `VAULT_ENCRYPTION_KEY` (64 hex characters / 32 bytes)
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` (8+ characters) create the first administrator only when none exists.
- `DIRECT_URL` is used for migrations if set. Both migrations must be applied for the updated API.
- Optional PDF storage: set `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` together, or set `PDF_STORAGE_DIR` for local private objects. With neither configured, PDFs download directly without persistence.

---

## 2. Start the Backend API (Terminal 1)
```powershell
cargo run -p peryton-api
```
- Runs migrations automatically when `RUN_MIGRATIONS=true`.
- Listens on `http://localhost:8080` (health check: `http://localhost:8080/health`).

---

## 3. Start the Web CRM & Client Portal (Terminal 2)
```powershell
pnpm --filter web dev
```
- Opens at `http://localhost:5173/`.
- Vite automatically proxies `/api/*` and `/health` to `http://localhost:8080`.
- Client Portal route: `http://localhost:5173/portal`
- Legal & System routes: `/terms`, `/privacy`, `/404`

---

## 4. Start the Mobile App (Terminal 3, Optional)
```powershell
cd apps/mobile
npx expo start
```
- Scan the QR code with **Expo Go** on your phone (or press `a` for Android emulator / `i` for iOS simulator).
- To point the mobile app at your local Rust API on the same Wi-Fi, set `EXPO_PUBLIC_API_URL=http://<YOUR-LOCAL-LAN-IP>:8080` before starting Expo.

---

## 5. Run the Desktop Software (Tauri v2)
`@tauri-apps/cli` is already installed in the workspace (`devDependencies`). Run the native desktop app (starts `apps/web` automatically on port `5173` and opens the native Peryton window):
```powershell
cd apps/desktop
pnpm tauri dev
```
To build the production Windows installer (`.msi` / `.exe`):
```powershell
$env:PERYTON_API_URL = "https://api.example.com"
cd apps/desktop
pnpm tauri build
```

The endpoint is embedded at build time and may be overridden with `PERYTON_API_URL` at runtime.
Packaged desktop requests use a Rust HTTP client and in-memory cookie jar, not Vite's proxy.
Only HTTPS is permitted for remote endpoints; localhost HTTP is allowed for development.
Desktop tray actions open the window or quit. Previously loaded list data is cached in memory
for the current session; offline mutations fail visibly and no offline write queue exists.

For browser deployment, reverse-proxy `/api/*` to the Rust API on the same origin, or set
`VITE_API_URL` to a same-site API subdomain and `CORS_ORIGIN` to the web origin. Set
`COOKIE_SECURE=true` in production. Unrelated web/API domains are not supported by the
SameSite=Lax cookie setup; use a same-origin proxy. No cloud resources are provisioned by this repository.
*(If you ever prefer the global Cargo CLI instead, use `cargo install tauri-cli --locked` so it uses compatible locked dependency versions.)*

---

## 6. Verification Commands
```powershell
# Rust tests & lint
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings

# Web typecheck & production build
pnpm --filter web build
pnpm lint

# Mobile TypeScript check
cd apps/mobile; npx tsc --noEmit
```

Run full database and browser workflows from the repository root:

```powershell
pnpm exec playwright install chromium
pnpm test:e2e
```

This builds the API and starts isolated services on PostgreSQL 15432, API 18080 and web 15173.
All ports must be free. It uses fresh local test credentials and migrations, never Supabase.
Tests cover CRM, tasks/milestones, vault, payments, overdue status, PDFs, portal isolation,
document signing, cookie renewal/logout, password changes, rate limits, and mobile API contracts.
Service logs remain in `.test-data/run-*/services.log`; the test services are stopped afterward.
