# Peryton product and brand audit

Reviewed 23 December 2026 against the supplied freelancer CRM brief and six visual references. This is the broader product assessment requested after the integration fixes. Open findings below are not claimed as fixed by the earlier workflow tests; see [verification](VERIFICATION.md) for exactly what changed and passed.

## Current position

Peryton is a working CRM MVP with a real database and API, a web admin interface, a client portal, a desktop wrapper and a smaller mobile admin interface. It can track customers, categorized projects, tasks, milestones, credentials, deployments, documents, invoices and manually recorded payments. It is not yet a complete place to operate the whole freelance business.

The central missing connection is a customer workspace showing the customer's projects, agreed scope, delivery progress, documents, invoice balances, payment history and next action together. These records currently live in separate sections. Hosting and deployment entries are a registry of information, not controls that provision databases, deploy software or monitor external services.

| Area | Present | Missing for everyday control |
|---|---|---|
| Customers | Contacts, currency, status, notes, credential vault, portal account creation | Unified customer history, related projects and balances, multiple contacts, attachments, follow-ups |
| Sales and delivery | Six project stages, seven service categories, project editing, task creation/completion, milestone records | Lead next actions, milestone date/status/edit controls, richer task editing and due dates, scope/change tracking, handover checklist |
| Money | Itemized invoices, tax, currencies, partial/full manual payments, overdue status, PDFs, revenue by currency | Reliable issued-document rules, payment correction/refund process, expenses and profitability, recurring retainers, optional payment collection integration |
| Documents and portal | Shared scope documents, signing with audit snapshot, project/invoice visibility, PDF download | Immutable signed versions, complete multipage PDFs, document editing/version history, client feedback/revision requests, invitation email and password recovery |
| Desktop and mobile | Desktop native API transport/tray; mobile reads major records and handles selected task/payment/vault actions | Mobile creation/editing parity, branded native assets, real device and installer testing, release/update pipeline |
| Business continuity | PostgreSQL migrations, authentication, scoped portal, audit records | Export/restore workflow, verified backups, deployment/runbook completion, archive/retention decisions |

## Priority 1: data correctness before real business records

These are source-review findings uncovered during this broader assessment. Add dedicated regression coverage when fixing them; passing primary workflows does not cover these edge cases.

1. **Long PDFs can omit content.** [PDF rendering](../apps/api/src/pdf.rs) stops invoice rows when the page fills, limits terms to six lines, and stops document text at the bottom margin. It needs text wrapping, additional pages, repeated headers and a test that the final item/paragraph survives export.
2. **Signed content remains editable.** [Document updates](../apps/api/src/routes/projects.rs) allow title, version and content changes after signing. The signing audit snapshot preserves what was accepted, but later portal views and PDFs read the mutable document row. Lock signed content and create a new draft version for changes; bind the signed PDF to the accepted version.
3. **Invoice numbering is vulnerable to concurrent creation.** [Invoice creation](../apps/api/src/routes/invoices.rs) uses `COUNT(*) + 1`. Two concurrent requests can choose the same number; uniqueness prevents duplicate rows but one valid request fails. Use a transactional counter or database sequence with a documented numbering policy.
4. **Invoice/payment consistency needs stronger rules.** The update endpoint permits monetary/currency changes after payment and accepts a transition to PAID without recording a payment. Paid status should follow the ledger, issued financial terms should be protected, and correction/refund workflows should be explicit. Payment submission also needs duplicate-request protection.
5. **Some cleared form fields stay populated.** Optional update fields using `Option` plus SQL `COALESCE` treat explicit null like an omitted field. Clearing a phone number, URL, note or date can retain the old value. Distinguish “unchanged” from “clear”, consistently across clients/projects/settings and their forms.
6. **Dashboard definitions differ between platforms.** The web category counts include LEAD and PROPOSAL under “Active Builds”; the mobile active count includes ACTIVE and REVIEW. Choose one definition or label pipeline vs active work separately. The empty web revenue display also hardcodes dollars instead of using the workspace currency or a neutral empty state.

## Priority 2: finish the controls already represented in the data

- Build the customer workspace first: overview, projects, documents, invoices/payments, credentials and activity, with a clearly visible next action.
- Expose milestone editing, due dates, status changes and deletion. The web drawer currently offers title/amount creation and a status badge, despite richer API support.
- Expose task editing and in-progress status; add due dates and notes where useful for solo work. Team assignment and complex dependencies can wait until needed.
- Expose deployment edits and removal/archive; make environment, URL, version and credential links usable. Label this as deployment tracking until real provider integrations exist.
- Add document draft editing and explicit versions, then connect proposals, approval, deposit invoices, milestones and handover into one project flow.
- Add a practical “Today” view for overdue payments, approaching milestones and client follow-ups. Avoid requiring manual checks across every section.
- Add dialog/drawer focus trapping and focus restoration so the interface works reliably from the keyboard.

The intended lifecycle should be visible end to end: **lead → scope/proposal → agreement/deposit → delivery → approval → final payment → handover → maintenance**. Existing stages cover part of this, but there is little orchestration between the records.

## Brand assessment against the supplied references

**Blue palette:** the supplied shades are already represented in the web and mobile tokens, including azure, sapphire, midnight, sky, electric and aqua. The work needed is consistent emphasis and contrast, not a new palette.

**Logo:** SVG assets already exist, but [the current mark](../assets/brand/peryton-mark.svg) is a polygonal approximation. It does not preserve the original curved wings, beak, connected neck silhouette or restrained metallic highlights. Use one faithful master vector, with a simpler small-icon variant. Generate web, desktop and mobile assets from that master; duplicated mobile geometry currently makes drift possible. The lockup uses font-dependent SVG text, so outline the final Nevera wordmark or render it separately with the loaded font.

**Fonts:** Nevera and IBM Plex Sans are loaded in the web app; Croparo is used for technical accents. These three are enough for the requested identity. Keep Nevera for the Peryton name and selected display text, Plex Sans for forms, tables and money, and Croparo sparingly for short identifiers. The additional mono family is unnecessary for ordinary CRM content. The supplied font reference is not itself a distributable font file; preserve the provenance of the actual bundled assets.

**Glass:** translucent surfaces, blur, borders and rounded corners exist. The project drawer demonstrates background blur, but the main canvas and cards are predominantly near-black/navy with little visible depth behind them. They do not yet match the clear, reflective quality of the supplied iOS example. Refine the ambient blue background, surface transparency, edge highlights and layered depth while retaining readable tables and forms. Use stronger glass selectively on navigation, dialogs and floating controls.

**Native branding:** the configured mobile `assets/icon.png` is still the Expo starter icon. Replace the app icon and review splash/adaptive/monochrome assets together. Desktop already has an export of the current Peryton approximation, so it also needs regeneration when the master logo is corrected.

Current review images: [project drawer](review/project-detail.png), [current vector](review/current-svg.png), [login](review/login.png), [customer list](review/customers.png), [portal](review/portal.png). These are isolated demo data, not the configured customer database.

## Recommended implementation order

1. Protect financial/document integrity and fix optional-field clearing; add regression tests for those edge cases.
2. Finish existing workflow controls and deliver the unified customer workspace and daily action view.
3. Redraw the brand master faithfully, export native assets, simplify typography and refine glass styling.
4. Bring mobile to the required daily-work parity, test devices/installers, and verify cloud storage, backup restoration and release deployment.

Expenses, time billing, recurring retainers and provider automation can then be added according to the work actually done for clients. They should not delay fixing incomplete controls for records the CRM already stores.
