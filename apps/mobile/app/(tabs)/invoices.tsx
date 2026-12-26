import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirmAction } from '@/components/ConfirmDialog';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowCounterClockwise,
  CreditCard,
  Eye,
  FilePdf,
  PencilSimple,
  Plus,
  Receipt,
  ShareNetwork,
  Trash,
  X,
} from 'phosphor-react-native';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { notify } from '@/components/DynamicIsland';
import { GlassCard } from '@/components/GlassCard';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StatusPill } from '@/components/StatusPill';
import {
  ApiError,
  apiFetch,
  downloadAndSharePdf,
  getCached,
  formatMoney,
  type ClientItem,
  type InvoiceItem,
  type PaymentRecord,
  type ProjectItem,
  subscribeRealtime,
} from '@/lib/api';
import { PressScale, SkeletonList } from '@/components/Skeleton';
import { CURRENCIES, DEFAULT_COMPLIMENTARY_NOTES, formatDate } from '@/lib/format';
import { colors, fonts, radii } from '@/theme/tokens';

const METHODS = ['BANK', 'CARD', 'UPI', 'PAYPAL', 'CRYPTO', 'OTHER'] as const;

interface DraftLine {
  description: string;
  quantity: string;
  unitDollars: string;
}

function InvoicePaperPreview({
  invoiceNumber,
  status,
  client,
  currency,
  issuedAt,
  dueAt,
  lines,
  subtotalCents,
  discountCents,
  discountLabel,
  taxPercent,
  totalCents,
  paidCents = 0,
  notesMarkdown,
}: {
  invoiceNumber: string;
  status: string;
  client?: ClientItem;
  currency: string;
  issuedAt?: string | null;
  dueAt?: string | null;
  lines: DraftLine[];
  subtotalCents: number;
  discountCents: number;
  discountLabel?: string | null;
  taxPercent: string;
  totalCents: number;
  paidCents?: number;
  notesMarkdown?: string | null;
}) {
  const taxable = Math.max(0, subtotalCents - discountCents);
  const taxCents = Math.max(0, totalCents - taxable);
  return (
    <View style={paperStyles.paper}>
      <View style={paperStyles.banner}>
        <View>
          <Text style={paperStyles.brand}>PERYTON</Text>
          <Text style={paperStyles.bannerSub}>FROM IDEA TO ALGORITHM</Text>
        </View>
        <View style={paperStyles.badge}>
          <Text style={paperStyles.badgeText}>{invoiceNumber}</Text>
        </View>
      </View>
      <View style={paperStyles.accent} />
      <View style={paperStyles.metaCard}>
        <View style={{ flex: 1 }}>
          <Text style={paperStyles.metaKey}>BILL TO</Text>
          <Text style={paperStyles.metaVal}>{client?.name ?? 'Client'}</Text>
          {client?.company ? <Text style={paperStyles.metaSub}>{client.company}</Text> : null}
          {client?.email ? <Text style={paperStyles.metaSub}>{client.email}</Text> : null}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={paperStyles.metaKey}>INVOICE DETAILS</Text>
          <Text style={paperStyles.metaSub}>Status: {status}</Text>
          <Text style={paperStyles.metaSub}>Issued: {issuedAt || 'Today'}</Text>
          <Text style={paperStyles.metaSub}>Due: {dueAt || '-'}</Text>
        </View>
      </View>

      <View style={paperStyles.tableHead}>
        <Text style={[paperStyles.th, { flex: 2 }]}>DESCRIPTION</Text>
        <Text style={[paperStyles.th, { width: 32, textAlign: 'right' }]}>QTY</Text>
        <Text style={[paperStyles.th, { flex: 1, textAlign: 'right' }]}>AMOUNT</Text>
      </View>
      {lines.map((it, idx) => {
        const qty = Math.max(1, Number.parseInt(it.quantity, 10) || 1);
        const unit = Math.round((Number.parseFloat(it.unitDollars) || 0) * 100);
        return (
          <View key={idx} style={paperStyles.tableRow}>
            <Text style={[paperStyles.td, { flex: 2 }]}>{it.description || 'Line item'}</Text>
            <Text style={[paperStyles.td, { width: 32, textAlign: 'right' }]}>{qty}</Text>
            <Text style={[paperStyles.td, { flex: 1, textAlign: 'right' }]}>
              {formatMoney(qty * unit, currency)}
            </Text>
          </View>
        );
      })}

      <View style={paperStyles.summaryBox}>
        <View style={paperStyles.sumRow}>
          <Text style={paperStyles.sumLabel}>Subtotal (Sum)</Text>
          <Text style={paperStyles.sumVal}>{formatMoney(subtotalCents, currency)}</Text>
        </View>
        {discountCents > 0 && (
          <View style={paperStyles.sumRow}>
            <Text style={[paperStyles.sumLabel, { color: '#047857' }]}>
              {discountLabel?.trim() ? `Discount (${discountLabel.trim()})` : 'Discount'}
            </Text>
            <Text style={[paperStyles.sumVal, { color: '#047857' }]}>
              - {formatMoney(discountCents, currency)}
            </Text>
          </View>
        )}
        <View style={paperStyles.sumRow}>
          <Text style={paperStyles.sumLabel}>Tax ({Number(taxPercent || 0).toFixed(2)}%)</Text>
          <Text style={paperStyles.sumVal}>{formatMoney(taxCents, currency)}</Text>
        </View>
        <View style={[paperStyles.sumRow, paperStyles.sumTotalRow]}>
          <Text style={paperStyles.sumTotalLabel}>Total</Text>
          <Text style={paperStyles.sumTotalVal}>{formatMoney(totalCents, currency)}</Text>
        </View>
        {paidCents > 0 && (
          <>
            <View style={paperStyles.sumRow}>
              <Text style={paperStyles.sumLabel}>Paid</Text>
              <Text style={paperStyles.sumVal}>{formatMoney(paidCents, currency)}</Text>
            </View>
            <View style={[paperStyles.sumRow, paperStyles.sumTotalRow]}>
              <Text style={paperStyles.sumTotalLabel}>Balance Due</Text>
              <Text style={paperStyles.sumTotalVal}>
                {formatMoney(Math.max(0, totalCents - paidCents), currency)}
              </Text>
            </View>
          </>
        )}
      </View>

      {notesMarkdown?.trim() ? (
        <View style={paperStyles.notesBox}>
          <Text style={paperStyles.metaKey}>COMPLIMENTARY SERVICES & CONDITIONS</Text>
          <Text style={paperStyles.notesText}>{notesMarkdown.trim()}</Text>
        </View>
      ) : null}
    </View>
  );
}

