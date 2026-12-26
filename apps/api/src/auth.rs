use crate::{error::AppError, state::AppState};
use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    async_trait,
    extract::FromRequestParts,
    http::{header::AUTHORIZATION, request::Parts},
};
use axum_extra::extract::CookieJar;
use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use peryton_core::UserRole;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

pub const ACCESS_COOKIE_NAME: &str = "peryton_access";
pub const REFRESH_COOKIE_NAME: &str = "peryton_refresh";
pub const ACCESS_TOKEN_MINUTES: i64 = 15;
pub const REFRESH_TOKEN_DAYS: i64 = 30;

#[derive(Debug, Serialize, Deserialize)]
pub struct Claims {
    pub sub: Uuid,
    pub role: UserRole,
    pub client_id: Option<Uuid>,
    pub exp: usize,
    pub iat: usize,
    #[serde(default)]
    pub auth_version: i64,
}

pub fn hash_password(password: &str) -> Result<String, AppError> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| AppError::Internal(format!("password hash error: {e}")))
}

pub fn verify_password(password: &str, hash: &str) -> Result<bool, AppError> {
    let parsed = PasswordHash::new(hash)
        .map_err(|e| AppError::Internal(format!("invalid stored password hash: {e}")))?;
    Ok(Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok())
}

pub fn create_access_token(
    user_id: Uuid,
    role: UserRole,
    client_id: Option<Uuid>,
    secret: &str,
    auth_version: i64,
) -> Result<String, AppError> {
    let now = Utc::now();
    let exp = now + Duration::minutes(ACCESS_TOKEN_MINUTES);
    let claims = Claims {
        sub: user_id,
        role,
        client_id,
        iat: now.timestamp() as usize,
        exp: exp.timestamp() as usize,
        auth_version,
    };
    encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|e| AppError::Internal(format!("jwt encode error: {e}")))
}

pub fn verify_access_token(token: &str, secret: &str) -> Result<Claims, AppError> {
    decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &Validation::default(),
    )
    .map(|data| data.claims)
    .map_err(|_| AppError::Unauthorized)
}

pub fn generate_refresh_token() -> (String, String) {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    let raw = hex::encode(bytes);
    let hashed = hash_refresh_token(&raw);
    (raw, hashed)
}

pub fn hash_refresh_token(raw: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(raw.as_bytes());
    hex::encode(hasher.finalize())
}

fn extract_bearer_or_cookie(parts: &Parts) -> Option<String> {
    if let Some(auth) = parts
        .headers
        .get(AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
    {
        if let Some(token) = auth.strip_prefix("Bearer ") {
            return Some(token.trim().to_string());
        }
    }
    let jar = CookieJar::from_headers(&parts.headers);
    jar.get(ACCESS_COOKIE_NAME).map(|c| c.value().to_string())
}

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user_id: Uuid,
    pub role: UserRole,
    pub client_id: Option<Uuid>,
}

#[derive(Debug, Clone)]
pub struct AdminUser {
    pub user_id: Uuid,
}

#[derive(Debug, Clone)]
pub struct ClientUser {
    #[allow(dead_code)]
    pub user_id: Uuid,
    pub client_id: Uuid,
}

#[async_trait]
impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let token = extract_bearer_or_cookie(parts).ok_or(AppError::Unauthorized)?;
        let claims = verify_access_token(&token, &state.config.jwt_secret)?;
        let valid: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM users WHERE id = $1 AND is_active = true AND role = $2
             AND client_id IS NOT DISTINCT FROM $3
             AND auth_version = $4)",
        )
        .bind(claims.sub)
        .bind(claims.role.as_str())
        .bind(claims.client_id)
        .bind(claims.auth_version)
        .fetch_one(&state.db)
        .await?;
        if !valid {
            return Err(AppError::Unauthorized);
        }
        Ok(Self {
            user_id: claims.sub,
            role: claims.role,
            client_id: claims.client_id,
        })
    }
}

#[async_trait]
impl FromRequestParts<AppState> for AdminUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let auth = AuthUser::from_request_parts(parts, state).await?;
        if auth.role != UserRole::Admin {
            return Err(AppError::Forbidden);
        }
        Ok(Self {
            user_id: auth.user_id,
        })
    }
}

#[async_trait]
impl FromRequestParts<AppState> for ClientUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let auth = AuthUser::from_request_parts(parts, state).await?;
        if auth.role != UserRole::Client {
            return Err(AppError::Forbidden);
        }
        let client_id = auth.client_id.ok_or(AppError::Forbidden)?;
        Ok(Self {
            user_id: auth.user_id,
            client_id,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn password_hash_and_verify() {
        let hash = hash_password("correct-horse-battery-staple").unwrap();
        assert!(verify_password("correct-horse-battery-staple", &hash).unwrap());
        assert!(!verify_password("wrong-password", &hash).unwrap());
    }

    #[test]
    fn jwt_roundtrip_and_claims() {
        let secret = "super-secret-jwt-key-at-least-32-bytes";
        let uid = Uuid::new_v4();
        let cid = Uuid::new_v4();
        let token = create_access_token(uid, UserRole::Client, Some(cid), secret, 0).unwrap();
        let claims = verify_access_token(&token, secret).unwrap();
        assert_eq!(claims.sub, uid);
        assert_eq!(claims.role, UserRole::Client);
        assert_eq!(claims.client_id, Some(cid));
    }
}
