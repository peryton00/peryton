import { Link, useSearchParams } from 'react-router-dom';
import { InvoiceLedger } from '../components/InvoiceLedger';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  CreditCard,
  Eye,
  FilePdf,
  ListBullets,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Receipt,
  SquaresFour,
  Trash,
  X,
} from '@phosphor-icons/react';
import { ApiRequestError, clientsApi, downloadPdf, getCached, invoicesApi, projectsApi, subscribeRealtime } from '../lib/api';
import { CURRENCIES, formatDate, formatMoney } from '../lib/format';
import type { Client, Invoice, InvoiceStatus, Payment, PaymentMethod, Project } from '../lib/types';
import { notify } from '../components/DynamicIsland';
import { GlassActionMenu } from '../components/GlassActionMenu';
import { GlassDialog } from '../components/GlassDialog';
import { GlassDrawer } from '../components/GlassDrawer';
import { GlassSelect } from '../components/GlassSelect';
import { GlassSkeleton } from '../components/GlassSkeleton';
import { SlideToDelete } from '../components/SlideToDelete';
import { StatusBadge } from '../components/StatusBadge';
import shared from '../styles/_shared.module.scss';
import styles from './InvoicesPage.module.scss';

const METHODS: PaymentMethod[] = ['BANK', 'CARD', 'UPI', 'PAYPAL', 'CRYPTO', 'OTHER'];
const INVOICE_STATUS_OPTIONS: { value: InvoiceStatus; label: string }[] = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'SENT', label: 'Sent' },
  { value: 'VOID', label: 'Void' },
];
const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({ value: c, label: c }));

const DEFAULT_COMPLIMENTARY_NOTES = `Complimentary Services Included:
- 30 days of post-launch bug-fix support from delivery date
- Initial production deployment, SSL certificate & DNS setup
- Source code repository handover & environment setup guide

Conditions:
- Includes up to 2 rounds of minor UI/copy revisions; new features or scope changes are billed separately
- Third-party hosting, domain, and API subscription fees are billed directly to the client
- Full source code and deployment ownership transfer upon final invoice settlement`;

