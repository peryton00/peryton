use crate::{
    audit::log_activity,
    auth::{
        create_access_token, generate_refresh_token, hash_password, hash_refresh_token,
        verify_password, AuthUser, ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME, REFRESH_TOKEN_DAYS,
    },
    error::AppError,
    state::AppState,
};
use axum::{extract::State, http::StatusCode, Json};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use chrono::{Duration, Utc};
use peryton_core::UserRole;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use std::str::FromStr;
use uuid::Uuid;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RefreshRequest {
    pub refresh_token: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LogoutRequest {
    pub refresh_token: Option<String>,
}

#[derive(Serialize)]
pub struct AuthResponse {
    pub access_token: String,
    pub refresh_token: String,
    pub user: UserProfile,
}

#[derive(Serialize)]
pub struct UserProfile {
    pub id: Uuid,
    pub email: String,
    pub role: UserRole,
    pub client_id: Option<Uuid>,
}

#[derive(FromRow)]
struct UserRow {
    id: Uuid,
    email: String,
    password_hash: String,
    role: String,
    client_id: Option<Uuid>,
    is_active: bool,
    auth_version: i64,
}

fn build_access_cookie(token: String, secure: bool, same_site_none: bool) -> Cookie<'static> {
    Cookie::build((ACCESS_COOKIE_NAME, token))
        .http_only(true)
        .secure(secure)
        .same_site(if same_site_none { SameSite::None } else { SameSite::Lax })
        .path("/")
        .build()
}

fn build_refresh_cookie(token: String, secure: bool, same_site_none: bool) -> Cookie<'static> {
    Cookie::build((REFRESH_COOKIE_NAME, token))
        .http_only(true)
        .secure(secure)
        .same_site(if same_site_none { SameSite::None } else { SameSite::Lax })
        .path("/api/v1/auth")
        .max_age(time::Duration::days(REFRESH_TOKEN_DAYS))
        .build()
}

pub async fn login(
    State(state): State<AppState>,
    headers: axum::http::HeaderMap,
    jar: CookieJar,
    Json(payload): Json<LoginRequest>,
) -> Result<(CookieJar, Json<AuthResponse>), AppError> {
    check_ip_rate_limit(&headers)?;
    let email = payload.email.trim().to_lowercase();
    if email.len() > 320 || payload.password.len() > 1024 {
        return Err(AppError::BadRequest("invalid login input length".into()));
    }
    sqlx::query("DELETE FROM login_attempts WHERE window_start < now() - interval '15 minutes'")
        .execute(&state.db)
        .await?;
    let attempts: i32 = sqlx::query_scalar(
        "INSERT INTO login_attempts(email, attempts, window_start) VALUES ($1, 1, now())
         ON CONFLICT(email) DO UPDATE SET attempts = login_attempts.attempts + 1 RETURNING attempts",
    ).bind(&email).fetch_one(&state.db).await?;
    if attempts > 10 {
        return Err(AppError::TooManyRequests);
    }
    let user: UserRow = sqlx::query_as(
        "SELECT id, email, password_hash, role, client_id, is_active, auth_version FROM users WHERE lower(email) = $1",
    )
    .bind(&email)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::Unauthorized)?;

    if !user.is_active || !verify_password(&payload.password, &user.password_hash)? {
        return Err(AppError::Unauthorized);
    }
    sqlx::query("DELETE FROM login_attempts WHERE email = $1")
        .bind(&email)
        .execute(&state.db)
        .await?;

    let role = UserRole::from_str(&user.role)?;
    let access_token = create_access_token(
        user.id,
        role,
        user.client_id,
        &state.config.jwt_secret,
        user.auth_version,
    )?;
    let (raw_refresh, refresh_hash) = generate_refresh_token();
    let expires_at = Utc::now() + Duration::days(REFRESH_TOKEN_DAYS);

    sqlx::query("INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)")
        .bind(user.id)
        .bind(&refresh_hash)
        .bind(expires_at)
        .execute(&state.db)
        .await?;

    log_activity(
        &state.db,
        Some(user.id),
        user.client_id,
        "USER",
        Some(user.id),
        "USER_LOGIN",
        json!({ "role": role.as_str() }),
    )
    .await;

    let cookie = build_access_cookie(
        access_token.clone(),
        state.config.cookie_secure,
        state.config.cookie_same_site_none,
    );
    Ok((
        jar.add(cookie).add(build_refresh_cookie(
            raw_refresh.clone(),
            state.config.cookie_secure,
            state.config.cookie_same_site_none,
        )),
        Json(AuthResponse {
            access_token,
            refresh_token: raw_refresh,
            user: UserProfile {
                id: user.id,
                email: user.email,
                role,
                client_id: user.client_id,
            },
        }),
    ))
}

