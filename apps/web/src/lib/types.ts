export type UserRole = 'ADMIN' | 'CLIENT';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  client_id: string | null;
}

export interface WorkspaceSettings {
  id: number;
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
  updated_at: string;
}

export type ClientStatus = 'LEAD' | 'ACTIVE' | 'PAUSED' | 'ARCHIVED';

export interface Client {
  id: string;
  name: string;
  company: string | null;
  email: string;
  phone: string | null;
  timezone: string | null;
  currency: string | null;
  billing_address: string | null;
  status: ClientStatus;
  internal_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClientCredential {
  id: string;
  client_id: string;
  label: string;
  url: string | null;
  username: string | null;
  updated_at: string;
}

export type ProjectCategory =
  | 'WEBSITE'
  | 'WEBAPP'
  | 'DATABASE'
  | 'BACKEND'
  | 'AUTH'
  | 'SOFTWARE'
  | 'MOBILE'
  | 'FULLSTACK';

export type ProjectStage =
  | 'LEAD'
  | 'PROPOSAL'
  | 'ACTIVE'
  | 'REVIEW'
  | 'DELIVERED'
  | 'MAINTENANCE';

export interface Project {
  id: string;
  client_id: string;
  code: string;
  title: string;
  category: ProjectCategory;
  stage: ProjectStage;
  budget_cents: number;
  currency: string;
  repo_url: string | null;
  live_url: string | null;
  deadline: string | null;
  created_at: string;
  updated_at: string;
}

export type MilestoneStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';

export interface Milestone {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  amount_cents: number;
  due_date: string | null;
  status: MilestoneStatus;
  sort_order: number;
}

export type TaskStatus = 'TODO' | 'DOING' | 'DONE';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';

export interface Task {
  due_date: string | null;
  notes: string | null;
  id: string;
  project_id: string;
  milestone_id: string | null;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  created_at: string;
}

export type DeploymentEnvironment = 'DEV' | 'STAGING' | 'PROD';
export type DeploymentStatus = 'ACTIVE' | 'MAINTENANCE' | 'DOWN' | 'ARCHIVED';

export interface ProjectDeployment {
  id: string;
  project_id: string;
  environment: DeploymentEnvironment;
  provider: string;
  deploy_url: string | null;
  branch: string | null;
  region: string | null;
  version_tag: string | null;
  status: DeploymentStatus;
  credential_id?: string | null;
  notes?: string | null;
  last_deployed_at: string | null;
  updated_at: string;
}

export type DocumentType =
  | 'REQUIREMENTS'
  | 'PROPOSAL'
  | 'CONTRACT_SOW'
  | 'NDA'
  | 'ONBOARDING'
  | 'HANDOVER'
  | 'CUSTOM';

export type DocumentStatus = 'DRAFT' | 'SENT' | 'SIGNED' | 'ARCHIVED';

export interface ProjectDocument {
  parent_document_id: string | null;
  id: string;
  project_id: string;
  client_id: string;
  doc_type: DocumentType;
  title: string;
  version: string;
  status: DocumentStatus;
  content_markdown: string;
  r2_pdf_key: string | null;
  client_visible: boolean;
  sent_at: string | null;
  signed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type PortalDocument = Pick<ProjectDocument,
  'id' | 'project_id' | 'doc_type' | 'title' | 'version' | 'status' | 'content_markdown' | 'sent_at' | 'signed_at' | 'updated_at'>;

export type InvoiceStatus = 'DRAFT' | 'SENT' | 'PAID' | 'OVERDUE' | 'VOID';
export type PaymentMethod = 'BANK' | 'CARD' | 'UPI' | 'PAYPAL' | 'CRYPTO' | 'OTHER';

export interface InvoiceItem {
  id: string;
  invoice_id: string;
  description: string;
  quantity: number;
  unit_price_cents: number;
}

export interface Payment {
  reversed_at: string | null;
  reversal_reason: string | null;
  reversal_kind: 'CORRECTION' | 'REFUND' | null;
  id: string;
  invoice_id: string;
  amount_cents: number;
  method: PaymentMethod;
  reference: string | null;
  paid_at: string;
  notes: string | null;
}

export interface Invoice {
  id: string;
  client_id: string;
  project_id: string | null;
  invoice_number: string;
  status: InvoiceStatus;
  currency: string;
  subtotal_cents: number;
  discount_cents: number;
  discount_label: string | null;
  tax_bps: number;
  total_cents: number;
  paid_cents: number;
  notes_markdown: string | null;
  r2_pdf_key: string | null;
  issued_at: string | null;
  due_at: string | null;
  paid_at: string | null;
  created_at: string;
  items?: InvoiceItem[];
  payments?: Payment[];
}

export type PortalInvoice = Pick<Invoice,
  'id' | 'project_id' | 'invoice_number' | 'status' | 'currency' | 'subtotal_cents' | 'tax_bps' | 'total_cents' | 'paid_cents' | 'issued_at' | 'due_at' | 'paid_at'>;

export interface CurrencyRevenue {
  currency: string;
  monthly_cents: number;
  ytd_cents: number;
}

export interface CategoryCount {
  category: ProjectCategory;
  count: number;
}

export interface DashboardSummary {
  default_currency: string;
  revenue_by_currency: CurrencyRevenue[];
  active_builds_by_category: CategoryCount[];
  pending_invoices_count: number;
  overdue_invoices_count: number;
  upcoming_deadlines: Project[];
  upcoming_milestones: Milestone[];
}

export interface ActivityLog {
  id: string;
  actor_user_id: string | null;
  client_id: string | null;
  entity_type: string;
  entity_id: string | null;
  action: string;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface PortalProjectBundle {
  id: string;
  code: string;
  title: string;
  category: ProjectCategory;
  stage: ProjectStage;
  budget_cents: number;
  currency: string;
  live_url: string | null;
  deadline: string | null;
  milestones: Milestone[];
  deployments: Pick<
    ProjectDeployment,
    'id' | 'project_id' | 'environment' | 'provider' | 'deploy_url' | 'version_tag' | 'status' | 'last_deployed_at'
  >[];
}

export interface Followup {
  id: string;
  client_id: string;
  title: string;
  due_date: string;
  notes: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface CustomerWorkspace {
  client: Client;
  projects: Project[];
  milestones: Milestone[];
  tasks: Task[];
  deployments: ProjectDeployment[];
  documents: ProjectDocument[];
  invoices: Invoice[];
  payments: Payment[];
  followups: Followup[];
  activity: ActivityLog[];
}

export interface ActionItem {
  id: string;
  kind: 'FOLLOW_UP' | 'TASK' | 'MILESTONE' | 'PAYMENT' | 'PROJECT';
  title: string;
  due_date: string;
  client_id: string;
  client_name: string;
  project_id: string | null;
}
