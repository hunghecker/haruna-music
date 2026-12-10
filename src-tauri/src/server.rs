use crate::{
    island::Island,
    media::Media,
    music_api::{response, MusicApi},
};
use axum::{
    body::{to_bytes, Body},
    extract::{DefaultBodyLimit, Request, State},
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    Router,
};
use rand::Rng;
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};
use tauri::AppHandle;
pub struct AppState {
    pub app: AppHandle,
    pub api: MusicApi,
    pub token: String,
    pub island: Arc<Island>,
    pub media: Mutex<Option<Media>>,
}
impl AppState {
    pub fn new(app: AppHandle, island: Arc<Island>) -> Result<Self, reqwest::Error> {
        let token = (0..32)
            .map(|_| format!("{:02x}", rand::rng().random::<u8>()))
            .collect();
        Ok(Self {
            app,
            api: MusicApi::new()?,
            token,
            island,
            media: Mutex::new(None),
        })
    }
}
pub async fn serve(listener: tokio::net::TcpListener, state: Arc<AppState>) -> std::io::Result<()> {
    axum::serve(
        listener,
        Router::new()
            .fallback(handler)
            .layer(DefaultBodyLimit::max(240000))
            .with_state(state),
    )
    .await
}
fn fail(status: u16, message: &str) -> Response {
    response(status, serde_json::json!({"error":message}))
}
fn authorized(cookie: &str, token: &str) -> bool {
    cookie
        .split(';')
        .any(|c| c.trim() == format!("haruna_session={token}"))
}
async fn handler(State(s): State<Arc<AppState>>, req: Request) -> Response {
    let path = req.uri().path().to_owned();
    let method = req.method().as_str().to_owned();
    let headers = req.headers().clone();
    if headers.get("host").and_then(|h| h.to_str().ok()) != Some("127.0.0.1:47640") {
        return fail(403, "Invalid host");
    }
    if let Some(origin) = headers.get("origin") {
        if origin != "http://127.0.0.1:47640" {
            return fail(403, "Invalid origin");
        }
    }
    if method == "GET" && path == format!("/bootstrap/{}", s.token) {
        return Response::builder()
            .status(303)
            .header(header::LOCATION, "/")
            .header(
                header::SET_COOKIE,
                format!(
                    "haruna_session={}; HttpOnly; SameSite=Strict; Path=/",
                    s.token
                ),
            )
            .header(header::CACHE_CONTROL, "no-store")
            .body(Body::empty())
            .unwrap();
    }
    if !authorized(
        headers
            .get("cookie")
            .and_then(|h| h.to_str().ok())
            .unwrap_or(""),
        &s.token,
    ) {
        return fail(403, "Local session required");
    }
    let q: HashMap<String, String> = req
        .uri()
        .query()
        .map(|q| {
            reqwest::Url::parse(&format!("http://localhost/?{q}"))
                .unwrap()
                .query_pairs()
                .map(|(a, b)| (a.into_owned(), b.into_owned()))
                .collect()
        })
        .unwrap_or_default();
    if path.starts_with("/api/") || path.starts_with("/desktop/") {
        let Ok(body) = to_bytes(req.into_body(), 240000).await else {
            return fail(413, "Request too large");
        };
        if path == "/desktop/lyrics" {
            if method != "POST" {
                return fail(405, "POST required");
            }
            return match serde_json::from_slice(&body) {
                Ok(message) => match s.island.sync(message).await {
                    Ok(()) => StatusCode::NO_CONTENT.into_response(),
                    Err(e) => fail(400, &e),
                },
                Err(_) => fail(400, "Invalid lyrics JSON"),
            };
        }
        if path == "/desktop/media" {
            if method != "POST" {
                return fail(405, "POST required");
            }
            return match serde_json::from_slice(&body) {
                Ok(snapshot) => {
                    let media = s.media.lock().unwrap();
                    match media.as_ref().map(|m| m.update(snapshot)) {
                        Some(Err(e)) => fail(400, &e),
                        _ => StatusCode::NO_CONTENT.into_response(),
                    }
                }
                Err(_) => fail(400, "Invalid media JSON"),
            };
        }
        return s.api.handle(&path, q, &method, &headers, &body).await;
    }
    if method != "GET" && method != "HEAD" {
        return fail(405, "GET required");
    }
    let asset = if path == "/" {
        "index.html"
    } else {
        path.trim_start_matches('/')
    };
    if !(asset == "index.html" || asset.starts_with("assets/") || asset.starts_with("images/"))
        || asset.contains("..")
        || asset.contains('\\')
    {
        return fail(404, "Not found");
    }
    match s.app.asset_resolver().get(asset.into()){
        Some(asset)=>Response::builder().status(200).header(header::CONTENT_TYPE,asset.mime_type).header(header::CACHE_CONTROL,"no-store").header("X-Content-Type-Options","nosniff")
            .header("Content-Security-Policy","default-src 'none'; script-src 'self' 'unsafe-inline' https://www.youtube.com https://s.ytimg.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' https: data: blob:; media-src 'self' blob:; connect-src 'self' https://www.youtube.com; frame-src https://www.youtube.com; base-uri 'none'; frame-ancestors 'none'")
            .body(if method=="HEAD"{Body::empty()}else{Body::from(asset.bytes)}).unwrap(),
        None=>fail(404,"Asset not found"),
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_session_cookie() {
        assert!(authorized("x=1; haruna_session=abc; y=2", "abc"));
        assert!(!authorized("haruna_session=abc1", "abc"));
        assert!(!authorized("haruna_session=other", "abc"));
    }
}
