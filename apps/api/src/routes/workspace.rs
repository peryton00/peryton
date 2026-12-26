use crate::{auth::AdminUser, error::AppError, state::AppState};
use super::{clients::Client, invoices::{Invoice, Payment}, projects::{Project, Milestone, Task, Deployment, ProjectDocument}, settings::ActivityLog};
use axum::{extract::{Path, State}, http::StatusCode, Json};
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Serialize, FromRow)]
pub struct Followup {
    pub id: Uuid,
    pub client_id: Uuid,
    pub title: String,
    pub due_date: NaiveDate,
    pub notes: Option<String>,
    pub completed_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize)]
pub struct CustomerWorkspace {
    client: Client,
    projects: Vec<Project>,
    milestones: Vec<Milestone>,
    tasks: Vec<Task>,
    deployments: Vec<Deployment>,
    documents: Vec<ProjectDocument>,
    invoices: Vec<Invoice>,
    payments: Vec<Payment>,
    followups: Vec<Followup>,
    activity: Vec<ActivityLog>,
}

pub async fn customer_workspace(State(state): State<AppState>, _admin: AdminUser, Path(id): Path<Uuid>) -> Result<Json<CustomerWorkspace>, AppError> {
    super::invoices::refresh_overdue(&state.db).await?;
    // One repeatable snapshot avoids mixed totals if a payment arrives during the read.
    let mut tx = state.db.begin().await?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY").execute(&mut *tx).await?;
    let client = sqlx::query_as("SELECT *, trim(currency) AS currency FROM clients WHERE id = $1")
        .bind(id).fetch_optional(&mut *tx).await?.ok_or(AppError::NotFound)?;
    let projects = sqlx::query_as("SELECT *, trim(currency) AS currency FROM projects WHERE client_id = $1 ORDER BY created_at DESC")
        .bind(id).fetch_all(&mut *tx).await?;
    let milestones = sqlx::query_as("SELECT m.* FROM milestones m JOIN projects p ON p.id = m.project_id WHERE p.client_id = $1 ORDER BY m.due_date NULLS LAST, m.sort_order")
        .bind(id).fetch_all(&mut *tx).await?;
    let tasks = sqlx::query_as("SELECT t.* FROM tasks t JOIN projects p ON p.id = t.project_id WHERE p.client_id = $1 ORDER BY t.due_date NULLS LAST, t.created_at")
        .bind(id).fetch_all(&mut *tx).await?;
    let deployments = sqlx::query_as("SELECT d.* FROM project_deployments d JOIN projects p ON p.id = d.project_id WHERE p.client_id = $1 ORDER BY d.updated_at DESC")
        .bind(id).fetch_all(&mut *tx).await?;
    let documents = sqlx::query_as("SELECT id, project_id, client_id, doc_type, title, version, status, content_markdown, parent_document_id, r2_pdf_key, client_visible, sent_at, signed_at, created_at, updated_at FROM project_documents WHERE client_id = $1 ORDER BY created_at DESC")
        .bind(id).fetch_all(&mut *tx).await?;
    let invoices = sqlx::query_as("SELECT i.*, trim(currency) AS currency, (SELECT COALESCE(SUM(amount_cents),0)::bigint FROM payments WHERE invoice_id = i.id AND reversed_at IS NULL) AS paid_cents FROM invoices i WHERE client_id = $1 ORDER BY created_at DESC")
        .bind(id).fetch_all(&mut *tx).await?;
    let payments = sqlx::query_as("SELECT p.* FROM payments p JOIN invoices i ON i.id = p.invoice_id WHERE i.client_id = $1 ORDER BY p.paid_at DESC")
        .bind(id).fetch_all(&mut *tx).await?;
    let followups = sqlx::query_as("SELECT * FROM client_followups WHERE client_id = $1 ORDER BY completed_at NULLS FIRST, due_date, created_at")
        .bind(id).fetch_all(&mut *tx).await?;
    let activity = sqlx::query_as("SELECT * FROM activity_logs WHERE client_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100")
        .bind(id).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(CustomerWorkspace { client, projects, milestones, tasks, deployments, documents, invoices, payments, followups, activity }))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FollowupRequest {
    title: String,
    due_date: NaiveDate,
    notes: Option<String>,
    #[serde(default)]
    completed: bool,
}

pub async fn create_followup(State(state): State<AppState>, _admin: AdminUser, Path(id): Path<Uuid>, Json(payload): Json<FollowupRequest>) -> Result<(StatusCode, Json<Followup>), AppError> {
    let row = sqlx::query_as("INSERT INTO client_followups(client_id,title,due_date,notes,completed_at) VALUES($1,$2,$3,$4,CASE WHEN $5 THEN now() ELSE NULL END) RETURNING *")
        .bind(id).bind(payload.title.trim()).bind(payload.due_date).bind(payload.notes).bind(payload.completed)
        .fetch_one(&state.db).await?;
    Ok((StatusCode::CREATED, Json(row)))
}

pub async fn update_followup(State(state): State<AppState>, _admin: AdminUser, Path(id): Path<Uuid>, Json(payload): Json<FollowupRequest>) -> Result<Json<Followup>, AppError> {
    Ok(Json(sqlx::query_as("UPDATE client_followups SET title=$2,due_date=$3,notes=$4,completed_at=CASE WHEN $5 THEN COALESCE(completed_at,now()) ELSE NULL END WHERE id=$1 RETURNING *")
        .bind(id).bind(payload.title.trim()).bind(payload.due_date).bind(payload.notes).bind(payload.completed)
        .fetch_optional(&state.db).await?.ok_or(AppError::NotFound)?))
}

pub async fn delete_followup(State(state): State<AppState>, _admin: AdminUser, Path(id): Path<Uuid>) -> Result<StatusCode, AppError> {
    let result = sqlx::query("DELETE FROM client_followups WHERE id = $1").bind(id).execute(&state.db).await?;
    if result.rows_affected() == 0 { return Err(AppError::NotFound); }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize, FromRow)]
pub struct ActionItem {
    id: Uuid,
    kind: String,
    title: String,
    due_date: NaiveDate,
    client_id: Uuid,
    client_name: String,
    project_id: Option<Uuid>,
}

pub async fn actions(State(state): State<AppState>, _admin: AdminUser) -> Result<Json<Vec<ActionItem>>, AppError> {
    Ok(Json(sqlx::query_as(
        "SELECT a.*, c.name AS client_name FROM (
            SELECT id,'FOLLOW_UP' AS kind,title,due_date,client_id,NULL::uuid AS project_id FROM client_followups WHERE completed_at IS NULL
            UNION ALL
            SELECT t.id,'TASK',t.title,t.due_date,p.client_id,t.project_id FROM tasks t JOIN projects p ON p.id=t.project_id WHERE t.status <> 'DONE' AND p.stage <> 'DELIVERED'
            UNION ALL
            SELECT m.id,'MILESTONE',m.title,m.due_date,p.client_id,m.project_id FROM milestones m JOIN projects p ON p.id=m.project_id WHERE m.status <> 'COMPLETED'
            UNION ALL
            SELECT id,'PAYMENT',invoice_number,due_at,client_id,project_id FROM invoices WHERE status IN ('SENT','OVERDUE')
            UNION ALL
            SELECT id,'PROJECT',title,deadline,client_id,id FROM projects WHERE stage NOT IN ('DELIVERED','MAINTENANCE')
        ) a JOIN clients c ON c.id=a.client_id WHERE a.due_date <= current_date + 7 ORDER BY a.due_date, a.kind, a.id")
        .fetch_all(&state.db).await?))
}
