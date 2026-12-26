use peryton_core::parse_vault_key;
use std::env;

#[derive(Clone)]
pub struct Config {
    pub database_url: String,
    pub jwt_secret: String,
    pub vault_key: [u8; 32],
    pub port: u16,
    pub cors_origin: String,
    pub cookie_secure: bool,
    pub cookie_same_site_none: bool,
    pub run_migrations: bool,
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let database_url =
            env::var("DATABASE_URL").map_err(|_| "DATABASE_URL must be set".to_string())?;
        let jwt_secret =
            env::var("JWT_SECRET").map_err(|_| "JWT_SECRET must be set".to_string())?;
        if jwt_secret.len() < 32 {
            return Err("JWT_SECRET must be at least 32 characters".to_string());
        }
        let vault_hex = env::var("VAULT_ENCRYPTION_KEY")
            .map_err(|_| "VAULT_ENCRYPTION_KEY must be set".to_string())?;
        let vault_key = parse_vault_key(&vault_hex).map_err(|e| e.to_string())?;

        let port = env::var("PORT")
            .ok()
            .and_then(|p| p.parse().ok())
            .unwrap_or(8080);
        let cors_origin =
            env::var("CORS_ORIGIN").unwrap_or_else(|_| "http://localhost:5173".to_string());
        let cookie_secure = env::var("COOKIE_SECURE")
            .map(|v| v == "true" || v == "1")
            .unwrap_or_else(|_| cors_origin.starts_with("https://"));
        if cookie_secure {
            if jwt_secret.starts_with("replace-with-") {
                return Err("JWT_SECRET must not use the example placeholder in secure mode".to_string());
            }
            if vault_key == [0u8; 32] {
                return Err("VAULT_ENCRYPTION_KEY must not be all zeros in secure mode".to_string());
            }
        }
        let cookie_same_site_none = env::var("COOKIE_SAME_SITE")
            .map(|v| v.eq_ignore_ascii_case("none"))
            .unwrap_or(false);
        if cookie_same_site_none && !cookie_secure {
            return Err("COOKIE_SAME_SITE=none requires COOKIE_SECURE=true".to_string());
        }
        let run_migrations = env::var("RUN_MIGRATIONS")
            .map(|v| v == "true" || v == "1")
            .unwrap_or(false);

        Ok(Self {
            database_url,
            jwt_secret,
            vault_key,
            port,
            cors_origin,
            cookie_secure,
            cookie_same_site_none,
            run_migrations,
        })
    }
}
