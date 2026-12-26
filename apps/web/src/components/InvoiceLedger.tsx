import { useState } from 'react';
import { FilePdf } from '@phosphor-icons/react';
import { invoicesApi } from '../lib/api';
import type { Invoice, Payment } from '../lib/types';
import { formatDate, formatMoney } from '../lib/format';
import { Field, SelectField } from './ProjectControls';
import styles from './Workspace.module.scss';
import shared from '../styles/_shared.module.scss';

export function InvoiceLedger({ invoice, onUpdated, onPreviewReceipt }: { invoice: Invoice; onUpdated: () => Promise<void>; onPreviewReceipt?: (paymentId: string) => void }) {
  const [reversing, setReversing] = useState<Payment | null>(null);
  const [, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <section className={styles.stack}>
    <details open className={styles.detailsCard}>
      <summary className={styles.detailsSummary}>
        <span>Line items</span>
        <span className="tech-id">{invoice.items?.length ?? 0}</span>
      </summary>
      <div className={styles.lineItems}>
        {invoice.items?.map(item => (
          <div key={item.id} className={styles.lineRow}>
            <span>{item.description} · {item.quantity} × {formatMoney(item.unit_price_cents, invoice.currency)}</span>
            <strong className="tabular-nums">{formatMoney(item.quantity * item.unit_price_cents, invoice.currency)}</strong>
          </div>
        ))}
        <div className={styles.totalStrip}>
          <span>Total</span>
          <strong className="tabular-nums">{formatMoney(invoice.total_cents, invoice.currency)}</strong>
        </div>
      </div>
    </details>
    <h3 className={styles.sectionHeading}>Payment history</h3>
    {invoice.payments?.map(payment => <article className={styles.panel} key={payment.id} aria-label={`Payment ${payment.amount_cents}`}>
      <strong>{formatMoney(payment.amount_cents, invoice.currency)} · {payment.method}</strong><p>{formatDate(payment.paid_at)}{payment.reference ? ` · ${payment.reference}` : ''}</p>
      <div className={styles.actions}>
        {onPreviewReceipt && (
          <button type="button" className={shared.btnSecondary} onClick={() => onPreviewReceipt(payment.id)}>
            <FilePdf size={14} /><span>Receipt ({invoice.invoice_number})</span>
          </button>
        )}
        {payment.reversed_at ? <p>{payment.reversal_kind}: {payment.reversal_reason} · {formatDate(payment.reversed_at)}</p> : <button className={shared.btnSecondary} disabled={busy} onClick={() => setReversing(payment)}>Correct or refund payment</button>}
      </div>
    </article>)}{!invoice.payments?.length && <p className={styles.emptyNote}>No payments recorded.</p>}
    {reversing && <form className={styles.panel} onSubmit={async e => {
      e.preventDefault(); if (busy) return;
      const f = new FormData(e.currentTarget); setBusy(true); setError('');
      try { await invoicesApi.reversePayment(invoice.id, reversing.id, String(f.get('reason')).trim(), String(f.get('kind')) as 'CORRECTION' | 'REFUND'); await onUpdated(); setReversing(null); }
      catch (err) { setError(err instanceof Error ? err.message : 'Unable to reverse payment'); }
      finally { setBusy(false); }
    }}><h3>Reverse {formatMoney(reversing.amount_cents, invoice.currency)}</h3><p>This preserves the original payment and records a full reversal. It reopens the invoice balance. A refund records money you have already returned; it does not send money.</p>
      <SelectField label="Reversal type" name="kind" value="CORRECTION"><option value="CORRECTION">Correction — entry was wrong</option><option value="REFUND">Refund — money was returned</option></SelectField>
      <Field label="Reversal reason" name="reason" required /><div className={styles.actions}><button className={shared.btnPrimary} disabled={busy}>Confirm Reversal</button><button className={shared.btnSecondary} type="button" disabled={busy} onClick={() => setReversing(null)}>Cancel</button></div>
    </form>}
  </section>;
}
