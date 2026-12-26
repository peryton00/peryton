import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Key,
  Eye,
  EyeSlash,
  Trash,
  UserPlus,
  X,
  LockKey,
  PencilSimple,
  UsersThree,
  Copy,
  MagnifyingGlass,
  SquaresFour,
  ListBullets,
  ArrowSquareOut,
} from '@phosphor-icons/react';
import { ApiRequestError, clientsApi, getCached, subscribeRealtime } from '../lib/api';
import { notify } from '../components/DynamicIsland';
import { CURRENCIES } from '../lib/format';
import type { Client, ClientCredential, ClientStatus } from '../lib/types';
import { GlassActionMenu } from '../components/GlassActionMenu';
import { GlassDialog } from '../components/GlassDialog';
import { GlassDrawer } from '../components/GlassDrawer';
import { GlassSelect } from '../components/GlassSelect';
import { GlassSkeleton } from '../components/GlassSkeleton';
import { SlideToDelete } from '../components/SlideToDelete';
import { StatusBadge } from '../components/StatusBadge';
import shared from '../styles/_shared.module.scss';
import styles from './CustomersPage.module.scss';

const CLIENT_STATUSES: ClientStatus[] = ['LEAD', 'ACTIVE', 'PAUSED', 'ARCHIVED'];

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase() || 'CL';
}

