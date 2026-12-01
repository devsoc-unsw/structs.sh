//! The test-only clock control router (`build_test_clock_router`), which lets
//! the live-stack e2e suite move a [`FixedClock`] across Sydney midnight and
//! daylight saving changes, and the guarantees that keep it out of production:
//! `build_router` never mounts `/clock` (and `binary.rs` checks the binary
//! refuses `CRUMBS_TEST_CLOCK_BIND` unless `CRUMBS_NOW` stops the clock).
//!
//! The Postgres test runs only when `DATABASE_URL` is set (see
//! `crumbs_api.rs`); the rest need no database.

mod common;

use std::sync::Arc;
use std::time::Duration;

use axum::Router;
use axum::http::{Method, StatusCode};
use chrono::{DateTime, Utc};
use common::fixtures::{TEMPLATE_IDS, date};
use common::{Reply, UNREACHABLE_DSN, get, schedule, send, send_body, utc, with_test_db};
use crumbs_api::ApiError;
use crumbs_server::{Clock, FixedClock, build_router, build_test_clock_router};
use sqlx::postgres::PgPoolOptions;

/// Sends `method uri` with raw `body` bytes, labelled as JSON, through
/// `router` without a network.
async fn send_bytes(router: &Router, method: Method, uri: &str, body: Vec<u8>) -> Reply {
    send_body(
        router,
        method,
        uri,
        &[("content-type", "application/json")],
        body,
    )
    .await
}

/// Sends `method uri` with a JSON `body` through `router` without a network.
async fn send_json(router: &Router, method: Method, uri: &str, body: &str) -> Reply {
    send_bytes(router, method, uri, body.as_bytes().to_vec()).await
}

/// `PUT /clock` with `{ "now": now }`.
async fn put_clock(router: &Router, now: &str) -> Reply {
    let body = serde_json::json!({ "now": now }).to_string();
    send_json(router, Method::PUT, "/clock", &body).await
}

/// Checks `reply` is a `200 OK`, uncached JSON clock reading of `want_now`
/// whose `sydneyDate` is `want_day`.
fn assert_clock_reply(reply: &Reply, call: &str, want_now: DateTime<Utc>, want_day: &str) {
    assert_eq!(
        reply.status,
        StatusCode::OK,
        "{call}: expected status 200, got {} with body {:?}",
        reply.status,
        reply.text()
    );
    let cache = reply.header("cache-control");
    assert!(
        cache.contains("no-store"),
        "{call}: cache-control expected to contain no-store, got {cache:?}"
    );
    let content_type = reply.header("content-type");
    assert!(
        content_type.contains("application/json"),
        "{call}: content-type expected to contain application/json, got {content_type:?}"
    );
    let body = reply.json(call);
    let now_text = body["now"].as_str().unwrap_or_else(|| {
        panic!("{call}: expected a string field \"now\" (RFC 3339), got body {body}")
    });
    let now = DateTime::parse_from_rfc3339(now_text).unwrap_or_else(|e| {
        panic!("{call}: \"now\" should be RFC 3339, got {now_text:?} ({e}); body {body}")
    });
    assert_eq!(
        now.with_timezone(&Utc),
        want_now,
        "{call}: \"now\" expected the instant {want_now}, got {now_text:?}; body {body}"
    );
    assert_eq!(
        body["sydneyDate"].as_str(),
        Some(want_day),
        "{call}: \"sydneyDate\" expected {want_day:?} (the Sydney calendar date at {want_now}), \
         got body {body}"
    );
}

/// Checks `reply` is a `400 Bad Request` uncached JSON [`ApiError`].
fn assert_bad_request(reply: &Reply, call: &str) {
    assert_eq!(
        reply.status,
        StatusCode::BAD_REQUEST,
        "{call}: expected 400 Bad Request, got {} with body {:?}",
        reply.status,
        reply.text()
    );
    let cache = reply.header("cache-control");
    assert!(
        cache.contains("no-store"),
        "{call}: cache-control expected to contain no-store, got {cache:?}"
    );
    let body = reply.json(call);
    let error: ApiError = serde_json::from_value(body.clone())
        .unwrap_or_else(|e| panic!("{call}: body {body} is not an ApiError {{ error }}: {e}"));
    assert!(
        !error.error.trim().is_empty(),
        "{call}: expected a non-empty ApiError.error, got {body}"
    );
}