// ponytail: in-memory per-IP login window (ceiling 2,048 active IPs / single instance); move to Redis/DB if horizontally scaled.
fn check_ip_rate_limit(headers: &axum::http::HeaderMap) -> Result<(), AppError> {
    use std::{collections::HashMap, sync::{Mutex, OnceLock}, time::Instant};
    static IP_BUCKETS: OnceLock<Mutex<HashMap<String, (u32, Instant)>>> = OnceLock::new();
    let ip = headers
        .get("x-forwarded-for")
        .or_else(|| headers.get("x-real-ip"))
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "direct".to_string());
    if ip == "direct" {
        return Ok(());
    }
    let map = IP_BUCKETS.get_or_init(|| Mutex::new(HashMap::new()));
    let mut guard = map.lock().unwrap_or_else(|e| e.into_inner());
    let now = Instant::now();
    let window = std::time::Duration::from_secs(900);
    if guard.len() >= 2048 {
        guard.retain(|_, (_, ts)| now.duration_since(*ts) < window);
    }
    let entry = guard.entry(ip).or_insert((0, now));
    if now.duration_since(entry.1) >= window {
        *entry = (1, now);
    } else {
        entry.0 += 1;
    }
    if entry.0 > 25 {
        return Err(AppError::TooManyRequests);
    }
    Ok(())
}

