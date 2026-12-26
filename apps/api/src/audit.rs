use serde_json::Value;
use sqlx::PgPool;
use uuid::Uuid;

pub async fn log_activity(
    db: &PgPool,
    actor_user_id: Option<Uuid>,
    client_id: Option<Uuid>,
    entity_type: &str,
    entity_id: Option<Uuid>,
    action: &str,
    metadata: Value,
) {
    let res = sqlx::query(
        "INSERT INTO activity_logs (actor_user_id, client_id, entity_type, entity_id, action, metadata_json)
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(actor_user_id)
    .bind(client_id)
    .bind(entity_type)
    .bind(entity_id)
    .bind(action)
    .bind(metadata)
    .execute(db)
    .await;

    if let Err(err) = res {
        tracing::warn!(error = %err, action = action, "failed to write activity log");
    }
}
