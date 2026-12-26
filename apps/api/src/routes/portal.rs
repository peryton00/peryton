use crate::{
    auth::ClientUser,
    error::AppError,
    routes::projects::build_document_pdf_bytes,
    routes::invoices::{build_invoice_pdf_bytes, build_payment_receipt_pdf_bytes},
    state::AppState,
};
use axum::{
    extract::{Path, State},
    http::{header, StatusCode},
    response::IntoResponse,
    Json,
};
use chrono::{DateTime, NaiveDate, Utc};
use serde::Serialize;
use sqlx::FromRow;
use uuid::Uuid;

pub async fn sign_document(
    State(state): State<AppState>,
    client: ClientUser,
    Path(id): Path<Uuid>,
) -> Result<Json<PortalDocument>, AppError> {
    let mut tx = state.db.begin().await?;
    let status: String = sqlx::query_scalar(
        "SELECT status FROM project_documents WHERE id = $1 AND client_id = $2 AND client_visible = true FOR UPDATE",
    ).bind(id).bind(client.client_id).fetch_optional(&mut *tx).await?.ok_or(AppError::NotFound)?;
    if status != "SENT" && status != "SIGNED" {
        return Err(AppError::BadRequest(
            "only sent documents can be signed".into(),
        ));
    }
    if status == "SENT" {
        let snapshot = build_document_pdf_bytes(&mut tx, id).await?;
        sqlx::query("UPDATE project_documents SET signed_pdf = $2, status = 'SIGNED', signed_at = now(), updated_at = now() WHERE id = $1")
            .bind(id).bind(snapshot).execute(&mut *tx).await?;
        sqlx::query("INSERT INTO activity_logs(actor_user_id, client_id, entity_type, entity_id, action, metadata_json)
                     SELECT $1, client_id, 'DOCUMENT', id, 'DOCUMENT_SIGNED',
                            jsonb_build_object('version', version, 'accepted_at', signed_at, 'content_markdown', content_markdown)
                     FROM project_documents WHERE id = $2")
            .bind(client.user_id).bind(id).execute(&mut *tx).await?;
    }
    let doc = sqlx::query_as(
        "SELECT id, project_id, doc_type, title, version, status, content_markdown, sent_at, signed_at, updated_at
         FROM project_documents WHERE id = $1",
    ).bind(id).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(doc))
}

#[derive(Serialize, FromRow)]
pub struct PortalMilestone {
    pub id: Uuid,
    pub project_id: Uuid,
    pub title: String,
    pub description: Option<String>,
    pub amount_cents: i64,
    pub due_date: Option<NaiveDate>,
    pub status: String,
    pub sort_order: i32,
}

#[derive(Serialize, FromRow)]
pub struct PortalDeployment {
    pub id: Uuid,
    pub project_id: Uuid,
    pub environment: String,
    pub provider: String,
    pub deploy_url: Option<String>,
    pub version_tag: Option<String>,
    pub status: String,
    pub last_deployed_at: Option<DateTime<Utc>>,
}

#[derive(Serialize, FromRow)]
struct PortalProjectRow {
    pub id: Uuid,
    pub code: String,
    pub title: String,
    pub category: String,
    pub stage: String,
    pub budget_cents: i64,
    pub currency: String,
    pub live_url: Option<String>,
    pub deadline: Option<NaiveDate>,
}

#[derive(Serialize)]
pub struct PortalProject {
    pub id: Uuid,
    pub code: String,
    pub title: String,
    pub category: String,
    pub stage: String,
    pub budget_cents: i64,
    pub currency: String,
    pub live_url: Option<String>,
    pub deadline: Option<NaiveDate>,
    pub milestones: Vec<PortalMilestone>,
    pub deployments: Vec<PortalDeployment>,
}

#[derive(Serialize, FromRow)]
pub struct PortalDocument {
    pub id: Uuid,
    pub project_id: Uuid,
    pub doc_type: String,
    pub title: String,
    pub version: String,
    pub status: String,
    pub content_markdown: String,
    pub sent_at: Option<DateTime<Utc>>,
    pub signed_at: Option<DateTime<Utc>>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Serialize, FromRow)]
pub struct PortalInvoice {
    pub id: Uuid,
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
    pub issued_at: Option<NaiveDate>,
    pub due_at: Option<NaiveDate>,
    pub paid_at: Option<DateTime<Utc>>,
}

