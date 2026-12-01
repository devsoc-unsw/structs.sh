//! Read-only HTTP server for Structs CRUMBS.
//!
//! [`build_router`] serves today's crumb at `GET /api/crumbs`, choosing the
//! day by the [`Clock`]'s date in Sydney, and `GET /healthz`. Tests can
//! move a [`FixedClock`] through [`build_test_clock_router`]'s `/clock`.

mod clock;
mod convert;
mod routes;
mod test_clock;

pub use clock::{Clock, FixedClock, SystemClock, sydney_date};
pub use convert::to_crumb_response;
pub use crumbs_db::describe_db_error;
pub use routes::build_router;
pub use test_clock::build_test_clock_router;
