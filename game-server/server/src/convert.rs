//! Turning a stored public crumb into the API's [`CrumbResponse`].

use crumbs_api::CrumbResponse;
use crumbs_db::{CrumbInstance, PublicCrumb};

/// The API form of `crumb`, with the same JSON fields.
pub fn to_crumb_response(crumb: PublicCrumb) -> CrumbResponse {
    let PublicCrumb {
        number,
        instance,
        goal,
        date,
    } = crumb;
    match instance {
        CrumbInstance::Quicksort { values, fixed } => CrumbResponse::Quicksort {
            number,
            values,
            fixed,
            goal,
            date,
        },
        CrumbInstance::Bubble {
            values,
            fixed,
            target_passes,
        } => CrumbResponse::Bubble {
            number,
            values,
            fixed,
            target_passes,
            goal,
            date,
        },
        CrumbInstance::InsertionBeatsMerge { values, fixed } => {
            CrumbResponse::InsertionBeatsMerge {
                number,
                values,
                fixed,
                goal,
                date,
            }
        }
        CrumbInstance::AvlRotations { values, fixed } => CrumbResponse::AvlRotations {
            number,
            values,
            fixed,
            goal,
            date,
        },
        CrumbInstance::BstForcedOrder {
            values,
            target_tree,
        } => CrumbResponse::BstForcedOrder {
            number,
            values,
            target_tree,
            goal,
            date,
        },
        CrumbInstance::UpsetBstBeatsAvl { values, fixed } => CrumbResponse::UpsetBstBeatsAvl {
            number,
            values,
            fixed,
            goal,
            date,
        },
        CrumbInstance::LinkedListIndexDrift { start, target } => {
            CrumbResponse::LinkedListIndexDrift {
                number,
                start,
                target,
                goal,
                date,
            }
        }
    }
}