export function CustomersPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const [clients, setClients] = useState<Client[]>(() => getCached<Client[]>('/clients') ?? []);
  const [loading, setLoading] = useState(() => !getCached('/clients'));
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ClientStatus>('ALL');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [deleteCredTarget, setDeleteCredTarget] = useState<ClientCredential | null>(null);
  const [deletingCred, setDeletingCred] = useState(false);
  const [, setError] = useState('');
  const [selected, setSelected] = useState<Client | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    if (search.get('create') === '1') {
      setShowCreate(true);
      setSearch({}, { replace: true });
    }
  }, [search, setSearch]);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [editName, setEditName] = useState('');
  const [editCompany, setEditCompany] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editTimezone, setEditTimezone] = useState('UTC');
  const [editCurrency, setEditCurrency] = useState('USD');
  const [editStatus, setEditStatus] = useState<ClientStatus>('LEAD');
  const [editBillingAddress, setEditBillingAddress] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Create client form
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [status, setStatus] = useState<ClientStatus>('ACTIVE');
  const [internalNotes, setInternalNotes] = useState('');

  // Vault state
  const [credentials, setCredentials] = useState<ClientCredential[]>([]);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [credLabel, setCredLabel] = useState('');
  const [credUrl, setCredUrl] = useState('');
  const [credUser, setCredUser] = useState('');
  const [credSecret, setCredSecret] = useState('');
  const [showCredSecret, setShowCredSecret] = useState(false);

  // Portal invite
  const [invitePassword, setInvitePassword] = useState('');
  const [showInvitePw, setShowInvitePw] = useState(false);
  const [createdPortalCreds, setCreatedPortalCreds] = useState<{ email: string; password: string } | null>(null);
  const [showCreatedPw, setShowCreatedPw] = useState(true);

  const loadClients = async () => {
    if (!getCached('/clients')) setLoading(true);
    try {
      const list = await clientsApi.list();
      setClients(list);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to load clients.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadClients();
    return subscribeRealtime(['/clients'], () => { void loadClients(); });
  }, []);

  const openClient = async (client: Client) => {
    setSelected(client);
    setRevealed({});
    setCreatedPortalCreds(null);
    setInvitePassword('');
    try {
      const creds = await clientsApi.listCredentials(client.id);
      setCredentials(creds);
    } catch {
      setCredentials([]);
    }
  };

  const handleCreateClient = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const created = await clientsApi.create({
        name,
        company: company || null,
        email,
        currency,
        status,
        internal_notes: internalNotes || null,
      });
      setClients((prev) => [created, ...prev]);
      setShowCreate(false);
      setName('');
      setCompany('');
      setEmail('');
      setInternalNotes('');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to create client.');
    }
  };

  const handleAddCredential = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    try {
      const cred = await clientsApi.createCredential(selected.id, {
        label: credLabel,
        url: credUrl || undefined,
        username: credUser || undefined,
        secret: credSecret,
      });
      setCredentials((prev) => [cred, ...prev]);
      setCredLabel('');
      setCredUrl('');
      setCredUser('');
      setCredSecret('');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to store credential.');
    }
  };

  const handleReveal = async (credId: string) => {
    if (revealed[credId]) {
      setRevealed((prev) => {
        const next = { ...prev };
        delete next[credId];
        return next;
      });
      return;
    }
    try {
      const res = await clientsApi.revealCredential(credId);
      setRevealed((prev) => ({ ...prev, [credId]: res.secret }));
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to decrypt credential.');
    }
  };

  const handleDeleteCredential = async () => {
    if (!deleteCredTarget) return;
    setDeletingCred(true);
    try {
      await clientsApi.deleteCredential(deleteCredTarget.id);
      setCredentials((prev) => prev.filter((c) => c.id !== deleteCredTarget.id));
      notify.delete('Credential deleted', deleteCredTarget.label);
      setDeleteCredTarget(null);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to delete credential.');
    } finally {
      setDeletingCred(false);
    }
  };

  const statusCounts = useMemo(() => {
    const counts: Record<'ALL' | ClientStatus, number> = {
      ALL: clients.length,
      LEAD: 0,
      ACTIVE: 0,
      PAUSED: 0,
      ARCHIVED: 0,
    };
    for (const c of clients) counts[c.status] = (counts[c.status] ?? 0) + 1;
    return counts;
  }, [clients]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.company ?? '').toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
      );
    });
  }, [clients, query, statusFilter]);

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected || !invitePassword) return;
    try {
      await clientsApi.invitePortal(selected.id, invitePassword);
      setCreatedPortalCreds({ email: selected.email.trim().toLowerCase(), password: invitePassword });
      setShowCreatedPw(true);
      setInvitePassword('');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to invite client.');
    }
  };

  const openEditClient = (c: Client) => {
    setEditingClient(c);
    setEditName(c.name);
    setEditCompany(c.company || '');
    setEditEmail(c.email);
    setEditPhone(c.phone || '');
    setEditTimezone(c.timezone || 'UTC');
    setEditCurrency(c.currency || 'USD');
    setEditStatus(c.status);
    setEditBillingAddress(c.billing_address || '');
    setEditNotes(c.internal_notes || '');
  };

  const handleEditClient = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingClient) return;
    setError('');
    try {
      const updated = await clientsApi.update(editingClient.id, {
        name: editName,
        company: editCompany || null,
        email: editEmail,
        phone: editPhone || null,
        timezone: editTimezone || null,
        currency: editCurrency || null,
        status: editStatus,
        billing_address: editBillingAddress || null,
        internal_notes: editNotes || null,
      });
      setClients((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      if (selected?.id === updated.id) setSelected(updated);
      setEditingClient(null);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to update client.');
    }
  };

  return (
    <div>
      <header className={shared.pageHeader}>
        <div>
          <h1 className={shared.pageTitle}>Customers 360</h1>
          <p className={shared.pageSub}>
            Client directory, private notes, portal invites, and AES-256-GCM credential vault
          </p>
        </div>
        <button type="button" className={shared.btnPrimary} onClick={() => setShowCreate(true)}>
          <Plus size={17} />
          <span>New Client</span>
        </button>
      </header>

      {!loading && clients.length > 0 && (
        <div className={styles.toolbar}>
          <div className={styles.statusStrip} role="tablist" aria-label="Filter clients by status">
            {(['ALL', ...CLIENT_STATUSES] as const).map((st) => (
              <button
                key={st}
                type="button"
                role="tab"
                aria-selected={statusFilter === st}
                onClick={() => setStatusFilter(st)}
                className={`${styles.statusPill} ${statusFilter === st ? styles.statusPillActive : ''}`}
              >
                <span>{st}</span>
                <strong>{statusCounts[st]}</strong>
              </button>
            ))}
          </div>

          <div className={styles.controlsRight}>
            <div className={styles.searchWrap}>
              <MagnifyingGlass size={15} className={styles.searchIcon} />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search clients…"
                className={styles.searchInput}
                aria-label="Search clients"
              />
              {query && (
                <button
                  type="button"
                  className={styles.clearSearch}
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className={styles.viewSwitch} role="group" aria-label="View mode">
              <button
                type="button"
                className={`${styles.viewBtn} ${viewMode === 'grid' ? styles.viewBtnActive : ''}`}
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
              >
                <SquaresFour size={16} />
              </button>
              <button
                type="button"
                className={`${styles.viewBtn} ${viewMode === 'table' ? styles.viewBtnActive : ''}`}
                onClick={() => setViewMode('table')}
                aria-label="Table view"
              >
                <ListBullets size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        viewMode === 'grid' ? (
          <div className={styles.cardGrid}>
            <GlassSkeleton variant="card" count={6} />
          </div>
        ) : (
          <GlassSkeleton variant="row" count={5} />
        )
      ) : clients.length === 0 ? (
        <div className={`${shared.glassCard} ${shared.emptyState}`}>
          <UsersThree size={36} weight="duotone" color="#70B8FF" />
          <p>No clients yet. Add your first client to initialize the 360 directory.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className={`${shared.glassCard} ${shared.emptyState}`}>
          <UsersThree size={32} weight="duotone" color="#70B8FF" />
          <p>No clients match the current filter.</p>
          <button
            type="button"
            className={shared.btnSecondary}
            onClick={() => {
              setQuery('');
              setStatusFilter('ALL');
            }}
          >
            Clear Filters
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className={styles.cardGrid}>
          {filtered.map((c) => (
            <article
              key={c.id}
              className={styles.clientCard}
              onClick={() => navigate(`/customers/${c.id}`)}
            >
              <div className={styles.cardTop}>
                <div className={styles.identity}>
                  <span className={styles.avatar}>{initialsOf(c.name)}</span>
                  <div style={{ minWidth: 0 }}>
                    <h2 className={styles.clientName}>{c.name}</h2>
                    <p className={styles.clientSub}>{c.company || 'Independent Client'}</p>
                  </div>
                </div>
                <div onClick={(e) => e.stopPropagation()}>
                  <GlassActionMenu
                    ariaLabel={`Actions for ${c.name}`}
                    items={[
                      {
                        label: 'Open Workspace',
                        icon: <ArrowSquareOut size={15} />,
                        onClick: () => navigate(`/customers/${c.id}`),
                      },
                      {
                        label: 'Contact & Vault',
                        icon: <Key size={15} />,
                        onClick: () => void openClient(c),
                      },
                      {
                        label: 'Edit Client',
                        icon: <PencilSimple size={15} />,
                        onClick: () => openEditClient(c),
                      },
                      {
                        label: 'Copy Email',
                        icon: <Copy size={15} />,
                        onClick: () => {
                          void navigator.clipboard.writeText(c.email);
                          notify.info('Email copied', c.email);
                        },
                      },
                    ]}
                  />
                </div>
              </div>

              <div className={styles.cardEmail}>{c.email}</div>

              <div className={styles.cardFoot}>
                <span className="tech-id">{c.currency || 'DEFAULT'}</span>
                <StatusBadge value={c.status} />
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className={shared.tableWrap}>
          <table className={shared.table}>
            <thead>
              <tr>
                <th>Client</th>
                <th>Company</th>
                <th>Email</th>
                <th>Currency</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id} onClick={() => navigate(`/customers/${c.id}`)} style={{ cursor: 'pointer' }}>
                  <td>
                    <strong>{c.name}</strong>
                  </td>
                  <td>{c.company || '—'}</td>
                  <td>{c.email}</td>
                  <td>
                    <span className="tech-id">{c.currency || 'DEFAULT'}</span>
                  </td>
                  <td>
                    <StatusBadge value={c.status} />
                  </td>
                  <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'right' }}>
                    <GlassActionMenu
                      ariaLabel={`Actions for ${c.name}`}
                      items={[
                        {
                          label: 'Open Workspace',
                          icon: <ArrowSquareOut size={15} />,
                          onClick: () => navigate(`/customers/${c.id}`),
                        },
                        {
                          label: 'Contact & Vault',
                          icon: <Key size={15} />,
                          onClick: () => void openClient(c),
                        },
                        {
                          label: 'Edit Client',
                          icon: <PencilSimple size={15} />,
                          onClick: () => openEditClient(c),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showCreate && (
        <div className={shared.modalBackdrop}>
          <div className={shared.modalCard}>
            <div className={shared.modalHeader}>
              <h2>New Client</h2>
              <button
                type="button"
                className={shared.iconBtn}
                onClick={() => setShowCreate(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateClient} className={styles.stack}>
              <div className={shared.formGrid}>
                <label className={shared.field}>
                  <span className={shared.label}>Contact Name</span>
                  <input
                    className={shared.input}
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Company</span>
                  <input
                    className={shared.input}
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                  />
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Email</span>
                  <input
                    type="email"
                    className={shared.input}
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <div className={shared.field}>
                  <span className={shared.label}>Preferred Currency</span>
                  <GlassSelect
                    value={currency}
                    ariaLabel="Preferred Currency"
                    options={CURRENCIES.map((cur) => ({ value: cur, label: cur }))}
                    onChange={setCurrency}
                  />
                </div>
                <div className={shared.field}>
                  <span className={shared.label}>Status</span>
                  <GlassSelect
                    value={status}
                    ariaLabel="Client Status"
                    options={CLIENT_STATUSES.map((s) => ({ value: s, label: s }))}
                    onChange={(s) => setStatus(s as ClientStatus)}
                  />
                </div>
              </div>
              <label className={shared.field}>
                <span className={shared.label}>Internal Notes (Admin-only, hidden from Portal)</span>
                <textarea
                  className={shared.textarea}
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                />
              </label>
              <div className={shared.actions}>
                <button type="submit" className={shared.btnPrimary}>
                  Create Client
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <GlassDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name || 'Customer'}
        subtitle={
          selected ? `${selected.company || 'Independent'} · ${selected.email}` : undefined
        }
        badge={selected ? <StatusBadge value={selected.status} /> : undefined}
        headerExtra={
          selected && (
            <button
              type="button"
              className={shared.btnSecondary}
              onClick={() => openEditClient(selected)}
            >
              <PencilSimple size={15} />
              <span>Edit</span>
            </button>
          )
        }
        width={560}
      >
        {selected && (
          <div className={styles.stack}>
            <div className={shared.glassFrosted}>
              <div className={shared.formGrid}>
                <div>
                  <div className={shared.label}>Phone</div>
                  <div>{selected.phone || '—'}</div>
                </div>
                <div>
                  <div className={shared.label}>Timezone</div>
                  <div>{selected.timezone || 'UTC'}</div>
                </div>
                <div>
                  <div className={shared.label}>Currency</div>
                  <div className="tech-id">{selected.currency || 'Workspace Default'}</div>
                </div>
                <div>
                  <div className={shared.label}>Billing Address</div>
                  <div>{selected.billing_address || '—'}</div>
                </div>
              </div>
            </div>

            {selected.internal_notes && (
              <div className={shared.glassFrosted}>
                <div className={shared.label}>Internal Notes (Admin-only)</div>
                <p className={styles.notesText}>{selected.internal_notes}</p>
              </div>
            )}

              <section className={shared.glassFrosted}>
                <h3 className={styles.subHeading}>
                  <UserPlus size={17} />
                  <span>Invite / Reset Client Portal Login</span>
                </h3>
                <form onSubmit={handleInvite} className={styles.inlineForm}>
                  <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
                    <input
                      type={showInvitePw ? 'text' : 'password'}
                      className={shared.input}
                      style={{ width: '100%', paddingRight: '2.4rem' }}
                      placeholder="Portal password (min 8 chars)"
                      minLength={8}
                      required
                      value={invitePassword}
                      onChange={(e) => setInvitePassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className={shared.iconBtn}
                      style={{ position: 'absolute', right: '0.35rem', border: 'none' }}
                      onClick={() => setShowInvitePw((v) => !v)}
                      aria-label={showInvitePw ? 'Hide portal password' : 'Show portal password'}
                    >
                      {showInvitePw ? <EyeSlash size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <button type="submit" className={shared.btnSecondary}>
                    Save Portal Login
                  </button>
                </form>
                {createdPortalCreds && (
                  <div className={styles.secretBox} style={{ marginTop: '0.65rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <div>
                      <div><strong>Email:</strong> {createdPortalCreds.email}</div>
                      <div><strong>Password:</strong> {showCreatedPw ? createdPortalCreds.password : '••••••••••••'}</div>
                    </div>
                    <div className={shared.actions}>
                      <button
                        type="button"
                        className={shared.iconBtn}
                        onClick={() => setShowCreatedPw((v) => !v)}
                        title={showCreatedPw ? 'Hide password' : 'Show password'}
                      >
                        {showCreatedPw ? <EyeSlash size={15} /> : <Eye size={15} />}
                      </button>
                      <button
                        type="button"
                        className={shared.btnSecondary}
                        onClick={() => {
                          void navigator.clipboard.writeText(
                            `Portal URL: ${window.location.origin}/portal/login\nEmail: ${createdPortalCreds.email}\nPassword: ${createdPortalCreds.password}`,
                          );
                          notify.info('Portal login copied', createdPortalCreds.email);
                        }}
                      >
                        <Copy size={14} />
                        <span>Copy</span>
                      </button>
                    </div>
                  </div>
                )}
              </section>

              <section className={shared.glassFrosted}>
                <h3 className={styles.subHeading}>
                  <LockKey size={17} />
                  <span>Encrypted Credential Vault (AES-256-GCM)</span>
                </h3>
                <form onSubmit={handleAddCredential} className={styles.stack}>
                  <div className={shared.formGrid}>
                    <input
                      className={shared.input}
                      placeholder="Label (e.g. Supabase Prod)"
                      required
                      value={credLabel}
                      onChange={(e) => setCredLabel(e.target.value)}
                    />
                    <input
                      className={shared.input}
                      placeholder="URL (optional)"
                      value={credUrl}
                      onChange={(e) => setCredUrl(e.target.value)}
                    />
                    <input
                      className={shared.input}
                      placeholder="Username"
                      value={credUser}
                      onChange={(e) => setCredUser(e.target.value)}
                    />
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <input
                        type={showCredSecret ? 'text' : 'password'}
                        className={shared.input}
                        style={{ width: '100%', paddingRight: '2.4rem' }}
                        placeholder="Secret / API Key"
                        required
                        value={credSecret}
                        onChange={(e) => setCredSecret(e.target.value)}
                      />
                      <button
                        type="button"
                        className={shared.iconBtn}
                        style={{ position: 'absolute', right: '0.35rem', border: 'none' }}
                        onClick={() => setShowCredSecret((v) => !v)}
                        aria-label={showCredSecret ? 'Hide secret' : 'Show secret'}
                      >
                        {showCredSecret ? <EyeSlash size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                  <button type="submit" className={shared.btnPrimary}>
                    Encrypt &amp; Store
                  </button>
                </form>

                <div className={styles.credList}>
                  {credentials.map((cred) => (
                    <div key={cred.id} className={styles.credItem}>
                      <div>
                        <strong>{cred.label}</strong>
                        <div className={styles.credMeta}>
                          {cred.username && <span>{cred.username}</span>}
                          {cred.url && <span>{cred.url}</span>}
                        </div>
                        {revealed[cred.id] && (
                          <code className={styles.secretBox}>{revealed[cred.id]}</code>
                        )}
                      </div>
                      <div className={shared.actions}>
                        <button
                          type="button"
                          className={shared.iconBtn}
                          onClick={() => handleReveal(cred.id)}
                          title="Reveal secret (audited)"
                        >
                          {revealed[cred.id] ? <EyeSlash size={16} /> : <Eye size={16} />}
                        </button>
                        <button
                          type="button"
                          className={shared.iconBtn}
                          onClick={() => setDeleteCredTarget(cred)}
                          title="Delete credential"
                        >
                          <Trash size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
          </div>
        )}
      </GlassDrawer>

      <GlassDialog
        open={Boolean(deleteCredTarget)}
        onClose={() => !deletingCred && setDeleteCredTarget(null)}
        title="Delete Vault Credential"
        subtitle={deleteCredTarget?.label}
      >
        <p style={{ marginBottom: '1rem', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Slide to permanently remove this encrypted credential from the vault.
        </p>
        <SlideToDelete busy={deletingCred} onConfirm={handleDeleteCredential} />
      </GlassDialog>

      <GlassDialog
        open={Boolean(editingClient)}
        onClose={() => setEditingClient(null)}
        title={`Edit ${editingClient?.name || 'Customer'}`}
        subtitle="Update contact details, currency, status, and internal notes"
        icon={<PencilSimple size={18} weight="duotone" />}
        maxWidth={560}
      >
        <form onSubmit={handleEditClient} className={styles.stack}>
          <div className={shared.formGrid}>
            <label className={shared.field}>
              <span className={shared.label}>Name</span>
              <input
                className={shared.input}
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </label>
            <label className={shared.field}>
              <span className={shared.label}>Company</span>
              <input
                className={shared.input}
                value={editCompany}
                onChange={(e) => setEditCompany(e.target.value)}
              />
            </label>
            <label className={shared.field}>
              <span className={shared.label}>Email</span>
              <input
                type="email"
                className={shared.input}
                required
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
              />
            </label>
            <label className={shared.field}>
              <span className={shared.label}>Phone</span>
              <input
                className={shared.input}
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
              />
            </label>
            <label className={shared.field}>
              <span className={shared.label}>Timezone</span>
              <input
                className={shared.input}
                value={editTimezone}
                onChange={(e) => setEditTimezone(e.target.value)}
              />
            </label>
            <div className={shared.field}>
              <span className={shared.label}>Preferred Currency</span>
              <GlassSelect
                value={editCurrency}
                ariaLabel="Preferred Currency"
                options={CURRENCIES.map((cur) => ({ value: cur, label: cur }))}
                onChange={setEditCurrency}
              />
            </div>
            <div className={shared.field}>
              <span className={shared.label}>Status</span>
              <GlassSelect
                value={editStatus}
                ariaLabel="Client Status"
                options={CLIENT_STATUSES.map((s) => ({ value: s, label: s }))}
                onChange={(s) => setEditStatus(s as ClientStatus)}
              />
            </div>
          </div>
          <label className={shared.field}>
            <span className={shared.label}>Billing Address</span>
            <textarea
              className={shared.textarea}
              style={{ minHeight: 68 }}
              value={editBillingAddress}
              onChange={(e) => setEditBillingAddress(e.target.value)}
            />
          </label>
          <label className={shared.field}>
            <span className={shared.label}>Internal Notes (Admin-only)</span>
            <textarea
              className={shared.textarea}
              style={{ minHeight: 68 }}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
            />
          </label>
          <div className={shared.actions} style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className={shared.btnSecondary}
              onClick={() => setEditingClient(null)}
            >
              Cancel
            </button>
            <button type="submit" className={shared.btnPrimary}>
              Save Customer
            </button>
          </div>
        </form>
      </GlassDialog>
    </div>
  );
}
