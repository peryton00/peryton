# Peryton — Backend & Security Architecture (Rust + Cloudflare + PentAGI)

## Current implementation

- Web uses React/Vite, not Next.js. Deployment services in the topology are targets; this repository does not provision Cloudflare, Render, or Supabase.
- Login always returns `{ access_token, refresh_token, user }`. Web/desktop use HttpOnly access and refresh cookies; mobile uses bearer tokens and SecureStore. Web/desktop refresh automatically after a 401. Refresh rotation locks the token row.
- `POST /api/v1/auth/password` verifies the old password, revokes refresh tokens, increments the account token version, and requires signing in again.
- `GET /api/v1/activity-logs` is admin-only and returns the latest 100 events. Audit records are not cryptographically tamper-evident or protected against database administrators.
- `POST /api/v1/portal/documents/:id/sign` accepts only visible SENT documents owned by the authenticated client. Signing and its version/content snapshot audit event commit in one transaction; repeated acceptance is idempotent.
- PDF GET and POST routes return `application/pdf` bytes. Storage is optional: set all R2 variables, or use `PDF_STORAGE_DIR` for local storage. Objects stay private; authorized API routes generate the current PDF.
- Overdue refresh runs every minute and before invoice lists/dashboard reads. Revenue totals use actual payments, including partial payments, grouped by currency.
- API SQL uses runtime `query_as`/`query`, not SQLx compile-time query macros. `pnpm test:e2e` validates the main queries against fresh migrations in a local PostgreSQL database.
- Native desktop uses a Rust HTTP client with an in-memory cookie jar, so production does not depend on Vite's proxy. Set `PERYTON_API_URL` at build time or runtime.
- Login limiting is per account, not a substitute for edge/IP-based rate limiting in production.

## 1. System Topology

```text
[Web Browser] ──┐
[Tauri Desktop]─┼──► [Cloudflare DNS / WAF] ──► [Render Web Service: Rust Axum API (apps/api)]
[Expo Mobile] ──┘                                   ├──► [Supabase PostgreSQL (SQLx)]
                                                    └──► [Cloudflare R2 (PDFs & Docs)]
[Web / Portal Static Bundle] ◄── [Cloudflare Pages (apps/web)]
```

- **Rust Workspace**:
  - `crates/peryton-core`: Shared domain enums, workflow stage transition validator, integer-cents invoice/tax calculator (shared by `apps/api` and `apps/desktop` Tauri).
  - `apps/api`: Native Rust `Axum` + `Tokio` HTTP server with `SQLx` (parameterized runtime queries validated by database-backed workflow tests).

---

## 2. Unified REST API Contract (`/api/v1/*`)

### 2.1 Auth & Settings
- `POST /api/v1/auth/login` — Argon2id verify; sets `HttpOnly; Secure; SameSite=Lax` cookie (Web/Desktop) or returns `{ access_token, refresh_token }` (Mobile)
- `POST /api/v1/auth/refresh` — Rotates mobile refresh token (revokes previous token)
- `POST /api/v1/auth/logout` — Clears cookie / revokes refresh token
- `GET  /api/v1/auth/me` — Current user profile & role
- `GET/PATCH /api/v1/settings` — Admin-only workspace currency & invoice profile

### 2.2 Admin CRM (`AdminUser` Extractor Required)
- `GET/POST /api/v1/clients` · `GET/PATCH/DELETE /api/v1/clients/:id`
- `GET/POST /api/v1/clients/:id/credentials`
- `POST /api/v1/credentials/:id/reveal` — Decrypts secret in-memory & writes `CREDENTIAL_REVEALED` to `activity_logs`
- `DELETE /api/v1/credentials/:id`
- `GET/POST /api/v1/projects` · `GET/PATCH/DELETE /api/v1/projects/:id`
- `GET/POST /api/v1/projects/:id/milestones; PATCH/DELETE /api/v1/milestones/:id`
- `GET/POST /api/v1/projects/:id/tasks; PATCH/DELETE /api/v1/tasks/:id`
- `GET/POST /api/v1/projects/:id/deployments` · `PATCH/DELETE /api/v1/deployments/:id`
- `GET/POST /api/v1/projects/:id/documents` · `PATCH/DELETE /api/v1/documents/:id`
- `POST /api/v1/documents/:id/pdf` (renders structured doc into branded PDF & uploads to R2) · `GET /api/v1/documents/:id/pdf`
- `GET/POST /api/v1/invoices` · `GET/PATCH /api/v1/invoices/:id`
- `GET /api/v1/invoices/:id/pdf` — Generates/fetches PDF from Cloudflare R2
- `POST /api/v1/invoices/:id/payments` — Records payment & updates invoice status atomically in a DB transaction
- `GET /api/v1/dashboard/summary` — Aggregated pipeline, revenue by currency, overdue alerts

### 2.3 Client Portal (`ClientUser` Extractor — Strict Tenant Scope)
- `GET /api/v1/portal/projects` — Queries `WHERE client_id = $1` (projects, milestones, and public `deploy_url`s only; excludes internal `tasks` and deployment `notes`/`credential_id`)
- `GET /api/v1/portal/documents` — Queries `WHERE client_id = $1 AND client_visible = true`
- `GET /api/v1/portal/documents/:id/pdf` — Enforces `WHERE id = $1 AND client_id = $2 AND client_visible = true`
- `GET /api/v1/portal/invoices` — Queries `WHERE client_id = $1`
- `GET /api/v1/portal/invoices/:id/pdf` — Enforces `WHERE id = $1 AND client_id = $2`

---

## 3. PentAGI Security Controls & Threat Model

| STRIDE Threat | Control in Peryton |
|---|---|
| **Spoofing** | Argon2id password hashing (`argon2` crate); short-lived JWTs (15m) + rotating SHA-256 hashed refresh tokens; `HttpOnly; Secure; SameSite=Lax` cookies; database-backed per-account login limits (10 attempts per 15 minutes); successful login resets the counter. |
| **Tampering** | Strict DTO deserialization (`serde` with `deny_unknown_fields` on sensitive payloads); server-side invoice math in `peryton-core` (client never submits `total_cents`). |
| **Repudiation** | Application-written `activity_logs` table recording logins, credential reveals, stage changes, and payment entries with actor ID & timestamp. |
| **Information Disclosure** | `client_credentials` encrypted with **AES-256-GCM** (`aes-gcm` crate) using a 32-byte `VAULT_ENCRYPTION_KEY` env var and unique 12-byte random nonces; `internal_notes`, deployment `notes`/`credential_id`, and `client_visible = false` documents excluded from all Portal DTOs; `500` error responses return only a safe `request_id` (no stack traces or SQL errors). |
| **Denial of Service** | Cloudflare WAF + rate limiting; request body size limits (`DefaultBodyLimit`) in Axum; `sqlx` connection pool limits for Supabase. |
| **Elevation of Privilege (IDOR/BOLA)** | Compile-time Rust Axum extractors (`AdminUser` vs `ClientUser`). `ClientUser` routes have no `:client_id` URL parameter—they read `client_id` exclusively from the verified session. |

---

## 4. Gravitas Verification Gates (For Implementation Phases)

Every implementation phase must pass before moving to the next:
1. `cargo check` / `cargo clippy -- -D warnings` + isolated PostgreSQL integration tests
2. `cargo test` (unit tests for `peryton-core` invoice math, workflow transitions, AES-256-GCM roundtrip, and integration tests for RBAC/IDOR isolation)
3. TypeScript `tsc --noEmit` + lint on `apps/web` and `apps/mobile`
4. External PentAGI review remains a separate deployment review; it is not an automated repository check
