//! Connecting, migrating, and querying the `crumbs` table.

use std::cmp::Ordering;

use crate::error::DbError;
use crate::model::{CrumbRecord, InsertOutcome, NewCrumb, PublicCrumb};
use crate::rows::{PUBLIC_COLUMNS, RECORD_COLUMNS, public_from_row, record_from_row};
use chrono::NaiveDate;
use sqlx::PgPool;
use sqlx::postgres::PgPoolOptions;
use sqlx::types::Json;

/// Advisory lock key held while assigning a crumb number, so concurrent
/// inserts get gap-free sequential numbers.
const NUMBER_LOCK: i64 = 7_382_915_401;

/// Opens a pool of up to 5 connections to `database_url`.
pub async fn connect(database_url: &str) -> Result<PgPool, DbError> {
    Ok(PgPoolOptions::new()
        .max_connections(5)
        .connect(database_url)
        .await?)
}

/// Applies any schema migrations not yet run.
pub async fn migrate(pool: &PgPool) -> Result<(), DbError> {
    sqlx::migrate!("./migrations").run(pool).await?;
    Ok(())
}

/// Converts a `u32` field to an `INTEGER` column value.
fn signed(field: &str, value: u32) -> Result<i32, DbError> {
    i32::try_from(value)
        .map_err(|_| DbError::InvalidData(format!("{field} {value} does not fit in an INTEGER")))
}

/// Checks a bot rate is a finite share in `0.0..=1.0`.
fn check_rate(field: &str, rate: f64) -> Result<(), DbError> {
    if rate.is_finite() && (0.0..=1.0).contains(&rate) {
        Ok(())
    } else {
        Err(DbError::InvalidData(format!(
            "{field} {rate} is not between 0 and 1"
        )))
    }
}

/// Checks every field of `crumb` before anything touches the database.
fn validate(crumb: &NewCrumb) -> Result<(), DbError> {
    if crumb.template_version < 1 {
        return Err(DbError::InvalidData(
            "template_version must be at least 1".to_owned(),
        ));
    }
    if crumb.rules.trim().is_empty() {
        return Err(DbError::InvalidData("rules must not be blank".to_owned()));
    }
    crumb.instance.validate_shape()?;
    signed("template_version", crumb.template_version)?;
    signed("goal", crumb.goal)?;
    signed("best_score", crumb.best_score)?;
    check_rate("bot_goal_rate", crumb.bot_goal_rate)?;
    check_rate("bot_best_rate", crumb.bot_best_rate)?;
    if crumb
        .instance
        .score_direction()
        .cmp_outcomes(Some(crumb.best_score), Some(crumb.goal))
        == Ordering::Less
    {
        return Err(DbError::InvalidData(format!(
            "best_score {} does not reach goal {} for {}",
            crumb.best_score,
            crumb.goal,
            crumb.instance.template_id()
        )));
    }
    match crumb.instance.score_solution(&crumb.best_solution)? {
        Some(score) if score == crumb.best_score => Ok(()),
        Some(score) => Err(DbError::InvalidData(format!(
            "best_solution scores {score}, not best_score {}",
            crumb.best_score
        ))),
        None => Err(DbError::InvalidData(
            "best_solution does not solve the crumb".to_owned(),
        )),
    }
}

/// Schedules `crumb` for its day with the next crumb number.
///
/// Validates the crumb first, including that `best_solution` solves it
/// with exactly `best_score`. When a crumb already runs that day, returns
/// it unchanged as [`InsertOutcome::AlreadyScheduled`].
pub async fn insert_crumb(pool: &PgPool, crumb: &NewCrumb) -> Result<InsertOutcome, DbError> {
    validate(crumb)?;
    let mut tx = pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock($1)")
        .bind(NUMBER_LOCK)
        .execute(&mut *tx)
        .await?;
    let existing = sqlx::query(&format!(
        "SELECT {RECORD_COLUMNS} FROM crumbs WHERE crumb_date = $1"
    ))
    .bind(crumb.crumb_date)
    .fetch_optional(&mut *tx)
    .await?;
    if let Some(row) = existing {
        let record = record_from_row(&row)?;
        tx.commit().await?;
        return Ok(InsertOutcome::AlreadyScheduled(record));
    }
    let number: i32 = sqlx::query_scalar("SELECT COALESCE(MAX(number), 0) + 1 FROM crumbs")
        .fetch_one(&mut *tx)
        .await?;
    let row = sqlx::query(&format!(
        "INSERT INTO crumbs (crumb_date, number, template, template_version, \
         instance, rules, seed, goal, best_score, best_solution, bot_goal_rate, bot_best_rate) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING {RECORD_COLUMNS}"
    ))
    .bind(crumb.crumb_date)
    .bind(number)
    .bind(crumb.instance.template_id())
    .bind(signed("template_version", crumb.template_version)?)
    .bind(Json(&crumb.instance))
    .bind(&crumb.rules)
    .bind(crumb.seed as i64)
    .bind(signed("goal", crumb.goal)?)
    .bind(signed("best_score", crumb.best_score)?)
    .bind(Json(&crumb.best_solution))
    .bind(crumb.bot_goal_rate)
    .bind(crumb.bot_best_rate)
    .fetch_one(&mut *tx)
    .await?;
    let record = record_from_row(&row)?;
    tx.commit().await?;
    Ok(InsertOutcome::Inserted(record))
}

/// The full record scheduled for `date`, if any.
pub async fn get_crumb_by_date(
    pool: &PgPool,
    date: NaiveDate,
) -> Result<Option<CrumbRecord>, DbError> {
    sqlx::query(&format!(
        "SELECT {RECORD_COLUMNS} FROM crumbs WHERE crumb_date = $1"
    ))
    .bind(date)
    .fetch_optional(pool)
    .await?
    .as_ref()
    .map(record_from_row)
    .transpose()
}

/// The public view of the crumb for `date`, if any; never reads private
/// columns.
pub async fn get_public_crumb_by_date(
    pool: &PgPool,
    date: NaiveDate,
) -> Result<Option<PublicCrumb>, DbError> {
    sqlx::query(&format!(
        "SELECT {PUBLIC_COLUMNS} FROM crumbs WHERE crumb_date = $1"
    ))
    .bind(date)
    .fetch_optional(pool)
    .await?
    .as_ref()
    .map(public_from_row)
    .transpose()
}

/// Full records from `start` to `end_inclusive`, oldest first.
pub async fn list_crumbs_in_range(
    pool: &PgPool,
    start: NaiveDate,
    end_inclusive: NaiveDate,
) -> Result<Vec<CrumbRecord>, DbError> {
    sqlx::query(&format!(
        "SELECT {RECORD_COLUMNS} FROM crumbs \
         WHERE crumb_date >= $1 AND crumb_date <= $2 ORDER BY crumb_date ASC"
    ))
    .bind(start)
    .bind(end_inclusive)
    .fetch_all(pool)
    .await?
    .iter()
    .map(record_from_row)
    .collect()
}

/// Public views from `start` to `end_inclusive`, oldest first; never reads
/// private columns.
pub async fn list_public_crumbs_in_range(
    pool: &PgPool,
    start: NaiveDate,
    end_inclusive: NaiveDate,
) -> Result<Vec<PublicCrumb>, DbError> {
    sqlx::query(&format!(
        "SELECT {PUBLIC_COLUMNS} FROM crumbs \
         WHERE crumb_date >= $1 AND crumb_date <= $2 ORDER BY crumb_date ASC"
    ))
    .bind(start)
    .bind(end_inclusive)
    .fetch_all(pool)
    .await?
    .iter()
    .map(public_from_row)
    .collect()
}
