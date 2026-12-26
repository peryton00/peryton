# Peryton

Freelancer CRM with a React/Vite admin app and client portal, Rust/Axum API,
PostgreSQL storage, Tauri desktop app, and Expo mobile admin app.

Start with [the local running guide](docs/LOCAL_RUNNING_GUIDE.md).

- [Features and implementation scope](docs/FEATURES_AND_WORKFLOWS.md)
- [Backend, authentication and API contract](docs/BACKEND_AND_SECURITY.md)
- [Database and migrations](docs/DATABASE_ARCHITECTURE.md)
- [Visual design](docs/VISUAL_DESIGN.md)
- [Fixes and verification](docs/VERIFICATION.md)
- [Product and brand gap audit](docs/PRODUCT_GAP_AUDIT.md)

## Checks

```powershell
pnpm install
pnpm exec playwright install chromium
pnpm --filter web build
pnpm lint
npm --prefix apps/mobile run typecheck
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
pnpm test:e2e
```

The end-to-end runner starts a fresh local PostgreSQL database and API, uses
headless Chromium, and shuts down its services afterward. It never uses `.env`
database credentials. Ports 15432, 18080 and 15173 must be free. Logs and test PDF
objects are retained under ignored `.test-data/run-*` directories. Browser failure
traces and screenshots appear in `test-results/` and `playwright-report/`.

R2 storage is optional. Local tests exercise the same storage interface using a
filesystem object store; a live R2 bucket needs its own environment configuration.
Mobile transport tests substitute the native SecureStore/Platform adapters while
using the real API; they do not replace device testing.
