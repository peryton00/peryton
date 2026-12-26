const fs = require('node:fs');
const path = 'apps/api/src/routes/invoices.rs';
let s = fs.readFileSync(path,'utf8');
s = s.replace('calculate_invoice_totals, invoice_status_after_payment, validate_invoice_status_transition,','calculate_invoice_totals, validate_invoice_status_transition,');
s = s.replace('pub struct RecordPaymentRequest {','pub struct RecordPaymentRequest {\n    pub idempotency_key: String,');
s = s.replace('pub struct Payment {','pub struct Payment {\n    pub reversed_at: Option<DateTime<Utc>>,\n    pub reversal_reason: Option<String>,\n    pub reversal_kind: Option<String>,');
s = s.replaceAll('WHERE invoice_id = invoices.id)', 'WHERE invoice_id = invoices.id AND reversed_at IS NULL)');
s = s.replace('SELECT id, invoice_id, amount_cents, method, reference, paid_at, notes','SELECT id, invoice_id, amount_cents, method, reference, paid_at, notes, reversed_at, reversal_reason, reversal_kind');
s = s.replace('SELECT COUNT(*)::BIGINT + 1 FROM invoices', "SELECT nextval('invoice_number_seq')");
// Prevent custom identifiers from racing generated sequence identifiers.
s = s.replace('let mut tx = state.db.begin().await?;\n\n    let invoice_number', `let mut tx = state.db.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(884210)").execute(&mut *tx).await?;
    if let Some(project_id) = payload.project_id {
        let valid: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM projects WHERE id = $1 AND client_id = $2)")
            .bind(project_id).bind(payload.client_id).fetch_one(&mut *tx).await?;
        if !valid { return Err(AppError::BadRequest("project must belong to the invoice customer".into())); }
    }
    if currency.len() != 3 || !currency.bytes().all(|b| b.is_ascii_alphabetic()) {
        return Err(AppError::BadRequest("currency must contain three letters".into()));
    }

    let invoice_number`);
const numStart=s.indexOf('            let (count,): (i64,)');
const numEnd=s.indexOf('\n        }',numStart);
s=s.slice(0,numStart)+`            loop {
                let count: i64 = sqlx::query_scalar("SELECT nextval('invoice_number_seq')").fetch_one(&mut *tx).await?;
                let candidate = format!("{}-{}-{:03}", defaults.2.trim(), Utc::now().format("%Y"), count);
                let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM invoices WHERE invoice_number = $1)")
                    .bind(&candidate).fetch_one(&mut *tx).await?;
                if !exists { break candidate; }
            }`+s.slice(numEnd);
const ustart=s.indexOf('pub async fn update_invoice('), uend=s.indexOf('\npub async fn record_payment',ustart);
let u=s.slice(ustart,uend);
u=u.replace('    let existing: (String, i32, String) =','    let mut tx = state.db.begin().await?;\n    let existing: (String, i32, String) =');
u=u.replace('FROM invoices WHERE id = $1")','FROM invoices WHERE id = $1 FOR UPDATE")').replace('.fetch_optional(&state.db)','.fetch_optional(&mut *tx)');
u=u.replace('    if let Some(next_status) = payload.status {',`    if existing.0 != "DRAFT" && (payload.items.is_some() || payload.currency.is_some() || payload.tax_bps.is_some() || payload.issued_at.is_some() || payload.due_at.is_some()) {
        return Err(AppError::Conflict("Issued invoice terms are locked. Void an unpaid invoice and create a replacement.".into()));
    }
    if matches!(payload.status, Some(InvoiceStatus::Paid | InvoiceStatus::Overdue | InvoiceStatus::Draft)) {
        return Err(AppError::BadRequest("Paid and overdue statuses are calculated automatically".into()));
    }
    if payload.status == Some(InvoiceStatus::Void) {
        let paid: i64 = sqlx::query_scalar("SELECT COALESCE(SUM(amount_cents),0)::bigint FROM payments WHERE invoice_id = $1 AND reversed_at IS NULL")
            .bind(id).fetch_one(&mut *tx).await?;
        if paid > 0 { return Err(AppError::Conflict("Refund or correct payments before voiding this invoice".into())); }
    }
    if let Some(next_status) = payload.status {`);
