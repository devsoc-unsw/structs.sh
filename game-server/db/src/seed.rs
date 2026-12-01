//! A fixed set of public crumbs for local stacks and end-to-end tests.
//!
//! [`fixture_crumbs`] schedules one crumb for each launch template on fixed
//! dates. `2026-10-06` is left empty on purpose, so tests can see the "no
//! crumb today" state. Every fixture's best solution was checked with
//! `crumbs`, and [`insert_crumb`] checks it again on every insert.

use chrono::NaiveDate;
use crumbs::linked_list_index_drift::Operation;
use sqlx::PgPool;

use crate::date::sydney_date;
use crate::db::insert_crumb;
use crate::error::DbError;
use crate::model::{CrumbInstance, CrumbSolution, InsertOutcome, NewCrumb};

/// The day no fixture runs, kept empty for the "no crumb today" tests.
const UNSCHEDULED_DAY: (i32, u32, u32) = (2026, 10, 6);

/// What [`seed_fixtures`] did.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SeedSummary {
    /// Fixtures stored by this run.
    pub inserted: usize,
    /// Fixtures whose day already had a crumb, left unchanged.
    pub existing: usize,
}

/// The calendar date `year-month-day`, which must exist.
fn day(year: i32, month: u32, day: u32) -> NaiveDate {
    NaiveDate::from_ymd_opt(year, month, day).unwrap_or(NaiveDate::MIN)
}

/// A fixture for `date` with the template's own rules text.
fn fixture(
    date: NaiveDate,
    seed: u64,
    instance: CrumbInstance,
    goal: u32,
    best_score: u32,
    best_solution: CrumbSolution,
) -> NewCrumb {
    NewCrumb {
        crumb_date: date,
        template_version: 1,
        rules: instance.rules(),
        instance,
        seed,
        goal,
        best_score,
        best_solution,
        bot_goal_rate: 0.25,
        bot_best_rate: 0.05,
    }
}

/// The quicksort crumb the fixtures run on `2026-10-03`, moved to `date`.
fn quicksort_fixture(date: NaiveDate) -> NewCrumb {
    fixture(
        date,
        3,
        CrumbInstance::Quicksort {
            values: vec![8, 1, 6, 3, 2, 7, 4, 5],
            fixed: vec![1, 4, 6],
        },
        34,
        36,
        CrumbSolution::Arrangement(vec![8, 1, 6, 3, 2, 5, 4, 7]),
    )
}

/// One valid crumb per launch template, in date order, with no crumb on
/// `2026-10-06`.
pub fn fixture_crumbs() -> Vec<NewCrumb> {
    vec![
        fixture(
            day(2026, 4, 4),
            1,
            CrumbInstance::InsertionBeatsMerge {
                values: vec![3, 5, 4, 1, 7, 9, 2, 8, 6],
                fixed: vec![3, 7, 8],
            },
            13,
            14,
            CrumbSolution::Arrangement(vec![4, 2, 9, 1, 5, 7, 3, 8, 6]),
        ),
        fixture(
            day(2026, 4, 5),
            1,
            CrumbInstance::UpsetBstBeatsAvl {
                values: vec![3, 5, 12, 14, 11, 1, 4, 9, 6, 2, 8, 13, 7, 10],
                fixed: vec![3, 4, 5, 10, 12, 13],
            },
            3,
            5,
            CrumbSolution::Arrangement(vec![9, 3, 2, 14, 11, 1, 5, 4, 6, 12, 8, 13, 7, 10]),
        ),
        fixture(
            day(2026, 4, 6),
            1,
            CrumbInstance::LinkedListIndexDrift {
                start: vec![6, 7, 5, 4, 1, 2],
                target: vec![7, 5, 6, 4, 1, 2],
            },
            7,
            5,
            CrumbSolution::Operations(vec![
                Operation::Delete { index: 0 },
                Operation::Insert { value: 6, index: 2 },
            ]),
        ),
        quicksort_fixture(day(2026, 10, 3)),
        fixture(
            day(2026, 10, 4),
            1,
            CrumbInstance::Bubble {
                values: vec![1, 6, 3, 8, 4, 5, 2, 7],
                fixed: vec![0, 4, 7],
                target_passes: 6,
            },
            15,
            16,
            CrumbSolution::Arrangement(vec![1, 8, 6, 5, 4, 3, 2, 7]),
        ),
        fixture(
            day(2026, 10, 5),
            1,
            CrumbInstance::AvlRotations {
                values: vec![3, 5, 4, 1, 7, 9, 2, 8, 6],
                fixed: vec![3, 7, 8],
            },
            8,
            10,
            CrumbSolution::Arrangement(vec![3, 7, 5, 1, 2, 4, 9, 8, 6]),
        ),
        fixture(
            day(2026, 10, 7),
            1,
            CrumbInstance::BstForcedOrder {
                values: vec![5, 3, 9, 2, 10, 4, 1, 7, 8, 6],
                target_tree: vec![9, 4, 2, 1, 3, 7, 6, 5, 8, 10],
            },
            4,
            5,
            CrumbSolution::Arrangement(vec![9, 4, 2, 7, 1, 3, 6, 8, 10, 5]),
        ),
    ]
}

/// Schedules every [`fixture_crumbs`] crumb whose day is still free.
///
/// Running it again changes nothing: days that already have a crumb are
/// counted as [`SeedSummary::existing`].
pub async fn seed_fixtures(pool: &PgPool) -> Result<SeedSummary, DbError> {
    let mut summary = SeedSummary {
        inserted: 0,
        existing: 0,
    };
    for crumb in fixture_crumbs() {
        match insert_crumb(pool, &crumb).await? {
            InsertOutcome::Inserted(_) => summary.inserted += 1,
            InsertOutcome::AlreadyScheduled(_) => summary.existing += 1,
        }
    }
    Ok(summary)
}

/// Schedules the fixtures' quicksort crumb for the Sydney date of `now`,
/// unless a crumb already runs that day.
///
/// Returns `Ok(None)` when that date is `2026-10-06`, which stays empty for
/// tests.
pub async fn seed_today_if_missing(
    pool: &PgPool,
    now: chrono::DateTime<chrono::Utc>,
) -> Result<Option<InsertOutcome>, DbError> {
    let today = sydney_date(now);
    let (year, month, dom) = UNSCHEDULED_DAY;
    if today == day(year, month, dom) {
        return Ok(None);
    }
    insert_crumb(pool, &quicksort_fixture(today))
        .await
        .map(Some)
}
