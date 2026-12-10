use std::net::SocketAddr;

use axum::Router;
use axum::extract::{Json, Request, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize)]
struct RpcRequest {
    cmd: String,
    #[serde(default)]
    args: Value,
}

fn main() {
    // Started by Git/SSH as an askpass helper: answer and exit (askpass.rs).
    trellis_core::run_askpass_helper_if_requested();
    serve();
}

#[tokio::main]
async fn serve() {
    let port = std::env::var("TRELLIS_PORT")
        .ok()
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or(4737);
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    // No CORS layer on purpose: the UI reaches this server through Vite's
    // same-origin `/api` proxy, and `rpc` can run shell commands, so other
    // origins must not be able to call it.
    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/rpc", post(rpc))
        .layer(middleware::from_fn_with_state(port, local_only));

    let listener = match tokio::net::TcpListener::bind(addr).await {
        Ok(listener) => listener,
        Err(err) => {
            eprintln!("Trellis could not listen on {addr}: {err}");
            std::process::exit(1);
        }
    };
    println!("Trellis API on http://{addr}");
    if let Err(err) = axum::serve(listener, app).await {
        eprintln!("Trellis server stopped: {err}");
        std::process::exit(1);
    }
}

/// Rejects requests that did not come from this machine's own pages:
/// a `Host` other than loopback (DNS rebinding) or a non-loopback `Origin`
/// (another website in the same browser).
async fn local_only(State(port): State<u16>, request: Request, next: Next) -> Response {
    match check_local(request.headers(), port) {
        Ok(()) => next.run(request).await,
        Err(reason) => (StatusCode::FORBIDDEN, Json(json!({ "error": reason }))).into_response(),
    }
}

fn check_local(headers: &HeaderMap, port: u16) -> Result<(), &'static str> {
    let host = headers
        .get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if !is_loopback_authority(host, Some(port)) {
        return Err("Trellis API only answers requests addressed to 127.0.0.1 or localhost");
    }
    if let Some(origin) = headers.get(header::ORIGIN) {
        let origin = origin.to_str().unwrap_or("");
        let authority = origin.strip_prefix("http://").unwrap_or("");
        if !is_loopback_authority(authority, None) {
            return Err("Trellis API does not accept cross-origin requests");
        }
    }
    Ok(())
}

/// `127.0.0.1`, `localhost` or `[::1]`, with `port` when one is required.
fn is_loopback_authority(authority: &str, port: Option<u16>) -> bool {
    let (host, found_port) = match authority.rsplit_once(':') {
        Some((h, p)) if !h.is_empty() && !p.contains(']') => (h, p.parse::<u16>().ok()),
        _ => (authority, None),
    };
    let host_ok = matches!(host, "127.0.0.1" | "localhost" | "[::1]");
    let port_ok = match port {
        Some(want) => found_port == Some(want),
        None => true,
    };
    host_ok && port_ok
}

async fn health() -> Json<Value> {
    Json(json!({
        "ok": true,
        "version": trellis_core::VERSION,
    }))
}

async fn rpc(Json(request): Json<RpcRequest>) -> impl IntoResponse {
    let cmd = request.cmd;
    let args = request.args;
    match tokio::task::spawn_blocking(move || trellis_core::rpc(&cmd, args)).await {
        Ok(Ok(data)) => (StatusCode::OK, Json(json!({ "data": data }))).into_response(),
        Ok(Err(error)) => {
            (StatusCode::BAD_REQUEST, Json(json!({ "error": error }))).into_response()
        }
        Err(error) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    fn headers(host: &str, origin: Option<&str>) -> HeaderMap {
        let mut map = HeaderMap::new();
        map.insert(
            header::HOST,
            HeaderValue::from_str(host).expect("valid host"),
        );
        if let Some(origin) = origin {
            map.insert(
                header::ORIGIN,
                HeaderValue::from_str(origin).expect("valid origin"),
            );
        }
        map
    }

    #[test]
    fn accepts_vite_proxy_and_direct_local_calls() {
        assert!(
            check_local(
                &headers("127.0.0.1:4737", Some("http://127.0.0.1:1420")),
                4737
            )
            .is_ok()
        );
        assert!(
            check_local(
                &headers("localhost:4737", Some("http://localhost:1420")),
                4737
            )
            .is_ok()
        );
        assert!(check_local(&headers("127.0.0.1:4737", None), 4737).is_ok());
        assert!(check_local(&headers("[::1]:4737", None), 4737).is_ok());
    }

    #[test]
    fn rejects_other_websites() {
        assert!(
            check_local(
                &headers("127.0.0.1:4737", Some("https://evil.example")),
                4737
            )
            .is_err()
        );
        assert!(
            check_local(
                &headers("127.0.0.1:4737", Some("http://127.0.0.1.evil.example")),
                4737
            )
            .is_err()
        );
        assert!(check_local(&headers("127.0.0.1:4737", Some("null")), 4737).is_err());
    }

    #[test]
    fn rejects_dns_rebinding_hosts() {
        assert!(check_local(&headers("evil.example:4737", None), 4737).is_err());
        assert!(check_local(&headers("127.0.0.1:9999", None), 4737).is_err());
        assert!(check_local(&headers("127.0.0.1", None), 4737).is_err());
    }
}
