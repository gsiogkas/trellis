use std::net::SocketAddr;

use axum::extract::Json;
use axum::routing::{get, post};
use axum::{Router, http::StatusCode, response::IntoResponse};
use serde::Deserialize;
use serde_json::{Value, json};
use tower_http::cors::{Any, CorsLayer};

#[derive(Deserialize)]
struct RpcRequest {
    cmd: String,
    #[serde(default)]
    args: Value,
}

#[tokio::main]
async fn main() {
    let port = std::env::var("TRELLIS_PORT")
        .ok()
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or(4737);
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/rpc", post(rpc))
        .layer(
            CorsLayer::new()
                .allow_origin(Any)
                .allow_methods(Any)
                .allow_headers(Any),
        );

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
