import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Buildings,
  CurrencyCircleDollar,
  Eye,
  EyeSlash,
  FileText,
  FloppyDisk,
  Key,
  ShieldCheck,
} from '@phosphor-icons/react';
import { ApiRequestError, authApi, getCached, settingsApi, subscribeRealtime } from '../lib/api';
import { CURRENCIES, formatDate } from '../lib/format';
import type { ActivityLog, WorkspaceSettings } from '../lib/types';
import { GlassDialog } from '../components/GlassDialog';
import { GlassSelect, type GlassOption } from '../components/GlassSelect';
import { GlassSkeleton } from '../components/GlassSkeleton';
import shared from '../styles/_shared.module.scss';
import styles from './SettingsPage.module.scss';

type SettingsTab = 'workspace' | 'billing' | 'legal' | 'security';

const CURRENCY_LABELS: Record<string, string> = {
  USD: 'US Dollar ($)',
  INR: 'Indian Rupee (INR)',
  EUR: 'Euro (EUR)',
  GBP: 'British Pound (GBP)',
  AUD: 'Australian Dollar (AUD)',
  CAD: 'Canadian Dollar (CAD)',
  SGD: 'Singapore Dollar (SGD)',
};

const CURRENCY_OPTIONS: GlassOption[] = CURRENCIES.map((code) => ({
  value: code,
  label: code,
  hint: CURRENCY_LABELS[code] || code,
}));