#[tokio::test]
async fn get_clock_reads_the_fixed_clock_and_its_sydney_date() {
    let cases = [
        ("2026-10-03T13:59:59Z", "2026-10-03", "AEST 23:59:59"),
        ("2026-10-03T14:00:00Z", "2026-10-04", "AEST midnight"),
        (
            "2026-04-05T13:59:59Z",
            "2026-04-05",
            "AEST 23:59:59 after fall-back",
        ),
    ];
    for (instant, day, why) in cases {
        let router = build_test_clock_router(Arc::new(FixedClock::new(utc(instant))));
        let reply = get(&router, "/clock").await;
        let call = format!("GET /clock with FixedClock at {instant} [{why}]");
        assert_clock_reply(&reply, &call, utc(instant), day);
    }
}

#[tokio::test]
async fn put_clock_moves_the_shared_clock() {
    let clock = Arc::new(FixedClock::new(utc("2026-01-01T00:00:00Z")));
    let router = build_test_clock_router(clock.clone());
    let steps = [
        (
            "2026-10-04T12:59:59Z",
            "2026-10-04",
            "AEDT 23:59:59 on the 23-hour day",
        ),
        (
            "2026-10-04T13:00:00Z",
            "2026-10-05",
            "AEDT midnight, 1 second later",
        ),
        (
            "2026-04-05T14:00:00Z",
            "2026-04-06",
            "AEST midnight after the 25-hour day",
        ),
        (
            "2026-10-05T00:00:00+11:00",
            "2026-10-05",
            "an offset time, Sydney midnight",
        ),
    ];
    for (instant, day, why) in steps {
        let call = format!("PUT /clock {{\"now\":{instant:?}}} [{why}]");
        let reply = put_clock(&router, instant).await;
        assert_clock_reply(&reply, &call, utc(instant), day);
        assert_eq!(
            clock.now(),
            utc(instant),
            "{call}: the shared FixedClock should now read {instant}, got {}",
            clock.now()
        );
        let read = get(&router, "/clock").await;
        assert_clock_reply(
            &read,
            &format!("GET /clock after {call}"),
            utc(instant),
            day,
        );
    }
}

#[tokio::test]
async fn bad_put_clock_bodies_are_rejected_and_leave_the_clock_alone() {
    let start = utc("2026-10-03T01:00:00Z");
    let clock = Arc::new(FixedClock::new(start));
    let router = build_test_clock_router(clock.clone());
    let bodies = [
        ("not JSON at all", "invalid JSON"),
        ("{\"now\":", "truncated JSON"),
        ("{\"now\":\"not-a-time\"}", "a string that is not RFC 3339"),
        ("{\"now\":\"2026-10-03 14:00:00\"}", "a time with no offset"),
        ("{\"now\":\"2026-13-40T25:00:00Z\"}", "an impossible date"),
    ];
    for (body, why) in bodies {
        let call = format!("PUT /clock with body {body:?} ({why}) while the clock reads {start}");
        let reply = send_json(&router, Method::PUT, "/clock", body).await;
        assert_bad_request(&reply, &call);
        assert_eq!(
            clock.now(),
            start,
            "{call}: a rejected PUT must leave the clock at {start}, got {}",
            clock.now()
        );
        let read = get(&router, "/clock").await;
        assert_clock_reply(
            &read,
            &format!("GET /clock after {call}"),
            start,
            "2026-10-03",
        );
    }

    let invalid_utf8_call = format!("PUT /clock with non-UTF-8 bytes [0xff, 0xfe] at {start}");
    let reply = send_bytes(&router, Method::PUT, "/clock", vec![0xff, 0xfe]).await;
    assert_bad_request(&reply, &invalid_utf8_call);
    assert_eq!(
        clock.now(),
        start,
        "{invalid_utf8_call}: non-UTF-8 body must leave clock at {start}, got {}",
        clock.now()
    );
}

