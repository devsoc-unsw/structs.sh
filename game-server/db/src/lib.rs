//! Postgres schema, migrations, and queries for Structs CRUMBS.
//!
//! Each day's crumb is one row of `crumbs`. [`insert_crumb`] checks
//! a crumb and gives it the next number; the `get_*` and `list_*` queries
//! read full [`CrumbRecord`]s, or [`PublicCrumb`]s that leave out
//! the seed, best score, best solution, and bot rates.

mod date;
mod db;
mod error;
mod instance;
mod model;
mod rows;
mod sanitize;
pub mod seed;

pub use crumbs::linked_list_index_drift::Operation;
pub use date::sydney_date;
pub use db::{
    connect, get_crumb_by_date, get_public_crumb_by_date, insert_crumb, list_crumbs_in_range,
    list_public_crumbs_in_range, migrate,
};
pub use error::DbError;
pub use model::{CrumbInstance, CrumbRecord, CrumbSolution, InsertOutcome, NewCrumb, PublicCrumb};
pub use sanitize::describe_db_error;
