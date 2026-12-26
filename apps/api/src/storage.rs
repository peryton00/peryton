use crate::error::AppError;
use object_store::{aws::AmazonS3Builder, local::LocalFileSystem, path::Path, ObjectStore};
use sha2::{Digest, Sha256};
use std::{env, sync::Arc};
use uuid::Uuid;

pub fn from_env() -> Result<Option<Arc<dyn ObjectStore>>, String> {
    if let Ok(directory) = env::var("PDF_STORAGE_DIR") {
        std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
        return LocalFileSystem::new_with_prefix(directory)
            .map(|store| Some(Arc::new(store) as Arc<dyn ObjectStore>))
            .map_err(|e| e.to_string());
    }
    let keys = [
        "R2_ENDPOINT",
        "R2_BUCKET",
        "R2_ACCESS_KEY_ID",
        "R2_SECRET_ACCESS_KEY",
    ];
    let values: Vec<Option<String>> = keys
        .iter()
        .map(|k| {
            env::var(k)
                .ok()
                .map(|v| v.trim().to_owned())
                .filter(|v| !v.is_empty())
        })
        .collect();
    // Treat R2 as disabled if credentials/endpoint are all unset (even if R2_BUCKET has a default).
    if values[0].is_none() && values[2].is_none() && values[3].is_none() {
        return Ok(None);
    }
    let values: Vec<String> = values
        .into_iter()
        .collect::<Option<Vec<_>>>()
        .ok_or_else(|| "Set all four R2 environment variables".to_owned())?;
    let store = AmazonS3Builder::new()
        .with_endpoint(&values[0])
        .with_bucket_name(&values[1])
        .with_access_key_id(&values[2])
        .with_secret_access_key(&values[3])
        .with_region("auto")
        .build()
        .map_err(|e| e.to_string())?;
    Ok(Some(Arc::new(store)))
}

// Content-addressed private objects prevent stale PDFs after document/invoice edits.
pub async fn persist_pdf(
    db: &sqlx::PgPool,
    store: Option<&Arc<dyn ObjectStore>>,
    kind: &str,
    id: Uuid,
    bytes: &[u8],
) -> Result<(), AppError> {
    let Some(store) = store else {
        return Ok(());
    };
    let key = format!("{kind}/{id}/{}.pdf", hex::encode(Sha256::digest(bytes)));
    store
        .put(&Path::from(key.clone()), bytes.to_vec().into())
        .await
        .map_err(|e| AppError::Internal(format!("PDF storage failed: {e}")))?;
    let query = match kind {
        "documents" => "UPDATE project_documents SET r2_pdf_key = $2 WHERE id = $1",
        "invoices" => "UPDATE invoices SET r2_pdf_key = $2 WHERE id = $1",
        _ => return Err(AppError::Internal("invalid PDF kind".into())),
    };
    sqlx::query(query).bind(id).bind(key).execute(db).await?;
    Ok(())
}