#[tokio::test]
async fn the_public_router_has_no_clock_control() {
    let pool = PgPoolOptions::new()
        .max_connections(1)
        .acquire_timeout(Duration::from_secs(3))
        .connect_lazy(UNREACHABLE_DSN)
        .expect("parse the unreachable test DSN");
    let start = utc("2026-10-03T01:00:00Z");
    let clock = Arc::new(FixedClock::new(start));
    let router = build_router(pool, clock.clone());
    let read = send(&router, Method::GET, "/clock", &[]).await;
    assert_eq!(
        read.status,
        StatusCode::NOT_FOUND,
        "GET /clock on build_router (the public server): expected 404 because clock control \
         lives only on build_test_clock_router, got {} with body {:?}",
        read.status,
        read.text()
    );
    let write = put_clock(&router, "2027-01-01T00:00:00Z").await;
    assert_eq!(
        write.status,
        StatusCode::NOT_FOUND,
        "PUT /clock {{\"now\":\"2027-01-01T00:00:00Z\"}} on build_router (the public server): \
         expected 404, got {} with body {:?}",
        write.status,
        write.text()
    );
    assert_eq!(
        clock.now(),
        start,
        "PUT /clock on build_router must not move the clock from {start}, got {}",
        clock.now()
    );
}

#[tokio::test]
async fn put_clock_changes_todays_crumb_across_daylight_saving() {
    with_test_db(
        "put_clock_changes_todays_crumb_across_daylight_saving",
        |pool| async move {
            // Template indexes follow TEMPLATE_IDS.
            let plan = [
                (0, date(2026, 10, 3)),
                (1, date(2026, 10, 4)),
                (3, date(2026, 10, 5)),
                (2, date(2026, 4, 4)),
                (5, date(2026, 4, 5)),
                (6, date(2026, 4, 6)),
            ];
            schedule(&pool, &plan).await;
            let clock = Arc::new(FixedClock::new(utc("2026-01-01T00:00:00Z")));
            let control = build_test_clock_router(clock.clone());
            let public = build_router(pool.clone(), clock);
            let steps = [
                (
                    "2026-10-03T13:59:59Z",
                    "2026-10-03",
                    "AEST 23:59:59 before spring-forward",
                ),
                (
                    "2026-10-03T14:00:00Z",
                    "2026-10-04",
                    "AEST midnight, the 23-hour day starts",
                ),
                (
                    "2026-10-04T12:59:59Z",
                    "2026-10-04",
                    "AEDT 23:59:59, 23 hours later",
                ),
                (
                    "2026-10-04T13:00:00Z",
                    "2026-10-05",
                    "AEDT midnight, 1 second later",
                ),
                (
                    "2026-04-04T12:59:59Z",
                    "2026-04-04",
                    "AEDT 23:59:59 before fall-back",
                ),
                (
                    "2026-04-04T13:00:00Z",
                    "2026-04-05",
                    "AEDT midnight, the 25-hour day starts",
                ),
                (
                    "2026-04-05T13:59:59Z",
                    "2026-04-05",
                    "AEST 23:59:59, 25 hours later",
                ),
                (
                    "2026-04-05T14:00:00Z",
                    "2026-04-06",
                    "AEST midnight, 1 second later",
                ),
            ];
            for (instant, day, why) in steps {
                let put = put_clock(&control, instant).await;
                assert_clock_reply(
                    &put,
                    &format!("PUT /clock {instant} [{why}]"),
                    utc(instant),
                    day,
                );
                let (template, _) = plan
                    .iter()
                    .find(|(_, d)| d.to_string() == day)
                    .unwrap_or_else(|| panic!("test setup: nothing scheduled on {day}"));
                let want_template = TEMPLATE_IDS[*template];
                let call = format!(
                    "GET /api/crumbs on build_router right after PUT /clock {instant} [{why}]"
                );
                let reply = get(&public, "/api/crumbs").await;
                assert_eq!(
                    reply.status,
                    StatusCode::OK,
                    "{call}: expected 200 with the {day} {want_template} crumb, got {} body {:?}",
                    reply.status,
                    reply.text()
                );
                let body = reply.json(&call);
                assert_eq!(
                    (body["date"].as_str(), body["template"].as_str()),
                    (Some(day), Some(want_template)),
                    "{call}: expected (date, template) ({day}, {want_template}), got body {body}"
                );
            }
        },
    )
    .await;
}
