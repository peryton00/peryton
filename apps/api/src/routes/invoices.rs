use crate::{
    audit::log_activity,
    auth::AdminUser,
    error::AppError,
    pdf::{
        generate_invoice_pdf, generate_payment_receipt_pdf, InvoicePdfData, InvoicePdfItem,
        PaymentReceiptPdfData,
    },
    state::AppState,
};
use axum::{
    extract::{Path, State},
    http::{header, StatusCode},
    response::IntoResponse,
    Json,
};
use chrono::{DateTime, NaiveDate, Utc};
use peryton_core::{
    calculate_invoice_totals_with_discount, validate_invoice_status_transition, InvoiceStatus,
    LineItemInput, PaymentMethod,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use std::str::FromStr;
use uuid::Uuid;

#[derive(Serialize, FromRow)]
pub struct Invoice {
    pub id: Uuid,
    pub client_id: Uuid,
    pub project_id: Option<Uuid>,
    pub invoice_number: String,
    pub status: String,
    pub currency: String,
    pub subtotal_cents: i64,
    pub discount_cents: i64,
    pub discount_label: Option<String>,
    pub tax_bps: i32,
    pub total_cents: i64,
    pub paid_cents: i64,
    pub notes_markdown: Option<String>,
    pub r2_pdf_key: Option<String>,
    pub issued_at: Option<NaiveDate>,
    pub due_at: Option<NaiveDate>,
    pub paid_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize, FromRow)]
pub struct InvoiceItem {
    pub id: Uuid,
    pub invoice_id: Uuid,
    pub description: String,
    pub quantity: i32,
    pub unit_price_cents: i64,
}

#[derive(Serialize, FromRow)]
pub struct Payment {
    pub reversed_at: Option<DateTime<Utc>>,
    pub reversal_reason: Option<String>,
    pub reversal_kind: Option<String>,
    pub id: Uuid,
    pub invoice_id: Uuid,
    pub amount_cents: i64,
    pub method: String,
    pub reference: Option<String>,
    pub paid_at: DateTime<Utc>,
    pub notes: Option<String>,
}

