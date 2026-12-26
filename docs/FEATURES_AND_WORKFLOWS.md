# Peryton — Features & Multi-Platform Spec

## Implementation scope

This document combines implemented workflows with design targets. Implemented: admin CRUD, vault, pipeline, milestones/tasks, deployments, document generation/sharing/signing, invoices/payments, settings/audit, client portal, mobile admin screens and desktop tray/API transport. Desktop cache is read-only, memory-only, limited to previously loaded lists, and cleared on logout/mutations; there is no offline write queue or persistent offline sign-in. Dedicated active-session management, public terms acceptance separate from document signing, and full custom PDF typography remain future work. Portal invoices currently expose summaries and PDF downloads; the admin detail endpoint contains line items and payment history.

## 1. Platform Surfaces

| Surface | Technology | Role |
|---|---|---|
| **Web App & Client Portal** | React + Vite + Pure CSS & SCSS Modules (Cloudflare Pages) | Primary browser CRM for you + `/portal` for your customers (both feature the Peryton SVG opening animation) |
| **Desktop Software** | Tauri v2 (Rust + WebView2/WebKit) | Native Windows/macOS/Linux app with cold-launch Peryton logo intro, tray icon & session-memory cache of previously loaded lists |
| **Mobile App** | Expo (React Native) + `expo-blur` | On-the-go iOS/Android CRM with native splash-to-Reanimated logo intro for logging payments & checking tasks |

---

## 2. Admin CRM Features (Freelancer Workspace)

1. **Command Dashboard**
   - Monthly & YTD revenue (converted/grouped by currency)
   - Active builds breakdown by category (`Website`, `Webapp`, `Database`, `Backend`, `Auth`, `Software`, `Mobile`)
   - Pending & overdue invoice alerts
   - Upcoming project deadlines & milestone due dates

2. **Customers (360° Client Directory)**
   - Contact details, company, timezone, preferred currency, billing address, status (`LEAD`, `ACTIVE`, `PAUSED`, `ARCHIVED`)
   - Private `internal_notes` (hidden from Client Portal)
   - **Encrypted Credential Vault**: Store client hosting, DB, domain, and API credentials encrypted with AES-256-GCM; click-to-reveal with audit logging
   - One-click **Invite to Client Portal** (creates scoped `CLIENT` login)

3. **Workflow, Deployments & Project Pipeline**
   - **Kanban + List Views** across 6 stages: `Lead` → `Proposal` → `Active Build` → `Client Review` → `Delivered` → `Maintenance`
   - Project code (`PRY-001` in Croparo), repo link, live URL, deadline, budget
   - **Milestones**: Client-visible phases with deliverable descriptions, due dates, and billable amounts
   - **Tasks**: Internal checklist (`TODO`, `DOING`, `DONE`) with priority
   - **Deployment Registry (Per-Project)**: Track `DEV` / `STAGING` / `PROD` environments, hosting provider (Cloudflare, Vercel, VPS, App Store, etc.), deploy URL, branch, region, version tag, last deployed timestamp, build/DNS notes, and optional link to an encrypted vault credential

4. **Client Requirement & Post-Deal Document Generator**
   - **Requirement Document (SRS) Generator**: Build structured client requirement docs (scope, user stories, tech stack, database/auth/API deliverables, exclusions, acceptance criteria) and export as a Peryton-branded PDF
   - **Post-Deal Document Pack**: Generate and track documents needed after closing a deal:
     - `CONTRACT_SOW` (Statement of Work & payment schedule)
     - `NDA` (Non-Disclosure Agreement)
     - `ONBOARDING` (Kickoff & asset/access checklist)
     - `HANDOVER` (Final delivery, repo/deployment summary, credentials/maintenance guide)
   - Version tracking (`v1.0`, `v1.1`), status (`DRAFT` → `SENT` → `SIGNED`), optional Cloudflare R2 PDF storage, and a `client_visible` toggle to publish directly to the Client Portal

4. **Payments & Branded PDF Invoicing**
   - **Selectable Currency**: Workspace default (`workspace_settings.default_currency`), per-client override, and per-invoice selector (`USD`, `INR`, `EUR`, `GBP`, etc.)
   - **Configurable Invoice Profile**: Your name/brand, email, address, optional Tax ID/label (`GST`/`VAT`), and tax rate in basis points
   - **Line Items & Payments**: Partial or full payment logging (`Bank`, `Card`, `UPI`, `PayPal`, `Crypto`), automatic `PAID` / `OVERDUE` status transitions
   - **PDF Generation**: Server-side Rust PDF using Helvetica, workspace billing details and optional private R2 storage; custom PDF fonts/emblem remain a design target

5. **Settings**
   - Selectable default currency, tax label/rate, invoice prefix, and freelancer billing profile
   - Security: Change password, invalidate sessions on password change, inspect `activity_logs`

---

## 3. Client Portal Features (`/portal`)

Customers log in with their scoped `CLIENT` account and see **only their own data**:
- **My Projects**: Live stage progress bar (`Proposal` → `Delivered`), milestone status, live/staging URLs
- **My Documents**: View and download shared Requirement Docs, Contracts/SOWs, Onboarding Briefs, and Handover Docs (`client_visible = true` only)
- **My Invoices**: View invoice status (`Sent`, `Paid`, `Overdue`), line items, payment history, and download Peryton-branded PDF invoices
- **Strict Isolation**: No access to other clients, internal tasks, internal notes, deployment credentials, or the credential vault

---

## 4. Legal Pages, Terms & Conditions, and System Error States

### 4.1 Terms & Conditions + Privacy Policy
- **Public & Portal Routes**: `/terms` (Terms & Conditions) and `/privacy` (Privacy Policy) styled in the Peryton glass theme, accessible from Login, Client Portal footer, Desktop About, and Mobile Settings.
- **Deal & Invoice Terms**: Configurable `default_terms_markdown` in `workspace_settings` (payment terms, late fees, IP ownership, revision limits) automatically appended to Quotes, SOWs, and PDF Invoices.
- **Acceptance Audit**: When a client accepts Terms or signs a SOW/Requirements doc in `/portal`, Peryton records `accepted_at` and logs the event in `activity_logs`.

### 4.2 Branded Error & 404 Pages (Zero Emojis, Phosphor Icons)
- **`404` Not Found**: Peryton orbital reticle mark + Croparo `404` badge + Nevera heading + contextual CTA (`Return to Dashboard` or `Return to Portal`).
- **`403` Forbidden**: Shown when a `CLIENT` account attempts to access Admin routes or another client's resource.
- **`500` / Error Boundary**: Glass recovery card displaying a safe **Request / Correlation ID** (never raw stack traces or SQL errors) + `Retry` action.
- **Offline / API Unreachable State**: Dedicated glass banner/fallback screen for Tauri Desktop and Expo Mobile when the Rust/Cloudflare backend is unreachable.
