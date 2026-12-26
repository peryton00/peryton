pub mod auth;
pub mod clients;
pub mod health;
pub mod invoices;
pub mod portal;
pub mod projects;
pub mod settings;
pub mod workspace;

use crate::{auth::AdminUser, state::AppState};
use axum::{
    body::Body,
    extract::{DefaultBodyLimit, State},
    http::{header, HeaderValue, Method, Request},
    middleware::{self, Next},
    response::{
        sse::{Event, KeepAlive, Sse},
        Response,
    },
    routing::{delete, get, patch, post},
    Router,
};
use std::convert::Infallible;
use tokio_stream::{wrappers::BroadcastStream, StreamExt as _};
use tower_http::{cors::CorsLayer, trace::TraceLayer};

async fn sse_events(
    _admin: AdminUser,
    State(state): State<AppState>,
) -> Sse<impl tokio_stream::Stream<Item = Result<Event, Infallible>>> {
    let stream = BroadcastStream::new(state.events_tx.subscribe()).filter_map(|msg| match msg {
        Ok(data) => Some(Ok(Event::default().data(data))),
        Err(_) => None,
    });
    Sse::new(stream).keep_alive(KeepAlive::default())
}

async fn broadcast_mutations(
    State(state): State<AppState>,
    req: Request<Body>,
    next: Next,
) -> Response {
    let method = req.method().clone();
    let path = req.uri().path().to_string();
    let res = next.run(req).await;
    if matches!(method, Method::POST | Method::PATCH | Method::PUT | Method::DELETE)
        && res.status().is_success()
        && !path.starts_with("/api/v1/auth/")
        && !path.ends_with("/reveal")
    {
        let scope = if path.contains("/invoices") || path.contains("/payments") {
            "/invoices"
        } else if path.contains("/projects")
            || path.contains("/milestones")
            || path.contains("/tasks")
            || path.contains("/deployments")
            || path.contains("/documents")
        {
            "/projects"
        } else if path.contains("/clients") || path.contains("/followups") {
            "/clients"
        } else if path.contains("/settings") {
            "/settings"
        } else {
            "/all"
        };
        let _ = state.events_tx.send(format!(r#"{{"scope":"{scope}"}}"#));
    }
    res
}

async fn security_headers(req: Request<Body>, next: Next) -> Response {
    let is_api = req.uri().path().starts_with("/api/v1/");
    let mut res = next.run(req).await;
    let headers = res.headers_mut();
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    headers.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    headers.insert(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer"));
    if is_api {
        headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    }
    res
}

pub fn api_router(state: AppState) -> Router {
    let origins: Vec<HeaderValue> = state
        .config
        .cors_origin
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .filter_map(|s| s.parse::<HeaderValue>().ok())
        .collect();

    let cors = CorsLayer::new()
        .allow_origin(if origins.is_empty() {
            vec![HeaderValue::from_static("http://localhost:5173")]
        } else {
            origins
        })
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE])
        .allow_credentials(true);

    Router::new()
        .route("/health", get(health::health))
        .route("/api/v1/events", get(sse_events))
        // Auth
        .route("/api/v1/auth/login", post(auth::login))
        .route("/api/v1/auth/refresh", post(auth::refresh))
        .route("/api/v1/auth/logout", post(auth::logout))
        .route("/api/v1/auth/me", get(auth::me))
        .route("/api/v1/auth/password", post(auth::change_password))
        .route("/api/v1/activity-logs", get(settings::activity_logs))
        .route("/api/v1/clients/:id/workspace", get(workspace::customer_workspace))
        .route("/api/v1/clients/:id/followups", post(workspace::create_followup))
        .route("/api/v1/followups/:id", patch(workspace::update_followup).delete(workspace::delete_followup))
        .route("/api/v1/dashboard/actions", get(workspace::actions))
        .route("/api/v1/documents/:id/revisions", post(projects::revise_document))
        .route("/api/v1/invoices/:invoice_id/payments/:payment_id/reverse", post(invoices::reverse_payment))
        // Settings
        .route(
            "/api/v1/settings",
            get(settings::get_settings).patch(settings::update_settings),
        )
        // Clients & Vault
        .route(
            "/api/v1/clients",
            get(clients::list_clients).post(clients::create_client),
        )
        .route(
            "/api/v1/clients/:id",
            get(clients::get_client)
                .patch(clients::update_client)
                .delete(clients::delete_client),
        )
        .route(
            "/api/v1/clients/:id/invite",
            post(clients::invite_portal_user),
        )
        .route(
            "/api/v1/clients/:id/credentials",
            get(clients::list_credentials).post(clients::create_credential),
        )
        .route(
            "/api/v1/credentials/:id/reveal",
            post(clients::reveal_credential),
        )
        .route(
            "/api/v1/credentials/:id",
            delete(clients::delete_credential),
        )
        // Projects, Milestones, Tasks, Deployments, Documents
        .route(
            "/api/v1/projects",
            get(projects::list_projects).post(projects::create_project),
        )
        .route(
            "/api/v1/projects/:id",
            get(projects::get_project)
                .patch(projects::update_project)
                .delete(projects::delete_project),
        )
        .route(
            "/api/v1/projects/:id/milestones",
            get(projects::list_milestones).post(projects::create_milestone),
        )
        .route(
            "/api/v1/milestones/:id",
            patch(projects::update_milestone).delete(projects::delete_milestone),
        )
        .route(
            "/api/v1/projects/:id/tasks",
            get(projects::list_tasks).post(projects::create_task),
        )
        .route(
            "/api/v1/tasks/:id",
            patch(projects::update_task).delete(projects::delete_task),
        )
        .route(
            "/api/v1/projects/:id/deployments",
            get(projects::list_deployments).post(projects::create_deployment),
        )
        .route(
            "/api/v1/deployments/:id",
            patch(projects::update_deployment).delete(projects::delete_deployment),
        )
        .route(
            "/api/v1/projects/:id/documents",
            get(projects::list_documents).post(projects::create_document),
        )
        .route(
            "/api/v1/documents/:id",
            patch(projects::update_document).delete(projects::delete_document),
        )
        .route(
            "/api/v1/documents/:id/pdf",
            post(projects::render_document_pdf).get(projects::render_document_pdf),
        )
        // Invoices, Payments & Dashboard
        .route(
            "/api/v1/invoices",
            get(invoices::list_invoices).post(invoices::create_invoice),
        )
        .route(
            "/api/v1/invoices/:id",
            get(invoices::get_invoice).patch(invoices::update_invoice),
        )
        .route("/api/v1/invoices/:id/pdf", get(invoices::get_invoice_pdf))
        .route(
            "/api/v1/invoices/:id/payments",
            post(invoices::record_payment),
        )
        .route(
            "/api/v1/payments/:id/receipt/pdf",
            get(invoices::get_payment_receipt_pdf),
        )
        .route(
            "/api/v1/dashboard/summary",
            get(invoices::dashboard_summary),
        )
        // Client Portal (strictly ClientUser scoped)
        .route("/api/v1/portal/projects", get(portal::list_portal_projects))
        .route(
            "/api/v1/portal/documents/:id/sign",
            post(portal::sign_document),
        )
        .route(
            "/api/v1/portal/documents",
            get(portal::list_portal_documents),
        )
        .route(
            "/api/v1/portal/documents/:id/pdf",
            get(portal::get_portal_document_pdf),
        )
        .route("/api/v1/portal/invoices", get(portal::list_portal_invoices))
        .route(
            "/api/v1/portal/invoices/:id/pdf",
            get(portal::get_portal_invoice_pdf),
        )
        .route(
            "/api/v1/portal/payments/:id/receipt/pdf",
            get(portal::get_portal_payment_receipt_pdf),
        )
        .layer(DefaultBodyLimit::max(2 * 1024 * 1024))
        .layer(middleware::from_fn(security_headers))
        .layer(middleware::from_fn_with_state(state.clone(), broadcast_mutations))
        .layer(TraceLayer::new_for_http())
        .layer(cors)
        .with_state(state)
}
