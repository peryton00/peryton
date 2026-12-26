const fs = require('node:fs');
const path = 'apps/api/src/routes/projects.rs';
let s=fs.readFileSync(path,'utf8');
s=s.replace('pub struct Task {','pub struct Task {\n    pub due_date: Option<NaiveDate>,\n    pub notes: Option<String>,');
s=s.replace('pub struct CreateTaskRequest {','pub struct CreateTaskRequest {\n    pub due_date: Option<NaiveDate>,\n    pub notes: Option<String>,');
s=s.replace('pub struct UpdateTaskRequest {',`pub struct UpdateTaskRequest {
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub due_date: Option<Option<NaiveDate>>,
    #[serde(default, deserialize_with = "crate::patch::nullable")]
    pub notes: Option<Option<String>>,`);
s=s.replaceAll('id, project_id, milestone_id, title, status, priority, created_at','id, project_id, milestone_id, title, status, priority, due_date, notes, created_at');
s=s.replace('INSERT INTO tasks (project_id, milestone_id, title, status, priority)\n         VALUES ($1, $2, $3, $4, $5)', 'INSERT INTO tasks (project_id, milestone_id, title, status, priority, due_date, notes)\n         VALUES ($1, $2, $3, $4, $5, $6, $7)');
s=s.replace('.bind(priority.as_str())\n    .fetch_one', '.bind(priority.as_str())\n    .bind(payload.due_date)\n    .bind(payload.notes)\n    .fetch_one');
s=s.replace('priority = COALESCE($5, priority)\n         WHERE','priority = COALESCE($5, priority),\n             due_date = CASE WHEN $7 THEN $8 ELSE due_date END,\n             notes = CASE WHEN $9 THEN $10 ELSE notes END\n         WHERE');
s=s.replace('.bind(payload.milestone_id.is_some())\n    .fetch_optional','.bind(payload.milestone_id.is_some())\n    .bind(payload.due_date.is_some())\n    .bind(payload.due_date.flatten())\n    .bind(payload.notes.is_some())\n    .bind(payload.notes.flatten())\n    .fetch_optional');
s=s.replace('    let status = payload.status.unwrap_or(TaskStatus::Todo);', `    validate_milestone(&state.db, project_id, payload.milestone_id).await?;
    let status = payload.status.unwrap_or(TaskStatus::Todo);`);
s=s.replace(') -> Result<Json<Task>, AppError> {\n    let t:', `) -> Result<Json<Task>, AppError> {
    let project_id: Uuid = sqlx::query_scalar("SELECT project_id FROM tasks WHERE id = $1").bind(id).fetch_one(&state.db).await?;
    validate_milestone(&state.db, project_id, payload.milestone_id.flatten()).await?;
    let t:`);
s=s.replace('pub struct ProjectDocument {','pub struct ProjectDocument {\n    pub parent_document_id: Option<Uuid>,');
// All admin document projections include the lineage; portal projections remain intentionally narrow.
s=s.replaceAll('id, project_id, client_id, doc_type, title, version, status, content_markdown,','id, project_id, client_id, doc_type, title, version, status, content_markdown, parent_document_id,');
const start=s.indexOf('pub async fn update_document('),end=s.indexOf('\npub async fn delete_document',start);
let u=s.slice(start,end);
u=u.replace('    let existing: (String,)','    let mut tx = state.db.begin().await?;\n    let existing: (String,)').replace('FROM project_documents WHERE id = $1")','FROM project_documents WHERE id = $1 FOR UPDATE")').replaceAll('&state.db','&mut *tx');
u=u.replace('    if let Some(next_status) = payload.status {',`    if payload.status == Some(DocumentStatus::Signed) {
        return Err(AppError::BadRequest("Only the customer can accept a sent document".into()));
    }
    if existing.0 != "DRAFT" && (payload.title.is_some() || payload.version.is_some() || payload.content_markdown.is_some() || payload.status == Some(DocumentStatus::Draft)) {
        return Err(AppError::Conflict("Create a new draft revision to change a sent or archived document".into()));
    }
    if let Some(next_status) = payload.status {`);
u=u.replace('updated_at = now()\n         WHERE','r2_pdf_key = NULL,\n             updated_at = now()\n         WHERE');
u=u.replace('    Ok(Json(doc))','    tx.commit().await?;\n    Ok(Json(doc))');
s=s.slice(0,start)+u+s.slice(end);
const render=s.indexOf('pub async fn render_document_pdf(');
let r=s.slice(render);
const rowStart=r.indexOf('    #[derive(FromRow)]');
const persist=r.indexOf('    crate::storage::persist_pdf');
let helper=r.slice(rowStart,persist).replaceAll('&state.db','&mut *db');
helper=helper.replace('    #[derive(FromRow)]', `    let snapshot: Option<Vec<u8>> = sqlx::query_scalar("SELECT signed_pdf FROM project_documents WHERE id = $1")
        .bind(id).fetch_one(&mut *db).await?;
    if let Some(bytes) = snapshot { return Ok(bytes); }
    #[derive(FromRow)]`);
helper=helper.replace('    let bytes = generate_document_pdf(', '    generate_document_pdf(').replace('    })?;\n\n','    })\n');
r=r.slice(0,rowStart)+`    let bytes = build_document_pdf_bytes(&mut *state.db.acquire().await?, id).await?;\n`+r.slice(persist);
s=s.slice(0,render)+r+`\npub async fn build_document_pdf_bytes(db: &mut sqlx::PgConnection, id: Uuid) -> Result<Vec<u8>, AppError> {\n${helper}}\n`;
s+=String.raw`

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
`;
fs.writeFileSync(path,s);
const portal='apps/api/src/routes/portal.rs';
let p=fs.readFileSync(portal,'utf8').replaceAll('\r\n','\n');
p=p.replace('    pdf::{generate_document_pdf, DocumentPdfData},','    routes::projects::build_document_pdf_bytes,');
p=p.replace('    if status == "SENT" {\n        sqlx::query("UPDATE project_documents SET status', '    if status == "SENT" {\n        let snapshot = build_document_pdf_bytes(&mut tx, id).await?;\n        sqlx::query("UPDATE project_documents SET signed_pdf = $2, status');
p=p.replace('.bind(id).execute(&mut *tx).await?;', '.bind(id).bind(snapshot).execute(&mut *tx).await?;');
const rs=p.indexOf('    #[derive(FromRow)]',p.indexOf('pub async fn get_portal_document_pdf'));
const re=p.indexOf('    crate::storage::persist_pdf',rs);
p=p.slice(0,rs)+`    let allowed: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM project_documents WHERE id = $1 AND client_id = $2 AND client_visible = true)")
        .bind(id).bind(client.client_id).fetch_one(&state.db).await?;
    if !allowed { return Err(AppError::NotFound); }
    let bytes = build_document_pdf_bytes(&mut *state.db.acquire().await?, id).await?;

`+p.slice(re);
fs.writeFileSync(portal,p);
