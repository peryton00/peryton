-- Peryton Initial Schema (14 tables + key indexes)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2.1 workspace_settings (Single-row Freelancer Config)
CREATE TABLE IF NOT EXISTS workspace_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    brand_name TEXT NOT NULL DEFAULT 'Peryton',
    owner_name TEXT NOT NULL,
    owner_email TEXT NOT NULL,
    business_address TEXT,
    tax_label TEXT,
    tax_id TEXT,
    default_currency CHAR(3) NOT NULL DEFAULT 'USD',
    default_tax_bps INTEGER NOT NULL DEFAULT 0,
    invoice_prefix TEXT NOT NULL DEFAULT 'PRY',
    default_terms_markdown TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO workspace_settings (id, brand_name, owner_name, owner_email)
VALUES (1, 'Peryton', 'Freelancer', 'admin@peryton.app')
ON CONFLICT (id) DO NOTHING;

-- 2.4 clients (created before users/credentials/projects/invoices due to FKs)
CREATE TABLE IF NOT EXISTS clients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    company TEXT,
    email TEXT NOT NULL,
    phone TEXT,
    timezone TEXT DEFAULT 'UTC',
    currency CHAR(3),
    billing_address TEXT,
    status TEXT NOT NULL DEFAULT 'LEAD' CHECK (status IN ('LEAD', 'ACTIVE', 'PAUSED', 'ARCHIVED')),
    internal_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.2 users
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('ADMIN', 'CLIENT')),
    client_id UUID REFERENCES clients(id) ON DELETE CASCADE,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_users_client_role CHECK (
        (role = 'ADMIN' AND client_id IS NULL) OR
        (role = 'CLIENT' AND client_id IS NOT NULL)
    )
);

-- 2.3 refresh_tokens
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT UNIQUE NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.5 client_credentials (Encrypted Vault - Admin Only)
CREATE TABLE IF NOT EXISTS client_credentials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    url TEXT,
    username TEXT,
    encrypted_secret BYTEA NOT NULL,
    nonce BYTEA NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.6 projects
CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
    code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('WEBSITE', 'WEBAPP', 'DATABASE', 'BACKEND', 'AUTH', 'SOFTWARE', 'MOBILE')),
    stage TEXT NOT NULL DEFAULT 'LEAD' CHECK (stage IN ('LEAD', 'PROPOSAL', 'ACTIVE', 'REVIEW', 'DELIVERED', 'MAINTENANCE')),
    budget_cents BIGINT NOT NULL DEFAULT 0,
    currency CHAR(3) NOT NULL,
    repo_url TEXT,
    live_url TEXT,
    deadline DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.7 milestones
CREATE TABLE IF NOT EXISTS milestones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    amount_cents BIGINT NOT NULL DEFAULT 0,
    due_date DATE,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED')),
    sort_order INTEGER NOT NULL DEFAULT 0
);

-- 2.8 tasks (Admin Workflow)
CREATE TABLE IF NOT EXISTS tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    milestone_id UUID REFERENCES milestones(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'TODO' CHECK (status IN ('TODO', 'DOING', 'DONE')),
    priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.9 invoices
CREATE TABLE IF NOT EXISTS invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
    project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
    invoice_number TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SENT', 'PAID', 'OVERDUE', 'VOID')),
    currency CHAR(3) NOT NULL,
    subtotal_cents BIGINT NOT NULL,
    tax_bps INTEGER NOT NULL DEFAULT 0,
    total_cents BIGINT NOT NULL,
    r2_pdf_key TEXT,
    issued_at DATE,
    due_at DATE,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.10 invoice_items
CREATE TABLE IF NOT EXISTS invoice_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price_cents BIGINT NOT NULL CHECK (unit_price_cents >= 0)
);

-- 2.11 payments
CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
    amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
    method TEXT NOT NULL CHECK (method IN ('BANK', 'CARD', 'UPI', 'PAYPAL', 'CRYPTO', 'OTHER')),
    reference TEXT,
    paid_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    notes TEXT
);

-- 2.12 project_deployments
CREATE TABLE IF NOT EXISTS project_deployments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    environment TEXT NOT NULL CHECK (environment IN ('DEV', 'STAGING', 'PROD')),
    provider TEXT NOT NULL,
    deploy_url TEXT,
    branch TEXT DEFAULT 'main',
    region TEXT,
    version_tag TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MAINTENANCE', 'DOWN', 'ARCHIVED')),
    credential_id UUID REFERENCES client_credentials(id) ON DELETE SET NULL,
    notes TEXT,
    last_deployed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.13 project_documents
CREATE TABLE IF NOT EXISTS project_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    doc_type TEXT NOT NULL CHECK (doc_type IN ('REQUIREMENTS', 'PROPOSAL', 'CONTRACT_SOW', 'NDA', 'ONBOARDING', 'HANDOVER', 'CUSTOM')),
    title TEXT NOT NULL,
    version TEXT NOT NULL DEFAULT 'v1.0',
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SENT', 'SIGNED', 'ARCHIVED')),
    content_markdown TEXT NOT NULL,
    r2_pdf_key TEXT,
    client_visible BOOLEAN NOT NULL DEFAULT false,
    sent_at TIMESTAMPTZ,
    signed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.14 activity_logs (Tamper-Evident Audit Trail)
CREATE TABLE IF NOT EXISTS activity_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    entity_type TEXT NOT NULL,
    entity_id UUID,
    action TEXT NOT NULL,
    metadata_json JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Key Indexes
CREATE INDEX IF NOT EXISTS idx_projects_client_stage ON projects(client_id, stage);
CREATE INDEX IF NOT EXISTS idx_invoices_client_status ON invoices(client_id, status);
CREATE INDEX IF NOT EXISTS idx_tasks_project_status ON tasks(project_id, status);
CREATE INDEX IF NOT EXISTS idx_deployments_project_env ON project_deployments(project_id, environment);
CREATE INDEX IF NOT EXISTS idx_documents_project_type ON project_documents(project_id, doc_type);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON activity_logs(created_at DESC);
