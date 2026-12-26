use crate::{
    audit::log_activity,
    auth::{hash_password, AdminUser},
    error::AppError,
    state::AppState,
};
use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, Utc};
use peryton_core::{decrypt_secret, encrypt_secret, ClientStatus};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Serialize, FromRow)]
pub struct Client {
    pub id: Uuid,
    pub name: String,
    pub company: Option<String>,
    pub email: String,
    pub phone: Option<String>,
    pub timezone: Option<String>,
    pub currency: Option<String>,
    pub billing_address: Option<String>,
    pub status: String,
    pub internal_notes: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateClientRequest {
    pub name: String,
    pub company: Option<String>,
    pub email: String,
    pub phone: Option<String>,
    pub timezone: Option<String>,
    pub currency: Option<String>,
    pub billing_address: Option<String>,
    pub status: Option<ClientStatus>,
    pub internal_notes: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UpdateClientRequest {
    pub name: Option<String>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub company: Option<Option<String>>,
    pub email: Option<String>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub phone: Option<Option<String>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub timezone: Option<Option<String>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub currency: Option<Option<String>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub billing_address: Option<Option<String>>,
    pub status: Option<ClientStatus>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub internal_notes: Option<Option<String>>,
}

#[derive(Serialize, FromRow)]
pub struct CredentialSummary {
    pub id: Uuid,
    pub client_id: Uuid,
    pub label: String,
    pub url: Option<String>,
    pub username: Option<String>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateCredentialRequest {
    pub label: String,
    pub url: Option<String>,
    pub username: Option<String>,
    pub secret: String,
}

#[derive(Serialize)]
pub struct RevealedCredential {
    pub id: Uuid,
    pub label: String,
    pub url: Option<String>,
    pub username: Option<String>,
    pub secret: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct InvitePortalUserRequest {
    pub email: Option<String>,
    pub password: String,
}

#[derive(Serialize)]
pub struct InvitedUserResponse {
    pub user_id: Uuid,
    pub email: String,
    pub client_id: Uuid,
}

// ponytail: unpaginated list (ceiling ~1k rows); add ?cursor=&limit= when agency scale grows.
pub async fn list_clients(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Result<Json<Vec<Client>>, AppError> {
    let rows: Vec<Client> = sqlx::query_as(
        "SELECT id, name, company, email, phone, timezone, trim(currency) AS currency,
                billing_address, status, internal_notes, created_at, updated_at
         FROM clients ORDER BY created_at DESC",
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(rows))
}

pub async fn create_client(
    State(state): State<AppState>,
    admin: AdminUser,
    Json(payload): Json<CreateClientRequest>,
) -> Result<(StatusCode, Json<Client>), AppError> {
    let status = payload.status.unwrap_or(ClientStatus::Lead);
    let client: Client = sqlx::query_as(
        "INSERT INTO clients (name, company, email, phone, timezone, currency, billing_address, status, internal_notes)
         VALUES ($1, $2, $3, $4, COALESCE($5, 'UTC'), $6, $7, $8, $9)
         RETURNING id, name, company, email, phone, timezone, trim(currency) AS currency,
                   billing_address, status, internal_notes, created_at, updated_at",
    )
    .bind(payload.name)
    .bind(payload.company)
    .bind(payload.email)
    .bind(payload.phone)
    .bind(payload.timezone)
    .bind(payload.currency.map(|c| c.trim().to_uppercase()))
    .bind(payload.billing_address)
    .bind(status.as_str())
    .bind(payload.internal_notes)
    .fetch_one(&state.db)
    .await?;

    log_activity(
        &state.db,
        Some(admin.user_id),
        Some(client.id),
        "CLIENT",
        Some(client.id),
        "CLIENT_CREATED",
        json!({ "name": client.name }),
    )
    .await;

    Ok((StatusCode::CREATED, Json(client)))
}

pub async fn get_client(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
) -> Result<Json<Client>, AppError> {
    let client: Client = sqlx::query_as(
        "SELECT id, name, company, email, phone, timezone, trim(currency) AS currency,
                billing_address, status, internal_notes, created_at, updated_at
         FROM clients WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(Json(client))
}

pub async fn update_client(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateClientRequest>,
) -> Result<Json<Client>, AppError> {
    let client: Client = sqlx::query_as(
        "UPDATE clients
         SET name = COALESCE($2, name),
             company = CASE WHEN $11 THEN $3 ELSE company END,
             email = COALESCE($4, email),
             phone = CASE WHEN $12 THEN $5 ELSE phone END,
             timezone = CASE WHEN $13 THEN $6 ELSE timezone END,
             currency = CASE WHEN $14 THEN $7 ELSE currency END,
             billing_address = CASE WHEN $15 THEN $8 ELSE billing_address END,
             status = COALESCE($9, status),
             internal_notes = CASE WHEN $16 THEN $10 ELSE internal_notes END,
             updated_at = now()
         WHERE id = $1
         RETURNING id, name, company, email, phone, timezone, trim(currency) AS currency,
                   billing_address, status, internal_notes, created_at, updated_at",
    )
    .bind(id)
    .bind(payload.name)
    .bind(payload.company.clone().flatten())
    .bind(payload.email)
    .bind(payload.phone.clone().flatten())
    .bind(payload.timezone.clone().flatten())
    .bind(payload.currency.clone().flatten().map(|c| c.trim().to_uppercase()))
    .bind(payload.billing_address.clone().flatten())
    .bind(payload.status.map(|s| s.as_str()))
    .bind(payload.internal_notes.clone().flatten())
    .bind(payload.company.is_some())
    .bind(payload.phone.is_some())
    .bind(payload.timezone.is_some())
    .bind(payload.currency.is_some())
    .bind(payload.billing_address.is_some())
    .bind(payload.internal_notes.is_some())
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;

    Ok(Json(client))
}

pub async fn delete_client(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let res = sqlx::query("DELETE FROM clients WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_credentials(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(client_id): Path<Uuid>,
) -> Result<Json<Vec<CredentialSummary>>, AppError> {
    let rows: Vec<CredentialSummary> = sqlx::query_as(
        "SELECT id, client_id, label, url, username, updated_at
         FROM client_credentials WHERE client_id = $1 ORDER BY updated_at DESC",
    )
    .bind(client_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(rows))
}

pub async fn create_credential(
    State(state): State<AppState>,
    admin: AdminUser,
    Path(client_id): Path<Uuid>,
    Json(payload): Json<CreateCredentialRequest>,
) -> Result<(StatusCode, Json<CredentialSummary>), AppError> {
    let (ciphertext, nonce) = encrypt_secret(&state.config.vault_key, &payload.secret)?;

    let cred: CredentialSummary = sqlx::query_as(
        "INSERT INTO client_credentials (client_id, label, url, username, encrypted_secret, nonce)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, client_id, label, url, username, updated_at",
    )
    .bind(client_id)
    .bind(payload.label)
    .bind(payload.url)
    .bind(payload.username)
    .bind(ciphertext)
    .bind(nonce)
    .fetch_one(&state.db)
    .await?;

    log_activity(
        &state.db,
        Some(admin.user_id),
        Some(client_id),
        "CREDENTIAL",
        Some(cred.id),
        "CREDENTIAL_CREATED",
        json!({ "label": cred.label }),
    )
    .await;

    Ok((StatusCode::CREATED, Json(cred)))
}

pub async fn reveal_credential(
    State(state): State<AppState>,
    admin: AdminUser,
    Path(id): Path<Uuid>,
) -> Result<Json<RevealedCredential>, AppError> {
    #[derive(FromRow)]
    struct VaultRow {
        id: Uuid,
        client_id: Uuid,
        label: String,
        url: Option<String>,
        username: Option<String>,
        encrypted_secret: Vec<u8>,
        nonce: Vec<u8>,
    }

    let row: VaultRow = sqlx::query_as(
        "SELECT id, client_id, label, url, username, encrypted_secret, nonce
         FROM client_credentials WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;

    let secret = decrypt_secret(&state.config.vault_key, &row.encrypted_secret, &row.nonce)?;

    log_activity(
        &state.db,
        Some(admin.user_id),
        Some(row.client_id),
        "CREDENTIAL",
        Some(row.id),
        "CREDENTIAL_REVEALED",
        json!({ "label": row.label }),
    )
    .await;

    Ok(Json(RevealedCredential {
        id: row.id,
        label: row.label,
        url: row.url,
        username: row.username,
        secret,
    }))
}

pub async fn delete_credential(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    let res = sqlx::query("DELETE FROM client_credentials WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn invite_portal_user(
    State(state): State<AppState>,
    admin: AdminUser,
    Path(client_id): Path<Uuid>,
    Json(payload): Json<InvitePortalUserRequest>,
) -> Result<(StatusCode, Json<InvitedUserResponse>), AppError> {
    if payload.password.len() < 8 {
        return Err(AppError::BadRequest(
            "password must be at least 8 characters".into(),
        ));
    }

    let client_email: (String,) = sqlx::query_as("SELECT email FROM clients WHERE id = $1")
        .bind(client_id)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;

    let email = payload
        .email
        .unwrap_or(client_email.0)
        .trim()
        .to_lowercase();
    let password_hash = hash_password(&payload.password)?;

    let user_id: (Uuid,) = sqlx::query_as(
        "INSERT INTO users (email, password_hash, role, client_id)
         VALUES ($1, $2, 'CLIENT', $3)
         ON CONFLICT (email) DO UPDATE
           SET password_hash = EXCLUDED.password_hash,
               is_active = true
           WHERE users.role = 'CLIENT' AND users.client_id = EXCLUDED.client_id
         RETURNING id",
    )
    .bind(&email)
    .bind(password_hash)
    .bind(client_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::Conflict("email is already used by another account".into()))?;

    log_activity(
        &state.db,
        Some(admin.user_id),
        Some(client_id),
        "USER",
        Some(user_id.0),
        "CLIENT_PORTAL_INVITED",
        json!({ "email": email }),
    )
    .await;

    Ok((
        StatusCode::CREATED,
        Json(InvitedUserResponse {
            user_id: user_id.0,
            email,
            client_id,
        }),
    ))
}
