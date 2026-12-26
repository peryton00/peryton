use crate::{audit::log_activity, auth::AdminUser, error::AppError, state::AppState};
use axum::{extract::State, Json};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Serialize, FromRow)]
pub struct ActivityLog {
    id: Uuid,
    actor_user_id: Option<Uuid>,
    client_id: Option<Uuid>,
    entity_type: String,
    entity_id: Option<Uuid>,
    action: String,
    metadata_json: serde_json::Value,
    created_at: DateTime<Utc>,
}

pub async fn activity_logs(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Result<Json<Vec<ActivityLog>>, AppError> {
    Ok(Json(sqlx::query_as(
        "SELECT id, actor_user_id, client_id, entity_type, entity_id, action, metadata_json, created_at
         FROM activity_logs ORDER BY created_at DESC, id DESC LIMIT 100",
    ).fetch_all(&state.db).await?))
}

#[derive(Serialize, FromRow)]
pub struct WorkspaceSettings {
    pub id: i16,
    pub brand_name: String,
    pub owner_name: String,
    pub owner_email: String,
    pub business_address: Option<String>,
    pub tax_label: Option<String>,
    pub tax_id: Option<String>,
    pub default_currency: String,
    pub default_tax_bps: i32,
    pub invoice_prefix: String,
    pub default_terms_markdown: Option<String>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UpdateSettingsRequest {
    pub brand_name: Option<String>,
    pub owner_name: Option<String>,
    pub owner_email: Option<String>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub business_address: Option<Option<String>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub tax_label: Option<Option<String>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub tax_id: Option<Option<String>>,
    pub default_currency: Option<String>,
    pub default_tax_bps: Option<i32>,
    pub invoice_prefix: Option<String>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub default_terms_markdown: Option<Option<String>>,
}

pub async fn get_settings(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Result<Json<WorkspaceSettings>, AppError> {
    let settings: WorkspaceSettings = sqlx::query_as(
        "SELECT id, brand_name, owner_name, owner_email, business_address, tax_label, tax_id,
                trim(default_currency) AS default_currency, default_tax_bps, invoice_prefix,
                default_terms_markdown, updated_at
         FROM workspace_settings WHERE id = 1",
    )
    .fetch_one(&state.db)
    .await?;

    Ok(Json(settings))
}

pub async fn update_settings(
    State(state): State<AppState>,
    admin: AdminUser,
    Json(payload): Json<UpdateSettingsRequest>,
) -> Result<Json<WorkspaceSettings>, AppError> {
    if let Some(bps) = payload.default_tax_bps {
        if !(0..=100_000).contains(&bps) {
            return Err(AppError::BadRequest(
                "default_tax_bps must be between 0 and 100000".into(),
            ));
        }
    }
    if let Some(ref curr) = payload.default_currency {
        if curr.trim().len() != 3 {
            return Err(AppError::BadRequest(
                "default_currency must be a 3-letter ISO-4217 code".into(),
            ));
        }
    }

    let updated: WorkspaceSettings = sqlx::query_as(
        "UPDATE workspace_settings
         SET brand_name = COALESCE($1, brand_name),
             owner_name = COALESCE($2, owner_name),
             owner_email = COALESCE($3, owner_email),
             business_address = CASE WHEN $11 THEN $4 ELSE business_address END,
             tax_label = CASE WHEN $12 THEN $5 ELSE tax_label END,
             tax_id = CASE WHEN $13 THEN $6 ELSE tax_id END,
             default_currency = COALESCE($7, default_currency),
             default_tax_bps = COALESCE($8, default_tax_bps),
             invoice_prefix = COALESCE($9, invoice_prefix),
             default_terms_markdown = CASE WHEN $14 THEN $10 ELSE default_terms_markdown END,
             updated_at = now()
         WHERE id = 1
         RETURNING id, brand_name, owner_name, owner_email, business_address, tax_label, tax_id,
                   trim(default_currency) AS default_currency, default_tax_bps, invoice_prefix,
                   default_terms_markdown, updated_at",
    )
    .bind(payload.brand_name)
    .bind(payload.owner_name)
    .bind(payload.owner_email)
    .bind(payload.business_address.clone().flatten())
    .bind(payload.tax_label.clone().flatten())
    .bind(payload.tax_id.clone().flatten())
    .bind(payload.default_currency.map(|c| c.trim().to_uppercase()))
    .bind(payload.default_tax_bps)
    .bind(payload.invoice_prefix)
    .bind(payload.default_terms_markdown.clone().flatten())
    .bind(payload.business_address.is_some())
    .bind(payload.tax_label.is_some())
    .bind(payload.tax_id.is_some())
    .bind(payload.default_terms_markdown.is_some())
    .fetch_one(&state.db)
    .await?;

    log_activity(
        &state.db,
        Some(admin.user_id),
        None,
        "WORKSPACE_SETTINGS",
        None,
        "SETTINGS_UPDATED",
        json!({ "default_currency": updated.default_currency }),
    )
    .await;

    Ok(Json(updated))
}
