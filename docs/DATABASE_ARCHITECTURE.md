# Peryton — Database Architecture Source of Truth

## Migration additions

The initial migration defines the 14 domain tables below. Migration `20261223000002_sessions_and_login_limits.sql` adds `users.password_changed_at`, `users.auth_version`, a `login_attempts` table, and a refresh-token user index. Apply both migrations before starting the updated API. The end-to-end runner uses a separate local database and never uses the configured Supabase database.

- **Engine**: PostgreSQL (hosted on **Supabase**: `https://walqkuokmikyldtzqflh.supabase.co`)
- **Driver / ORM**: Rust **`sqlx`** (parameterized runtime SQL queries + versioned SQL migrations)
- **Connection Strategy**:
  - `DATABASE_URL` (Supabase Transaction/Session Pooler) for the Rust `Axum` API runtime.
  - `DIRECT_URL` (Supabase Direct Postgres port `5432`) for `sqlx migrate run`.
  - Secrets are **never** committed; stored in `.env` (local) and host environment variables (production).

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    WORKSPACE_SETTINGS ||--o{ INVOICES : "defaults"
    CLIENTS ||--o{ USERS : "portal login"
    CLIENTS ||--o{ CLIENT_CREDENTIALS : "encrypted vault"
    CLIENTS ||--o{ PROJECTS : "owns"
    CLIENTS ||--o{ INVOICES : "billed"
    PROJECTS ||--o{ MILESTONES : "phases"
    PROJECTS ||--o{ TASKS : "work items"
    PROJECTS ||--o{ PROJECT_DEPLOYMENTS : "environments"
    PROJECTS ||--o{ PROJECT_DOCUMENTS : "deliverables"
    MILESTONES ||--o{ TASKS : "groups"
    INVOICES ||--o{ INVOICE_ITEMS : "line items"
    INVOICES ||--o{ PAYMENTS : "settled by"
    USERS ||--o{ ACTIVITY_LOGS : "audits"
```

---

## 2. Tables & Schema Specification

> **Money Rule**: Every monetary column uses `BIGINT` in **minor units (integer cents/paise)** paired with an ISO-4217 `currency` code (`CHAR(3)`). Tax rates use `INTEGER` **basis points** (`1800` = `18.00%`).

### 2.1 `workspace_settings` (Single-row Freelancer Config)
Allows selecting default currency and invoice branding dynamically from Settings:
- `id` (`SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1)`)
- `brand_name` (`TEXT NOT NULL DEFAULT 'Peryton'`)
- `owner_name` (`TEXT NOT NULL`)
- `owner_email` (`TEXT NOT NULL`)
- `business_address` (`TEXT`)
- `tax_label` (`TEXT`, e.g. `'GST'`, `'VAT'`, `'Tax'`)
- `tax_id` (`TEXT`, optional)
- `default_currency` (`CHAR(3) NOT NULL DEFAULT 'USD'`) — selectable (`USD`, `INR`, `EUR`, `GBP`, etc.)
- `default_tax_bps` (`INTEGER NOT NULL DEFAULT 0`)
- `invoice_prefix` (`TEXT NOT NULL DEFAULT 'PRY'`)
- `default_terms_markdown` (`TEXT`) — default Terms & Conditions appended to SOWs, Quotes, and PDF Invoices
- `updated_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)

### 2.2 `users`
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `email` (`TEXT UNIQUE NOT NULL`)
- `password_hash` (`TEXT NOT NULL`) — Argon2id PHC string
- `role` (`TEXT NOT NULL CHECK (role IN ('ADMIN', 'CLIENT'))`)
- `client_id` (`UUID REFERENCES clients(id) ON DELETE CASCADE`) — `NULL` for `ADMIN`, required for `CLIENT`
- `is_active` (`BOOLEAN NOT NULL DEFAULT true`)
- `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)

### 2.3 `refresh_tokens` (Mobile & Session Rotation)
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `user_id` (`UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`)
- `token_hash` (`TEXT UNIQUE NOT NULL`) — SHA-256 of opaque refresh token
- `expires_at` (`TIMESTAMPTZ NOT NULL`)
- `revoked_at` (`TIMESTAMPTZ`)
- `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)

### 2.4 `clients`
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `name` (`TEXT NOT NULL`)
- `company` (`TEXT`)
- `email` (`TEXT NOT NULL`)
- `phone` (`TEXT`)
- `timezone` (`TEXT DEFAULT 'UTC'`)
- `currency` (`CHAR(3)`) — overrides `workspace_settings.default_currency` if set
- `billing_address` (`TEXT`)
- `status` (`TEXT NOT NULL DEFAULT 'LEAD' CHECK (status IN ('LEAD', 'ACTIVE', 'PAUSED', 'ARCHIVED'))`)
- `internal_notes` (`TEXT`) — **Admin-only; never returned to Client Portal**
- `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)
- `updated_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)

### 2.5 `client_credentials` (Encrypted Vault — Admin Only)
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `client_id` (`UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE`)
- `label` (`TEXT NOT NULL`) — e.g. `"Supabase Prod"`, `"Vercel"`, `"SSH"`
- `url` (`TEXT`)
- `username` (`TEXT`)
- `encrypted_secret` (`BYTEA NOT NULL`) — AES-256-GCM ciphertext + auth tag
- `nonce` (`BYTEA NOT NULL`) — 12-byte unique random nonce per row/update
- `updated_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)

### 2.6 `projects`
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `client_id` (`UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT`)
- `code` (`TEXT UNIQUE NOT NULL`) — e.g. `PRY-001`
- `title` (`TEXT NOT NULL`)
- `category` (`TEXT NOT NULL CHECK (category IN ('WEBSITE', 'WEBAPP', 'DATABASE', 'BACKEND', 'AUTH', 'SOFTWARE', 'MOBILE'))`)
- `stage` (`TEXT NOT NULL DEFAULT 'LEAD' CHECK (stage IN ('LEAD', 'PROPOSAL', 'ACTIVE', 'REVIEW', 'DELIVERED', 'MAINTENANCE'))`)
- `budget_cents` (`BIGINT NOT NULL DEFAULT 0`)
- `currency` (`CHAR(3) NOT NULL`)
- `repo_url` (`TEXT`)
- `live_url` (`TEXT`)
- `deadline` (`DATE`)
- `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)
- `updated_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)

### 2.7 `milestones`
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `project_id` (`UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE`)
- `title` (`TEXT NOT NULL`)
- `description` (`TEXT`)
- `amount_cents` (`BIGINT NOT NULL DEFAULT 0`)
- `due_date` (`DATE`)
- `status` (`TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED'))`)
- `sort_order` (`INTEGER NOT NULL DEFAULT 0`)

### 2.8 `tasks` (Admin Workflow)
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `project_id` (`UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE`)
- `milestone_id` (`UUID REFERENCES milestones(id) ON DELETE SET NULL`)
- `title` (`TEXT NOT NULL`)
- `status` (`TEXT NOT NULL DEFAULT 'TODO' CHECK (status IN ('TODO', 'DOING', 'DONE'))`)
- `priority` (`TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH'))`)
- `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)

### 2.9 `invoices`
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `client_id` (`UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT`)
- `project_id` (`UUID REFERENCES projects(id) ON DELETE SET NULL`)
- `invoice_number` (`TEXT UNIQUE NOT NULL`) — e.g. `PRY-2026-001`
- `status` (`TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SENT', 'PAID', 'OVERDUE', 'VOID'))`)
- `currency` (`CHAR(3) NOT NULL`) — selectable per invoice (defaults to client or workspace currency)
- `subtotal_cents` (`BIGINT NOT NULL`)
- `tax_bps` (`INTEGER NOT NULL DEFAULT 0`)
- `total_cents` (`BIGINT NOT NULL`)
- `r2_pdf_key` (`TEXT`) — object key in Cloudflare R2
- `issued_at` (`DATE`)
- `due_at` (`DATE`)
- `paid_at` (`TIMESTAMPTZ`)
- `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)

### 2.10 `invoice_items`
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `invoice_id` (`UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE`)
- `description` (`TEXT NOT NULL`)
- `quantity` (`INTEGER NOT NULL CHECK (quantity > 0)`)
- `unit_price_cents` (`BIGINT NOT NULL CHECK (unit_price_cents >= 0)`)

### 2.11 `payments`
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `invoice_id` (`UUID NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT`)
- `amount_cents` (`BIGINT NOT NULL CHECK (amount_cents > 0)`)
- `method` (`TEXT NOT NULL CHECK (method IN ('BANK', 'CARD', 'UPI', 'PAYPAL', 'CRYPTO', 'OTHER'))`)
- `reference` (`TEXT`)
- `paid_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)
- `notes` (`TEXT`)

### 2.12 `project_deployments` (Per-Project Hosting & Release Info)
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `project_id` (`UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE`)
- `environment` (`TEXT NOT NULL CHECK (environment IN ('DEV', 'STAGING', 'PROD'))`)
- `provider` (`TEXT NOT NULL`) — e.g. `'Cloudflare Pages'`, `'Fly.io'`, `'Supabase'`, `'App Store'`, `'Play Store'`, `'VPS'`
- `deploy_url` (`TEXT`)
- `branch` (`TEXT DEFAULT 'main'`)
- `region` (`TEXT`)
- `version_tag` (`TEXT`)
- `status` (`TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MAINTENANCE', 'DOWN', 'ARCHIVED'))`)
- `credential_id` (`UUID REFERENCES client_credentials(id) ON DELETE SET NULL`) — optional link to encrypted vault entry (Admin-only)
- `notes` (`TEXT`) — build commands, DNS/SSL notes, env var checklist (Admin-only)
- `last_deployed_at` (`TIMESTAMPTZ`)
- `updated_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)

### 2.13 `project_documents` (Requirements, Post-Deal & Handover Docs)
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `project_id` (`UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE`)
- `client_id` (`UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE`)
- `doc_type` (`TEXT NOT NULL CHECK (doc_type IN ('REQUIREMENTS', 'PROPOSAL', 'CONTRACT_SOW', 'NDA', 'ONBOARDING', 'HANDOVER', 'CUSTOM'))`)
- `title` (`TEXT NOT NULL`)
- `version` (`TEXT NOT NULL DEFAULT 'v1.0'`)
- `status` (`TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SENT', 'SIGNED', 'ARCHIVED'))`)
- `content_markdown` (`TEXT NOT NULL`) — structured source content for editing & PDF rendering
- `r2_pdf_key` (`TEXT`) — generated PDF stored in Cloudflare R2
- `client_visible` (`BOOLEAN NOT NULL DEFAULT false`) — controls visibility in Client Portal
- `sent_at` (`TIMESTAMPTZ`)
- `signed_at` (`TIMESTAMPTZ`)
- `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)
- `updated_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)

### 2.14 `activity_logs` (Application Audit Trail)
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `actor_user_id` (`UUID REFERENCES users(id) ON DELETE SET NULL`)
- `client_id` (`UUID REFERENCES clients(id) ON DELETE SET NULL`)
- `entity_type` (`TEXT NOT NULL`)
- `entity_id` (`UUID`)
- `action` (`TEXT NOT NULL`) — e.g. `CREDENTIAL_REVEALED`, `INVOICE_PAID`, `STAGE_CHANGED`
- `metadata_json` (`JSONB NOT NULL DEFAULT '{}'`)
- `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)

---

## 3. Key Indexes
- `idx_projects_client_stage` on `projects(client_id, stage)`
- `idx_invoices_client_status` on `invoices(client_id, status)`
- `idx_tasks_project_status` on `tasks(project_id, status)`
- `idx_deployments_project_env` on `project_deployments(project_id, environment)`
- `idx_documents_project_type` on `project_documents(project_id, doc_type)`
- `idx_activity_logs_created` on `activity_logs(created_at DESC)`