pub async fn list_portal_projects(
    State(state): State<AppState>,
    client: ClientUser,
) -> Result<Json<Vec<PortalProject>>, AppError> {
    let projects: Vec<PortalProjectRow> = sqlx::query_as(
        "SELECT id, code, title, category, stage, budget_cents, trim(currency) AS currency, live_url, deadline
         FROM projects WHERE client_id = $1 ORDER BY created_at DESC",
    )
    .bind(client.client_id)
    .fetch_all(&state.db)
    .await?;

    let mut out = Vec::with_capacity(projects.len());
    for p in projects {
        let milestones: Vec<PortalMilestone> = sqlx::query_as(
            "SELECT id, project_id, title, description, amount_cents, due_date, status, sort_order
             FROM milestones WHERE project_id = $1 ORDER BY sort_order ASC",
        )
        .bind(p.id)
        .fetch_all(&state.db)
        .await?;

        // Explicitly exclude `notes` and `credential_id` from Portal deployments.
        let deployments: Vec<PortalDeployment> = sqlx::query_as(
            "SELECT id, project_id, environment, provider, deploy_url, version_tag, status, last_deployed_at
             FROM project_deployments WHERE project_id = $1 ORDER BY environment ASC",
        )
        .bind(p.id)
        .fetch_all(&state.db)
        .await?;

        out.push(PortalProject {
            id: p.id,
            code: p.code,
            title: p.title,
            category: p.category,
            stage: p.stage,
            budget_cents: p.budget_cents,
            currency: p.currency,
            live_url: p.live_url,
            deadline: p.deadline,
            milestones,
            deployments,
        });
    }

    Ok(Json(out))
}

pub async fn list_portal_documents(
    State(state): State<AppState>,
    client: ClientUser,
) -> Result<Json<Vec<PortalDocument>>, AppError> {
    let docs: Vec<PortalDocument> = sqlx::query_as(
        "SELECT id, project_id, doc_type, title, version, status, content_markdown, sent_at, signed_at, updated_at
         FROM project_documents
         WHERE client_id = $1 AND client_visible = true
         ORDER BY updated_at DESC",
    )
    .bind(client.client_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(docs))
}

pub async fn get_portal_document_pdf(
    State(state): State<AppState>,
    client: ClientUser,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, AppError> {
    let allowed: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM project_documents WHERE id = $1 AND client_id = $2 AND client_visible = true)")
        .bind(id).bind(client.client_id).fetch_one(&state.db).await?;
    if !allowed { return Err(AppError::NotFound); }
    let bytes = build_document_pdf_bytes(&mut *state.db.acquire().await?, id).await?;

    crate::storage::persist_pdf(&state.db, state.pdf_store.as_ref(), "documents", id, &bytes)
        .await?;
    Ok((
        StatusCode::OK,
        [(header::CONTENT_TYPE, "application/pdf")],
        bytes,
    ))
}

pub async fn list_portal_invoices(
    State(state): State<AppState>,
    client: ClientUser,
) -> Result<Json<Vec<PortalInvoice>>, AppError> {
    super::invoices::refresh_overdue(&state.db).await?;
    let rows: Vec<PortalInvoice> = sqlx::query_as(
        "SELECT id, project_id, invoice_number, status, trim(currency) AS currency,
                subtotal_cents, discount_cents, discount_label, tax_bps, total_cents, notes_markdown,
                COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.invoice_id = invoices.id AND p.reversed_at IS NULL), 0)::BIGINT AS paid_cents,
                issued_at, due_at, paid_at
         FROM invoices WHERE client_id = $1 ORDER BY created_at DESC",
    )
    .bind(client.client_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(rows))
}

pub async fn get_portal_invoice_pdf(
    State(state): State<AppState>,
    client: ClientUser,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, AppError> {
    let exists: Option<(Uuid,)> =
        sqlx::query_as("SELECT id FROM invoices WHERE id = $1 AND client_id = $2")
            .bind(id)
            .bind(client.client_id)
            .fetch_optional(&state.db)
            .await?;

    if exists.is_none() {
        return Err(AppError::NotFound);
    }

    let bytes = build_invoice_pdf_bytes(&state.db, id).await?;
    crate::storage::persist_pdf(&state.db, state.pdf_store.as_ref(), "invoices", id, &bytes)
        .await?;
    Ok((
        StatusCode::OK,
        [(header::CONTENT_TYPE, "application/pdf")],
        bytes,
    ))
}

pub async fn get_portal_payment_receipt_pdf(
    State(state): State<AppState>,
    client: ClientUser,
    Path(payment_id): Path<Uuid>,
) -> Result<impl IntoResponse, AppError> {
    let allowed: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM payments p
            JOIN invoices i ON i.id = p.invoice_id
            WHERE p.id = $1 AND i.client_id = $2 AND p.reversed_at IS NULL
        )",
    )
    .bind(payment_id)
    .bind(client.client_id)
    .fetch_one(&state.db)
    .await?;

    if !allowed {
        return Err(AppError::NotFound);
    }

    let bytes = build_payment_receipt_pdf_bytes(&state.db, payment_id).await?;
    Ok((
        StatusCode::OK,
        [(header::CONTENT_TYPE, "application/pdf")],
        bytes,
    ))
}
