use crate::config::Config;
use sqlx::PgPool;
use std::sync::Arc;

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub config: Arc<Config>,
    pub pdf_store: Option<Arc<dyn object_store::ObjectStore>>,
    pub events_tx: tokio::sync::broadcast::Sender<String>,
}