#[derive(Serialize)]
pub struct InvoiceDetail {
    #[serde(flatten)]
    pub invoice: Invoice,
    pub items: Vec<InvoiceItem>,
    pub payments: Vec<Payment>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateInvoiceItemRequest {
    pub description: String,
    pub quantity: i32,
    pub unit_price_cents: i64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateInvoiceRequest {
    pub client_id: Uuid,
    pub project_id: Option<Uuid>,
    pub invoice_number: Option<String>,
    pub currency: Option<String>,
    pub discount_cents: Option<i64>,
    pub discount_label: Option<String>,
    pub tax_bps: Option<i32>,
    pub issued_at: Option<NaiveDate>,
    pub due_at: Option<NaiveDate>,
    pub notes_markdown: Option<String>,
    pub items: Vec<CreateInvoiceItemRequest>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UpdateInvoiceRequest {
    pub status: Option<InvoiceStatus>,
    pub currency: Option<String>,
    pub discount_cents: Option<i64>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub discount_label: Option<Option<String>>,
    pub tax_bps: Option<i32>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub issued_at: Option<Option<NaiveDate>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub due_at: Option<Option<NaiveDate>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub notes_markdown: Option<Option<String>>,
    pub items: Option<Vec<CreateInvoiceItemRequest>>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RecordPaymentRequest {
    pub idempotency_key: String,
    pub amount_cents: i64,
    pub method: PaymentMethod,
    pub reference: Option<String>,
    pub notes: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct CurrencyRevenue {
    pub currency: String,
    pub paid_cents: i64,
    pub pending_cents: i64,
    pub monthly_cents: i64,
    pub ytd_cents: i64,
}

#[derive(Serialize, FromRow, Clone)]
pub struct CategoryCount {
    pub category: String,
    pub count: i64,
}

#[derive(Serialize)]
pub struct DashboardSummary {
    pub revenue_by_currency: Vec<CurrencyRevenue>,
    pub active_builds_by_category: Vec<CategoryCount>,
    pub category_breakdown: Vec<CategoryCount>,
    pub pending_invoices_count: i64,
    pub overdue_invoices_count: i64,
    pub overdue_invoices: i64,
    pub active_projects: i64,
    pub active_projects_count: i64,
    pub upcoming_deadlines: Vec<crate::routes::projects::Project>,
    pub upcoming_milestones: Vec<crate::routes::projects::Milestone>,
    pub default_currency: String,
    pub monthly_revenue_cents: i64,
    pub ytd_revenue_cents: i64,
}

// ponytail: unpaginated list (ceiling ~1k rows); add ?cursor=&limit= when agency scale grows.
pub async fn list_invoices(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Result<Json<Vec<Invoice>>, AppError> {
    refresh_overdue(&state.db).await?;
    let rows: Vec<Invoice> = sqlx::query_as(
        "SELECT i.id, i.client_id, i.project_id, i.invoice_number, i.status, trim(i.currency) AS currency,
                i.subtotal_cents, i.discount_cents, i.discount_label, i.tax_bps, i.total_cents, i.notes_markdown,
                i.r2_pdf_key, i.issued_at, i.due_at, i.paid_at, i.created_at,
                COALESCE(p.paid_cents, 0)::BIGINT AS paid_cents
         FROM invoices i
         LEFT JOIN (
             SELECT invoice_id, SUM(amount_cents)::BIGINT AS paid_cents
             FROM payments
             WHERE reversed_at IS NULL
             GROUP BY invoice_id
         ) p ON p.invoice_id = i.id
         ORDER BY i.created_at DESC",
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(rows))
}

pub async fn create_invoice(
    State(state): State<AppState>,
    admin: AdminUser,
    Json(payload): Json<CreateInvoiceRequest>,
) -> Result<(StatusCode, Json<InvoiceDetail>), AppError> {
    if payload.items.is_empty() {
        return Err(AppError::BadRequest(
            "invoice must contain at least one item".into(),
        ));
    }

    let defaults: (String, i32, String) = sqlx::query_as(
        "SELECT COALESCE(trim(c.currency), trim(ws.default_currency)), ws.default_tax_bps, ws.invoice_prefix
         FROM clients c, workspace_settings ws
         WHERE c.id = $1 AND ws.id = 1",
    )
    .bind(payload.client_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::BadRequest("client not found".into()))?;

    let currency = payload
        .currency
        .map(|c| c.trim().to_uppercase())
        .unwrap_or(defaults.0);
    let discount_cents = payload.discount_cents.unwrap_or(0);
    let tax_bps = payload.tax_bps.unwrap_or(defaults.1);

    let item_inputs: Vec<LineItemInput> = payload
        .items
        .iter()
        .map(|i| LineItemInput {
            quantity: i.quantity,
            unit_price_cents: i.unit_price_cents,
        })
        .collect();
    let totals = calculate_invoice_totals_with_discount(&item_inputs, discount_cents, tax_bps)?;

    let mut tx = state.db.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(884210)").execute(&mut *tx).await?;
    if let Some(project_id) = payload.project_id {
        let valid: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM projects WHERE id = $1 AND client_id = $2)")
            .bind(project_id).bind(payload.client_id).fetch_one(&mut *tx).await?;
        if !valid { return Err(AppError::BadRequest("project must belong to the invoice customer".into())); }
    }
    if currency.len() != 3 || !currency.bytes().all(|b| b.is_ascii_alphabetic()) {
        return Err(AppError::BadRequest("currency must contain three letters".into()));
    }

    let invoice_number = match payload.invoice_number.as_deref().map(str::trim) {
        Some(num) if !num.is_empty() => num.to_string(),
        _ => {
            loop {
                let count: i64 = sqlx::query_scalar("SELECT nextval('invoice_number_seq')").fetch_one(&mut *tx).await?;
                let candidate = format!("{}-{}-{:03}", defaults.2.trim(), Utc::now().format("%Y"), count);
                let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM invoices WHERE invoice_number = $1)")
                    .bind(&candidate).fetch_one(&mut *tx).await?;
                if !exists { break candidate; }
            }
        }
    };

    let invoice: Invoice = sqlx::query_as(
        "INSERT INTO invoices (client_id, project_id, invoice_number, status, currency, subtotal_cents, discount_cents, discount_label, tax_bps, total_cents, notes_markdown, issued_at, due_at)
         VALUES ($1, $2, $3, 'DRAFT', $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING id, client_id, project_id, invoice_number, status, trim(currency) AS currency,
                   subtotal_cents, discount_cents, discount_label, tax_bps, total_cents, notes_markdown,
                   r2_pdf_key, issued_at, due_at, paid_at, created_at,
                   (SELECT COALESCE(SUM(amount_cents), 0)::BIGINT FROM payments WHERE invoice_id = invoices.id AND reversed_at IS NULL) AS paid_cents",
    )
    .bind(payload.client_id)
    .bind(payload.project_id)
    .bind(&invoice_number)
    .bind(&currency)
    .bind(totals.subtotal_cents)
    .bind(discount_cents)
    .bind(payload.discount_label.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(tax_bps)
    .bind(totals.total_cents)
    .bind(payload.notes_markdown.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(payload.issued_at)
    .bind(payload.due_at)
    .fetch_one(&mut *tx)
    .await?;

    let mut items = Vec::with_capacity(payload.items.len());
    for item in payload.items {
        let inserted: InvoiceItem = sqlx::query_as(
            "INSERT INTO invoice_items (invoice_id, description, quantity, unit_price_cents)
             VALUES ($1, $2, $3, $4)
             RETURNING id, invoice_id, description, quantity, unit_price_cents",
        )
        .bind(invoice.id)
        .bind(item.description)
        .bind(item.quantity)
        .bind(item.unit_price_cents)
        .fetch_one(&mut *tx)
        .await?;
        items.push(inserted);
    }

    tx.commit().await?;

    log_activity(
        &state.db,
        Some(admin.user_id),
        Some(invoice.client_id),
        "INVOICE",
        Some(invoice.id),
        "INVOICE_CREATED",
        json!({ "invoice_number": invoice.invoice_number, "total_cents": invoice.total_cents }),
    )
    .await;

    Ok((
        StatusCode::CREATED,
        Json(InvoiceDetail {
            invoice,
            items,
            payments: Vec::new(),
        }),
    ))
}

pub async fn get_invoice(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
) -> Result<Json<InvoiceDetail>, AppError> {
    let invoice: Invoice = sqlx::query_as(
        "SELECT id, client_id, project_id, invoice_number, status, trim(currency) AS currency,
                subtotal_cents, discount_cents, discount_label, tax_bps, total_cents, notes_markdown,
                r2_pdf_key, issued_at, due_at, paid_at, created_at,
                   (SELECT COALESCE(SUM(amount_cents), 0)::BIGINT FROM payments WHERE invoice_id = invoices.id AND reversed_at IS NULL) AS paid_cents
         FROM invoices WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;

    let items: Vec<InvoiceItem> = sqlx::query_as(
        "SELECT id, invoice_id, description, quantity, unit_price_cents
         FROM invoice_items WHERE invoice_id = $1",
    )
    .bind(id)
    .fetch_all(&state.db)
    .await?;

    let payments: Vec<Payment> = sqlx::query_as(
        "SELECT id, invoice_id, amount_cents, method, reference, paid_at, notes, reversed_at, reversal_reason, reversal_kind
         FROM payments WHERE invoice_id = $1 ORDER BY paid_at DESC",
    )
    .bind(id)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(InvoiceDetail {
        invoice,
        items,
        payments,
    }))
}

pub async fn update_invoice(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateInvoiceRequest>,
) -> Result<Json<Invoice>, AppError> {
    let mut tx = state.db.begin().await?;
    let existing: (String, i32, String, i64) = sqlx::query_as(
        "SELECT status, tax_bps, trim(currency), discount_cents FROM invoices WHERE id = $1 FOR UPDATE",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(AppError::NotFound)?;

    if existing.0 != "DRAFT"
        && (payload.items.is_some()
            || payload.currency.is_some()
            || payload.tax_bps.is_some()
            || payload.discount_cents.is_some()
            || payload.discount_label.is_some()
            || payload.notes_markdown.is_some()
            || payload.issued_at.is_some()
            || payload.due_at.is_some())
    {
        return Err(AppError::Conflict(
            "Issued invoice terms are locked. Void an unpaid invoice and create a replacement.".into(),
        ));
    }
    if matches!(payload.status, Some(InvoiceStatus::Paid | InvoiceStatus::Overdue | InvoiceStatus::Draft)) {
        return Err(AppError::BadRequest("Paid and overdue statuses are calculated automatically".into()));
    }
    if payload.status == Some(InvoiceStatus::Void) {
        let paid: i64 = sqlx::query_scalar("SELECT COALESCE(SUM(amount_cents),0)::bigint FROM payments WHERE invoice_id = $1 AND reversed_at IS NULL")
            .bind(id).fetch_one(&mut *tx).await?;
        if paid > 0 { return Err(AppError::Conflict("Refund or correct payments before voiding this invoice".into())); }
    }
    if let Some(next_status) = payload.status {
        let current = InvoiceStatus::from_str(&existing.0)?;
        validate_invoice_status_transition(current, next_status)?;
    }

    let currency = match payload.currency {
        Some(ref c) => {
            let trimmed = c.trim().to_uppercase();
            if trimmed.len() != 3 {
                return Err(AppError::BadRequest(
                    "currency must be a 3-letter ISO-4217 code".into(),
                ));
            }
            trimmed
        }
        None => existing.2,
    };
    let tax_bps = payload.tax_bps.unwrap_or(existing.1);
    let discount_cents = payload.discount_cents.unwrap_or(existing.3);

    let totals = if let Some(ref items) = payload.items {
        if items.is_empty() {
            return Err(AppError::BadRequest(
                "invoice must contain at least one item".into(),
            ));
        }
        let inputs: Vec<LineItemInput> = items
            .iter()
            .map(|i| LineItemInput {
                quantity: i.quantity,
                unit_price_cents: i.unit_price_cents,
            })
            .collect();
        let computed = calculate_invoice_totals_with_discount(&inputs, discount_cents, tax_bps)?;

        sqlx::query("DELETE FROM invoice_items WHERE invoice_id = $1")
            .bind(id)
            .execute(&mut *tx)
            .await?;

        for item in items {
            sqlx::query(
                "INSERT INTO invoice_items (invoice_id, description, quantity, unit_price_cents)
                 VALUES ($1, $2, $3, $4)",
            )
            .bind(id)
            .bind(&item.description)
            .bind(item.quantity)
            .bind(item.unit_price_cents)
            .execute(&mut *tx)
            .await?;
        }
        Some(computed)
    } else if payload.tax_bps.is_some() || payload.discount_cents.is_some() {
        let current_items: Vec<(i32, i64)> = sqlx::query_as(
            "SELECT quantity, unit_price_cents FROM invoice_items WHERE invoice_id = $1",
        )
        .bind(id)
        .fetch_all(&mut *tx)
        .await?;
        let inputs: Vec<LineItemInput> = current_items
            .into_iter()
            .map(|(quantity, unit_price_cents)| LineItemInput {
                quantity,
                unit_price_cents,
            })
            .collect();
        Some(calculate_invoice_totals_with_discount(
            &inputs,
            discount_cents,
            tax_bps,
        )?)
    } else {
        None
    };

    let invoice: Invoice = sqlx::query_as(
        "UPDATE invoices
         SET status = COALESCE($2, status),
             currency = $3,
             discount_cents = $4,
             discount_label = CASE WHEN $11 THEN $12 ELSE discount_label END,
             tax_bps = $5,
             subtotal_cents = COALESCE($6, subtotal_cents),
             total_cents = COALESCE($7, total_cents),
             notes_markdown = CASE WHEN $13 THEN $14 ELSE notes_markdown END,
             issued_at = CASE WHEN $2 = 'SENT' THEN COALESCE($8, issued_at, current_date) WHEN $10 THEN $8 ELSE issued_at END,
             due_at = CASE WHEN $10 THEN $9 ELSE due_at END
         WHERE id = $1
         RETURNING id, client_id, project_id, invoice_number, status, trim(currency) AS currency,
                   subtotal_cents, discount_cents, discount_label, tax_bps, total_cents, notes_markdown,
                   r2_pdf_key, issued_at, due_at, paid_at, created_at,
                   (SELECT COALESCE(SUM(amount_cents), 0)::BIGINT FROM payments WHERE invoice_id = invoices.id AND reversed_at IS NULL) AS paid_cents",
    )
    .bind(id)
    .bind(payload.status.map(|s| s.as_str()))
    .bind(&currency)
    .bind(discount_cents)
    .bind(tax_bps)
    .bind(totals.as_ref().map(|t| t.subtotal_cents))
    .bind(totals.as_ref().map(|t| t.total_cents))
    .bind(payload.issued_at.clone().flatten())
    .bind(payload.due_at.clone().flatten())
    .bind(payload.issued_at.is_some() || payload.due_at.is_some())
    .bind(payload.discount_label.is_some())
    .bind(payload.discount_label.flatten())
    .bind(payload.notes_markdown.is_some())
    .bind(payload.notes_markdown.flatten())
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(Json(invoice))
}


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
            subtotal_cents, discount_cents, discount_label, tax_bps, total_cents, notes_markdown,
            r2_pdf_key, issued_at, due_at, paid_at, created_at,
            (SELECT COALESCE(SUM(amount_cents),0)::bigint FROM payments WHERE invoice_id = invoices.id AND reversed_at IS NULL) AS paid_cents")
        .bind(id).fetch_one(&mut **tx).await?)
}

pub async fn build_invoice_pdf_bytes(
    db: &sqlx::PgPool,
    invoice_id: Uuid,
) -> Result<Vec<u8>, AppError> {
    #[derive(FromRow)]
    struct Row {
        invoice_number: String,
        status: String,
        currency: String,
        subtotal_cents: i64,
        discount_cents: i64,
        discount_label: Option<String>,
        tax_bps: i32,
        total_cents: i64,
        paid_cents: i64,
        notes_markdown: Option<String>,
        issued_at: Option<NaiveDate>,
        due_at: Option<NaiveDate>,
        client_name: String,
        client_company: Option<String>,
        client_email: String,
        client_address: Option<String>,
        brand_name: String,
        owner_name: String,
        owner_email: String,
        business_address: Option<String>,
        tax_label: Option<String>,
        tax_id: Option<String>,
        default_terms_markdown: Option<String>,
    }

    let row: Row = sqlx::query_as(
        "SELECT i.invoice_number, i.status, trim(i.currency) AS currency, i.subtotal_cents, i.discount_cents, i.discount_label,
                i.tax_bps, i.total_cents, i.notes_markdown,
                COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.invoice_id = i.id AND p.reversed_at IS NULL), 0)::BIGINT AS paid_cents,
                i.issued_at, i.due_at,
                c.name AS client_name, c.company AS client_company, c.email AS client_email, c.billing_address AS client_address,
                ws.brand_name, ws.owner_name, ws.owner_email, ws.business_address, ws.tax_label, ws.tax_id, ws.default_terms_markdown
         FROM invoices i
         JOIN clients c ON c.id = i.client_id
         JOIN workspace_settings ws ON ws.id = 1
         WHERE i.id = $1",
    )
    .bind(invoice_id)
    .fetch_optional(db)
    .await?
    .ok_or(AppError::NotFound)?;

    let items: Vec<(String, i32, i64)> = sqlx::query_as(
        "SELECT description, quantity, unit_price_cents FROM invoice_items WHERE invoice_id = $1",
    )
    .bind(invoice_id)
    .fetch_all(db)
    .await?;

    generate_invoice_pdf(&InvoicePdfData {
        brand_name: row.brand_name,
        owner_name: row.owner_name,
        owner_email: row.owner_email,
        business_address: row.business_address,
        tax_label: row.tax_label,
        tax_id: row.tax_id,
        invoice_number: row.invoice_number,
        status: row.status,
        currency: row.currency,
        client_name: row.client_name,
        client_company: row.client_company,
        client_email: row.client_email,
        client_address: row.client_address,
        issued_at: row.issued_at.map(|d| d.to_string()),
        due_at: row.due_at.map(|d| d.to_string()),
        items: items
            .into_iter()
            .map(|(description, quantity, unit_price_cents)| InvoicePdfItem {
                description,
                quantity,
                unit_price_cents,
            })
            .collect(),
        subtotal_cents: row.subtotal_cents,
        discount_cents: row.discount_cents,
        discount_label: row.discount_label,
        tax_bps: row.tax_bps,
        total_cents: row.total_cents,
        paid_cents: row.paid_cents,
        notes_markdown: row.notes_markdown,
        terms_markdown: row.default_terms_markdown,
    })
}

pub async fn build_payment_receipt_pdf_bytes(
    db: &sqlx::PgPool,
    payment_id: Uuid,
) -> Result<Vec<u8>, AppError> {
    #[derive(FromRow)]
    struct Row {
        amount_cents: i64,
        method: String,
        reference: Option<String>,
        paid_at: DateTime<Utc>,
        notes: Option<String>,
        invoice_number: String,
        currency: String,
        invoice_total_cents: i64,
        total_paid_cents: i64,
        client_name: String,
        client_company: Option<String>,
        client_email: String,
        brand_name: String,
        owner_name: String,
        owner_email: String,
        business_address: Option<String>,
    }

    let row: Row = sqlx::query_as(
        "SELECT p.amount_cents, p.method, p.reference, p.paid_at, p.notes,
                i.invoice_number, trim(i.currency) AS currency, i.total_cents AS invoice_total_cents,
                COALESCE((SELECT SUM(p2.amount_cents) FROM payments p2 WHERE p2.invoice_id = i.id AND p2.reversed_at IS NULL), 0)::BIGINT AS total_paid_cents,
                c.name AS client_name, c.company AS client_company, c.email AS client_email,
                ws.brand_name, ws.owner_name, ws.owner_email, ws.business_address
         FROM payments p
         JOIN invoices i ON i.id = p.invoice_id
         JOIN clients c ON c.id = i.client_id
         JOIN workspace_settings ws ON ws.id = 1
         WHERE p.id = $1 AND p.reversed_at IS NULL",
    )
    .bind(payment_id)
    .fetch_optional(db)
    .await?
    .ok_or(AppError::NotFound)?;

    let short_id = payment_id.to_string().chars().take(8).collect::<String>().to_uppercase();
    generate_payment_receipt_pdf(&PaymentReceiptPdfData {
        brand_name: row.brand_name,
        owner_name: row.owner_name,
        owner_email: row.owner_email,
        business_address: row.business_address,
        receipt_number: format!("RCPT-{short_id}"),
        invoice_number: row.invoice_number,
        client_name: row.client_name,
        client_company: row.client_company,
        client_email: row.client_email,
        currency: row.currency,
        amount_cents: row.amount_cents,
        method: row.method,
        reference: row.reference,
        paid_at: row.paid_at.format("%Y-%m-%d %H:%M UTC").to_string(),
        invoice_total_cents: row.invoice_total_cents,
        total_paid_cents: row.total_paid_cents,
        notes: row.notes,
    })
}

pub async fn get_payment_receipt_pdf(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(payment_id): Path<Uuid>,
) -> Result<impl IntoResponse, AppError> {
    let bytes = build_payment_receipt_pdf_bytes(&state.db, payment_id).await?;
    Ok((
        StatusCode::OK,
        [(header::CONTENT_TYPE, "application/pdf")],
        bytes,
    ))
}

pub async fn get_invoice_pdf(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, AppError> {
    let bytes = build_invoice_pdf_bytes(&state.db, id).await?;
    crate::storage::persist_pdf(&state.db, state.pdf_store.as_ref(), "invoices", id, &bytes)
        .await?;
    Ok((
        StatusCode::OK,
        [(header::CONTENT_TYPE, "application/pdf")],
        bytes,
    ))
}

pub async fn dashboard_summary(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Result<Json<DashboardSummary>, AppError> {
    refresh_overdue(&state.db).await?;
    let revenue_by_currency: Vec<CurrencyRevenue> = sqlx::query_as(
        "SELECT trim(i.currency) AS currency,
                COALESCE(SUM(p.paid_cents), 0)::BIGINT AS paid_cents,
                COALESCE(SUM(CASE WHEN i.status IN ('SENT', 'OVERDUE') THEN GREATEST(i.total_cents - COALESCE(p.paid_cents, 0), 0) ELSE 0 END), 0)::BIGINT AS pending_cents,
                COALESCE(SUM(p.monthly_cents), 0)::BIGINT AS monthly_cents,
                COALESCE(SUM(p.ytd_cents), 0)::BIGINT AS ytd_cents
         FROM invoices i
         LEFT JOIN (
             SELECT invoice_id, SUM(amount_cents) AS paid_cents,
                    SUM(CASE WHEN paid_at >= date_trunc('month', now()) THEN amount_cents ELSE 0 END) AS monthly_cents,
                    SUM(CASE WHEN paid_at >= date_trunc('year', now()) THEN amount_cents ELSE 0 END) AS ytd_cents
             FROM (
                SELECT invoice_id, amount_cents, paid_at FROM payments WHERE reversal_kind IS DISTINCT FROM 'CORRECTION'
                UNION ALL
                SELECT invoice_id, -amount_cents, reversed_at AS paid_at FROM payments WHERE reversal_kind = 'REFUND'
             ) ledger GROUP BY invoice_id
         ) p ON p.invoice_id = i.id
         GROUP BY trim(i.currency)"
    )
    .fetch_all(&state.db)
    .await?;

    let active_builds_by_category: Vec<CategoryCount> = sqlx::query_as(
        "SELECT category, COUNT(*)::BIGINT AS count
         FROM projects
         WHERE stage IN ('ACTIVE', 'REVIEW')
         GROUP BY category
         ORDER BY count DESC",
    )
    .fetch_all(&state.db)
    .await?;

    let (pending_invoices_count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*)::BIGINT FROM invoices WHERE status = 'SENT'")
            .fetch_one(&state.db)
            .await?;

    let (overdue_invoices_count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*)::BIGINT FROM invoices WHERE status = 'OVERDUE'")
            .fetch_one(&state.db)
            .await?;

    let (active_projects_count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*)::BIGINT FROM projects WHERE stage IN ('ACTIVE', 'REVIEW')")
            .fetch_one(&state.db)
            .await?;

    let upcoming_deadlines: Vec<crate::routes::projects::Project> = sqlx::query_as(
        "SELECT id, client_id, code, title, category, stage, budget_cents, trim(currency) AS currency,
                repo_url, live_url, deadline, created_at, updated_at
         FROM projects
         WHERE deadline IS NOT NULL AND stage NOT IN ('DELIVERED', 'MAINTENANCE')
         ORDER BY deadline ASC
         LIMIT 5",
    )
    .fetch_all(&state.db)
    .await?;

    let upcoming_milestones: Vec<crate::routes::projects::Milestone> = sqlx::query_as(
        "SELECT id, project_id, title, description, amount_cents, due_date, status, sort_order
         FROM milestones
         WHERE status IN ('PENDING', 'IN_PROGRESS')
         ORDER BY due_date ASC NULLS LAST, sort_order ASC
         LIMIT 5",
    )
    .fetch_all(&state.db)
    .await?;

    let (default_currency,): (String,) =
        sqlx::query_as("SELECT trim(default_currency) FROM workspace_settings WHERE id = 1")
            .fetch_optional(&state.db)
            .await?
            .unwrap_or_else(|| ("USD".to_string(),));

    let primary_rev = revenue_by_currency
        .iter()
        .find(|r| r.currency == default_currency);

    Ok(Json(DashboardSummary {
        monthly_revenue_cents: primary_rev.map(|r| r.monthly_cents).unwrap_or(0),
        ytd_revenue_cents: primary_rev.map(|r| r.ytd_cents).unwrap_or(0),
        default_currency,
        revenue_by_currency,
        category_breakdown: active_builds_by_category.clone(),
        active_builds_by_category,
        pending_invoices_count,
        overdue_invoices_count,
        overdue_invoices: overdue_invoices_count,
        active_projects: active_projects_count,
        active_projects_count,
        upcoming_deadlines,
        upcoming_milestones,
    }))
}

pub async fn refresh_overdue(db: &sqlx::PgPool) -> Result<(), AppError> {
    sqlx::query(
        "UPDATE invoices SET status = 'OVERDUE' WHERE status = 'SENT' AND due_at < CURRENT_DATE",
    )
    .execute(db)
    .await?;
    Ok(())
}
