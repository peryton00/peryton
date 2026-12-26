use serde::Serialize;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Manager,
};

struct ApiClient {
    client: std::sync::Mutex<reqwest::Client>,
    base: String,
}

#[derive(Serialize)]
struct ApiResponse {
    status: u16,
    content_type: String,
    body: Vec<u8>,
}

#[tauri::command]
async fn api_request(
    api: tauri::State<'_, ApiClient>,
    path: String,
    method: String,
    body: Option<String>,
) -> Result<ApiResponse, String> {
    if !path.starts_with("/api/v1/")
        || path.contains("..")
        || path.contains('\\')
        || path.contains('#')
    {
        return Err("Invalid API path".into());
    }
    let method = match method.as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        "PATCH" => reqwest::Method::PATCH,
        "DELETE" => reqwest::Method::DELETE,
        _ => return Err("Unsupported API method".into()),
    };
    let client = api
        .client
        .lock()
        .map_err(|_| "HTTP client unavailable")?
        .clone();
    let mut request = client.request(method, format!("{}{}", api.base, path));
    if let Some(body) = body {
        request = request
            .header("Content-Type", "application/json")
            .body(body);
    }
    let response = request.send().await;
    if path == "/api/v1/auth/logout" {
        // Drop local cookies even if the remote logout fails while offline.
        *api.client.lock().map_err(|_| "HTTP client unavailable")? = new_http_client()?;
    }
    let response = response.map_err(|_| "API unavailable. Check your connection.".to_owned())?;
    let status = response.status().as_u16();
    let content_type = response
        .headers()
        .get("content-type")
        .and_then(|h| h.to_str().ok())
        .unwrap_or("application/octet-stream")
        .to_owned();
    let body = response
        .bytes()
        .await
        .map_err(|_| "Unable to read API response".to_owned())?
        .to_vec();
    Ok(ApiResponse {
        status,
        content_type,
        body,
    })
}

fn new_http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .cookie_store(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|_| "HTTP client setup failed".to_owned())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let base = std::env::var("PERYTON_API_URL")
        .ok()
        .or_else(|| option_env!("PERYTON_API_URL").map(str::to_owned))
        .unwrap_or_else(|| "http://localhost:8080".into())
        .trim_end_matches('/')
        .to_owned();
    let url = reqwest::Url::parse(&base).expect("invalid PERYTON_API_URL");
    assert!(
        url.scheme() == "https"
            || (url.scheme() == "http"
                && matches!(url.host_str(), Some("localhost" | "127.0.0.1"))),
        "PERYTON_API_URL must use HTTPS except on localhost"
    );
    let client = std::sync::Mutex::new(new_http_client().expect("HTTP client setup failed"));
    tauri::Builder::default()
        .manage(ApiClient { client, base })
        .invoke_handler(tauri::generate_handler![api_request])
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "Open Peryton", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Peryton")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Peryton desktop");
}