const TABS: Array<{ id: SettingsTab; label: string; sub: string; Icon: typeof Buildings }> = [
  { id: 'workspace', label: 'Workspace', sub: 'Brand & contact', Icon: Buildings },
  { id: 'billing', label: 'Billing & Tax', sub: 'Currency & rates', Icon: CurrencyCircleDollar },
  { id: 'legal', label: 'Terms & Legal', sub: 'Contracts & policies', Icon: FileText },
  { id: 'security', label: 'Security & Audit', sub: 'Password & logs', Icon: ShieldCheck },
];

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('workspace');
  const [settings, setSettings] = useState<WorkspaceSettings | null>(
    () => getCached<WorkspaceSettings>('/settings') ?? null,
  );
  const [logs, setLogs] = useState<ActivityLog[]>(
    () => getCached<ActivityLog[]>('/activity-logs') ?? [],
  );
  const [loading, setLoading] = useState(() => !getCached<WorkspaceSettings>('/settings'));
  const [, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [pwNotice, setPwNotice] = useState('');
  const [confirmPwOpen, setConfirmPwOpen] = useState(false);
  const [selectedLog, setSelectedLog] = useState<ActivityLog | null>(null);

  useEffect(() => {
    const load = () => {
      Promise.all([settingsApi.get(), settingsApi.activityLogs()])
        .then(([ws, activity]) => {
          setSettings(ws);
          setLogs(activity);
        })
        .catch((err) => {
          setError(err instanceof ApiRequestError ? err.message : 'Failed to load settings.');
        })
        .finally(() => setLoading(false));
    };
    load();
    return subscribeRealtime(['/settings'], load);
  }, []);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavedNotice('');
    setError('');
    try {
      const { id: _id, updated_at: _updatedAt, ...payload } = settings;
      const updated = await settingsApi.update(payload);
      setSettings(updated);
      setSavedNotice('Changes saved.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to save settings.');
    }
  };

  const handlePasswordSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPwNotice('');
    setError('');
    setConfirmPwOpen(true);
  };

  const confirmPasswordChange = async () => {
    setConfirmPwOpen(false);
    try {
      await authApi.changePassword(currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      window.location.assign('/login');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to update password.');
    }
  };

  if (loading) return <GlassSkeleton variant="card" count={2} />;

  return (
    <div>
      <header className={shared.pageHeader}>
        <div>
          <h1 className={shared.pageTitle}>Settings</h1>
          <p className={shared.pageSub}>
            Manage workspace identity, billing defaults, legal terms, and account security
          </p>
        </div>
      </header>

      <div className={styles.layout}>
        <aside className={`${shared.glassCard} ${styles.rail}`} aria-label="Settings sections">
          {TABS.map(({ id, label, sub, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                className={`${styles.railBtn} ${active ? styles.railBtnActive : ''}`}
                onClick={() => {
                  setActiveTab(id);
                  setSavedNotice('');
                  setPwNotice('');
                }}
              >
                <span className={styles.railIcon}>
                  <Icon size={18} weight={active ? 'duotone' : 'regular'} />
                </span>
                <span className={styles.railText}>
                  <strong>{label}</strong>
                  <small>{sub}</small>
                </span>
              </button>
            );
          })}
        </aside>

        <div className={styles.panel}>
          {settings && activeTab === 'workspace' && (
            <form onSubmit={handleSave} className={`${shared.glassCard} ${styles.section}`}>
              <div className={styles.panelHeader}>
                <h2 className={styles.heading}>Workspace &amp; Branding</h2>
                <p className={styles.muted}>Appears on client portals, proposals, and PDF invoices.</p>
              </div>
              <div className={shared.formGrid}>
                <label className={shared.field}>
                  <span className={shared.label}>Brand Name</span>
                  <input
                    className={shared.input}
                    value={settings.brand_name}
                    onChange={(e) => setSettings({ ...settings, brand_name: e.target.value })}
                  />
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Owner Name</span>
                  <input
                    className={shared.input}
                    value={settings.owner_name}
                    onChange={(e) => setSettings({ ...settings, owner_name: e.target.value })}
                  />
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Owner Email</span>
                  <input
                    type="email"
                    className={shared.input}
                    value={settings.owner_email}
                    onChange={(e) => setSettings({ ...settings, owner_email: e.target.value })}
                  />
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Invoice Prefix</span>
                  <input
                    className={shared.input}
                    value={settings.invoice_prefix}
                    onChange={(e) => setSettings({ ...settings, invoice_prefix: e.target.value })}
                  />
                </label>
              </div>
              <label className={shared.field}>
                <span className={shared.label}>Business Address</span>
                <textarea
                  className={shared.textarea}
                  style={{ minHeight: 84 }}
                  value={settings.business_address || ''}
                  onChange={(e) =>
                    setSettings({ ...settings, business_address: e.target.value || null })
                  }
                />
              </label>
              <div className={shared.actions}>
                <button type="submit" className={shared.btnPrimary}>
                  <FloppyDisk size={17} />
                  <span>Save Workspace</span>
                </button>
                {savedNotice && <span className={styles.notice}>{savedNotice}</span>}
              </div>
            </form>
          )}

          {settings && activeTab === 'billing' && (
            <form onSubmit={handleSave} className={`${shared.glassCard} ${styles.section}`}>
              <div className={styles.panelHeader}>
                <h2 className={styles.heading}>Billing &amp; Tax</h2>
                <p className={styles.muted}>Default currency and tax rules for new invoices.</p>
              </div>
              <div className={shared.formGrid}>
                <div className={shared.field}>
                  <span className={shared.label}>Default Currency</span>
                  <GlassSelect
                    value={settings.default_currency}
                    options={CURRENCY_OPTIONS}
                    ariaLabel="Default Currency"
                    onChange={(val) => setSettings({ ...settings, default_currency: val })}
                  />
                </div>
                <label className={shared.field}>
                  <span className={shared.label}>Tax Label (e.g. GST, VAT)</span>
                  <input
                    className={shared.input}
                    value={settings.tax_label || ''}
                    onChange={(e) => setSettings({ ...settings, tax_label: e.target.value || null })}
                  />
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Tax ID</span>
                  <input
                    className={shared.input}
                    value={settings.tax_id || ''}
                    onChange={(e) => setSettings({ ...settings, tax_id: e.target.value || null })}
                  />
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>
                    Default Tax Rate ({(settings.default_tax_bps / 100).toFixed(2)}%)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    className={shared.input}
                    value={settings.default_tax_bps}
                    onChange={(e) =>
                      setSettings({ ...settings, default_tax_bps: Number(e.target.value) || 0 })
                    }
                  />
                </label>
              </div>
              <div className={shared.actions}>
                <button type="submit" className={shared.btnPrimary}>
                  <FloppyDisk size={17} />
                  <span>Save Billing</span>
                </button>
                {savedNotice && <span className={styles.notice}>{savedNotice}</span>}
              </div>
            </form>
          )}

          {settings && activeTab === 'legal' && (
            <form onSubmit={handleSave} className={`${shared.glassCard} ${styles.section}`}>
              <div className={styles.panelHeader}>
                <h2 className={styles.heading}>Terms &amp; Legal</h2>
                <p className={styles.muted}>
                  Attached automatically to SOWs, Quotes, and PDF Invoices.
                </p>
              </div>
              <label className={shared.field}>
                <span className={shared.label}>Default Terms &amp; Conditions (Markdown)</span>
                <textarea
                  className={shared.textarea}
                  style={{ minHeight: 200 }}
                  value={settings.default_terms_markdown || ''}
                  onChange={(e) =>
                    setSettings({ ...settings, default_terms_markdown: e.target.value || null })
                  }
                />
              </label>
              <div className={styles.legalLinks}>
                <Link to="/terms" className={shared.btnSecondary}>
                  Preview Terms Page
                </Link>
                <Link to="/privacy" className={shared.btnSecondary}>
                  Preview Privacy Page
                </Link>
              </div>
              <div className={shared.actions}>
                <button type="submit" className={shared.btnPrimary}>
                  <FloppyDisk size={17} />
                  <span>Save Legal Terms</span>
                </button>
                {savedNotice && <span className={styles.notice}>{savedNotice}</span>}
              </div>
            </form>
          )}

          {activeTab === 'security' && (
            <div className={styles.securityStack}>
              <form onSubmit={handlePasswordSubmit} className={`${shared.glassCard} ${styles.section}`}>
                <div className={styles.panelHeader}>
                  <h2 className={styles.heading}>
                    <Key size={18} />
                    <span>Change Password</span>
                  </h2>
                  <p className={styles.muted}>Uses Argon2id hashing with active session rotation.</p>
                </div>
                <div className={shared.formGrid}>
                  <label className={shared.field}>
                    <span className={shared.label}>Current Password</span>
                    <div className={styles.pwWrap}>
                      <input
                        type={showCurrentPw ? 'text' : 'password'}
                        required
                        className={shared.input}
                        value={currentPw}
                        onChange={(e) => setCurrentPw(e.target.value)}
                      />
                      <button
                        type="button"
                        className={styles.eyeBtn}
                        onClick={() => setShowCurrentPw((v) => !v)}
                        aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                      >
                        {showCurrentPw ? <EyeSlash size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </label>
                  <label className={shared.field}>
                    <span className={shared.label}>New Password (8+ chars)</span>
                    <div className={styles.pwWrap}>
                      <input
                        type={showNewPw ? 'text' : 'password'}
                        required
                        minLength={8}
                        className={shared.input}
                        value={newPw}
                        onChange={(e) => setNewPw(e.target.value)}
                      />
                      <button
                        type="button"
                        className={styles.eyeBtn}
                        onClick={() => setShowNewPw((v) => !v)}
                        aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                      >
                        {showNewPw ? <EyeSlash size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </label>
                </div>
                <div className={shared.actions}>
                  <button type="submit" className={shared.btnSecondary}>
                    Update Password
                  </button>
                  {pwNotice && <span className={styles.notice}>{pwNotice}</span>}
                </div>
              </form>

              <section className={`${shared.glassCard} ${styles.section}`}>
                <div className={styles.panelHeader}>
                  <h2 className={styles.heading}>Audit Trail</h2>
                  <p className={styles.muted}>Click any event to inspect its recorded metadata.</p>
                </div>
                {logs.length === 0 ? (
                  <p className={styles.muted}>No audit events recorded yet.</p>
                ) : (
                  <div className={styles.logList}>
                    {logs.slice(0, 12).map((log) => (
                      <button
                        key={log.id}
                        type="button"
                        className={styles.logRow}
                        onClick={() => setSelectedLog(log)}
                      >
                        <span className="tech-id">{log.action}</span>
                        <span className={styles.muted}>
                          {log.entity_type} · {formatDate(log.created_at)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>

      <GlassDialog
        open={confirmPwOpen}
        onClose={() => setConfirmPwOpen(false)}
        title="Confirm Password Change"
        subtitle="Your account credentials will be updated immediately."
        icon={<ShieldCheck size={18} weight="duotone" />}
        footer={
          <>
            <button
              type="button"
              className={shared.btnSecondary}
              onClick={() => setConfirmPwOpen(false)}
            >
              Cancel
            </button>
            <button type="button" className={shared.btnPrimary} onClick={confirmPasswordChange}>
              Confirm Update
            </button>
          </>
        }
      >
        <p>Make sure you have saved your new password before continuing.</p>
      </GlassDialog>

      <GlassDialog
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog?.action || 'Audit Event'}
        subtitle={
          selectedLog ? `${selectedLog.entity_type} · ${formatDate(selectedLog.created_at)}` : ''
        }
        icon={<ShieldCheck size={18} weight="duotone" />}
        footer={
          <button type="button" className={shared.btnPrimary} onClick={() => setSelectedLog(null)}>
            Close
          </button>
        }
      >
        {selectedLog && (
          <pre className={styles.logJson}>
            {JSON.stringify(selectedLog.metadata_json, null, 2)}
          </pre>
        )}
      </GlassDialog>
    </div>
  );
}
