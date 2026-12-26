const fs = require('node:fs');
const path='apps/web/src/pages/InvoicesPage.tsx';
let s=fs.readFileSync(path,'utf8').replaceAll('\r\n','\n');
s=s.replace("useEffect, useState, type FormEvent", "useEffect, useRef, useState, type FormEvent");
s="import { Link, useSearchParams } from 'react-router-dom';\nimport { InvoiceLedger } from '../components/InvoiceLedger';\n"+s;
s=s.replace("  { value: 'PAID', label: 'Paid' },\n",'').replace("  { value: 'OVERDUE', label: 'Overdue' },\n",'');
s=s.replace('export function InvoicesPage() {',`export function InvoicesPage() {
  const [search] = useSearchParams();
  const paymentKey = useRef('');
  const paymentPending = useRef(false);
  const [payBusy, setPayBusy] = useState(false);`);
s=s.replace(`        if (cList.length > 0) {
          setClientId(cList[0].id);
          if (cList[0].currency) setCurrency(cList[0].currency);
        }`, `        const customer = cList.find(c => c.id === search.get('client')) ?? cList[0];
        if (customer) { setClientId(customer.id); setCurrency(customer.currency ?? 'USD'); }
        const project = pList.find(p => p.id === search.get('project') && p.client_id === customer?.id);
        if (project) setProjectId(project.id);
        if (search.get('create') === '1') setShowCreate(true);
        const target = invList.find(i => i.id === search.get('invoice'));
        if (target) void openPreview(target);`);
s=s.replace('status: editStatus,', 'status: editStatus === editInvoice.status ? undefined : editStatus,');
s=s.replace('issued_at: editIssuedAt || undefined','issued_at: editIssuedAt || null').replace('due_at: editDueAt || undefined','due_at: editDueAt || null');
s=s.replace('    if (!payInvoice) return;\n    try {','    if (!payInvoice || paymentPending.current) return;\n    paymentPending.current = true; setPayBusy(true); setError(\'\');\n    try {');
s=s.replace('idempotency_key: crypto.randomUUID(),','idempotency_key: paymentKey.current,');
if (!s.includes('idempotency_key: paymentKey.current,')) s=s.replace('reference: payRef || undefined,','reference: payRef || undefined,\n        idempotency_key: paymentKey.current,');
s=s.replace("      setError(err instanceof ApiRequestError ? err.message : 'Failed to log payment.');\n    }", "      setError(err instanceof ApiRequestError ? err.message : 'Failed to log payment.');\n    } finally { paymentPending.current = false; setPayBusy(false); }");
s=s.replaceAll('setPayInvoice(inv);', 'paymentKey.current = crypto.randomUUID(); setPayInvoice(inv);');
s=s.replaceAll('setPayInvoice(target);', 'paymentKey.current = crypto.randomUUID(); setPayInvoice(target);');
s=s.replace("hidden: inv.status === 'PAID' || inv.status === 'VOID',", "hidden: !['SENT', 'OVERDUE'].includes(inv.status),");
s=s.replace("label: 'Edit',\n", "label: 'Edit',\n                          hidden: inv.status !== 'DRAFT',\n");
s=s.replace("{previewInvoice.status !== 'PAID' && previewInvoice.status !== 'VOID' && (", "{['SENT', 'OVERDUE'].includes(previewInvoice.status) && (");
const footer=s.indexOf('        footer={',s.indexOf('<GlassDrawer'));
const editButton=s.indexOf('              <button',footer);
const editEnd=s.indexOf('              </button>',editButton)+'              </button>'.length;
s=s.slice(0,editButton)+"              {previewInvoice.status === 'DRAFT' && (\n"+s.slice(editButton,editEnd)+"\n              )}"+s.slice(editEnd);
const pos=s.indexOf('            <>',footer)+'            <>'.length;
s=s.slice(0,pos)+`
              {previewInvoice.status === 'DRAFT' && <button className={shared.btnPrimary} onClick={async () => { try {
                await invoicesApi.updateStatus(previewInvoice.id, 'SENT'); setPreviewInvoice(await invoicesApi.get(previewInvoice.id)); setInvoices(await invoicesApi.list());
              } catch (err) { setError(err instanceof Error ? err.message : 'Unable to issue invoice'); } }}>Issue Invoice</button>}
              {['SENT', 'OVERDUE'].includes(previewInvoice.status) && previewInvoice.paid_cents === 0 && <button className={shared.btnSecondary} onClick={async () => {
                if (!window.confirm('Void this unpaid invoice?')) return;
                try { await invoicesApi.updateStatus(previewInvoice.id, 'VOID'); setPreviewInvoice(await invoicesApi.get(previewInvoice.id)); setInvoices(await invoicesApi.list()); }
                catch (err) { setError(err instanceof Error ? err.message : 'Unable to void invoice'); }
              }}>Void Invoice</button>}
`+s.slice(pos);
s=s.replace('<div className={styles.previewSheet}>',`<div className={styles.previewSheet}>
            {error && <p role="alert" className={shared.errorBanner}>{error}</p>}
            <Link to={\x60/customers/\x24{previewInvoice.client_id}\x60}>Customer workspace</Link>
            <InvoiceLedger invoice={previewInvoice} onUpdated={async () => { setPreviewInvoice(await invoicesApi.get(previewInvoice.id)); setInvoices(await invoicesApi.list()); }} />`);
s=s.replace('<form onSubmit={handleRecordPayment} className={styles.stack}>','<form onSubmit={handleRecordPayment} className={styles.stack}>\n              {error && <p role="alert" className={shared.errorBanner}>{error}</p>}');
s=s.replace('<button type="submit" className={shared.btnPrimary}>\n                Record Payment', '<button type="submit" disabled={payBusy} className={shared.btnPrimary}>\n                Record Payment');
s=s.replace('setClientId(value);','setClientId(value); setProjectId(\'\');');
fs.writeFileSync(path,s);
const mobile='apps/mobile/app/(tabs)/invoices.tsx';
let m=fs.readFileSync(mobile,'utf8').replaceAll('\r\n','\n');
m=m.replace('useEffect, useState','useEffect, useRef, useState');
m=m.replace('export default function InvoicesScreen() {',"export default function InvoicesScreen() {\n  const paymentKey = useRef('');\n  const paymentPending = useRef(false);");
m=m.replace('    setPaying(inv);', "    paymentKey.current = `${inv.id}:${Date.now()}:${Math.random().toString(36).slice(2)}`;\n    setPaying(inv);");
m=m.replace('    if (!paying) return;', '    if (!paying || paymentPending.current) return;');
m=m.replace('    setSubmitting(true);','    paymentPending.current = true;\n    setSubmitting(true);');
m=m.replace('          method,', '          method,\n          idempotency_key: paymentKey.current,');
m=m.replace('      setSubmitting(false);','      paymentPending.current = false;\n      setSubmitting(false);');
// Only issued invoices can receive payments.
m=m.replace("inv.status !== 'PAID' && inv.status !== 'VOID'", "['SENT', 'OVERDUE'].includes(inv.status)");
fs.writeFileSync(mobile,m);