u=u.replace('    let mut tx = state.db.begin().await?;\n\n    let totals', '    let totals');
// Auto-fill issue date when sending, while supporting explicit clears on drafts.
u=u.replace('issued_at = CASE WHEN $9 THEN $7 ELSE issued_at END', "issued_at = CASE WHEN $2 = 'SENT' THEN COALESCE($7, issued_at, current_date) WHEN $9 THEN $7 ELSE issued_at END");
s=s.slice(0,ustart)+u+s.slice(uend);
const pstart=s.indexOf('pub async fn record_payment('),pend=s.indexOf('\npub async fn build_invoice_pdf_bytes',pstart);
s=s.slice(0,pstart)+String.raw`
pub async fn record_payment(
    State(state): State<AppState>, admin: AdminUser, Path(id): Path<Uuid>,
    Json(payload): Json<RecordPaymentRequest>,
) -> Result<(StatusCode, Json<Invoice>), AppError> {
    if payload.amount_cents <= 0 || !(8..=128).contains(&payload.idempotency_key.len()) {
        return Err(AppError::BadRequest("Positive amount and an 8–128 character idempotency key are required".into()));
    }
    let mut tx = state.db.begin().await?;
    let inv: (Uuid, String, i64) = sqlx::query_as("SELECT client_id, status, total_cents FROM invoices WHERE id = $1 FOR UPDATE")
        .bind(id).fetch_optional(&mut *tx).await?.ok_or(AppError::NotFound)?;
    let prior: Option<(i64, String, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT amount_cents, method, reference, notes FROM payments WHERE invoice_id = $1 AND idempotency_key = $2")
        .bind(id).bind(&payload.idempotency_key).fetch_optional(&mut *tx).await?;
    let replay = prior.is_some();
    if let Some(prior) = prior {
        if prior != (payload.amount_cents, payload.method.as_str().to_owned(), payload.reference.clone(), payload.notes.clone()) {
            return Err(AppError::Conflict("Payment key was already used with different details".into()));
        }
    } else {
        if inv.1 != "SENT" && inv.1 != "OVERDUE" {
            return Err(AppError::Conflict("Payments require an issued invoice with an outstanding balance".into()));
        }
        let paid: i64 = sqlx::query_scalar("SELECT COALESCE(SUM(amount_cents),0)::bigint FROM payments WHERE invoice_id = $1 AND reversed_at IS NULL")
            .bind(id).fetch_one(&mut *tx).await?;
        if payload.amount_cents > inv.2 - paid {
            return Err(AppError::BadRequest("Payment exceeds the outstanding balance".into()));
        }
        sqlx::query("INSERT INTO payments(invoice_id,amount_cents,method,reference,notes,idempotency_key) VALUES($1,$2,$3,$4,$5,$6)")
            .bind(id).bind(payload.amount_cents).bind(payload.method.as_str()).bind(&payload.reference).bind(&payload.notes).bind(&payload.idempotency_key)
            .execute(&mut *tx).await?;
        sqlx::query("INSERT INTO activity_logs(actor_user_id,client_id,entity_type,entity_id,action,metadata_json) VALUES($1,$2,'INVOICE',$3,'INVOICE_PAYMENT_RECORDED',$4)")
            .bind(admin.user_id).bind(inv.0).bind(id).bind(json!({"amount_cents":payload.amount_cents})).execute(&mut *tx).await?;
    }
    let invoice = reconcile_invoice(&mut tx, id).await?;
    tx.commit().await?;
    Ok((if replay { StatusCode::OK } else { StatusCode::CREATED }, Json(invoice)))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReversePaymentRequest { pub reason: String, pub kind: String }

pub async fn reverse_payment(
    State(state): State<AppState>, admin: AdminUser, Path((invoice_id, payment_id)): Path<(Uuid, Uuid)>,
    Json(payload): Json<ReversePaymentRequest>,
) -> Result<Json<Invoice>, AppError> {
    if payload.reason.trim().is_empty() || !["CORRECTION", "REFUND"].contains(&payload.kind.as_str()) {
        return Err(AppError::BadRequest("A reason and CORRECTION or REFUND kind are required".into()));
    }
    let mut tx = state.db.begin().await?;
    let client_id: Uuid = sqlx::query_scalar("SELECT client_id FROM invoices WHERE id = $1 FOR UPDATE")
        .bind(invoice_id).fetch_optional(&mut *tx).await?.ok_or(AppError::NotFound)?;
    let prior: (Option<DateTime<Utc>>, Option<String>, Option<String>) = sqlx::query_as(
        "SELECT reversed_at, reversal_reason, reversal_kind FROM payments WHERE id = $1 AND invoice_id = $2")
        .bind(payment_id).bind(invoice_id).fetch_optional(&mut *tx).await?.ok_or(AppError::NotFound)?;
    if prior.0.is_some() {
        if prior.1.as_deref() != Some(payload.reason.trim()) || prior.2.as_deref() != Some(payload.kind.as_str()) {
            return Err(AppError::Conflict("This payment was already reversed with different details".into()));
        }
    } else {
        sqlx::query("UPDATE payments SET reversed_at = now(), reversal_reason = $2, reversal_kind = $3 WHERE id = $1")
            .bind(payment_id).bind(payload.reason.trim()).bind(&payload.kind).execute(&mut *tx).await?;
        sqlx::query("INSERT INTO activity_logs(actor_user_id,client_id,entity_type,entity_id,action,metadata_json) VALUES($1,$2,'INVOICE',$3,'PAYMENT_REVERSED',$4)")
            .bind(admin.user_id).bind(client_id).bind(invoice_id)
            .bind(json!({"payment_id":payment_id,"reason":payload.reason.trim(),"kind":payload.kind})).execute(&mut *tx).await?;
    }
    let invoice = reconcile_invoice(&mut tx, invoice_id).await?;
    tx.commit().await?;
    Ok(Json(invoice))
}

async fn reconcile_invoice(tx: &mut sqlx::Transaction<'_, sqlx::Postgres>, id: Uuid) -> Result<Invoice, AppError> {
    Ok(sqlx::query_as(
        "UPDATE invoices SET
            status = CASE WHEN status = 'VOID' THEN 'VOID'
                WHEN (SELECT COALESCE(SUM(amount_cents),0) FROM payments WHERE invoice_id = $1 AND reversed_at IS NULL) >= total_cents THEN 'PAID'
                WHEN due_at < current_date THEN 'OVERDUE' ELSE 'SENT' END,
            paid_at = CASE WHEN (SELECT COALESCE(SUM(amount_cents),0) FROM payments WHERE invoice_id = $1 AND reversed_at IS NULL) >= total_cents
                THEN COALESCE(paid_at, now()) ELSE NULL END
         WHERE id = $1
         RETURNING id, client_id, project_id, invoice_number, status, trim(currency) AS currency,
            subtotal_cents, tax_bps, total_cents, r2_pdf_key, issued_at, due_at, paid_at, created_at,
            (SELECT COALESCE(SUM(amount_cents),0)::bigint FROM payments WHERE invoice_id = invoices.id AND reversed_at IS NULL) AS paid_cents")
        .bind(id).fetch_one(&mut **tx).await?)
}
`+s.slice(pend);
s=s.replace("WHERE stage IN ('LEAD', 'PROPOSAL', 'ACTIVE', 'REVIEW')","WHERE stage IN ('ACTIVE', 'REVIEW')");
s=s.replace('FROM payments GROUP BY invoice_id', `FROM (
                SELECT invoice_id, amount_cents, paid_at FROM payments WHERE reversal_kind IS DISTINCT FROM 'CORRECTION'
                UNION ALL
                SELECT invoice_id, -amount_cents, reversed_at AS paid_at FROM payments WHERE reversal_kind = 'REFUND'
             ) ledger GROUP BY invoice_id`);
fs.writeFileSync(path,s);
