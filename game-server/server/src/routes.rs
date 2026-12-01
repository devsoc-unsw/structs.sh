//! The HTTP routes: `GET /api/crumbs` and `GET /healthz`.

use std::sync::Arc;

use axum::Json;
use axum::Router;
use axum::extract::State;
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use crumbs_api::ApiError;
use crumbs_db::describe_db_error;
use sqlx::PgPool;

use crate::clock::{Clock, sydney_date};
use crate::convert::to_crumb_response;

/// The body sent when no crumb is scheduled for today.
const NOT_SCHEDULED: &str = "No crumb is scheduled for today.";

/// The body sent when the database could not be read.
const LOAD_FAILED: &str = "Failed to load today's crumb.";

/// What every handler reads.
#[derive(Clone)]
struct AppState {
    pool: PgPool,
    clock: Arc<dyn Clock>,
}

/// The server's routes. Today's crumb is picked by `clock`'s date in
/// Sydney, never by anything the request sends.
pub fn build_router(pool: PgPool, clock: Arc<dyn Clock>) -> Router {
    Router::new()
        .route("/api/crumbs", get(today_crumb))
        .route("/healthz", get(healthz))
        .with_state(AppState { pool, clock })
}

/// `GET /api/crumbs`: today's public crumb, or a JSON error.
async fn today_crumb(State(state): State<AppState>) -> Response {
    let today = sydney_date(state.clock.now());
    match crumbs_db::get_public_crumb_by_date(&state.pool, today).await {
        Ok(Some(crumb)) => no_store(StatusCode::OK, Json(to_crumb_response(crumb))),
        Ok(None) => error(StatusCode::NOT_FOUND, NOT_SCHEDULED),
        Err(err) => {
            tracing::error!(%today, error = %describe_db_error(&err), "loading today's crumb failed");
            error(StatusCode::INTERNAL_SERVER_ERROR, LOAD_FAILED)
        }
    }
}

/// `GET /healthz`: `ok` while the process is up.
async fn healthz() -> Response {
    no_store(StatusCode::OK, "ok")
}

/// A JSON [`ApiError`] response.
fn error(status: StatusCode, message: &str) -> Response {
    no_store(
        status,
        Json(ApiError {
            error: message.to_owned(),
        }),
    )
}

/// `body` with `status`, marked so nothing caches it past the day.
pub(crate) fn no_store(status: StatusCode, body: impl IntoResponse) -> Response {
    let mut response = (status, body).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}