function InvoiceLivePreview({
  invoiceNumber,
  status,
  client,
  currency,
  issuedAt,
  dueAt,
  items,
  subtotalCents,
  discountCents,
  discountLabel,
  taxPercent,
  totalCents,
  paidCents = 0,
  notesMarkdown,
  hideHeaderLabel = false,
}: {
  invoiceNumber: string;
  status: string;
  client?: Client;
  currency: string;
  issuedAt?: string;
  dueAt?: string;
  items: DraftItem[];
  subtotalCents: number;
  discountCents: number;
  discountLabel?: string;
  taxPercent: string;
  totalCents: number;
  paidCents?: number;
  notesMarkdown?: string;
  hideHeaderLabel?: boolean;
}) {
  const taxable = Math.max(0, subtotalCents - discountCents);
  const taxCents = Math.max(0, totalCents - taxable);
  return (
    <div className={styles.livePreviewPane}>
      {!hideHeaderLabel && <div className={shared.label}>Live PDF Preview (1:1 Layout)</div>}
      <div className={styles.livePaper}>
        <div className={styles.paperBanner}>
          <div>
            <strong>PERYTON</strong>
            <small>FROM IDEA TO ALGORITHM</small>
          </div>
          <span className={styles.paperBadge}>{invoiceNumber}</span>
        </div>
        <div className={styles.paperBody}>
          <div className={styles.paperMetaCard}>
            <div>
              <small>BILL TO</small>
              <strong>{client?.name || 'Select Client'}</strong>
              {client?.company && <span>{client.company}</span>}
              {client?.email && <span>{client.email}</span>}
            </div>
            <div>
              <small>INVOICE DETAILS</small>
              <span>Status: {status}</span>
              <span>Issued: {issuedAt || 'Today'}</span>
              <span>Due: {dueAt || '—'}</span>
            </div>
          </div>

          <table className={styles.paperTable}>
            <thead>
              <tr>
                <th>DESCRIPTION</th>
                <th className={styles.num}>QTY</th>
                <th className={styles.num}>UNIT</th>
                <th className={styles.num}>AMOUNT</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, idx) => {
                const unitCents = Math.round(Number(it.unitDollars || 0) * 100);
                return (
                  <tr key={idx}>
                    <td>{it.description || 'Line item'}</td>
                    <td className={styles.num}>{it.quantity}</td>
                    <td className={styles.num}>{formatMoney(unitCents, currency)}</td>
                    <td className={styles.num}>{formatMoney(it.quantity * unitCents, currency)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className={styles.paperSummary}>
            <div className={styles.paperSummaryRow}>
              <span>Subtotal (Sum)</span>
              <span className="tabular-nums">{formatMoney(subtotalCents, currency)}</span>
            </div>
            {discountCents > 0 && (
              <div className={`${styles.paperSummaryRow} ${styles.paperSummaryDiscount}`}>
                <span>{discountLabel?.trim() ? `Discount (${discountLabel.trim()})` : 'Discount'}</span>
                <span className="tabular-nums">- {formatMoney(discountCents, currency)}</span>
              </div>
            )}
            <div className={styles.paperSummaryRow}>
              <span>Tax ({Number(taxPercent || 0).toFixed(2)}%)</span>
              <span className="tabular-nums">{formatMoney(taxCents, currency)}</span>
            </div>
            <div className={`${styles.paperSummaryRow} ${styles.paperSummaryTotal}`}>
              <span>Total</span>
              <span className="tabular-nums">{formatMoney(totalCents, currency)}</span>
            </div>
            {paidCents > 0 && (
              <>
                <div className={styles.paperSummaryRow}>
                  <span>Paid</span>
                  <span className="tabular-nums">{formatMoney(paidCents, currency)}</span>
                </div>
                <div className={`${styles.paperSummaryRow} ${styles.paperSummaryTotal}`}>
                  <span>Balance Due</span>
                  <span className="tabular-nums">{formatMoney(Math.max(0, totalCents - paidCents), currency)}</span>
                </div>
              </>
            )}
          </div>

          {notesMarkdown?.trim() && (
            <div className={styles.paperNotes}>
              <small>COMPLIMENTARY SERVICES &amp; CONDITIONS</small>
              <p>{notesMarkdown}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface DraftItem {
  description: string;
  quantity: number;
  unitDollars: string;
}

export function InvoicesPage() {
  const [search] = useSearchParams();
  const paymentKey = useRef('');
  const paymentPending = useRef(false);
  const [payBusy, setPayBusy] = useState(false);
  const [invoices, setInvoices] = useState<Invoice[]>(() => getCached<Invoice[]>('/invoices') ?? []);
  const [clients, setClients] = useState<Client[]>(() => getCached<Client[]>('/clients') ?? []);
  const [projects, setProjects] = useState<Project[]>(() => getCached<Project[]>('/projects') ?? []);
  const [loading, setLoading] = useState(() => !getCached('/invoices'));
  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | InvoiceStatus>('ALL');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [deleting, setDeleting] = useState(false);

  const statusCounts = useMemo(() => {
    const counts: Record<'ALL' | InvoiceStatus, number> = {
      ALL: invoices.length,
      DRAFT: 0,
      SENT: 0,
      OVERDUE: 0,
      PAID: 0,
      VOID: 0,
    };
    for (const inv of invoices) counts[inv.status] = (counts[inv.status] ?? 0) + 1;
    return counts;
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      if (!q) return true;
      const cName = clientById.get(inv.client_id)?.name ?? '';
      return inv.invoice_number.toLowerCase().includes(q) || cName.toLowerCase().includes(q);
    });
  }, [invoices, statusFilter, query, clientById]);
  const [, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [taxPercent, setTaxPercent] = useState('0');
  const [discountDollars, setDiscountDollars] = useState('0');
  const [discountLabel, setDiscountLabel] = useState('');
  const [notesMarkdown, setNotesMarkdown] = useState(DEFAULT_COMPLIMENTARY_NOTES);
  const [dueAt, setDueAt] = useState('');
  const [items, setItems] = useState<DraftItem[]>([
    { description: 'Architecture & Implementation', quantity: 1, unitDollars: '1500' },
  ]);

  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('BANK');
  const [payRef, setPayRef] = useState('');

  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [showLeftPdf, setShowLeftPdf] = useState(true);
  const [receiptTarget, setReceiptTarget] = useState<{ invoice: Invoice; payment: Payment } | null>(null);
  const [editInvoice, setEditInvoice] = useState<Invoice | null>(null);
  const [editStatus, setEditStatus] = useState<InvoiceStatus>('DRAFT');
  const [editCurrency, setEditCurrency] = useState('USD');
  const [editTaxPercent, setEditTaxPercent] = useState('0');
  const [editDiscountDollars, setEditDiscountDollars] = useState('0');
  const [editDiscountLabel, setEditDiscountLabel] = useState('');
  const [editNotesMarkdown, setEditNotesMarkdown] = useState('');
  const [editIssuedAt, setEditIssuedAt] = useState('');
  const [editDueAt, setEditDueAt] = useState('');
  const [editItems, setEditItems] = useState<DraftItem[]>([]);

  useEffect(() => {
    const load = () => {
      Promise.all([invoicesApi.list(), clientsApi.list(), projectsApi.list()])
        .then(([invList, cList, pList]) => {
          setInvoices(invList);
          setClients(cList);
          setProjects(pList);
          const customer = cList.find(c => c.id === search.get('client')) ?? cList[0];
          if (customer) { setClientId(customer.id); setCurrency(customer.currency ?? 'USD'); }
          const project = pList.find(p => p.id === search.get('project') && p.client_id === customer?.id);
          if (project) setProjectId(project.id);
          if (search.get('create') === '1') setShowCreate(true);
          const target = invList.find(i => i.id === search.get('invoice'));
          if (target) void openPreview(target);
        })
        .catch((err) => {
          setError(err instanceof ApiRequestError ? err.message : 'Failed to load invoices.');
        })
        .finally(() => setLoading(false));
    };
    load();
    return subscribeRealtime(['/invoices', '/clients', '/projects'], load);
  }, []);

  useEffect(() => {
    if (previewInvoice) setShowLeftPdf(true);
  }, [previewInvoice?.id]);

  const subtotalCents = items.reduce(
    (sum, it) => sum + it.quantity * Math.round(Number(it.unitDollars || 0) * 100),
    0,
  );
  const discountCents = Math.max(0, Math.round(Number(discountDollars || 0) * 100));
  const taxableCents = Math.max(0, subtotalCents - discountCents);
  const taxBps = Math.round(Number(taxPercent || 0) * 100);
  const totalCents = taxableCents + Math.round((taxableCents * taxBps) / 10000);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const created = await invoicesApi.create({
        client_id: clientId,
        project_id: projectId || null,
        currency,
        discount_cents: discountCents,
        discount_label: discountLabel.trim() || undefined,
        tax_bps: taxBps,
        due_at: dueAt || undefined,
        notes_markdown: notesMarkdown.trim() || undefined,
        items: items.map((it) => ({
          description: it.description,
          quantity: it.quantity,
          unit_price_cents: Math.round(Number(it.unitDollars || 0) * 100),
        })),
      });
      setInvoices((prev) => [created, ...prev]);
      setShowCreate(false);
      setDiscountDollars('0');
      setDiscountLabel('');
      setNotesMarkdown(DEFAULT_COMPLIMENTARY_NOTES);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to create invoice.');
    }
  };

  const openPreview = async (inv: Invoice) => {
    setError('');
    try {
      const detail = await invoicesApi.get(inv.id);
      setPreviewInvoice(detail);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to load invoice preview.');
    }
  };

  const openEdit = async (inv: Invoice) => {
    setError('');
    try {
      const detail = await invoicesApi.get(inv.id);
      setEditInvoice(detail);
      setEditStatus(detail.status);
      setEditCurrency(detail.currency);
      setEditTaxPercent((detail.tax_bps / 100).toString());
      setEditDiscountDollars(((detail.discount_cents ?? 0) / 100).toFixed(2));
      setEditDiscountLabel(detail.discount_label || '');
      setEditNotesMarkdown(detail.notes_markdown || '');
      setEditIssuedAt(detail.issued_at || '');
      setEditDueAt(detail.due_at || '');
      setEditItems(
        (detail.items ?? []).length > 0
          ? (detail.items ?? []).map((it) => ({
              description: it.description,
              quantity: it.quantity,
              unitDollars: (it.unit_price_cents / 100).toFixed(2),
            }))
          : [{ description: '', quantity: 1, unitDollars: '0' }],
      );
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to load invoice.');
    }
  };

  const editSubtotalCents = editItems.reduce(
    (sum, it) => sum + it.quantity * Math.round(Number(it.unitDollars || 0) * 100),
    0,
  );
  const editDiscountCents = Math.max(0, Math.round(Number(editDiscountDollars || 0) * 100));
  const editTaxableCents = Math.max(0, editSubtotalCents - editDiscountCents);
  const editTaxBps = Math.round(Number(editTaxPercent || 0) * 100);
  const editTotalCents = editTaxableCents + Math.round((editTaxableCents * editTaxBps) / 10000);

  const handleEditSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!editInvoice) return;
    setError('');
    try {
      const updated = await invoicesApi.update(editInvoice.id, {
        status: editStatus === editInvoice.status ? undefined : editStatus,
        currency: editCurrency,
        discount_cents: editDiscountCents,
        discount_label: editDiscountLabel.trim() || null,
        tax_bps: editTaxBps,
        issued_at: editIssuedAt || null,
        due_at: editDueAt || null,
        notes_markdown: editNotesMarkdown.trim() || null,
        items: editItems.map((it) => ({
          description: it.description,
          quantity: it.quantity,
          unit_price_cents: Math.round(Number(it.unitDollars || 0) * 100),
        })),
      });
      setInvoices((prev) => prev.map((inv) => (inv.id === updated.id ? updated : inv)));
      setEditInvoice(null);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to update invoice.');
    }
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payInvoice || paymentPending.current) return;
    paymentPending.current = true; setPayBusy(true); setError('');
    try {
      const updated = await invoicesApi.recordPayment(payInvoice.id, {
        amount_cents: Math.round(Number(payAmount || 0) * 100),
        method: payMethod,
        reference: payRef || undefined,
        idempotency_key: paymentKey.current,
      });
      setInvoices((prev) => prev.map((inv) => (inv.id === updated.id ? updated : inv)));
      setPayInvoice(null);
      setPayAmount('');
      setPayRef('');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to log payment.');
    } finally { paymentPending.current = false; setPayBusy(false); }
  };

  return (
    <div>
      <header className={shared.pageHeader}>
        <div>
          <h1 className={shared.pageTitle}>Invoices &amp; Payments</h1>
          <p className={shared.pageSub}>
            Multi-currency billing, tax calculation, payment logging, and branded PDF generation
          </p>
        </div>
        <button type="button" className={shared.btnPrimary} onClick={() => setShowCreate(true)}>
          <Plus size={17} />
          <span>New Invoice</span>
        </button>
      </header>

      {!loading && invoices.length > 0 && (
        <div className={styles.toolbar}>
          <div className={styles.statusStrip} role="tablist" aria-label="Filter invoices by status">
            {(['ALL', 'DRAFT', 'SENT', 'OVERDUE', 'PAID', 'VOID'] as const).map((st) => (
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
                placeholder="Search invoice or client…"
                className={styles.searchInput}
                aria-label="Search invoices"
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
      ) : invoices.length === 0 ? (
        <div className={`${shared.glassCard} ${shared.emptyState}`}>
          <Receipt size={36} weight="duotone" color="#52E8FF" />
          <p>No invoices created yet.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className={`${shared.glassCard} ${shared.emptyState}`}>
          <Receipt size={32} weight="duotone" color="#52E8FF" />
          <p>No invoices match the current filter.</p>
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
          {filtered.map((inv) => {
            const paidCents = inv.paid_cents ?? 0;
            const balanceDue = Math.max(0, inv.total_cents - paidCents);
            const pct = inv.total_cents > 0 ? Math.min(100, Math.round((paidCents / inv.total_cents) * 100)) : 0;
            const cName = clientById.get(inv.client_id)?.name ?? 'Client';
            return (
              <article
                key={inv.id}
                className={styles.invCard}
                onClick={() => openPreview(inv)}
              >
                <div className={styles.invCardHead}>
                  <span className="tech-id">{inv.invoice_number}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }} onClick={(e) => e.stopPropagation()}>
                    <StatusBadge value={inv.status} />
                    <GlassActionMenu
                      ariaLabel={`Actions for ${inv.invoice_number}`}
                      items={[
                        {
                          label: 'Preview',
                          icon: <Eye size={15} />,
                          onClick: () => openPreview(inv),
                        },
                        {
                          label: 'Edit',
                          hidden: inv.status !== 'DRAFT',
                          icon: <PencilSimple size={15} />,
                          onClick: () => openEdit(inv),
                        },
                        {
                          label: 'Log Payment',
                          icon: <CreditCard size={15} />,
                          hidden: !['SENT', 'OVERDUE'].includes(inv.status),
                          onClick: () => {
                            paymentKey.current = crypto.randomUUID();
                            setPayInvoice(inv);
                            setPayAmount((balanceDue / 100).toFixed(2));
                          },
                        },
                        {
                          label: 'Download PDF',
                          icon: <FilePdf size={15} />,
                          onClick: () =>
                            downloadPdf(invoicesApi.pdfUrl(inv.id), `${inv.invoice_number}.pdf`).catch(
                              (err) =>
                                setError(
                                  err instanceof ApiRequestError
                                    ? err.message
                                    : 'PDF download failed.',
                                ),
                            ),
                        },
                        {
                          label: 'Delete Draft',
                          icon: <Trash size={15} />,
                          danger: true,
                          hidden: inv.status !== 'DRAFT',
                          onClick: () => setDeleteTarget(inv),
                        },
                      ]}
                    />
                  </div>
                </div>

                <div className={styles.invClient}>{cName}</div>

                <div>
                  <div className={styles.invAmount}>{formatMoney(inv.total_cents, inv.currency)}</div>
                  {paidCents > 0 && (
                    <div className={styles.partialMeta}>
                      <span>Paid: {formatMoney(paidCents, inv.currency)}</span>
                      <span>Balance: {formatMoney(balanceDue, inv.currency)}</span>
                    </div>
                  )}
                </div>

                {paidCents > 0 && (
                  <div className={styles.progressTrack}>
                    <div className={styles.progressFill} style={{ width: `${pct}%` }} />
                  </div>
                )}

                <div className={styles.invCardFoot}>
                  <span className="tech-id">{inv.currency}</span>
                  <span>{inv.due_at ? `Due ${formatDate(inv.due_at)}` : 'Due on receipt'}</span>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className={shared.tableWrap}>
          <table className={shared.table}>
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Client</th>
                <th>Currency</th>
                <th>Total</th>
                <th>Due Date</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((inv) => {
                const paidCents = inv.paid_cents ?? 0;
                const balanceDue = Math.max(0, inv.total_cents - paidCents);
                return (
                <tr key={inv.id} onClick={() => openPreview(inv)} style={{ cursor: 'pointer' }}>
                  <td>
                    <span className="tech-id">{inv.invoice_number}</span>
                  </td>
                  <td>
                    <strong>{clientById.get(inv.client_id)?.name ?? '—'}</strong>
                  </td>
                  <td>
                    <span className="tech-id">{inv.currency}</span>
                  </td>
                  <td className="tabular-nums">
                    <strong>{formatMoney(inv.total_cents, inv.currency)}</strong>
                    {paidCents > 0 && (
                      <div className={styles.partialMeta}>
                        <span>Paid: {formatMoney(paidCents, inv.currency)}</span>
                        <span>Balance Due: {formatMoney(balanceDue, inv.currency)}</span>
                      </div>
                    )}
                  </td>
                  <td>{formatDate(inv.due_at)}</td>
                  <td>
                    <StatusBadge value={inv.status} />
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <GlassActionMenu
                      ariaLabel={`Actions for ${inv.invoice_number}`}
                      items={[
                        {
                          label: 'Preview',
                          icon: <Eye size={15} />,
                          onClick: () => openPreview(inv),
                        },
                        {
                          label: 'Edit',
                          hidden: inv.status !== 'DRAFT',
                          icon: <PencilSimple size={15} />,
                          onClick: () => openEdit(inv),
                        },
                        {
                          label: 'Log Payment',
                          icon: <CreditCard size={15} />,
                          hidden: !['SENT', 'OVERDUE'].includes(inv.status),
                          onClick: () => {
                            paymentKey.current = crypto.randomUUID(); setPayInvoice(inv);
                            setPayAmount((balanceDue / 100).toFixed(2));
                          },
                        },
                        {
                          label: 'Download PDF',
                          icon: <FilePdf size={15} />,
                          onClick: () =>
                            downloadPdf(
                              invoicesApi.pdfUrl(inv.id),
                              `${inv.invoice_number}.pdf`,
                            ).catch((err) =>
                              setError(
                                err instanceof ApiRequestError
                                  ? err.message
                                  : 'PDF download failed.',
                              ),
                            ),
                        },
                        {
                          label: 'Delete Draft',
                          icon: <Trash size={15} />,
                          danger: true,
                          hidden: inv.status !== 'DRAFT',
                          onClick: () => setDeleteTarget(inv),
                        },
                      ]}
                    />
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <GlassDialog
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="New Invoice"
        subtitle="Create a multi-currency invoice with live Peryton PDF preview"
        icon={<Plus size={18} weight="duotone" />}
        maxWidth={1160}
      >
        <div className={styles.splitEditor}>
          <form onSubmit={handleCreate} className={styles.stack}>
            <div className={shared.formGrid}>
                <div className={shared.field}>
                  <span className={shared.label}>Client</span>
                  <GlassSelect
                    value={clientId}
                    ariaLabel="Client"
                    options={clients.map((c) => ({ value: c.id, label: c.name, hint: c.company || undefined }))}
                    onChange={(id) => {
                      setClientId(id);
                      const c = clients.find((x) => x.id === id);
                      if (c?.currency) setCurrency(c.currency);
                    }}
                  />
                </div>

                <div className={shared.field}>
                  <span className={shared.label}>Project (optional)</span>
                  <GlassSelect
                    value={projectId}
                    ariaLabel="Project"
                    options={[
                      { value: '', label: 'None' },
                      ...projects.map((p) => ({
                        value: p.id,
                        label: `${p.code} — ${p.title}`,
                      })),
                    ]}
                    onChange={setProjectId}
                  />
                </div>

                <div className={shared.field}>
                  <span className={shared.label}>Currency</span>
                  <GlassSelect
                    value={currency}
                    ariaLabel="Currency"
                    options={CURRENCY_OPTIONS}
                    onChange={setCurrency}
                  />
                </div>

                <label className={shared.field}>
                  <span className={shared.label}>Tax Rate (%)</span>
                  <input
                    type="number"
                    step="0.01"
                    className={shared.input}
                    value={taxPercent}
                    onChange={(e) => setTaxPercent(e.target.value)}
                  />
                </label>

                <label className={shared.field}>
                  <span className={shared.label}>Due Date</span>
                  <input
                    type="date"
                    className={shared.input}
                    value={dueAt}
                    onChange={(e) => setDueAt(e.target.value)}
                  />
                </label>
              </div>

              <div className={styles.itemsBox}>
                <div className={shared.label}>Line Items</div>
                {items.map((it, idx) => (
                  <div key={idx} className={styles.itemGrid}>
                    <input
                      className={shared.input}
                      placeholder="Description"
                      required
                      value={it.description}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, description: e.target.value } : row,
                          ),
                        )
                      }
                    />
                    <input
                      type="number"
                      min={1}
                      className={shared.input}
                      value={it.quantity}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, quantity: Number(e.target.value) || 1 } : row,
                          ),
                        )
                      }
                    />
                    <input
                      type="number"
                      step="0.01"
                      className={shared.input}
                      value={it.unitDollars}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, unitDollars: e.target.value } : row,
                          ),
                        )
                      }
                    />
                  </div>
                ))}
                <button
                  type="button"
                  className={shared.btnSecondary}
                  onClick={() =>
                    setItems((prev) => [...prev, { description: '', quantity: 1, unitDollars: '0' }])
                  }
                >
                  Add Line Item
                </button>
              </div>

              <div className={shared.formGrid}>
                <label className={shared.field}>
                  <span className={shared.label}>Discount ({currency})</span>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    className={shared.input}
                    value={discountDollars}
                    onChange={(e) => setDiscountDollars(e.target.value)}
                  />
                </label>
                <label className={shared.field}>
                  <span className={shared.label}>Discount Label (optional)</span>
                  <input
                    className={shared.input}
                    placeholder="e.g. Loyalty Discount"
                    value={discountLabel}
                    onChange={(e) => setDiscountLabel(e.target.value)}
                  />
                </label>
              </div>

              <label className={shared.field}>
                <span className={shared.label}>Complimentary / Free Services &amp; Conditions</span>
                <textarea
                  className={shared.textarea}
                  style={{ minHeight: 68 }}
                  placeholder="e.g. Includes 30-day complimentary bug-fix support, SSL setup, and deployment."
                  value={notesMarkdown}
                  onChange={(e) => setNotesMarkdown(e.target.value)}
                />
              </label>

              <div className={styles.totalBar}>
                <div className={styles.totalRow}>
                  <span>Items Total Sum</span>
                  <span className="tabular-nums">{formatMoney(subtotalCents, currency)}</span>
                </div>
                {discountCents > 0 && (
                  <div className={`${styles.totalRow} ${styles.totalDiscount}`}>
                    <span>{discountLabel.trim() ? `Discount (${discountLabel.trim()})` : 'Discount'}</span>
                    <span className="tabular-nums">- {formatMoney(discountCents, currency)}</span>
                  </div>
                )}
                {taxBps > 0 && (
                  <div className={styles.totalRow}>
                    <span>Tax ({Number(taxPercent || 0).toFixed(2)}%)</span>
                    <span className="tabular-nums">
                      + {formatMoney(Math.max(0, totalCents - taxableCents), currency)}
                    </span>
                  </div>
                )}
                <div className={`${styles.totalRow} ${styles.totalFinal}`}>
                  <span>{discountCents > 0 ? 'Final Total (After Discount)' : 'Estimated Total'}</span>
                  <strong className="tabular-nums">{formatMoney(totalCents, currency)}</strong>
                </div>
              </div>

              <button type="submit" className={shared.btnPrimary}>
                Create Invoice
              </button>
            </form>

          <InvoiceLivePreview
            invoiceNumber="DRAFT"
            status="DRAFT"
            client={clientById.get(clientId)}
            currency={currency}
            dueAt={dueAt}
            items={items}
            subtotalCents={subtotalCents}
            discountCents={discountCents}
            discountLabel={discountLabel}
            taxPercent={taxPercent}
            totalCents={totalCents}
            notesMarkdown={notesMarkdown}
          />
        </div>
      </GlassDialog>

      {payInvoice && (
        <div className={shared.modalBackdrop}>
          <div className={shared.modalCard}>
            <div className={shared.modalHeader}>
              <h2>Log Payment — {payInvoice.invoice_number}</h2>
              <button
                type="button"
                className={shared.iconBtn}
                onClick={() => setPayInvoice(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className={styles.stack}>
              <label className={shared.field}>
                <span className={shared.label}>Amount ({payInvoice.currency})</span>
                <input
                  type="number"
                  step="0.01"
                  required
                  className={shared.input}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                />
              </label>
              <div className={shared.field}>
                <span className={shared.label}>Method</span>
                <GlassSelect
                  value={payMethod}
                  ariaLabel="Payment Method"
                  options={METHODS.map((m) => ({ value: m, label: m }))}
                  onChange={(m) => setPayMethod(m as PaymentMethod)}
                />
              </div>
              <label className={shared.field}>
                <span className={shared.label}>Reference / Transaction ID</span>
                <input
                  className={shared.input}
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                />
              </label>
              <button type="submit" disabled={payBusy} className={shared.btnPrimary}>
                Record Payment
              </button>
            </form>
          </div>
        </div>
      )}

      <GlassDrawer
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewInvoice(null)}
        title={previewInvoice?.invoice_number || 'Invoice Detail'}
        subtitle="Peryton Invoice & Payment Breakdown"
        badge={previewInvoice ? <StatusBadge value={previewInvoice.status} /> : undefined}
        width={600}
        footer={
          previewInvoice && (
            <>
              {previewInvoice.status === 'DRAFT' && <button className={shared.btnPrimary} onClick={async () => { try {
                await invoicesApi.updateStatus(previewInvoice.id, 'SENT'); setPreviewInvoice(await invoicesApi.get(previewInvoice.id)); setInvoices(await invoicesApi.list());
              } catch (err) { setError(err instanceof Error ? err.message : 'Unable to issue invoice'); } }}>Issue Invoice</button>}
              {['SENT', 'OVERDUE'].includes(previewInvoice.status) && previewInvoice.paid_cents === 0 && <button className={shared.btnSecondary} onClick={async () => {
                if (!window.confirm('Void this unpaid invoice?')) return;
                try { await invoicesApi.updateStatus(previewInvoice.id, 'VOID'); setPreviewInvoice(await invoicesApi.get(previewInvoice.id)); setInvoices(await invoicesApi.list()); }
                catch (err) { setError(err instanceof Error ? err.message : 'Unable to void invoice'); }
              }}>Void Invoice</button>}

              {previewInvoice.status === 'DRAFT' && (
              <button
                type="button"
                className={shared.btnSecondary}
                onClick={() => {
                  const target = previewInvoice;
                  setPreviewInvoice(null);
                  openEdit(target);
                }}
              >
                <PencilSimple size={16} />
                <span>Edit</span>
              </button>
              )}
              {['SENT', 'OVERDUE'].includes(previewInvoice.status) && (
                <button
                  type="button"
                  className={shared.btnSecondary}
                  onClick={() => {
                    const target = previewInvoice;
                    setPreviewInvoice(null);
                    paymentKey.current = crypto.randomUUID(); setPayInvoice(target);
                    setPayAmount((Math.max(0, target.total_cents - (target.paid_cents ?? 0)) / 100).toFixed(2));
                  }}
                >
                  <CreditCard size={16} />
                  <span>Log Payment</span>
                </button>
              )}
              <button
                type="button"
                className={shared.btnPrimary}
                onClick={() =>
                  downloadPdf(
                    invoicesApi.pdfUrl(previewInvoice.id),
                    `${previewInvoice.invoice_number}.pdf`,
                  ).catch((err) =>
                    setError(err instanceof ApiRequestError ? err.message : 'PDF download failed.'),
                  )
                }
              >
                <FilePdf size={16} />
                <span>Download PDF</span>
              </button>
            </>
          )
        }
      >
        {previewInvoice && (
          <div className={styles.previewSheet}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
              <Link to={`/customers/${previewInvoice.client_id}`}>Customer workspace</Link>
              <button
                type="button"
                className={shared.btnSecondary}
                onClick={() => setShowLeftPdf((v) => !v)}
              >
                <Eye size={15} />
                <span>{showLeftPdf ? 'Hide Left PDF Preview' : 'Open Left PDF Preview'}</span>
              </button>
            </div>
            <InvoiceLedger
              invoice={previewInvoice}
              onUpdated={async () => { setPreviewInvoice(await invoicesApi.get(previewInvoice.id)); setInvoices(await invoicesApi.list()); }}
              onPreviewReceipt={(id) => {
                const payment = previewInvoice.payments?.find((p) => p.id === id);
                if (payment) setReceiptTarget({ invoice: previewInvoice, payment });
              }}
            />
            {(previewInvoice.paid_cents ?? 0) > 0 && (
              <div className={styles.previewMeta}>
                <div>
                  <small>Total</small>
                  <strong className="tabular-nums">
                    {formatMoney(previewInvoice.total_cents, previewInvoice.currency)}
                  </strong>
                </div>
                <div>
                  <small>Paid</small>
                  <strong className="tabular-nums">
                    {formatMoney(previewInvoice.paid_cents, previewInvoice.currency)}
                  </strong>
                </div>
                <div>
                  <small>Balance Due</small>
                  <strong className="tabular-nums">
                    {formatMoney(
                      Math.max(0, previewInvoice.total_cents - (previewInvoice.paid_cents ?? 0)),
                      previewInvoice.currency,
                    )}
                  </strong>
                </div>
              </div>
            )}

            {showLeftPdf && !receiptTarget && createPortal(
              <aside
                className={styles.leftPdfFloating}
                aria-label={`Invoice ${previewInvoice.invoice_number} PDF`}
              >
                <div className={styles.leftPdfHeader}>
                  <span className={styles.leftPdfLabel}>
                    Invoice {previewInvoice.invoice_number} · PDF Preview (1:1 Layout)
                  </span>
                  <button
                    type="button"
                    className={shared.iconBtn}
                    onClick={() => setShowLeftPdf(false)}
                    aria-label="Close invoice PDF preview"
                  >
                    <X size={15} />
                  </button>
                </div>
                <div className={styles.leftPdfBody}>
                  <InvoiceLivePreview
                    invoiceNumber={previewInvoice.invoice_number}
                    status={previewInvoice.status}
                    client={clients.find((c) => c.id === previewInvoice.client_id)}
                    currency={previewInvoice.currency}
                    issuedAt={previewInvoice.issued_at ? formatDate(previewInvoice.issued_at) : undefined}
                    dueAt={previewInvoice.due_at ? formatDate(previewInvoice.due_at) : undefined}
                    items={(previewInvoice.items ?? []).map((it) => ({
                      description: it.description,
                      quantity: it.quantity,
                      unitDollars: (it.unit_price_cents / 100).toFixed(2),
                    }))}
                    subtotalCents={previewInvoice.subtotal_cents}
                    discountCents={previewInvoice.discount_cents ?? 0}
                    discountLabel={previewInvoice.discount_label ?? undefined}
                    taxPercent={((previewInvoice.tax_bps ?? 0) / 100).toFixed(2)}
                    totalCents={previewInvoice.total_cents}
                    paidCents={previewInvoice.paid_cents ?? 0}
                    notesMarkdown={previewInvoice.notes_markdown ?? undefined}
                    hideHeaderLabel
                  />
                </div>
              </aside>,
              document.body,
            )}

            {(previewInvoice.payments ?? []).length > 0 && (
              <div className={shared.glassFrosted}>
                <div className={shared.label} style={{ marginBottom: '0.5rem' }}>
                  Payment Receiving Bills / Receipts
                </div>
                <div className={styles.stack}>
                  {(previewInvoice.payments ?? []).map((p) => (
                    <div key={p.id} className={styles.previewRow} style={{ alignItems: 'center' }}>
                      <div>
                        <strong className="tabular-nums">
                          {formatMoney(p.amount_cents, previewInvoice.currency)}
                        </strong>{' '}
                        <span>
                          · {p.method} {p.reference ? `(${p.reference})` : ''} · {formatDate(p.paid_at)}
                        </span>
                      </div>
                      <button
                        type="button"
                        className={shared.btnSecondary}
                        onClick={() => setReceiptTarget({ invoice: previewInvoice, payment: p })}
                      >
                        <FilePdf size={14} />
                        <span>Receipt PDF</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </GlassDrawer>

      <GlassDialog
        open={Boolean(receiptTarget)}
        onClose={() => setReceiptTarget(null)}
        title={receiptTarget ? `Payment Receipt · ${receiptTarget.invoice.invoice_number}` : 'Payment Receipt'}
        subtitle="Official payment receiving bill linked to invoice"
        icon={<Receipt size={18} weight="duotone" />}
        maxWidth={720}
        footer={
          receiptTarget && (
            <>
              <button
                type="button"
                className={shared.btnSecondary}
                onClick={() => {
                  const inv = receiptTarget.invoice;
                  setReceiptTarget(null);
                  setPreviewInvoice(inv);
                  setShowLeftPdf(true);
                }}
              >
                <Eye size={16} />
                <span>View Invoice {receiptTarget.invoice.invoice_number}</span>
              </button>
              <button
                type="button"
                className={shared.btnPrimary}
                onClick={() =>
                  downloadPdf(
                    invoicesApi.receiptPdfUrl(receiptTarget.payment.id),
                    `receipt-${receiptTarget.invoice.invoice_number}-${receiptTarget.payment.id.slice(0, 8)}.pdf`,
                  ).catch((err) =>
                    setError(err instanceof ApiRequestError ? err.message : 'Receipt download failed.'),
                  )
                }
              >
                <FilePdf size={16} />
                <span>Download Receipt PDF</span>
              </button>
            </>
          )
        }
      >
        {receiptTarget && (() => {
          const { invoice: inv, payment } = receiptTarget;
          const client = clients.find((c) => c.id === inv.client_id);
          const balanceDue = Math.max(0, inv.total_cents - (inv.paid_cents ?? 0));
          return (
            <div className={styles.livePaper}>
              <div className={styles.paperBanner}>
                <div>
                  <strong>PERYTON</strong>
                  <small>OFFICIAL PAYMENT RECEIPT</small>
                </div>
                <span className={styles.paperBadge}>RCPT-{payment.id.slice(0, 8).toUpperCase()}</span>
              </div>
              <div className={styles.paperBody}>
                <div className={styles.paperMetaCard}>
                  <div>
                    <small>RECEIVED FROM</small>
                    <strong>{client?.name || 'Client'}</strong>
                    {client?.company && <span>{client.company}</span>}
                    {client?.email && <span>{client.email}</span>}
                  </div>
                  <div>
                    <small>PAYMENT &amp; LINKED INVOICE</small>
                    <span>Invoice: <strong>{inv.invoice_number}</strong> ({inv.status})</span>
                    <span>Paid On: {formatDate(payment.paid_at)}</span>
                    <span>Method: {payment.method}{payment.reference ? ` · ${payment.reference}` : ''}</span>
                  </div>
                </div>
                <table className={styles.paperTable}>
                  <thead>
                    <tr>
                      <th>DESCRIPTION</th>
                      <th className={styles.num}>INVOICE</th>
                      <th className={styles.num}>RECEIVED</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Payment received toward Invoice {inv.invoice_number}</td>
                      <td className={styles.num}>{inv.invoice_number}</td>
                      <td className={styles.num}>{formatMoney(payment.amount_cents, inv.currency)}</td>
                    </tr>
                  </tbody>
                </table>
                <div className={styles.paperSummary}>
                  <div className={styles.paperSummaryRow}>
                    <span>Invoice Total</span>
                    <span className="tabular-nums">{formatMoney(inv.total_cents, inv.currency)}</span>
                  </div>
                  <div className={styles.paperSummaryRow}>
                    <span>Amount Received (This Receipt)</span>
                    <span className="tabular-nums">{formatMoney(payment.amount_cents, inv.currency)}</span>
                  </div>
                  <div className={styles.paperSummaryRow}>
                    <span>Total Paid to Date</span>
                    <span className="tabular-nums">{formatMoney(inv.paid_cents ?? 0, inv.currency)}</span>
                  </div>
                  <div className={`${styles.paperSummaryRow} ${styles.paperSummaryTotal}`}>
                    <span>Balance Due</span>
                    <span className="tabular-nums">{formatMoney(balanceDue, inv.currency)}</span>
                  </div>
                </div>
                {payment.reversed_at && (
                  <div className={styles.paperNotes}>
                    <small>REVERSAL RECORDED</small>
                    <p>{payment.reversal_kind}: {payment.reversal_reason} ({formatDate(payment.reversed_at)})</p>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </GlassDialog>

      <GlassDialog
        open={Boolean(editInvoice)}
        onClose={() => setEditInvoice(null)}
        title={`Edit ${editInvoice?.invoice_number || 'Invoice'}`}
        subtitle="Update status, currency, tax, dates, and line items with live preview"
        icon={<PencilSimple size={18} weight="duotone" />}
        maxWidth={1160}
      >
        {editInvoice && (
          <div className={styles.splitEditor}>
            <form onSubmit={handleEditSave} className={styles.stack}>
            <div className={shared.formGrid}>
              <div className={shared.field}>
                <span className={shared.label}>Status</span>
                <GlassSelect
                  value={editStatus}
                  options={INVOICE_STATUS_OPTIONS}
                  ariaLabel="Invoice Status"
                  onChange={(v) => setEditStatus(v as InvoiceStatus)}
                />
              </div>
              <div className={shared.field}>
                <span className={shared.label}>Currency</span>
                <GlassSelect
                  value={editCurrency}
                  options={CURRENCY_OPTIONS}
                  ariaLabel="Currency"
                  onChange={setEditCurrency}
                />
              </div>
              <label className={shared.field}>
                <span className={shared.label}>Tax Rate (%)</span>
                <input
                  type="number"
                  step="0.01"
                  className={shared.input}
                  value={editTaxPercent}
                  onChange={(e) => setEditTaxPercent(e.target.value)}
                />
              </label>
              <label className={shared.field}>
                <span className={shared.label}>Issued Date</span>
                <input
                  type="date"
                  className={shared.input}
                  value={editIssuedAt}
                  onChange={(e) => setEditIssuedAt(e.target.value)}
                />
              </label>
              <label className={shared.field}>
                <span className={shared.label}>Due Date</span>
                <input
                  type="date"
                  className={shared.input}
                  value={editDueAt}
                  onChange={(e) => setEditDueAt(e.target.value)}
                />
              </label>
            </div>

            <div className={styles.itemsBox}>
              <div className={shared.label}>Line Items</div>
              {editItems.map((it, idx) => (
                <div key={idx} className={styles.editItemGrid}>
                  <input
                    className={shared.input}
                    placeholder="Description"
                    required
                    value={it.description}
                    onChange={(e) =>
                      setEditItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, description: e.target.value } : row,
                        ),
                      )
                    }
                  />
                  <input
                    type="number"
                    min={1}
                    className={shared.input}
                    value={it.quantity}
                    onChange={(e) =>
                      setEditItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, quantity: Number(e.target.value) || 1 } : row,
                        ),
                      )
                    }
                  />
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    className={shared.input}
                    value={it.unitDollars}
                    onChange={(e) =>
                      setEditItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, unitDollars: e.target.value } : row,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    className={shared.iconBtn}
                    disabled={editItems.length <= 1}
                    onClick={() => setEditItems((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Remove line item"
                  >
                    <Trash size={15} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className={shared.btnSecondary}
                onClick={() =>
                  setEditItems((prev) => [
                    ...prev,
                    { description: '', quantity: 1, unitDollars: '0' },
                  ])
                }
              >
                <Plus size={15} />
                <span>Add Line Item</span>
              </button>
            </div>

            <div className={shared.formGrid}>
              <label className={shared.field}>
                <span className={shared.label}>Discount ({editCurrency})</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  className={shared.input}
                  value={editDiscountDollars}
                  onChange={(e) => setEditDiscountDollars(e.target.value)}
                />
              </label>
              <label className={shared.field}>
                <span className={shared.label}>Discount Label (optional)</span>
                <input
                  className={shared.input}
                  placeholder="e.g. Loyalty Discount"
                  value={editDiscountLabel}
                  onChange={(e) => setEditDiscountLabel(e.target.value)}
                />
              </label>
            </div>

            <label className={shared.field}>
              <div className={shared.actions} style={{ justifyContent: 'space-between' }}>
                <span className={shared.label}>Complimentary / Free Services &amp; Conditions</span>
                {!editNotesMarkdown.trim() && (
                  <button
                    type="button"
                    className={shared.btnSecondary}
                    onClick={() => setEditNotesMarkdown(DEFAULT_COMPLIMENTARY_NOTES)}
                  >
                    Insert Default
                  </button>
                )}
              </div>
              <textarea
                className={shared.textarea}
                style={{ minHeight: 110 }}
                value={editNotesMarkdown}
                onChange={(e) => setEditNotesMarkdown(e.target.value)}
              />
            </label>

            <div className={styles.totalBar}>
              <div className={styles.totalRow}>
                <span>Items Total Sum</span>
                <span className="tabular-nums">{formatMoney(editSubtotalCents, editCurrency)}</span>
              </div>
              {editDiscountCents > 0 && (
                <div className={`${styles.totalRow} ${styles.totalDiscount}`}>
                  <span>
                    {editDiscountLabel.trim()
                      ? `Discount (${editDiscountLabel.trim()})`
                      : 'Discount'}
                  </span>
                  <span className="tabular-nums">
                    - {formatMoney(editDiscountCents, editCurrency)}
                  </span>
                </div>
              )}
              {editTaxBps > 0 && (
                <div className={styles.totalRow}>
                  <span>Tax ({Number(editTaxPercent || 0).toFixed(2)}%)</span>
                  <span className="tabular-nums">
                    + {formatMoney(Math.max(0, editTotalCents - editTaxableCents), editCurrency)}
                  </span>
                </div>
              )}
              <div className={`${styles.totalRow} ${styles.totalFinal}`}>
                <span>
                  {editDiscountCents > 0 ? 'Final Total (After Discount)' : 'Updated Total'}
                </span>
                <strong className="tabular-nums">
                  {formatMoney(editTotalCents, editCurrency)}
                </strong>
              </div>
            </div>

            <div className={shared.actions} style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className={shared.btnSecondary}
                onClick={() => setEditInvoice(null)}
              >
                Cancel
              </button>
              <button type="submit" className={shared.btnPrimary}>
                Save Invoice
              </button>
            </div>
          </form>

            <InvoiceLivePreview
              invoiceNumber={editInvoice.invoice_number}
              status={editStatus}
              client={clients.find((c) => c.id === editInvoice.client_id)}
              currency={editCurrency}
              issuedAt={editIssuedAt}
              dueAt={editDueAt}
              items={editItems}
              subtotalCents={editSubtotalCents}
              discountCents={editDiscountCents}
              discountLabel={editDiscountLabel}
              taxPercent={editTaxPercent}
              totalCents={editTotalCents}
              notesMarkdown={editNotesMarkdown}
            />
          </div>
        )}
      </GlassDialog>

      <GlassDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete Draft Invoice"
        subtitle={deleteTarget?.invoice_number}
      >
        <p style={{ marginBottom: '1rem', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Slide to permanently delete draft invoice {deleteTarget?.invoice_number}.
        </p>
        <SlideToDelete
          busy={deleting}
          onConfirm={async () => {
            if (!deleteTarget) return;
            setDeleting(true);
            try {
              await invoicesApi.remove(deleteTarget.id);
              setInvoices((prev) => prev.filter((i) => i.id !== deleteTarget.id));
              notify.delete('Draft invoice deleted', deleteTarget.invoice_number);
              setDeleteTarget(null);
            } catch (err) {
              setError(err instanceof ApiRequestError ? err.message : 'Delete failed.');
            } finally {
              setDeleting(false);
            }
          }}
        />
      </GlassDialog>
    </div>
  );
}