export default function InvoicesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    create?: string;
    invoice?: string;
    client?: string;
    project?: string;
  }>();
  const paymentKey = useRef('');
  const paymentPending = useRef(false);
  const [invoices, setInvoices] = useState<InvoiceItem[]>(() => getCached<InvoiceItem[]>('/api/v1/invoices') ?? []);
  const [clients, setClients] = useState<ClientItem[]>(() => getCached<ClientItem[]>('/api/v1/clients') ?? []);
  const [projects, setProjects] = useState<ProjectItem[]>(() => getCached<ProjectItem[]>('/api/v1/projects') ?? []);
  const [loading, setLoading] = useState(() => !getCached('/api/v1/invoices'));
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Invoice Detail Modal
  const [detail, setDetail] = useState<InvoiceItem | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Payment Receipt Modal (independent of detail)
  const [receiptTarget, setReceiptTarget] = useState<{
    invoice: InvoiceItem;
    payment: PaymentRecord;
  } | null>(null);

  // Payment Modal
  const [paying, setPaying] = useState<InvoiceItem | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<(typeof METHODS)[number]>('BANK');
  const [payRef, setPayRef] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reversal Modal
  const [reversing, setReversing] = useState<{
    invoice: InvoiceItem;
    payment: PaymentRecord;
  } | null>(null);
  const [revKind, setRevKind] = useState<'CORRECTION' | 'REFUND'>('CORRECTION');
  const [revReason, setRevReason] = useState('');
  const [revBusy, setRevBusy] = useState(false);

  // Create / Edit Invoice Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingInv, setEditingInv] = useState<InvoiceItem | null>(null);
  const [fClientId, setFClientId] = useState('');
  const [fProjectId, setFProjectId] = useState('');
  const [fStatus, setFStatus] = useState<'DRAFT' | 'SENT' | 'VOID'>('DRAFT');
  const [fCurrency, setFCurrency] = useState('USD');
  const [fTaxPercent, setFTaxPercent] = useState('0');
  const [fDiscountDollars, setFDiscountDollars] = useState('0');
  const [fDiscountLabel, setFDiscountLabel] = useState('');
  const [fIssuedAt, setFIssuedAt] = useState('');
  const [fDueAt, setFDueAt] = useState('');
  const [fNotes, setFNotes] = useState(DEFAULT_COMPLIMENTARY_NOTES);
  const [fLines, setFLines] = useState<DraftLine[]>([
    { description: 'Core Development', quantity: '1', unitDollars: '500.00' },
  ]);
  const [savingInv, setSavingInv] = useState(false);

  const clientById = useMemo(
    () => new Map(clients.map((c) => [c.id, c])),
    [clients]
  );

  const load = useCallback(async () => {
    try {
      const [invList, clientList, projList] = await Promise.all([
        apiFetch<InvoiceItem[]>('/api/v1/invoices'),
        apiFetch<ClientItem[]>('/api/v1/clients'),
        apiFetch<ProjectItem[]>('/api/v1/projects'),
      ]);
      setInvoices(invList);
      setClients(clientList);
      setProjects(projList);
      setOffline(false);
    } catch (err) {
      if (err instanceof ApiError && err.isOffline) setOffline(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
    return subscribeRealtime(['/invoices', '/clients', '/projects'], load);
  }, [load]);

  useEffect(() => {
    if (params.create === '1' && clients.length > 0) {
      void openInvoiceForm(undefined, params.client, params.project);
      router.setParams({ create: undefined, client: undefined, project: undefined });
    } else if (params.invoice && invoices.length > 0) {
      const target = invoices.find((i) => i.id === params.invoice);
      if (target) void openDetail(target);
      router.setParams({ invoice: undefined });
    }
  }, [params.create, params.invoice, params.client, params.project, clients.length, invoices, router]);

  const handlePdf = (path: string, filename: string) => {
    void downloadAndSharePdf(path, filename).catch((err) => {
      notify(err instanceof ApiError ? err.message : 'PDF download failed.', 'error');
    });
  };

  const openDetail = async (inv: InvoiceItem) => {
    setDetail(inv);
    setLoadingDetail(true);
    try {
      const full = await apiFetch<InvoiceItem>(`/api/v1/invoices/${inv.id}`);
      setDetail(full);
    } catch {
      notify('Unable to load invoice details.', 'error');
    } finally {
      setLoadingDetail(false);
    }
  };

  const openInvoiceForm = async (
    inv?: InvoiceItem,
    prefillClientId?: string,
    prefillProjectId?: string
  ) => {
    if (inv) {
      const full = await apiFetch<InvoiceItem>(`/api/v1/invoices/${inv.id}`).catch(() => inv);
      setEditingInv(full);
      setFClientId(full.client_id);
      setFProjectId(full.project_id ?? '');
      setFStatus(full.status === 'SENT' || full.status === 'VOID' ? full.status : 'DRAFT');
      setFCurrency(full.currency);
      setFTaxPercent(((full.tax_bps ?? 0) / 100).toFixed(2));
      setFDiscountDollars(((full.discount_cents ?? 0) / 100).toFixed(2));
      setFDiscountLabel(full.discount_label ?? '');
      setFIssuedAt(full.issued_at?.slice(0, 10) ?? '');
      setFDueAt(full.due_at?.slice(0, 10) ?? '');
      setFNotes(full.notes_markdown ?? DEFAULT_COMPLIMENTARY_NOTES);
      setFLines(
        (full.items ?? []).length > 0
          ? (full.items ?? []).map((it) => ({
              description: it.description,
              quantity: String(it.quantity),
              unitDollars: (it.unit_price_cents / 100).toFixed(2),
            }))
          : [{ description: '', quantity: '1', unitDollars: '0.00' }]
      );
    } else {
      const firstClient =
        (prefillClientId ? clients.find((c) => c.id === prefillClientId) : undefined) ?? clients[0];
      setEditingInv(null);
      setFClientId(firstClient?.id ?? '');
      setFProjectId(prefillProjectId ?? '');
      setFStatus('DRAFT');
      setFCurrency(firstClient?.currency ?? 'USD');
      setFTaxPercent('0');
      setFDiscountDollars('0');
      setFDiscountLabel('');
      setFIssuedAt(new Date().toISOString().slice(0, 10));
      setFDueAt('');
      setFNotes(DEFAULT_COMPLIMENTARY_NOTES);
      setFLines([{ description: 'Architecture & Implementation', quantity: '1', unitDollars: '500.00' }]);
    }
    setFormOpen(true);
  };

  const subtotalCents = fLines.reduce((sum, l) => {
    const qty = Math.max(1, Number.parseInt(l.quantity, 10) || 1);
    const unit = Math.round((Number.parseFloat(l.unitDollars) || 0) * 100);
    return sum + qty * unit;
  }, 0);
  const discountCents = Math.min(
    subtotalCents,
    Math.max(0, Math.round((Number.parseFloat(fDiscountDollars) || 0) * 100))
  );
  const taxableCents = Math.max(0, subtotalCents - discountCents);
  const taxBps = Math.max(0, Math.round((Number.parseFloat(fTaxPercent) || 0) * 100));
  const totalCents = taxableCents + Math.round((taxableCents * taxBps) / 10000);

  const saveInvoice = async () => {
    if (!fClientId) {
      notify('Select a client first.', 'error');
      return;
    }
    const items = fLines
      .filter((l) => l.description.trim())
      .map((l) => ({
        description: l.description.trim(),
        quantity: Math.max(1, Number.parseInt(l.quantity, 10) || 1),
        unit_price_cents: Math.max(0, Math.round((Number.parseFloat(l.unitDollars) || 0) * 100)),
      }));
    if (items.length === 0) {
      notify('Add at least one line item.', 'error');
      return;
    }
    setSavingInv(true);
    try {
      const base = {
        currency: fCurrency,
        tax_bps: taxBps,
        discount_cents: discountCents,
        discount_label: fDiscountLabel.trim() || null,
        notes_markdown: fNotes.trim() || null,
        issued_at: fIssuedAt.trim() || null,
        due_at: fDueAt.trim() || null,
        items,
      };
      if (editingInv) {
        const updated = await apiFetch<InvoiceItem>(`/api/v1/invoices/${editingInv.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ ...base, status: fStatus }),
        });
        if (detail?.id === updated.id) setDetail(updated);
        notify(`Invoice ${updated.invoice_number} updated.`, 'success');
      } else {
        const created = await apiFetch<InvoiceItem>('/api/v1/invoices', {
          method: 'POST',
          body: JSON.stringify({
            ...base,
            client_id: fClientId,
            project_id: fProjectId || null,
          }),
        });
        notify(`Invoice ${created.invoice_number} created.`, 'success');
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save invoice.', 'error');
    } finally {
      setSavingInv(false);
    }
  };

  const deleteInvoice = (inv: InvoiceItem) => {
    confirmAction({
      title: 'Delete Invoice',
      message: `Slide to permanently delete ${inv.invoice_number}.`,
      confirmLabel: 'Slide to Delete',
      kind: 'delete',
      onConfirm: async () => {
        const snapshot = invoices;
        setInvoices((prev) => prev.filter((i) => i.id !== inv.id));
        setDetail(null);
        try {
          await apiFetch(`/api/v1/invoices/${inv.id}`, { method: 'DELETE' });
          notify(`Deleted ${inv.invoice_number}.`, 'delete');
          void load();
        } catch (err) {
          setInvoices(snapshot);
          notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
        }
      },
    });
  };

  const openPaymentModal = (inv: InvoiceItem) => {
    const remainingCents = Math.max(0, inv.total_cents - inv.paid_cents);
    paymentKey.current = `${inv.id}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
    setPaying(inv);
    setAmountInput((remainingCents / 100).toFixed(2));
    setMethod('BANK');
    setPayRef('');
  };

  const submitPayment = async () => {
    if (!paying || paymentPending.current) return;
    const parsed = Number.parseFloat(amountInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      notify('Enter a valid positive payment amount.', 'error');
      return;
    }

    paymentPending.current = true;
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/invoices/${paying.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount_cents: Math.round(parsed * 100),
          method,
          reference: payRef.trim() || null,
          idempotency_key: paymentKey.current,
        }),
      });
      const targetId = paying.id;
      setPaying(null);
      notify('Payment recorded.', 'success');
      await load();
      if (detail?.id === targetId) {
        const refreshed = await apiFetch<InvoiceItem>(`/api/v1/invoices/${targetId}`);
        setDetail(refreshed);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Payment failed.', 'error');
    } finally {
      paymentPending.current = false;
      setSubmitting(false);
    }
  };

  const submitReversal = async () => {
    if (!reversing || !revReason.trim()) {
      notify('Provide a reversal reason.', 'error');
      return;
    }
    setRevBusy(true);
    try {
      await apiFetch(
        `/api/v1/invoices/${reversing.invoice.id}/payments/${reversing.payment.id}/reverse`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: revReason.trim(), kind: revKind }),
        }
      );
      const invId = reversing.invoice.id;
      setReversing(null);
      setRevReason('');
      notify('Payment reversal recorded.', 'delete');
      await load();
      if (detail?.id === invId) {
        setDetail(await apiFetch<InvoiceItem>(`/api/v1/invoices/${invId}`));
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reversal failed.', 'error');
    } finally {
      setRevBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <FlatList
          data={loading && invoices.length === 0 ? [] : invoices}
          keyExtractor={(inv) => inv.id}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          initialNumToRender={10}
          windowSize={5}
          maxToRenderPerBatch={8}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
              tintColor={colors.blueAqua}
            />
          }
          ListHeaderComponent={
            <ScreenHeader
              title="INVOICES"
              subtitle="Billing, Discounts & Receipts"
              offline={offline}
              right={
                <Pressable onPress={() => openInvoiceForm()} style={styles.addBtn}>
                  <Plus size={15} color={colors.textPrimary} weight="bold" />
                  <Text style={styles.addBtnText}>New</Text>
                </Pressable>
              }
            />
          }
          ListEmptyComponent={
            loading && invoices.length === 0 ? (
              <SkeletonList count={4} />
            ) : (
              <GlassCard>
                <Text style={styles.emptyText}>No invoices found.</Text>
              </GlassCard>
            )
          }
          renderItem={({ item: inv }) => {
            const remaining = Math.max(0, inv.total_cents - inv.paid_cents);
            const tone =
              inv.status === 'PAID'
                ? 'healthy'
                : inv.status === 'OVERDUE'
                  ? 'alert'
                  : 'active';
            return (
              <PressScale onPress={() => openDetail(inv)}>
                <GlassCard>
                  <View style={styles.cardTop}>
                    <Text style={styles.invNum}>{inv.invoice_number}</Text>
                    <StatusPill label={inv.status} tone={tone} />
                  </View>

                  <Text style={styles.amount}>
                    {formatMoney(inv.total_cents, inv.currency)}
                  </Text>

                  <Text style={styles.subText}>
                    {inv.client_name ? `${inv.client_name} · ` : ''}
                    {inv.due_at ? `Due ${formatDate(inv.due_at)}` : 'Due on receipt'}
                  </Text>

                  {inv.paid_cents > 0 && remaining > 0 ? (
                    <Text style={styles.partialText}>
                      Paid {formatMoney(inv.paid_cents, inv.currency)} · Balance{' '}
                      {formatMoney(remaining, inv.currency)}
                    </Text>
                  ) : null}

                  <View style={styles.cardActions}>
                    <Pressable onPress={() => openDetail(inv)} style={styles.smallBtn}>
                      <Eye size={14} color={colors.blueAqua} />
                      <Text style={styles.smallBtnText}>Preview & Receipts</Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        handlePdf(`/api/v1/invoices/${inv.id}/pdf`, `${inv.invoice_number}.pdf`)
                      }
                      style={styles.smallBtn}
                    >
                      <FilePdf size={14} color={colors.blueAqua} />
                      <Text style={styles.smallBtnText}>PDF</Text>
                    </Pressable>
                    {inv.status !== 'PAID' && inv.status !== 'VOID' && remaining > 0 && (
                      <Pressable
                        onPress={() => openPaymentModal(inv)}
                        style={styles.payBtn}
                      >
                        <CreditCard size={14} color={colors.blueAqua} weight="bold" />
                        <Text style={styles.payBtnText}>Pay</Text>
                      </Pressable>
                    )}
                  </View>
                </GlassCard>
              </PressScale>
            );
          }}
        />

        {/* Invoice Detail + 1:1 Paper Preview + Payment Receipts */}
        <Modal
          visible={Boolean(detail)}
          transparent
          animationType="slide"
          onRequestClose={() => setDetail(null)}
        >
          <View style={styles.modalBackdrop}>
            <GlassCard variant="frosted" style={styles.modalCard}>
              <View style={styles.modalHead}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>{detail?.invoice_number}</Text>
                  <Text style={styles.modalSub}>1:1 Invoice Preview & Payment Ledger</Text>
                </View>
                <View style={styles.headActions}>
                  {detail && (
                    <>
                      <Pressable
                        onPress={() =>
                          handlePdf(`/api/v1/invoices/${detail.id}/pdf`, `${detail.invoice_number}.pdf`)
                        }
                        style={styles.iconBtn}
                      >
                        <FilePdf size={15} color={colors.blueAqua} />
                      </Pressable>
                      <Pressable
                        onPress={() => openInvoiceForm(detail)}
                        style={styles.iconBtn}
                      >
                        <PencilSimple size={15} color={colors.blueSky} />
                      </Pressable>
                      {detail.status === 'DRAFT' && (
                        <Pressable
                          onPress={() => deleteInvoice(detail)}
                          style={styles.iconBtn}
                        >
                          <Trash size={15} color={colors.alertText} />
                        </Pressable>
                      )}
                    </>
                  )}
                  <Pressable onPress={() => setDetail(null)} style={styles.iconBtn}>
                    <X size={18} color={colors.textPrimary} />
                  </Pressable>
                </View>
              </View>

              {loadingDetail ? (
                <ActivityIndicator color={colors.blueAqua} style={{ marginVertical: 20 }} />
              ) : detail ? (
                <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
                  <View style={[styles.rowBetween, { marginBottom: 10, gap: 8 }]}>
                    <Pressable
                      onPress={() => {
                        const cid = detail.client_id;
                        setDetail(null);
                        router.push({ pathname: '/clients/[id]', params: { id: cid } } as never);
                      }}
                      style={[styles.smallBtn, { flex: 1, justifyContent: 'center' }]}
                    >
                      <Text style={styles.smallBtnText}>Customer Workspace</Text>
                    </Pressable>
                    {detail.project_id && (
                      <Pressable
                        onPress={() => {
                          const pid = detail.project_id!;
                          setDetail(null);
                          router.push({ pathname: '/projects/[id]', params: { id: pid } } as never);
                        }}
                        style={[styles.smallBtn, { flex: 1, justifyContent: 'center' }]}
                      >
                        <Text style={styles.smallBtnText}>Project Workspace</Text>
                      </Pressable>
                    )}
                  </View>
                  <InvoicePaperPreview
                    invoiceNumber={detail.invoice_number}
                    status={detail.status}
                    client={clientById.get(detail.client_id)}
                    currency={detail.currency}
                    issuedAt={detail.issued_at ? formatDate(detail.issued_at) : undefined}
                    dueAt={detail.due_at ? formatDate(detail.due_at) : undefined}
                    lines={(detail.items ?? []).map((it) => ({
                      description: it.description,
                      quantity: String(it.quantity),
                      unitDollars: (it.unit_price_cents / 100).toFixed(2),
                    }))}
                    subtotalCents={detail.subtotal_cents}
                    discountCents={detail.discount_cents ?? 0}
                    discountLabel={detail.discount_label}
                    taxPercent={((detail.tax_bps ?? 0) / 100).toFixed(2)}
                    totalCents={detail.total_cents}
                    paidCents={detail.paid_cents ?? 0}
                    notesMarkdown={detail.notes_markdown}
                  />

                  <View style={styles.sectionBox}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.sectionTitle}>Payment Receiving Bills / Receipts</Text>
                      {detail.status !== 'PAID' &&
                        detail.status !== 'VOID' &&
                        detail.total_cents - detail.paid_cents > 0 && (
                          <Pressable
                            onPress={() => openPaymentModal(detail)}
                            style={styles.smallBtn}
                          >
                            <CreditCard size={13} color={colors.blueAqua} />
                            <Text style={styles.smallBtnText}>Log Payment</Text>
                          </Pressable>
                        )}
                    </View>
                    {(detail.payments ?? []).length === 0 ? (
                      <Text style={styles.emptyText}>No payments recorded yet.</Text>
                    ) : (
                      (detail.payments ?? []).map((p) => (
                        <View key={p.id} style={styles.payRowCard}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.payRowTitle}>
                              {formatMoney(p.amount_cents, detail.currency)} · {p.method}
                            </Text>
                            <Text style={styles.payRowMeta}>
                              {formatDate(p.paid_at)}
                              {p.reference ? ` · ${p.reference}` : ''}
                            </Text>
                            {p.reversed_at ? (
                              <Text style={styles.revNote}>
                                {p.reversal_kind}: {p.reversal_reason}
                              </Text>
                            ) : null}
                          </View>
                          <View style={styles.credActions}>
                            <Pressable
                              onPress={() =>
                                setReceiptTarget({ invoice: detail, payment: p })
                              }
                              style={styles.smallBtn}
                            >
                              <Receipt size={13} color={colors.blueAqua} />
                              <Text style={styles.smallBtnText}>Receipt</Text>
                            </Pressable>
                            {!p.reversed_at && (
                              <Pressable
                                onPress={() => {
                                  setReversing({ invoice: detail, payment: p });
                                  setRevKind('CORRECTION');
                                  setRevReason('');
                                }}
                                style={styles.iconBtn}
                              >
                                <ArrowCounterClockwise size={14} color={colors.alertText} />
                              </Pressable>
                            )}
                          </View>
                        </View>
                      ))
                    )}
                  </View>
                </ScrollView>
              ) : null}
            </GlassCard>
          </View>
        </Modal>

        {/* Official Payment Receipt 1:1 Modal */}
        <Modal
          visible={Boolean(receiptTarget)}
          transparent
          animationType="slide"
          onRequestClose={() => setReceiptTarget(null)}
        >
          <View style={styles.modalBackdrop}>
            <GlassCard variant="frosted" style={styles.modalCard}>
              <View style={styles.modalHead}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>
                    Receipt · {receiptTarget?.invoice.invoice_number}
                  </Text>
                  <Text style={styles.modalSub}>Official payment receiving bill linked to invoice</Text>
                </View>
                <View style={styles.headActions}>
                  {receiptTarget && (
                    <>
                      <Pressable
                        onPress={() =>
                          handlePdf(
                            `/api/v1/payments/${receiptTarget.payment.id}/receipt/pdf`,
                            `RCPT-${receiptTarget.payment.id.slice(0, 8).toUpperCase()}.pdf`
                          )
                        }
                        style={styles.iconBtn}
                      >
                        <FilePdf size={15} color={colors.blueAqua} />
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          Share.share({
                            message: `PERYTON PAYMENT RECEIPT\nReceipt: RCPT-${receiptTarget.payment.id.slice(0, 8).toUpperCase()}\nInvoice: ${receiptTarget.invoice.invoice_number}\nAmount: ${formatMoney(receiptTarget.payment.amount_cents, receiptTarget.invoice.currency)}\nMethod: ${receiptTarget.payment.method}\nDate: ${formatDate(receiptTarget.payment.paid_at)}`,
                          })
                        }
                        style={styles.iconBtn}
                      >
                        <ShareNetwork size={15} color={colors.blueAqua} />
                      </Pressable>
                    </>
                  )}
                  <Pressable onPress={() => setReceiptTarget(null)} style={styles.iconBtn}>
                    <X size={18} color={colors.textPrimary} />
                  </Pressable>
                </View>
              </View>

              {receiptTarget && (() => {
                const { invoice: inv, payment } = receiptTarget;
                const client = clientById.get(inv.client_id);
                const balanceDue = Math.max(0, inv.total_cents - (inv.paid_cents ?? 0));
                return (
                  <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
                    <View style={paperStyles.paper}>
                      <View style={paperStyles.banner}>
                        <View>
                          <Text style={paperStyles.brand}>PERYTON</Text>
                          <Text style={paperStyles.bannerSub}>OFFICIAL PAYMENT RECEIPT</Text>
                        </View>
                        <View style={paperStyles.badge}>
                          <Text style={paperStyles.badgeText}>
                            RCPT-{payment.id.slice(0, 8).toUpperCase()}
                          </Text>
                        </View>
                      </View>
                      <View style={paperStyles.accent} />
                      <View style={paperStyles.metaCard}>
                        <View style={{ flex: 1 }}>
                          <Text style={paperStyles.metaKey}>RECEIVED FROM</Text>
                          <Text style={paperStyles.metaVal}>{client?.name ?? 'Client'}</Text>
                          {client?.company ? (
                            <Text style={paperStyles.metaSub}>{client.company}</Text>
                          ) : null}
                          {client?.email ? (
                            <Text style={paperStyles.metaSub}>{client.email}</Text>
                          ) : null}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={paperStyles.metaKey}>PAYMENT & LINKED INVOICE</Text>
                          <Text style={paperStyles.metaSub}>
                            Invoice: {inv.invoice_number} ({inv.status})
                          </Text>
                          <Text style={paperStyles.metaSub}>
                            Paid: {formatDate(payment.paid_at)}
                          </Text>
                          <Text style={paperStyles.metaSub}>
                            Method: {payment.method}
                            {payment.reference ? ` · ${payment.reference}` : ''}
                          </Text>
                        </View>
                      </View>
                      <View style={paperStyles.summaryBox}>
                        <View style={paperStyles.sumRow}>
                          <Text style={paperStyles.sumLabel}>Invoice Total</Text>
                          <Text style={paperStyles.sumVal}>
                            {formatMoney(inv.total_cents, inv.currency)}
                          </Text>
                        </View>
                        <View style={paperStyles.sumRow}>
                          <Text style={paperStyles.sumLabel}>Amount Received (This Receipt)</Text>
                          <Text style={paperStyles.sumVal}>
                            {formatMoney(payment.amount_cents, inv.currency)}
                          </Text>
                        </View>
                        <View style={paperStyles.sumRow}>
                          <Text style={paperStyles.sumLabel}>Total Paid to Date</Text>
                          <Text style={paperStyles.sumVal}>
                            {formatMoney(inv.paid_cents ?? 0, inv.currency)}
                          </Text>
                        </View>
                        <View style={[paperStyles.sumRow, paperStyles.sumTotalRow]}>
                          <Text style={paperStyles.sumTotalLabel}>Balance Due</Text>
                          <Text style={paperStyles.sumTotalVal}>
                            {formatMoney(balanceDue, inv.currency)}
                          </Text>
                        </View>
                      </View>
                    </View>
                    <Pressable
                      onPress={() => {
                        const target = receiptTarget.invoice;
                        setReceiptTarget(null);
                        openDetail(target);
                      }}
                      style={[styles.primaryBtn, { marginTop: 12 }]}
                    >
                      <Text style={styles.primaryBtnText}>
                        View Linked Invoice ({inv.invoice_number})
                      </Text>
                    </Pressable>
                  </ScrollView>
                );
              })()}
            </GlassCard>
          </View>
        </Modal>

        {/* Create / Edit Invoice Modal */}
        <Modal
          visible={formOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setFormOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <GlassCard variant="frosted" style={styles.modalCard}>
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>
                  {editingInv ? `Edit ${editingInv.invoice_number}` : 'New Invoice'}
                </Text>
                <Pressable onPress={() => setFormOpen(false)} style={styles.iconBtn}>
                  <X size={18} color={colors.textPrimary} />
                </Pressable>
              </View>
              <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
                {!editingInv && (
                  <>
                    <Text style={styles.fieldLabel}>Client *</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <View style={styles.chipRow}>
                        {clients.map((c) => (
                          <Pressable
                            key={c.id}
                            onPress={() => {
                              setFClientId(c.id);
                              if (c.currency) setFCurrency(c.currency);
                            }}
                            style={[styles.chip, fClientId === c.id && styles.chipActive]}
                          >
                            <Text
                              style={[
                                styles.chipText,
                                fClientId === c.id && styles.chipTextActive,
                              ]}
                            >
                              {c.name}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </ScrollView>
                    {projects.some((p) => p.client_id === fClientId) && (
                      <>
                        <Text style={styles.fieldLabel}>Project (optional)</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                          <View style={styles.chipRow}>
                            <Pressable
                              onPress={() => setFProjectId('')}
                              style={[styles.chip, !fProjectId && styles.chipActive]}
                            >
                              <Text style={[styles.chipText, !fProjectId && styles.chipTextActive]}>
                                None
                              </Text>
                            </Pressable>
                            {projects
                              .filter((p) => p.client_id === fClientId)
                              .map((p) => (
                                <Pressable
                                  key={p.id}
                                  onPress={() => setFProjectId(p.id)}
                                  style={[styles.chip, fProjectId === p.id && styles.chipActive]}
                                >
                                  <Text
                                    style={[
                                      styles.chipText,
                                      fProjectId === p.id && styles.chipTextActive,
                                    ]}
                                  >
                                    {p.title}
                                  </Text>
                                </Pressable>
                              ))}
                          </View>
                        </ScrollView>
                      </>
                    )}
                  </>
                )}

                {editingInv && (
                  <>
                    <Text style={styles.fieldLabel}>Status</Text>
                    <View style={styles.chipRow}>
                      {(['DRAFT', 'SENT', 'VOID'] as const).map((st) => (
                        <Pressable
                          key={st}
                          onPress={() => setFStatus(st)}
                          style={[styles.chip, fStatus === st && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, fStatus === st && styles.chipTextActive]}>
                            {st}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                )}

                <Text style={styles.fieldLabel}>Currency</Text>
                <View style={styles.chipRow}>
                  {CURRENCIES.map((cur) => (
                    <Pressable
                      key={cur}
                      onPress={() => setFCurrency(cur)}
                      style={[styles.chip, fCurrency === cur && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, fCurrency === cur && styles.chipTextActive]}>
                        {cur}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Tax (%)</Text>
                    <TextInput
                      value={fTaxPercent}
                      onChangeText={setFTaxPercent}
                      keyboardType="decimal-pad"
                      style={styles.input}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Discount ({fCurrency})</Text>
                    <TextInput
                      value={fDiscountDollars}
                      onChangeText={setFDiscountDollars}
                      keyboardType="decimal-pad"
                      style={styles.input}
                    />
                  </View>
                </View>
                <Text style={styles.fieldLabel}>Discount Label (optional)</Text>
                <TextInput
                  value={fDiscountLabel}
                  onChangeText={setFDiscountLabel}
                  placeholder="e.g. Loyalty Discount"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />

                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Issued (YYYY-MM-DD)</Text>
                    <TextInput value={fIssuedAt} onChangeText={setFIssuedAt} style={styles.input} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Due (YYYY-MM-DD)</Text>
                    <TextInput
                      value={fDueAt}
                      onChangeText={setFDueAt}
                      placeholder="2026-12-31"
                      placeholderTextColor={colors.textMuted}
                      style={styles.input}
                    />
                  </View>
                </View>

                <View style={[styles.rowBetween, { marginTop: 10 }]}>
                  <Text style={styles.sectionTitle}>Line Items</Text>
                  <Pressable
                    onPress={() =>
                      setFLines((prev) => [
                        ...prev,
                        { description: '', quantity: '1', unitDollars: '0.00' },
                      ])
                    }
                    style={styles.smallBtn}
                  >
                    <Plus size={13} color={colors.blueAqua} />
                    <Text style={styles.smallBtnText}>Add Line</Text>
                  </Pressable>
                </View>

                {fLines.map((line, idx) => (
                  <View key={idx} style={styles.lineCard}>
                    <TextInput
                      value={line.description}
                      onChangeText={(v) =>
                        setFLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, description: v } : x))
                        )
                      }
                      placeholder="Description"
                      placeholderTextColor={colors.textMuted}
                      style={styles.input}
                    />
                    <View style={styles.twoCol}>
                      <TextInput
                        value={line.quantity}
                        onChangeText={(v) =>
                          setFLines((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, quantity: v } : x))
                          )
                        }
                        placeholder="Qty"
                        keyboardType="number-pad"
                        style={[styles.input, { flex: 1 }]}
                      />
                      <TextInput
                        value={line.unitDollars}
                        onChangeText={(v) =>
                          setFLines((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, unitDollars: v } : x))
                          )
                        }
                        placeholder="Unit Price"
                        keyboardType="decimal-pad"
                        style={[styles.input, { flex: 2 }]}
                      />
                      {fLines.length > 1 && (
                        <Pressable
                          onPress={() =>
                            setFLines((prev) => prev.filter((_, i) => i !== idx))
                          }
                          style={styles.iconBtn}
                        >
                          <Trash size={14} color={colors.alertText} />
                        </Pressable>
                      )}
                    </View>
                  </View>
                ))}

                <Text style={styles.fieldLabel}>Complimentary Services & Conditions</Text>
                <TextInput
                  value={fNotes}
                  onChangeText={setFNotes}
                  multiline
                  style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]}
                />

                <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Live 1:1 Paper Preview</Text>
                <InvoicePaperPreview
                  invoiceNumber={editingInv?.invoice_number ?? 'DRAFT-PREVIEW'}
                  status={fStatus}
                  client={clientById.get(fClientId)}
                  currency={fCurrency}
                  issuedAt={fIssuedAt}
                  dueAt={fDueAt}
                  lines={fLines}
                  subtotalCents={subtotalCents}
                  discountCents={discountCents}
                  discountLabel={fDiscountLabel}
                  taxPercent={fTaxPercent}
                  totalCents={totalCents}
                  notesMarkdown={fNotes}
                />

                <Pressable
                  onPress={saveInvoice}
                  disabled={savingInv}
                  style={[styles.primaryBtn, { marginTop: 14 }]}
                >
                  <Text style={styles.primaryBtnText}>
                    {savingInv ? 'Saving...' : editingInv ? 'Save Invoice' : 'Create Invoice'}
                  </Text>
                </Pressable>
              </ScrollView>
            </GlassCard>
          </View>
        </Modal>

        {/* Record Payment Modal */}
        <Modal
          visible={Boolean(paying)}
          transparent
          animationType="fade"
          onRequestClose={() => setPaying(null)}
        >
          <View style={styles.modalBackdrop}>
            <GlassCard variant="frosted" style={styles.modalCard}>
              <View style={styles.modalHead}>
                <View>
                  <Text style={styles.modalTitle}>Record Payment</Text>
                  <Text style={styles.modalSub}>{paying?.invoice_number}</Text>
                </View>
                <Pressable onPress={() => setPaying(null)} style={styles.iconBtn}>
                  <X size={18} color={colors.textPrimary} />
                </Pressable>
              </View>

              <Text style={styles.fieldLabel}>Amount ({paying?.currency ?? 'USD'})</Text>
              <TextInput
                value={amountInput}
                onChangeText={setAmountInput}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Payment Method</Text>
              <View style={styles.chipRow}>
                {METHODS.map((m) => {
                  const active = method === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => setMethod(m)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{m}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>Reference (optional)</Text>
              <TextInput
                value={payRef}
                onChangeText={setPayRef}
                placeholder="UTR / Txn ID / Note"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Pressable
                onPress={submitPayment}
                disabled={submitting}
                style={[styles.primaryBtn, { marginTop: 16 }]}
              >
                {submitting ? (
                  <ActivityIndicator color={colors.textPrimary} />
                ) : (
                  <Text style={styles.primaryBtnText}>Confirm Payment</Text>
                )}
              </Pressable>
            </GlassCard>
          </View>
        </Modal>

        {/* Reverse / Refund Payment Modal */}
        <Modal
          visible={Boolean(reversing)}
          transparent
          animationType="fade"
          onRequestClose={() => setReversing(null)}
        >
          <View style={styles.modalBackdrop}>
            <GlassCard variant="frosted" style={styles.modalCard}>
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>Reverse Payment</Text>
                <Pressable onPress={() => setReversing(null)} style={styles.iconBtn}>
                  <X size={18} color={colors.textPrimary} />
                </Pressable>
              </View>
              <Text style={styles.fieldLabel}>Reversal Type</Text>
              <View style={styles.chipRow}>
                {(['CORRECTION', 'REFUND'] as const).map((k) => (
                  <Pressable
                    key={k}
                    onPress={() => setRevKind(k)}
                    style={[styles.chip, revKind === k && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, revKind === k && styles.chipTextActive]}>
                      {k}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Reason *</Text>
              <TextInput
                value={revReason}
                onChangeText={setRevReason}
                placeholder="Reason for correction or refund"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <Pressable
                onPress={submitReversal}
                disabled={revBusy}
                style={[styles.primaryBtn, { marginTop: 14, backgroundColor: '#B91C1C' }]}
              >
                <Text style={styles.primaryBtnText}>
                  {revBusy ? 'Recording...' : 'Confirm Reversal'}
                </Text>
              </Pressable>
            </GlassCard>
          </View>
        </Modal>
      </SafeAreaView>
    </View>
  );
}

const paperStyles = StyleSheet.create({
  paper: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(112, 184, 255, 0.35)',
  },
  banner: {
    backgroundColor: '#060E24',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: { fontFamily: fonts.display, fontSize: 15, letterSpacing: 2, color: '#FFFFFF' },
  bannerSub: { fontFamily: fonts.tech, fontSize: 9, color: '#99CCFF', marginTop: 2 },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(0,127,255,0.25)',
    borderWidth: 1,
    borderColor: 'rgba(112,184,255,0.45)',
  },
  badgeText: { fontFamily: fonts.tech, fontSize: 10, color: '#CFE8FF' },
  accent: { height: 4, backgroundColor: '#007FFF' },
  metaCard: {
    margin: 12,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#F4F7FC',
    borderWidth: 1,
    borderColor: '#D9E4F5',
    flexDirection: 'row',
    gap: 10,
  },
  metaKey: { fontFamily: fonts.sansSemiBold, fontSize: 9, color: '#0F52BA' },
  metaVal: { fontFamily: fonts.sansBold, fontSize: 12, color: '#060E24', marginTop: 2 },
  metaSub: { fontFamily: fonts.sans, fontSize: 10, color: '#334155', marginTop: 1 },
  tableHead: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#EEF4FF',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#D9E4F5',
  },
  th: { fontFamily: fonts.sansBold, fontSize: 9, color: '#0F52BA' },
  tableRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
  },
  td: { fontFamily: fonts.sans, fontSize: 11, color: '#0F172A' },
  summaryBox: { padding: 12, gap: 4 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  sumLabel: { fontFamily: fonts.sansMedium, fontSize: 11, color: '#475569' },
  sumVal: { fontFamily: fonts.tech, fontSize: 11, color: '#0F172A' },
  sumTotalRow: {
    paddingTop: 5,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#CBD5E1',
  },
  sumTotalLabel: { fontFamily: fonts.sansBold, fontSize: 12, color: '#060E24' },
  sumTotalVal: { fontFamily: fonts.tech, fontSize: 12, color: '#007FFF' },
  notesBox: {
    margin: 12,
    marginTop: 0,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  notesText: { fontFamily: fonts.sans, fontSize: 10, color: '#334155', marginTop: 4, lineHeight: 15 },
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgCanvas },
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingBottom: 120, gap: 12 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: colors.blueAzure,
  },
  addBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textPrimary },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  invNum: { fontFamily: fonts.tech, fontSize: 12, color: colors.blueElectric },
  amount: { fontFamily: fonts.sansBold, fontSize: 22, color: colors.textPrimary, marginTop: 6 },
  subText: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSecondary, marginTop: 3 },
  partialText: { fontFamily: fonts.tech, fontSize: 11, color: colors.blueAqua, marginTop: 4 },
  cardActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0, 127, 255, 0.16)',
  },
  smallBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 11, color: colors.blueAqua },
  payBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0, 127, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(82, 232, 255, 0.35)',
  },
  payBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.blueAqua },
  emptyText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: 10 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(4,6,13,0.78)', justifyContent: 'center', padding: 16 },
  modalCard: { width: '100%', maxHeight: '90%' },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: { fontFamily: fonts.sansSemiBold, fontSize: 17, color: colors.textPrimary },
  modalSub: { fontFamily: fonts.tech, fontSize: 10, color: colors.blueElectric, marginTop: 2 },
  modalBody: { maxHeight: 540 },
  sectionBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: radii.frosted,
    backgroundColor: 'rgba(4,6,13,0.48)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    gap: 8,
  },
  sectionTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textPrimary },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  payRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.glassBorder,
  },
  payRowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textPrimary },
  payRowMeta: { fontFamily: fonts.tech, fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  revNote: { fontFamily: fonts.sansMedium, fontSize: 11, color: colors.alertText, marginTop: 2 },
  fieldLabel: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSecondary, marginTop: 8, marginBottom: 4 },
  input: {
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(4,6,13,0.55)',
    color: colors.textPrimary,
    fontFamily: fonts.sans,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  twoCol: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  lineCard: {
    padding: 8,
    borderRadius: radii.input,
    backgroundColor: 'rgba(4,6,13,0.42)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    gap: 6,
    marginTop: 6,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  chipActive: { backgroundColor: colors.blueAzure, borderColor: colors.blueElectric },
  chipText: { fontFamily: fonts.tech, fontSize: 11, color: colors.textSecondary },
  chipTextActive: { color: colors.textPrimary },
  credActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  primaryBtn: {
    paddingVertical: 12,
    borderRadius: radii.pill,
    backgroundColor: colors.blueAzure,
    alignItems: 'center',
  },
  primaryBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.textPrimary },
});
