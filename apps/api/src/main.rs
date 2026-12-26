mod audit;
mod auth;
mod config;
mod error;
mod pdf;
mod patch;
mod routes;
mod state;
mod storage;

use crate::{config::Config, routes::api_router, state::AppState};
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use std::{net::SocketAddr, str::FromStr, sync::Arc};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info,peryton_api=debug".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = Arc::new(Config::from_env().expect("invalid configuration"));

    let connect_options = PgConnectOptions::from_str(&config.database_url)
        .expect("invalid DATABASE_URL")
        .statement_cache_capacity(0);

    let max_conns = std::env::var("DB_MAX_CONNECTIONS")
        .ok()
        .and_then(|v| v.parse::<u32>().ok())
        .filter(|&n| n > 0)
        .unwrap_or(4);

    let db = PgPoolOptions::new()
        .max_connections(max_conns)
        .idle_timeout(std::time::Duration::from_secs(30))
        .acquire_timeout(std::time::Duration::from_secs(10))
        .connect_with(connect_options)
        .await
        .expect("failed to connect to PostgreSQL");

    if config.run_migrations {
        if let Ok(direct_url) = std::env::var("DIRECT_URL") {
            let migrate_pool = PgPoolOptions::new()
                .max_connections(1)
                .connect(&direct_url)
                .await
                .expect("failed to connect to DIRECT_URL for migrations");
            sqlx::migrate!("../../migrations")
                .run(&migrate_pool)
                .await
                .expect("failed to run migrations");
            migrate_pool.close().await;
        } else {
            sqlx::migrate!("../../migrations")
                .run(&db)
                .await
                .expect("failed to run migrations");
        }
    }

    seed_initial_admin(&db).await;

    let addr = SocketAddr::from(([0, 0, 0, 0], config.port));
    let pdf_store = storage::from_env().expect("invalid PDF storage configuration");
    let overdue_db = db.clone();
    tokio::spawn(async move {
        let mut timer = tokio::time::interval(std::time::Duration::from_secs(60));
        loop {
            timer.tick().await;
            if let Err(error) = routes::invoices::refresh_overdue(&overdue_db).await {
                tracing::warn!(%error, "overdue refresh failed");
            }
        }
    });
    let (events_tx, _) = tokio::sync::broadcast::channel::<String>(128);
    let app = api_router(AppState {
        db,
        config,
        pdf_store,
        events_tx,
    });

    tracing::info!("peryton-api listening on {}", addr);
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("failed to bind address");
    axum::serve(listener, app).await.expect("server error");
}

async fn seed_initial_admin(db: &sqlx::PgPool) {
    let (Ok(email), Ok(password)) = (
        std::env::var("ADMIN_EMAIL"),
        std::env::var("ADMIN_PASSWORD"),
    ) else {
        return;
    };
    if email.trim().is_empty() || password.len() < 8 {
        return;
    }
    let exists: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM users WHERE role = 'ADMIN')")
            .fetch_one(db)
            .await
            .unwrap_or(true);
    if exists {
        return;
    }
    if let Ok(hash) = auth::hash_password(&password) {
        let _ = sqlx::query(
            "INSERT INTO users (email, password_hash, role, client_id) VALUES ($1, $2, 'ADMIN', NULL) ON CONFLICT (email) DO NOTHING",
        )
        .bind(email.trim().to_lowercase())
        .bind(hash)
        .execute(db)
        .await;
        tracing::info!("seeded initial ADMIN user");
    }
}
