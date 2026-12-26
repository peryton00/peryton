use crate::{
    audit::log_activity,
    auth::AdminUser,
    error::AppError,
    pdf::{generate_document_pdf, DocumentPdfData},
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
    validate_document_status_transition, validate_project_stage_transition, DeploymentEnv,
    DeploymentStatus, DocumentStatus, DocumentType, MilestoneStatus, ProjectCategory, ProjectStage,
    TaskPriority, TaskStatus,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use std::str::FromStr;
use uuid::Uuid;

#[derive(Serialize, FromRow)]
pub struct Project {
    pub id: Uuid,
    pub client_id: Uuid,
    pub code: String,
    pub title: String,
    pub category: String,
    pub stage: String,
    pub budget_cents: i64,
    pub currency: String,
    pub repo_url: Option<String>,
    pub live_url: Option<String>,
    pub deadline: Option<NaiveDate>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateProjectRequest {
    pub client_id: Uuid,
    pub code: String,
    pub title: String,
    pub category: ProjectCategory,
    pub stage: Option<ProjectStage>,
    pub budget_cents: Option<i64>,
    pub currency: Option<String>,
    pub repo_url: Option<String>,
    pub live_url: Option<String>,
    pub deadline: Option<NaiveDate>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UpdateProjectRequest {
    pub title: Option<String>,
    pub category: Option<ProjectCategory>,
    pub stage: Option<ProjectStage>,
    pub budget_cents: Option<i64>,
    pub currency: Option<String>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub repo_url: Option<Option<String>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub live_url: Option<Option<String>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub deadline: Option<Option<NaiveDate>>,
}

#[derive(Serialize, FromRow)]
pub struct Milestone {
    pub id: Uuid,
    pub project_id: Uuid,
    pub title: String,
    pub description: Option<String>,
    pub amount_cents: i64,
    pub due_date: Option<NaiveDate>,
    pub status: String,
    pub sort_order: i32,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateMilestoneRequest {
    pub title: String,
    pub description: Option<String>,
    pub amount_cents: Option<i64>,
    pub due_date: Option<NaiveDate>,
    pub status: Option<MilestoneStatus>,
    pub sort_order: Option<i32>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UpdateMilestoneRequest {
    pub title: Option<String>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub description: Option<Option<String>>,
    pub amount_cents: Option<i64>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub due_date: Option<Option<NaiveDate>>,
    pub status: Option<MilestoneStatus>,
    pub sort_order: Option<i32>,
}

#[derive(Serialize, FromRow)]
pub struct Task {
    pub due_date: Option<NaiveDate>,
    pub notes: Option<String>,
    pub id: Uuid,
    pub project_id: Uuid,
    pub milestone_id: Option<Uuid>,
    pub title: String,
    pub status: String,
    pub priority: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateTaskRequest {
    pub due_date: Option<NaiveDate>,
    pub notes: Option<String>,
    pub milestone_id: Option<Uuid>,
    pub title: String,
    pub status: Option<TaskStatus>,
    pub priority: Option<TaskPriority>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UpdateTaskRequest {
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub due_date: Option<Option<NaiveDate>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub notes: Option<Option<String>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub milestone_id: Option<Option<Uuid>>,
    pub title: Option<String>,
    pub status: Option<TaskStatus>,
    pub priority: Option<TaskPriority>,
}

#[derive(Serialize, FromRow)]
pub struct Deployment {
    pub id: Uuid,
    pub project_id: Uuid,
    pub environment: String,
    pub provider: String,
    pub deploy_url: Option<String>,
    pub branch: Option<String>,
    pub region: Option<String>,
    pub version_tag: Option<String>,
    pub status: String,
    pub credential_id: Option<Uuid>,
    pub notes: Option<String>,
    pub last_deployed_at: Option<DateTime<Utc>>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateDeploymentRequest {
    pub environment: DeploymentEnv,
    pub provider: String,
    pub deploy_url: Option<String>,
    pub branch: Option<String>,
    pub region: Option<String>,
    pub version_tag: Option<String>,
    pub status: Option<DeploymentStatus>,
    pub credential_id: Option<Uuid>,
    pub notes: Option<String>,
    pub last_deployed_at: Option<DateTime<Utc>>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UpdateDeploymentRequest {
    pub environment: Option<DeploymentEnv>,
    pub provider: Option<String>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub deploy_url: Option<Option<String>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub branch: Option<Option<String>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub region: Option<Option<String>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub version_tag: Option<Option<String>>,
    pub status: Option<DeploymentStatus>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub credential_id: Option<Option<Uuid>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub notes: Option<Option<String>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub last_deployed_at: Option<Option<DateTime<Utc>>>,
}

#[derive(Serialize, FromRow)]
pub struct ProjectDocument {
    pub parent_document_id: Option<Uuid>,
    pub id: Uuid,
    pub project_id: Uuid,
    pub client_id: Uuid,
    pub doc_type: String,
    pub title: String,
    pub version: String,
    pub status: String,
    pub content_markdown: String,
    pub r2_pdf_key: Option<String>,
    pub client_visible: bool,
    pub sent_at: Option<DateTime<Utc>>,
    pub signed_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateDocumentRequest {
    pub doc_type: DocumentType,
    pub title: String,
    pub version: Option<String>,
    pub content_markdown: String,
    pub client_visible: Option<bool>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UpdateDocumentRequest {
    pub title: Option<String>,
    pub version: Option<String>,
    pub status: Option<DocumentStatus>,
    pub content_markdown: Option<String>,
    pub client_visible: Option<bool>,
}

#[derive(Serialize)]
pub struct ProjectDetail {
    #[serde(flatten)]
    pub project: Project,
    pub milestones: Vec<Milestone>,
    pub tasks: Vec<Task>,
}

// ponytail: unpaginated list (ceiling ~1k rows); add ?cursor=&limit= when agency scale grows.
pub async fn list_projects(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Result<Json<Vec<Project>>, AppError> {
    let rows: Vec<Project> = sqlx::query_as(
        "SELECT id, client_id, code, title, category, stage, budget_cents, trim(currency) AS currency,
                repo_url, live_url, deadline, created_at, updated_at
         FROM projects ORDER BY created_at DESC",
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(rows))
}

pub async fn create_project(
    State(state): State<AppState>,
    admin: AdminUser,
    Json(payload): Json<CreateProjectRequest>,
) -> Result<(StatusCode, Json<Project>), AppError> {
    let currency = match payload.currency {
        Some(c) => c.trim().to_uppercase(),
        None => {
            let row: (String,) = sqlx::query_as(
                "SELECT COALESCE(trim(c.currency), trim(ws.default_currency))
                 FROM clients c, workspace_settings ws
                 WHERE c.id = $1 AND ws.id = 1",
            )
            .bind(payload.client_id)
            .fetch_optional(&state.db)
            .await?
            .ok_or(AppError::BadRequest("client not found".into()))?;
            row.0
        }
    };

    let stage = payload.stage.unwrap_or(ProjectStage::Lead);
    let project: Project = sqlx::query_as(
        "INSERT INTO projects (client_id, code, title, category, stage, budget_cents, currency, repo_url, live_url, deadline)
         VALUES ($1, $2, $3, $4, $5, COALESCE($6, 0), $7, $8, $9, $10)
         RETURNING id, client_id, code, title, category, stage, budget_cents, trim(currency) AS currency,
                   repo_url, live_url, deadline, created_at, updated_at",
    )
    .bind(payload.client_id)
    .bind(payload.code)
    .bind(payload.title)
    .bind(payload.category.as_str())
    .bind(stage.as_str())
    .bind(payload.budget_cents)
    .bind(currency)
    .bind(payload.repo_url)
    .bind(payload.live_url)
    .bind(payload.deadline)
    .fetch_one(&state.db)
    .await?;

    log_activity(
        &state.db,
        Some(admin.user_id),
        Some(project.client_id),
        "PROJECT",
        Some(project.id),
        "PROJECT_CREATED",
        json!({ "code": project.code }),
    )
    .await;

    Ok((StatusCode::CREATED, Json(project)))
}

pub async fn get_project(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
) -> Result<Json<ProjectDetail>, AppError> {
    let project: Project = sqlx::query_as(
        "SELECT id, client_id, code, title, category, stage, budget_cents, trim(currency) AS currency,
                repo_url, live_url, deadline, created_at, updated_at
         FROM projects WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;

    let milestones: Vec<Milestone> = sqlx::query_as(
        "SELECT id, project_id, title, description, amount_cents, due_date, status, sort_order
         FROM milestones WHERE project_id = $1 ORDER BY sort_order ASC, title ASC",
    )
    .bind(id)
    .fetch_all(&state.db)
    .await?;

    let tasks: Vec<Task> = sqlx::query_as(
        "SELECT id, project_id, milestone_id, title, status, priority, due_date, notes, created_at
         FROM tasks WHERE project_id = $1 ORDER BY created_at DESC",
    )
    .bind(id)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(ProjectDetail {
        project,
        milestones,
        tasks,
    }))
}

pub async fn update_project(
    State(state): State<AppState>,
    admin: AdminUser,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateProjectRequest>,
) -> Result<Json<Project>, AppError> {
    let existing: (String, Uuid) =
        sqlx::query_as("SELECT stage, client_id FROM projects WHERE id = $1")
            .bind(id)
            .fetch_optional(&state.db)
            .await?
            .ok_or(AppError::NotFound)?;

    let current_stage = ProjectStage::from_str(&existing.0)?;
    if let Some(next_stage) = payload.stage {
        validate_project_stage_transition(current_stage, next_stage)?;
    }

    let updated: Project = sqlx::query_as(
        "UPDATE projects
         SET title = COALESCE($2, title),
             category = COALESCE($3, category),
             stage = COALESCE($4, stage),
             budget_cents = COALESCE($5, budget_cents),
             currency = COALESCE($6, currency),
             repo_url = CASE WHEN $10 THEN $7 ELSE repo_url END,
             live_url = CASE WHEN $11 THEN $8 ELSE live_url END,
             deadline = CASE WHEN $12 THEN $9 ELSE deadline END,
             updated_at = now()
         WHERE id = $1
         RETURNING id, client_id, code, title, category, stage, budget_cents, trim(currency) AS currency,
                   repo_url, live_url, deadline, created_at, updated_at",
    )
    .bind(id)
    .bind(payload.title)
    .bind(payload.category.map(|c| c.as_str()))
    .bind(payload.stage.map(|s| s.as_str()))
    .bind(payload.budget_cents)
    .bind(payload.currency.map(|c| c.trim().to_uppercase()))
    .bind(payload.repo_url.clone().flatten())
    .bind(payload.live_url.clone().flatten())
    .bind(payload.deadline.clone().flatten())
    .bind(payload.repo_url.is_some())
    .bind(payload.live_url.is_some())
    .bind(payload.deadline.is_some())
    .fetch_one(&state.db)
    .await?;

    if let Some(next_stage) = payload.stage {
        if next_stage != current_stage {
            log_activity(
                &state.db,
                Some(admin.user_id),
                Some(existing.1),
                "PROJECT",
                Some(id),
                "STAGE_CHANGED",
                json!({ "from": current_stage.as_str(), "to": next_stage.as_str() }),
            )
            .await;
        }
    }

    Ok(Json(updated))
}

pub async fn delete_project(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let res = sqlx::query("DELETE FROM projects WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_milestones(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(project_id): Path<Uuid>,
) -> Result<Json<Vec<Milestone>>, AppError> {
    let rows: Vec<Milestone> = sqlx::query_as(
        "SELECT id, project_id, title, description, amount_cents, due_date, status, sort_order
         FROM milestones WHERE project_id = $1 ORDER BY sort_order ASC, due_date ASC NULLS LAST",
    )
    .bind(project_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(rows))
}

pub async fn create_milestone(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(project_id): Path<Uuid>,
    Json(payload): Json<CreateMilestoneRequest>,
) -> Result<(StatusCode, Json<Milestone>), AppError> {
    let status = payload.status.unwrap_or(MilestoneStatus::Pending);
    let m: Milestone = sqlx::query_as(
        "INSERT INTO milestones (project_id, title, description, amount_cents, due_date, status, sort_order)
         VALUES ($1, $2, $3, COALESCE($4, 0), $5, $6, COALESCE($7, 0))
         RETURNING id, project_id, title, description, amount_cents, due_date, status, sort_order",
    )
    .bind(project_id)
    .bind(payload.title)
    .bind(payload.description)
    .bind(payload.amount_cents)
    .bind(payload.due_date)
    .bind(status.as_str())
    .bind(payload.sort_order)
    .fetch_one(&state.db)
    .await?;
    Ok((StatusCode::CREATED, Json(m)))
}

pub async fn update_milestone(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateMilestoneRequest>,
) -> Result<Json<Milestone>, AppError> {
    let m: Milestone = sqlx::query_as(
        "UPDATE milestones
         SET title = COALESCE($2, title),
             description = CASE WHEN $8 THEN $3 ELSE description END,
             amount_cents = COALESCE($4, amount_cents),
             due_date = CASE WHEN $9 THEN $5 ELSE due_date END,
             status = COALESCE($6, status),
             sort_order = COALESCE($7, sort_order)
         WHERE id = $1
         RETURNING id, project_id, title, description, amount_cents, due_date, status, sort_order",
    )
    .bind(id)
    .bind(payload.title)
    .bind(payload.description.clone().flatten())
    .bind(payload.amount_cents)
    .bind(payload.due_date.clone().flatten())
    .bind(payload.status.map(|s| s.as_str()))
    .bind(payload.sort_order)
    .bind(payload.description.is_some())
    .bind(payload.due_date.is_some())
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(Json(m))
}

pub async fn delete_milestone(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let res = sqlx::query("DELETE FROM milestones WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_tasks(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(project_id): Path<Uuid>,
) -> Result<Json<Vec<Task>>, AppError> {
    let rows: Vec<Task> = sqlx::query_as(
        "SELECT id, project_id, milestone_id, title, status, priority, due_date, notes, created_at
         FROM tasks WHERE project_id = $1 ORDER BY created_at DESC",
    )
    .bind(project_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(rows))
}

pub async fn create_task(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(project_id): Path<Uuid>,
    Json(payload): Json<CreateTaskRequest>,
) -> Result<(StatusCode, Json<Task>), AppError> {
    validate_milestone(&state.db, project_id, payload.milestone_id).await?;
    let status = payload.status.unwrap_or(TaskStatus::Todo);
    let priority = payload.priority.unwrap_or(TaskPriority::Medium);
    let t: Task = sqlx::query_as(
        "INSERT INTO tasks (project_id, milestone_id, title, status, priority, due_date, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, project_id, milestone_id, title, status, priority, due_date, notes, created_at",
    )
    .bind(project_id)
    .bind(payload.milestone_id)
    .bind(payload.title)
    .bind(status.as_str())
    .bind(priority.as_str())
    .bind(payload.due_date)
    .bind(payload.notes)
    .fetch_one(&state.db)
    .await?;
    Ok((StatusCode::CREATED, Json(t)))
}

pub async fn update_task(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateTaskRequest>,
) -> Result<Json<Task>, AppError> {
    let project_id: Uuid = sqlx::query_scalar("SELECT project_id FROM tasks WHERE id = $1").bind(id).fetch_one(&state.db).await?;
    validate_milestone(&state.db, project_id, payload.milestone_id.flatten()).await?;
    let t: Task = sqlx::query_as(
        "UPDATE tasks
         SET milestone_id = CASE WHEN $6 THEN $2 ELSE milestone_id END,
             title = COALESCE($3, title),
             status = COALESCE($4, status),
             priority = COALESCE($5, priority),
             due_date = CASE WHEN $7 THEN $8 ELSE due_date END,
             notes = CASE WHEN $9 THEN $10 ELSE notes END
         WHERE id = $1
         RETURNING id, project_id, milestone_id, title, status, priority, due_date, notes, created_at",
    )
    .bind(id)
    .bind(payload.milestone_id.clone().flatten())
    .bind(payload.title)
    .bind(payload.status.map(|s| s.as_str()))
    .bind(payload.priority.map(|p| p.as_str()))
    .bind(payload.milestone_id.is_some())
    .bind(payload.due_date.is_some())
    .bind(payload.due_date.flatten())
    .bind(payload.notes.is_some())
    .bind(payload.notes.flatten())
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(Json(t))
}

pub async fn delete_task(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let res = sqlx::query("DELETE FROM tasks WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_deployments(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(project_id): Path<Uuid>,
) -> Result<Json<Vec<Deployment>>, AppError> {
    let rows: Vec<Deployment> = sqlx::query_as(
        "SELECT id, project_id, environment, provider, deploy_url, branch, region, version_tag,
                status, credential_id, notes, last_deployed_at, updated_at
         FROM project_deployments WHERE project_id = $1 ORDER BY environment ASC",
    )
    .bind(project_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(rows))
}

pub async fn create_deployment(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(project_id): Path<Uuid>,
    Json(payload): Json<CreateDeploymentRequest>,
) -> Result<(StatusCode, Json<Deployment>), AppError> {
    let status = payload.status.unwrap_or(DeploymentStatus::Active);
    let dep: Deployment = sqlx::query_as(
        "INSERT INTO project_deployments
         (project_id, environment, provider, deploy_url, branch, region, version_tag, status, credential_id, notes, last_deployed_at)
         VALUES ($1, $2, $3, $4, COALESCE($5, 'main'), $6, $7, $8, $9, $10, $11)
         RETURNING id, project_id, environment, provider, deploy_url, branch, region, version_tag,
                   status, credential_id, notes, last_deployed_at, updated_at",
    )
    .bind(project_id)
    .bind(payload.environment.as_str())
    .bind(payload.provider)
    .bind(payload.deploy_url)
    .bind(payload.branch)
    .bind(payload.region)
    .bind(payload.version_tag)
    .bind(status.as_str())
    .bind(payload.credential_id)
    .bind(payload.notes)
    .bind(payload.last_deployed_at)
    .fetch_one(&state.db)
    .await?;
    Ok((StatusCode::CREATED, Json(dep)))
}

pub async fn update_deployment(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateDeploymentRequest>,
) -> Result<Json<Deployment>, AppError> {
    let dep: Deployment = sqlx::query_as(
        "UPDATE project_deployments
         SET environment = COALESCE($2, environment),
             provider = COALESCE($3, provider),
             deploy_url = CASE WHEN $12 THEN $4 ELSE deploy_url END,
             branch = CASE WHEN $13 THEN $5 ELSE branch END,
             region = CASE WHEN $14 THEN $6 ELSE region END,
             version_tag = CASE WHEN $15 THEN $7 ELSE version_tag END,
             status = COALESCE($8, status),
             credential_id = CASE WHEN $16 THEN $9 ELSE credential_id END,
             notes = CASE WHEN $17 THEN $10 ELSE notes END,
             last_deployed_at = CASE WHEN $18 THEN $11 ELSE last_deployed_at END,
             updated_at = now()
         WHERE id = $1
         RETURNING id, project_id, environment, provider, deploy_url, branch, region, version_tag,
                   status, credential_id, notes, last_deployed_at, updated_at",
    )
    .bind(id)
    .bind(payload.environment.map(|e| e.as_str()))
    .bind(payload.provider)
    .bind(payload.deploy_url.clone().flatten())
    .bind(payload.branch.clone().flatten())
    .bind(payload.region.clone().flatten())
    .bind(payload.version_tag.clone().flatten())
    .bind(payload.status.map(|s| s.as_str()))
    .bind(payload.credential_id.clone().flatten())
    .bind(payload.notes.clone().flatten())
    .bind(payload.last_deployed_at.clone().flatten())
    .bind(payload.deploy_url.is_some())
    .bind(payload.branch.is_some())
    .bind(payload.region.is_some())
    .bind(payload.version_tag.is_some())
    .bind(payload.credential_id.is_some())
    .bind(payload.notes.is_some())
    .bind(payload.last_deployed_at.is_some())
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(Json(dep))
}

pub async fn delete_deployment(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let res = sqlx::query("DELETE FROM project_deployments WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_documents(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(project_id): Path<Uuid>,
) -> Result<Json<Vec<ProjectDocument>>, AppError> {
    let rows: Vec<ProjectDocument> = sqlx::query_as(
        "SELECT id, project_id, client_id, doc_type, title, version, status, content_markdown, parent_document_id,
                r2_pdf_key, client_visible, sent_at, signed_at, created_at, updated_at
         FROM project_documents WHERE project_id = $1 ORDER BY created_at DESC",
    )
    .bind(project_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(rows))
}

pub async fn create_document(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(project_id): Path<Uuid>,
    Json(payload): Json<CreateDocumentRequest>,
) -> Result<(StatusCode, Json<ProjectDocument>), AppError> {
    let (client_id,): (Uuid,) = sqlx::query_as("SELECT client_id FROM projects WHERE id = $1")
        .bind(project_id)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;

    let doc: ProjectDocument = sqlx::query_as(
        "INSERT INTO project_documents (project_id, client_id, doc_type, title, version, content_markdown, client_visible)
         VALUES ($1, $2, $3, $4, COALESCE($5, 'v1.0'), $6, COALESCE($7, false))
         RETURNING id, project_id, client_id, doc_type, title, version, status, content_markdown, parent_document_id,
                   r2_pdf_key, client_visible, sent_at, signed_at, created_at, updated_at",
    )
    .bind(project_id)
    .bind(client_id)
    .bind(payload.doc_type.as_str())
    .bind(payload.title)
    .bind(payload.version)
    .bind(payload.content_markdown)
    .bind(payload.client_visible)
    .fetch_one(&state.db)
    .await?;
    Ok((StatusCode::CREATED, Json(doc)))
}

pub async fn update_document(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateDocumentRequest>,
) -> Result<Json<ProjectDocument>, AppError> {
    let mut tx = state.db.begin().await?;
    let existing: (String,) = sqlx::query_as("SELECT status FROM project_documents WHERE id = $1 FOR UPDATE")
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AppError::NotFound)?;

    if payload.status == Some(DocumentStatus::Signed) {
        return Err(AppError::BadRequest("Only the customer can accept a sent document".into()));
    }
    if existing.0 != "DRAFT" && (payload.title.is_some() || payload.version.is_some() || payload.content_markdown.is_some() || payload.status == Some(DocumentStatus::Draft)) {
        return Err(AppError::Conflict("Create a new draft revision to change a sent or archived document".into()));
    }
    if let Some(next_status) = payload.status {
        let current = DocumentStatus::from_str(&existing.0)?;
        validate_document_status_transition(current, next_status)?;
    }

    let sent_at = matches!(payload.status, Some(DocumentStatus::Sent));
    let signed_at = matches!(payload.status, Some(DocumentStatus::Signed));

    let doc: ProjectDocument = sqlx::query_as(
        "UPDATE project_documents
         SET title = COALESCE($2, title),
             version = COALESCE($3, version),
             status = COALESCE($4, status),
             content_markdown = COALESCE($5, content_markdown),
             client_visible = COALESCE($6, client_visible),
             sent_at = CASE WHEN $7 THEN COALESCE(sent_at, now()) ELSE sent_at END,
             signed_at = CASE WHEN $8 THEN COALESCE(signed_at, now()) ELSE signed_at END,
             r2_pdf_key = NULL,
             updated_at = now()
         WHERE id = $1
         RETURNING id, project_id, client_id, doc_type, title, version, status, content_markdown, parent_document_id,
                   r2_pdf_key, client_visible, sent_at, signed_at, created_at, updated_at",
    )
    .bind(id)
    .bind(payload.title)
    .bind(payload.version)
    .bind(payload.status.map(|s| s.as_str()))
    .bind(payload.content_markdown)
    .bind(payload.client_visible)
    .bind(sent_at)
    .bind(signed_at)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(doc))
}

pub async fn delete_document(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let res = sqlx::query("DELETE FROM project_documents WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn render_document_pdf(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, AppError> {
    let bytes = build_document_pdf_bytes(&mut *state.db.acquire().await?, id).await?;
    crate::storage::persist_pdf(&state.db, state.pdf_store.as_ref(), "documents", id, &bytes)
        .await?;
    Ok((
        StatusCode::OK,
        [(header::CONTENT_TYPE, "application/pdf")],
        bytes,
    ))
}

pub async fn build_document_pdf_bytes(db: &mut sqlx::PgConnection, id: Uuid) -> Result<Vec<u8>, AppError> {
    let snapshot: Option<Vec<u8>> = sqlx::query_scalar("SELECT signed_pdf FROM project_documents WHERE id = $1")
        .bind(id).fetch_one(&mut *db).await?;
    if let Some(bytes) = snapshot { return Ok(bytes); }
    #[derive(FromRow)]
    struct DocPdfRow {
        title: String,
        doc_type: String,
        version: String,
        content_markdown: String,
        client_name: String,
        project_code: String,
        project_title: String,
        brand_name: String,
    }

    let row: DocPdfRow = sqlx::query_as(
        "SELECT d.title, d.doc_type, d.version, d.content_markdown,
                c.name AS client_name, p.code AS project_code, p.title AS project_title,
                ws.brand_name
         FROM project_documents d
         JOIN clients c ON c.id = d.client_id
         JOIN projects p ON p.id = d.project_id
         JOIN workspace_settings ws ON ws.id = 1
         WHERE d.id = $1",
    )
    .bind(id)
    .fetch_optional(&mut *db)
    .await?
    .ok_or(AppError::NotFound)?;

    generate_document_pdf(&DocumentPdfData {
        brand_name: row.brand_name,
        title: row.title,
        doc_type: row.doc_type,
        version: row.version,
        client_name: row.client_name,
        project_code: row.project_code,
        project_title: row.project_title,
        content_markdown: row.content_markdown,
    })
}


async fn validate_milestone(db: &sqlx::PgPool, project_id: Uuid, milestone_id: Option<Uuid>) -> Result<(), AppError> {
    if let Some(milestone_id) = milestone_id {
        let valid: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM milestones WHERE id = $1 AND project_id = $2)")
            .bind(milestone_id).bind(project_id).fetch_one(db).await?;
        if !valid { return Err(AppError::BadRequest("Milestone must belong to this project".into())); }
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RevisionRequest { pub version: String }

pub async fn revise_document(State(state): State<AppState>, admin: AdminUser, Path(id): Path<Uuid>, Json(payload): Json<RevisionRequest>)
    -> Result<(StatusCode, Json<ProjectDocument>), AppError> {
    if payload.version.trim().is_empty() { return Err(AppError::BadRequest("Version is required".into())); }
    let mut tx = state.db.begin().await?;
    let old: (Uuid, String) = sqlx::query_as("SELECT client_id, version FROM project_documents WHERE id = $1 FOR UPDATE")
        .bind(id).fetch_one(&mut *tx).await?;
    if old.1 == payload.version.trim() { return Err(AppError::BadRequest("Choose a different version label".into())); }
    let doc: ProjectDocument = sqlx::query_as(
        "INSERT INTO project_documents(project_id,client_id,doc_type,title,version,content_markdown,parent_document_id)
         SELECT project_id,client_id,doc_type,title,$2,content_markdown,id FROM project_documents WHERE id = $1
         RETURNING id, project_id, client_id, doc_type, title, version, status, content_markdown, parent_document_id,
            r2_pdf_key,client_visible,sent_at,signed_at,created_at,updated_at")
        .bind(id).bind(payload.version.trim()).fetch_one(&mut *tx).await?;
    sqlx::query("INSERT INTO activity_logs(actor_user_id,client_id,entity_type,entity_id,action,metadata_json) VALUES($1,$2,'DOCUMENT',$3,'DOCUMENT_REVISION_CREATED',$4)")
        .bind(admin.user_id).bind(old.0).bind(doc.id).bind(json!({"previous_document_id":id,"version":doc.version}))
        .execute(&mut *tx).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(doc)))
}