pub async fn refresh(
    State(state): State<AppState>,
    jar: CookieJar,
    payload: Option<Json<RefreshRequest>>,
) -> Result<(CookieJar, Json<AuthResponse>), AppError> {
    let raw = payload
        .map(|Json(p)| p.refresh_token)
        .or_else(|| jar.get(REFRESH_COOKIE_NAME).map(|c| c.value().to_owned()))
        .ok_or(AppError::Unauthorized)?;
    let old_hash = hash_refresh_token(&raw);

    let mut tx = state.db.begin().await?;

    #[derive(FromRow)]
    struct RefreshRow {
        id: Uuid,
        user_id: Uuid,
        expires_at: chrono::DateTime<Utc>,
        revoked_at: Option<chrono::DateTime<Utc>>,
    }

    let token_row: RefreshRow = sqlx::query_as(
        "SELECT id, user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE",
    )
    .bind(&old_hash)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(AppError::Unauthorized)?;

    if token_row.revoked_at.is_some() || token_row.expires_at <= Utc::now() {
        return Err(AppError::Unauthorized);
    }

    sqlx::query("UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1")
        .bind(token_row.id)
        .execute(&mut *tx)
        .await?;

    let user: UserRow = sqlx::query_as(
        "SELECT id, email, password_hash, role, client_id, is_active, auth_version FROM users WHERE id = $1",
    )
    .bind(token_row.user_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(AppError::Unauthorized)?;

    if !user.is_active {
        return Err(AppError::Unauthorized);
    }

    let role = UserRole::from_str(&user.role)?;
    let access_token = create_access_token(
        user.id,
        role,
        user.client_id,
        &state.config.jwt_secret,
        user.auth_version,
    )?;
    let (raw_refresh, new_hash) = generate_refresh_token();
    let expires_at = Utc::now() + Duration::days(REFRESH_TOKEN_DAYS);

    sqlx::query("INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)")
        .bind(user.id)
        .bind(&new_hash)
        .bind(expires_at)
        .execute(&mut *tx)
        .await?;

    tx.commit().await?;

    let cookie = build_access_cookie(
        access_token.clone(),
        state.config.cookie_secure,
        state.config.cookie_same_site_none,
    );
    Ok((
        jar.add(cookie).add(build_refresh_cookie(
            raw_refresh.clone(),
            state.config.cookie_secure,
            state.config.cookie_same_site_none,
        )),
        Json(AuthResponse {
            access_token,
            refresh_token: raw_refresh,
            user: UserProfile {
                id: user.id,
                email: user.email,
                role,
                client_id: user.client_id,
            },
        }),
    ))
}

pub async fn logout(
    State(state): State<AppState>,
    jar: CookieJar,
    payload: Option<Json<LogoutRequest>>,
) -> Result<(CookieJar, StatusCode), AppError> {
    let raw = payload
        .and_then(|Json(req)| req.refresh_token)
        .or_else(|| jar.get(REFRESH_COOKIE_NAME).map(|c| c.value().to_owned()));
    if let Some(raw) = raw {
        let hash = hash_refresh_token(&raw);
        sqlx::query("UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL")
                .bind(hash)
                .execute(&state.db)
                .await?;
    }

    let removal = Cookie::build((ACCESS_COOKIE_NAME, "")).path("/").build();
    let refresh_removal = Cookie::build((REFRESH_COOKIE_NAME, ""))
        .path("/api/v1/auth")
        .build();
    Ok((
        jar.remove(removal).remove(refresh_removal),
        StatusCode::NO_CONTENT,
    ))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ChangePasswordRequest {
    current_password: String,
    new_password: String,
}

pub async fn change_password(
    State(state): State<AppState>,
    auth: AuthUser,
    jar: CookieJar,
    Json(payload): Json<ChangePasswordRequest>,
) -> Result<(CookieJar, StatusCode), AppError> {
    if !(8..=1024).contains(&payload.new_password.len()) {
        return Err(AppError::BadRequest(
            "new password must be 8–1024 bytes".into(),
        ));
    }
    let mut tx = state.db.begin().await?;
    let old: String =
        sqlx::query_scalar("SELECT password_hash FROM users WHERE id = $1 FOR UPDATE")
            .bind(auth.user_id)
            .fetch_one(&mut *tx)
            .await?;
    if !verify_password(&payload.current_password, &old)? {
        return Err(AppError::Unauthorized);
    }
    let hash = hash_password(&payload.new_password)?;
    sqlx::query("UPDATE users SET password_hash = $2, password_changed_at = now(), auth_version = auth_version + 1 WHERE id = $1")
        .bind(auth.user_id).bind(hash).execute(&mut *tx).await?;
    sqlx::query(
        "UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
    )
    .bind(auth.user_id)
    .execute(&mut *tx)
    .await?;
    sqlx::query("INSERT INTO activity_logs(actor_user_id, entity_type, entity_id, action) VALUES ($1, 'USER', $1, 'PASSWORD_CHANGED')")
        .bind(auth.user_id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok((
        jar.remove(Cookie::build((ACCESS_COOKIE_NAME, "")).path("/").build())
            .remove(
                Cookie::build((REFRESH_COOKIE_NAME, ""))
                    .path("/api/v1/auth")
                    .build(),
            ),
        StatusCode::NO_CONTENT,
    ))
}

pub async fn me(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<UserProfile>, AppError> {
    let row: (Uuid, String, String, Option<Uuid>) = sqlx::query_as(
        "SELECT id, email, role, client_id FROM users WHERE id = $1 AND is_active = true",
    )
    .bind(auth.user_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::Unauthorized)?;

    Ok(Json(UserProfile {
        id: row.0,
        email: row.1,
        role: UserRole::from_str(&row.2)?,
        client_id: row.3,
    }))
}
