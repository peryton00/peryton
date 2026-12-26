# Fixes and verification — 23 December 2026

## Corrected behavior

- Web login unwraps the API's `user` field and routes client accounts to the portal.
- Portal types/rendering match the scoped project/document/invoice responses.
- Task and milestone mutations use the backend's item routes. Mobile uses the API's actual project titles, stage values, currencies, invoice payment totals/dates and tax settings.
- Document creation no longer sends server-owned fields rejected by strict DTO validation. PDF generation/downloads consume PDF bytes and no longer depend on an R2 key being present.
- Password changes, audit-log viewing and scoped document signing now have API implementations. Signing records a version/content snapshot atomically and is idempotent.
- Web/desktop cookie renewal and mobile single-flight token refresh are implemented. Password changes invalidate previous access/refresh tokens. Login attempts are limited per account.
- Partial payments are included in revenue; invoice list responses contain paid totals. Overdue status is refreshed automatically. Web payment forms suggest the outstanding balance.
- Optional private R2 or local PDF storage is implemented with content-addressed object keys.
- Packaged desktop uses a native HTTP client/cookie jar; it no longer requires the Vite development proxy. Tray controls and a memory-only cache of previously loaded non-secret lists are available.
- Documentation distinguishes implemented behavior from design targets. Invoice detail JSON was already flat through Serde and was preserved, with regression coverage.

## Verification

The suite uses a fresh PostgreSQL 18 database, local API/Vite services and Chromium. It does not read or mutate the configured Supabase database.

| Workflow | Result |
|---|---|
| CRM, milestones/tasks, vault, deployments, partial/full payments, overdue invoices, PDFs/storage, audit | Passed |
| Portal isolation, hidden documents, document signing and PDF download | Passed |
| Browser login, task update, document creation/PDF generation and invoice detail | Passed |
| Cookie renewal after access removal, logout and refresh revocation | Passed |
| Password change and invalidation of old credentials/tokens | Passed |
| Login attempt limit | Passed |
| Migration application and integer money schema | Passed |
| Mobile API transport, response contracts and concurrent refresh | Passed |
| Browser settings/audit/password-change flow | Passed |

Eight workflows passed together; mobile transport passed on its targeted rerun after fixing its test dependency. All 11 existing Rust unit tests passed. The final web production build, web/mobile lint, mobile TypeScript checks and workspace Clippy with warnings denied all passed.

Run `pnpm test:e2e` to repeat the complete suite. See the local running guide for all checks.

## Limits

- PDF persistence was verified through the local ObjectStore implementation; no live R2 bucket credentials were configured, so cloud delivery is not verified.
- Mobile tests substitute SecureStore and Platform adapters and use the real API. Native iOS/Android screens were not exercised on a device.
- Desktop compiles with the native transport/tray changes; installer execution and native window interaction were not exercised.
- SQL queries remain parameterized runtime queries, not compile-time SQLx query macros. The integration suite exercises the primary paths rather than claiming exhaustive SQL coverage.
- No cloud deployment, schema migration on Supabase, Git initialization or application-data import was performed.
