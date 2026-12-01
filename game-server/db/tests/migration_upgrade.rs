//! Verifies an existing database upgrades cleanly to the latest migration
//! without losing scheduled rows, whether it was left at
//! `0001_daily_puzzles` (table `daily_puzzles`, column `puzzle_date`) or at
//! `0002_rename_daily_challenges` (table `daily_challenges`, column
//! `challenge_date`). After the upgrade the rows live in table `crumbs`,
//! column `crumb_date`, and the old table is gone. The old names here are
//! the history that the migrations rename, on purpose. Runs only when
//! `DATABASE_URL` is set, in its own disposable schema.

mod common;

use chrono::NaiveDate;
use common::{date, new_crumb, samples, with_empty_schema};
use crumbs_db::{get_public_crumb_by_date, migrate};
use sqlx::PgPool;

/// Applies only the migrations up to and including `version`.
async fn migrate_up_to(pool: &PgPool, version: i64, label: &str) {
    let mut migrator = sqlx::migrate!("./migrations");
    migrator
        .migrations
        .to_mut()
        .retain(|m| m.version <= version);
    let have: Vec<i64> = migrator.migrations.iter().map(|m| m.version).collect();
    assert_eq!(
        have,
        (1..=version).collect::<Vec<_>>(),
        "test setup: expected migrations 1..={version} ({label}) in ./migrations, got versions {have:?}"
    );
    migrator
        .run(pool)
        .await
        .unwrap_or_else(|e| panic!("apply only {label} to an empty schema: {e}"));
}

/// Inserts one row for `day` (puzzle number 1) into `table` with its date
/// column named `date_column`, as an old schema stored it.
async fn insert_old_row(pool: &PgPool, table: &str, date_column: &str, day: NaiveDate) -> u32 {
    let crumb = new_crumb(&samples([0, 1, 2, 3, 4, 5, 6])[0], day);
    sqlx::query(&format!(
        "INSERT INTO {table} ({date_column}, number, template, template_version, \
         instance, rules, seed, goal, best_score, best_solution, bot_goal_rate, bot_best_rate) \
         VALUES ($1, 1, $2, 1, $3, $4, 7, $5, $6, $7, 0.25, 0.05)"
    ))
    .bind(crumb.crumb_date)
    .bind(crumb.instance.template_id())
    .bind(sqlx::types::Json(&crumb.instance))
    .bind(&crumb.rules)
    .bind(crumb.goal as i32)
    .bind(crumb.best_score as i32)
    .bind(sqlx::types::Json(&crumb.best_solution))
    .execute(pool)
    .await
    .unwrap_or_else(|e| panic!("insert a row into the old {table}.{date_column} table: {e}"));
    crumb.goal
}

/// After `migrate()`, the row for `day` is readable through the API, sits in
/// `crumbs.crumb_date`, and `old_table` no longer exists.
async fn expect_row_survived(
    pool: &PgPool,
    from: &str,
    old_table: &str,
    day: NaiveDate,
    goal: u32,
) {
    migrate(pool)
        .await
        .unwrap_or_else(|e| panic!("migrate() on a schema at {from}: {e}"));

    let call =
        format!("after migrate() upgrades {from} -> latest, get_public_crumb_by_date({day})");
    let got = get_public_crumb_by_date(pool, day)
        .await
        .unwrap_or_else(|e| panic!("{call}: query failed: {e:?}"))
        .unwrap_or_else(|| {
            panic!("{call}: expected the row inserted before the upgrade, got None")
        });
    assert_eq!(
        (got.number, got.goal, got.date),
        (1, goal, day),
        "{call}: expected (number, goal, date) of the pre-upgrade row, got {got:?}"
    );

    let sql = "SELECT crumb_date, number FROM crumbs";
    let rows: Vec<(NaiveDate, i32)> = sqlx::query_as(sql)
        .fetch_all(pool)
        .await
        .unwrap_or_else(|e| {
            panic!(
                "after upgrading {from}: `{sql}` failed ({e}); expected migration \
                 0003_rename_to_crumbs to rename the table to `crumbs` and its date column to `crumb_date`"
            )
        });
    assert_eq!(
        rows,
        vec![(day, 1)],
        "after upgrading {from}: `{sql}`: expected exactly the pre-upgrade row (crumb_date, number), got {rows:?}"
    );

    let old: Option<String> = sqlx::query_scalar("SELECT to_regclass($1)::text")
        .bind(old_table)
        .fetch_one(pool)
        .await
        .unwrap_or_else(|e| panic!("after upgrading {from}: look up table {old_table}: {e}"));
    assert_eq!(
        old, None,
        "after upgrading {from}: the old table {old_table:?} should no longer exist (renamed to crumbs), got {old:?}"
    );
}

#[tokio::test]
async fn upgrades_from_0001_daily_puzzles_preserving_rows() {
    with_empty_schema("upgrades_from_0001_daily_puzzles", |pool| async move {
        let from = "0001_daily_puzzles";
        migrate_up_to(&pool, 1, from).await;
        let day = date(2026, 7, 1);
        let goal = insert_old_row(&pool, "daily_puzzles", "puzzle_date", day).await;
        expect_row_survived(&pool, from, "daily_puzzles", day, goal).await;
    })
    .await;
}

#[tokio::test]
async fn upgrades_from_0002_rename_daily_challenges_preserving_rows() {
    with_empty_schema(
        "upgrades_from_0002_rename_daily_challenges",
        |pool| async move {
            let from = "0002_rename_daily_challenges";
            migrate_up_to(&pool, 2, from).await;
            let day = date(2026, 7, 2);
            let goal = insert_old_row(&pool, "daily_challenges", "challenge_date", day).await;
            expect_row_survived(&pool, from, "daily_challenges", day, goal).await;
        },
    )
    .await;
}
