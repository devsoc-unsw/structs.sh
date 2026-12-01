//! The conversion from a stored `PublicCrumb` to the `CrumbResponse` the
//! server sends. The JSON of `CrumbResponse` itself is pinned in
//! `api/tests/bindings.rs`. No database needed.

mod common;

use chrono::NaiveDate;
use common::fixtures::date;
use crumbs_api::CrumbResponse;
use crumbs_db::{CrumbInstance, PublicCrumb};
use crumbs_server::to_crumb_response;

/// One stored public crumb per template, paired with the served
/// `CrumbResponse` it must become.
fn conversions() -> Vec<(PublicCrumb, CrumbResponse)> {
    let public = |number: u32, instance: CrumbInstance, goal: u32, day: NaiveDate| PublicCrumb {
        number,
        instance,
        goal,
        date: day,
    };
    vec![
        (
            public(
                1,
                CrumbInstance::Quicksort {
                    values: vec![8, 1, 6, 3],
                    fixed: vec![1],
                },
                5,
                date(2026, 7, 1),
            ),
            CrumbResponse::Quicksort {
                number: 1,
                values: vec![8, 1, 6, 3],
                fixed: vec![1],
                goal: 5,
                date: date(2026, 7, 1),
            },
        ),
        (
            public(
                2,
                CrumbInstance::Bubble {
                    values: vec![3, -1, 2],
                    fixed: vec![0, 2],
                    target_passes: 2,
                },
                2,
                date(2026, 7, 2),
            ),
            CrumbResponse::Bubble {
                number: 2,
                values: vec![3, -1, 2],
                fixed: vec![0, 2],
                target_passes: 2,
                goal: 2,
                date: date(2026, 7, 2),
            },
        ),
        (
            public(
                3,
                CrumbInstance::InsertionBeatsMerge {
                    values: vec![4, 3, 2, 1],
                    fixed: vec![],
                },
                6,
                date(2026, 7, 3),
            ),
            CrumbResponse::InsertionBeatsMerge {
                number: 3,
                values: vec![4, 3, 2, 1],
                fixed: vec![],
                goal: 6,
                date: date(2026, 7, 3),
            },
        ),
        (
            public(
                4,
                CrumbInstance::AvlRotations {
                    values: vec![10, 20, 30],
                    fixed: vec![2],
                },
                1,
                date(2026, 7, 4),
            ),
            CrumbResponse::AvlRotations {
                number: 4,
                values: vec![10, 20, 30],
                fixed: vec![2],
                goal: 1,
                date: date(2026, 7, 4),
            },
        ),
        (
            public(
                5,
                CrumbInstance::BstForcedOrder {
                    values: vec![1, 2, 3],
                    target_tree: vec![2, 1, 3],
                },
                3,
                date(2026, 7, 5),
            ),
            CrumbResponse::BstForcedOrder {
                number: 5,
                values: vec![1, 2, 3],
                target_tree: vec![2, 1, 3],
                goal: 3,
                date: date(2026, 7, 5),
            },
        ),
        (
            public(
                6,
                CrumbInstance::UpsetBstBeatsAvl {
                    values: vec![7, 3, 11],
                    fixed: vec![1],
                },
                2,
                date(2026, 7, 6),
            ),
            CrumbResponse::UpsetBstBeatsAvl {
                number: 6,
                values: vec![7, 3, 11],
                fixed: vec![1],
                goal: 2,
                date: date(2026, 7, 6),
            },
        ),
        (
            public(
                7,
                CrumbInstance::LinkedListIndexDrift {
                    start: vec![1, 2, 3],
                    target: vec![3, 1],
                },
                4,
                date(2026, 7, 7),
            ),
            CrumbResponse::LinkedListIndexDrift {
                number: 7,
                start: vec![1, 2, 3],
                target: vec![3, 1],
                goal: 4,
                date: date(2026, 7, 7),
            },
        ),
    ]
}

#[test]
fn to_crumb_response_keeps_every_field_of_every_template() {
    for (public, want) in conversions() {
        let got = to_crumb_response(public.clone());
        assert_eq!(
            got, want,
            "to_crumb_response({public:?}): expected {want:?}, got {got:?}"
        );
    }
}
