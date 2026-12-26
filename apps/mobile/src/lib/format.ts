import type { DocumentType } from './api';

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD'] as const;

export const CLIENT_STATUSES = ['LEAD', 'ACTIVE', 'PAUSED', 'ARCHIVED'] as const;

export const PROJECT_CATEGORIES = [
  'WEBSITE',
  'WEBAPP',
  'DATABASE',
  'BACKEND',
  'AUTH',
  'SOFTWARE',
  'MOBILE',
  'FULLSTACK',
] as const;

export const PROJECT_STAGES = [
  'LEAD',
  'PROPOSAL',
  'ACTIVE',
  'REVIEW',
  'DELIVERED',
  'MAINTENANCE',
] as const;

export const DOC_TYPES: { value: DocumentType; label: string }[] = [
  { value: 'REQUIREMENTS', label: 'PRD (Product Requirement Doc)' },
  { value: 'PROPOSAL', label: 'Proposal' },
  { value: 'CONTRACT_SOW', label: 'Contract / SOW' },
  { value: 'NDA', label: 'NDA' },
  { value: 'ONBOARDING', label: 'Onboarding Brief' },
  { value: 'HANDOVER', label: 'Handover Guide' },
  { value: 'CUSTOM', label: 'Custom Doc' },
];

export const DEFAULT_COMPLIMENTARY_NOTES = `Complimentary Services Included:
- 30 days of post-launch bug-fix support from delivery date
- Initial production deployment, SSL certificate & DNS setup
- Source code repository handover & environment setup guide

Conditions:
- Includes up to 2 rounds of minor UI/copy revisions; new features or scope changes are billed separately
- Third-party hosting, domain, and API subscription fees are billed directly to the client
- Full source code and deployment ownership transfer upon final invoice settlement`;

export function formatDate(value: string | null | undefined): string {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function buildDocDefaultTitle(docType: DocumentType, projectTitle: string): string {
  switch (docType) {
    case 'REQUIREMENTS': return `Product Requirements Document (PRD) - ${projectTitle}`;
    case 'PROPOSAL': return `Project Proposal & Scope - ${projectTitle}`;
    case 'CONTRACT_SOW': return `Statement of Work (SOW) - ${projectTitle}`;
    case 'NDA': return `Mutual Non-Disclosure Agreement - ${projectTitle}`;
    case 'ONBOARDING': return `Client Onboarding Brief - ${projectTitle}`;
    case 'HANDOVER': return `Project Handover & Maintenance Guide - ${projectTitle}`;
    case 'CUSTOM':
    default:
      return `${projectTitle} - Custom Document`;
  }
}

export function buildDocTemplate(docType: DocumentType, projectTitle: string, code: string): string {
  switch (docType) {
    case 'REQUIREMENTS':
      return `# Product Requirements Document (PRD) - ${projectTitle} (${code})

## 1. Executive Summary & Problem Statement
- Business objective, problem being solved, and target audience.

## 2. Goals & Success Metrics
- Primary KPIs, launch targets, and measurable outcomes.

## 3. Target Personas & User Stories
- [ ] Primary user persona and core journey
- [ ] Admin / operator workflow and permissions

## 4. Functional Requirements
- [ ] Authentication, roles, and access control
- [ ] Core workflows, data model, and integrations
- [ ] Reporting, notifications, and exports

## 5. Technical Architecture & Stack
- Frontend:
- Backend / API:
- Database & Hosting:

## 6. Non-Functional Requirements
- Security, performance targets, availability, and compliance.

## 7. Out of Scope & Assumptions
- Explicitly excluded items for this phase.

## 8. Milestones & Acceptance Criteria
- Sign-off checklist for milestone and final delivery.`;
    case 'PROPOSAL':
      return `# Project Proposal - ${projectTitle} (${code})

## 1. Project Overview & Objectives
- Summary of client goals and proposed digital solution.
- Expected business impact and key deliverables.

## 2. Proposed Scope of Work
- Discovery, UI/UX Architecture, and System Design
- Core Application Development & Integrations
- QA Testing, Security Hardening, and Launch

## 3. Estimated Timeline & Phases
- Phase 1 (Discovery & Design): Week 1 - 2
- Phase 2 (Core Build & APIs): Week 3 - 5
- Phase 3 (Testing & Production Launch): Week 6

## 4. Investment & Payment Terms
- Milestone-based billing schedule as agreed in the Statement of Work.
- Proposal validity: 14 days from issue date.

## 5. Why Peryton
- Dedicated engineering, clean documentation, and post-launch handover support.`;
    case 'CONTRACT_SOW':
      return `# Statement of Work - ${projectTitle} (${code})

## 1. Deliverables & Timeline
- Phase 1: Architecture & Core Build
- Phase 2: Review & Production Deployment

## 2. Payment Schedule
- 50% Deposit on Kickoff
- 50% Upon Final Delivery

## 3. Revisions & IP Ownership
- Includes 2 rounds of structured revisions. Full IP transfers upon final payment.

## 4. Change Requests & Support
- Out-of-scope additions are estimated separately prior to implementation.`;
    case 'NDA':
      return `# Mutual Non-Disclosure Agreement - ${projectTitle} (${code})

## 1. Purpose & Confidential Information
- Both parties agree to keep proprietary source code, credentials, business metrics, designs, and client data strictly confidential.

## 2. Obligations & Standard of Care
- Receiving party shall use confidential information solely to evaluate and deliver ${projectTitle} (${code}).
- Neither party may disclose confidential materials to third parties without prior written consent.

## 3. Exclusions & Term
- Excludes information already public or independently developed without reference to confidential materials.
- Confidentiality obligations remain in effect for 2 years from the date of acceptance.`;
    case 'ONBOARDING':
      return `# Client Onboarding Brief - ${projectTitle} (${code})

## 1. Required Client Assets & Access
- [ ] Brand assets, logos, color guidelines, and copy provided
- [ ] Domain / DNS & hosting access shared securely
- [ ] Third-party API keys or payment credentials provisioned

## 2. Communication & Cadence
- Primary communication channel and weekly progress check-in schedule confirmed.
- Kickoff call & milestone sign-off workflow agreed.

## 3. Next Steps
- Environment setup begins immediately upon asset and deposit confirmation.`;
    case 'HANDOVER':
      return `# Project Handover & Maintenance Guide - ${projectTitle} (${code})

## 1. Repositories & Environments
- Production URL:
- Staging URL:
- Repository / Branch:

## 2. Credentials & Operations
- All secrets transferred to client vault.
- Admin accounts verified and recovery options configured.

## 3. Maintenance & Backups
- Automated backup schedule and uptime monitoring documented.
- Post-launch warranty and support contact details included.`;
    case 'CUSTOM':
    default:
      return `# ${projectTitle} (${code})

## 1. Summary
- Purpose and context of this document.

## 2. Key Details
- Scope, decisions, and action items.

## 3. Next Steps
- Owner, timeline, and sign-off notes.`;
  }
}
