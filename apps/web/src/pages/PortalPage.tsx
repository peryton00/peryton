import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowSquareOut,
  CheckCircle,
  FilePdf,
  SignOut,
  Folders,
  Receipt,
  FileText,
} from '@phosphor-icons/react';
import { BrandLockup } from '../components/BrandLockup';
import { ApiRequestError, authApi, downloadPdf, portalApi } from '../lib/api';
import { PROJECT_STAGES, formatDate, formatMoney } from '../lib/format';
import type { PortalInvoice, PortalProjectBundle, PortalDocument, User } from '../lib/types';
import { GlassDialog } from '../components/GlassDialog';
import { GlassSkeleton } from '../components/GlassSkeleton';
import { StatusBadge } from '../components/StatusBadge';
import shared from '../styles/_shared.module.scss';
import styles from './PortalPage.module.scss';

interface PortalPageProps {
  user: User;
  onLogout: () => void;
}

export function PortalPage({ user, onLogout }: PortalPageProps) {
  const [projects, setProjects] = useState<PortalProjectBundle[]>([]);
  const [documents, setDocuments] = useState<PortalDocument[]>([]);
  const [invoices, setInvoices] = useState<PortalInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingSignDoc, setPendingSignDoc] = useState<PortalDocument | null>(null);
  const [signing, setSigning] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    Promise.all([portalApi.projects(), portalApi.documents(), portalApi.invoices()])
      .then(([p, d, i]) => {
        setProjects(p);
        setDocuments(d);
        setInvoices(i);
      })
      .catch((err) => {
        setError(err instanceof ApiRequestError ? err.message : 'Failed to load Client Portal.');
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSignDoc = async () => {
    if (!pendingSignDoc || signing) return;
    setSigning(true);
    setError('');
    try {
      const updated = await portalApi.signDocument(pendingSignDoc.id);
      setDocuments((prev) => prev.map((d) => (d.id === pendingSignDoc.id ? updated : d)));
      setPendingSignDoc(null);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to sign document.');
    } finally {
      setSigning(false);
    }
  };

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore
    }
    onLogout();
    navigate('/login');
  };

  return (
    <div className={styles.wrap}>
      <header className={styles.header}>
        <BrandLockup layout="horizontal" subtitle="CLIENT PORTAL" />
        <div className={shared.actions}>
          {user.role === 'ADMIN' && (
            <Link to="/" className={shared.btnSecondary}>
              Admin CRM
            </Link>
          )}
          <span className={styles.userBadge}>{user.email}</span>
          <button type="button" className={shared.btnSecondary} onClick={handleLogout}>
            <SignOut size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className={styles.main}>
        {error && (
          <div className={shared.errorBox} role="alert" style={{ marginBottom: 16 }}>
            {error}
          </div>
        )}
        {loading ? (
          <div className={styles.stack}>
            <GlassSkeleton variant="card" count={3} />
          </div>
        ) : (
          <div className={styles.stack}>
            <section className={shared.glassCard}>
              <h2 className={styles.secTitle}>
                <Folders size={20} weight="duotone" color="#007FFF" />
                <span>My Projects</span>
              </h2>
              {projects.length === 0 ? (
                <p className={styles.muted}>No active projects assigned yet.</p>
              ) : (
                <div className={styles.stack}>
                  {projects.map((project) => {
                    const { milestones, deployments } = project;
                    const stageIndex = PROJECT_STAGES.findIndex((s) => s.value === project.stage);
                    const pct = Math.max(
                      12,
                      Math.round(((stageIndex + 1) / PROJECT_STAGES.length) * 100),
                    );
                    return (
                      <div key={project.id} className={shared.glassFrosted}>
                        <div className={styles.rowBetween}>
                          <div>
                            <span className="tech-id">{project.code}</span>{' '}
                            <strong>{project.title}</strong>
                          </div>
                          <StatusBadge value={project.stage} />
                        </div>

                        <div className={styles.progressTrack} aria-label="Stage progress">
                          <div className={styles.progressFill} style={{ width: `${pct}%` }} />
                        </div>

                        {deployments.length > 0 && (
                          <div className={styles.depLinks}>
                            {deployments.map(
                              (dep) =>
                                dep.deploy_url && (
                                  <a
                                    key={dep.id}
                                    href={dep.deploy_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className={shared.btnSecondary}
                                  >
                                    <span>
                                      {dep.environment}: {dep.provider}
                                    </span>
                                    <ArrowSquareOut size={14} />
                                  </a>
                                ),
                            )}
                          </div>
                        )}

                        {milestones.length > 0 && (
                          <div className={styles.msList}>
                            {milestones.map((m) => (
                              <div key={m.id} className={styles.msRow}>
                                <span>{m.title}</span>
                                <div className={shared.actions}>
                                  <StatusBadge value={m.status} />
                                  <span className={styles.muted}>{formatDate(m.due_date)}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className={shared.glassCard}>
              <h2 className={styles.secTitle}>
                <FileText size={20} weight="duotone" color="#52E8FF" />
                <span>My Documents</span>
              </h2>
              {documents.length === 0 ? (
                <p className={styles.muted}>No shared documents available.</p>
              ) : (
                <div className={styles.stack}>
                  {documents.map((doc) => (
                    <div key={doc.id} className={styles.docRow}>
                      <div>
                        <span className="tech-id">{doc.doc_type}</span>{' '}
                        <strong>{doc.title}</strong>{' '}
                        <span className="tech-id">{doc.version}</span>
                        <details>
                          <summary>Read document</summary>
                          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{doc.content_markdown}</pre>
                        </details>
                      </div>
                      <div className={shared.actions}>
                        <StatusBadge value={doc.status} />
                        {doc.status === 'SENT' && (
                          <button
                            type="button"
                            className={shared.btnPrimary}
                            onClick={() => setPendingSignDoc(doc)}
                          >
                            <CheckCircle size={15} />
                            <span>Accept &amp; Sign</span>
                          </button>
                        )}
                        {(
                          <button
                            type="button"
                            className={shared.btnSecondary}
                            onClick={() =>
                              downloadPdf(
                                portalApi.documentPdfUrl(doc.id),
                                `${doc.title.replace(/\s+/g, '-')}.pdf`,
                              ).catch((err) =>
                                setError(
                                  err instanceof ApiRequestError
                                    ? err.message
                                    : 'PDF download failed.',
                                ),
                              )
                            }
                          >
                            <FilePdf size={15} />
                            <span>PDF</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className={shared.glassCard}>
              <h2 className={styles.secTitle}>
                <Receipt size={20} weight="duotone" color="#0AFFFF" />
                <span>My Invoices</span>
              </h2>
              {invoices.length === 0 ? (
                <p className={styles.muted}>No invoices issued yet.</p>
              ) : (
                <div className={styles.stack}>
                  {invoices.map((inv) => {
                    const paidCents = inv.paid_cents ?? 0;
                    const balanceDue = Math.max(0, inv.total_cents - paidCents);
                    return (
                      <div key={inv.id} className={styles.docRow}>
                        <div>
                          <span className="tech-id">{inv.invoice_number}</span>{' '}
                          <strong className="tabular-nums">
                            {formatMoney(inv.total_cents, inv.currency)}
                          </strong>
                          <div className={styles.muted}>
                            Due {formatDate(inv.due_at)}
                            {paidCents > 0 && (
                              <span className="tabular-nums">
                                {' '}· Paid {formatMoney(paidCents, inv.currency)} · Balance Due{' '}
                                {formatMoney(balanceDue, inv.currency)}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className={shared.actions}>
                          <StatusBadge value={inv.status} />
                          <button
                            type="button"
                            className={shared.btnSecondary}
                            onClick={() =>
                              downloadPdf(
                                portalApi.invoicePdfUrl(inv.id),
                                `${inv.invoice_number}.pdf`,
                              ).catch((err) =>
                                setError(
                                  err instanceof ApiRequestError
                                    ? err.message
                                    : 'PDF download failed.',
                                ),
                              )
                            }
                          >
                            <FilePdf size={15} />
                            <span>Download PDF</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <footer className={styles.footer}>
        <Link to="/terms">Terms &amp; Conditions</Link>
        <span>·</span>
        <Link to="/privacy">Privacy Policy</Link>
      </footer>

      <GlassDialog
        open={pendingSignDoc !== null}
        onClose={() => !signing && setPendingSignDoc(null)}
        title="Confirm Document Signature"
        subtitle={pendingSignDoc ? `${pendingSignDoc.title} (${pendingSignDoc.version})` : undefined}
        icon={<CheckCircle size={18} weight="duotone" />}
        footer={
          <>
            <button
              type="button"
              className={shared.btnSecondary}
              disabled={signing}
              onClick={() => setPendingSignDoc(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={shared.btnPrimary}
              disabled={signing}
              onClick={handleSignDoc}
            >
              <CheckCircle size={15} />
              <span>{signing ? 'Signing...' : 'Confirm & Sign'}</span>
            </button>
          </>
        }
      >
        <p style={{ margin: 0, lineHeight: 1.55 }}>
          By signing, you confirm that you have reviewed and accept{' '}
          <strong>{pendingSignDoc?.title}</strong>. This action is recorded with a timestamp and cannot be undone.
        </p>
      </GlassDialog>
    </div>
  );
}
