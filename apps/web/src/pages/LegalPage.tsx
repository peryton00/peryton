import { Link } from 'react-router-dom';
import { ArrowLeft, Scales, ShieldCheck } from '@phosphor-icons/react';
import { BrandLockup } from '../components/BrandLockup';
import styles from './LegalPage.module.scss';

interface LegalPageProps {
  mode: 'terms' | 'privacy';
}

export function LegalPage({ mode }: LegalPageProps) {
  const isTerms = mode === 'terms';

  return (
    <div className={styles.wrap}>
      <div className={styles.container}>
        <div className={styles.topBar}>
          <BrandLockup layout="horizontal" />
          <Link to="/" className={styles.backBtn}>
            <ArrowLeft size={16} />
            <span>Back to Workspace</span>
          </Link>
        </div>

        <article className={styles.card}>
          <div className={styles.badge}>
            {isTerms ? <Scales size={15} /> : <ShieldCheck size={15} />}
            <span>{isTerms ? 'TERMS & CONDITIONS' : 'PRIVACY POLICY'}</span>
          </div>

          <h1 className={styles.title}>
            {isTerms ? 'Peryton Terms of Service' : 'Peryton Privacy Policy'}
          </h1>
          <p className={styles.updated}>Effective Date: December 2026</p>

          {isTerms ? (
            <div className={styles.prose}>
              <h2>1. Engagement &amp; Scope</h2>
              <p>
                All software engineering, design, architecture, and advisory deliverables are governed
                by the approved Statement of Work (SOW) or Requirements Specification published in
                your Peryton Client Portal.
              </p>
              <h2>2. Payments &amp; Invoicing</h2>
              <p>
                Invoices are issued in the agreed ISO-4217 currency. Milestone payments are due upon
                the invoice due date. Late balances may pause active build or staging deployments.
              </p>
              <h2>3. Intellectual Property</h2>
              <p>
                Upon full settlement of all associated invoices, custom source code and deliverables
                transfer to the client as specified in the SOW.
              </p>
              <h2>4. Portal Acceptance Audit</h2>
              <p>
                Signing or accepting a Requirements Document, SOW, or Terms inside the Client Portal
                records an immutable timestamp in Peryton activity logs.
              </p>
            </div>
          ) : (
            <div className={styles.prose}>
              <h2>1. Data Minimization &amp; Tenant Isolation</h2>
              <p>
                Client Portal accounts are strictly scoped to their own organization records,
                projects, shared documents, and invoices. Internal freelancer notes and deployment
                credentials are never exposed to portal sessions.
              </p>
              <h2>2. Encryption &amp; Security</h2>
              <p>
                Passwords are hashed with Argon2id. Stored infrastructure credentials are encrypted
                at rest using AES-256-GCM with unique per-record nonces and audited on every reveal.
              </p>
              <h2>3. Session Cookies</h2>
              <p>
                Authentication uses HttpOnly, Secure, SameSite=Lax cookies solely for maintaining
                your authenticated session.
              </p>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
