use crumbs::heap::{self, HeapOp, HeapOrder};
use crumbs::wire::step_log_request;
use serde_json::{Value, json};

// Wire JSON for the `step_log` export, `algorithm: "binary-heap"` (docs/heap.md, 1b).
// Expected replies are worked by hand from the 1a contract ("Exact step order"): a 0-indexed
// array, children of i at 2i + 1 and 2i + 2, "better" is strictly smaller (min) or strictly
// greater (max), equal keys never swap, sift down picks the left child on a tie. `comparisons`
// counts compareParent and compareChildren steps, `swaps` counts swap steps.

const ALGORITHM: &str = "binary-heap";

fn request(order: &str, capacity: usize, items: &[i32], op: Value) -> Value {
    json!({
        "algorithm": ALGORITHM,
        "order": order,
        "capacity": capacity,
        "items": items,
        "op": op,
    })
}

fn insert(key: i32) -> Value {
    json!({"kind": "insert", "key": key})
}

fn pop() -> Value {
    json!({"kind": "pop"})
}

fn rebuild() -> Value {
    json!({"kind": "rebuild"})
}

fn append(key: i32, index: usize) -> Value {
    json!({"kind": "append", "key": key, "index": index})
}

fn compare_parent(index: usize, parent: usize, swap: bool) -> Value {
    json!({"kind": "compareParent", "index": index, "parent": parent, "swap": swap})
}

fn compare_children(
    index: usize,
    left: usize,
    right: Option<usize>,
    best: usize,
    swap: bool,
) -> Value {
    json!({
        "kind": "compareChildren", "index": index, "left": left,
        "right": right, "best": best, "swap": swap,
    })
}

fn swap(parent: usize, child: usize) -> Value {
    json!({"kind": "swap", "parent": parent, "child": child})
}

fn settled(key: i32, index: usize) -> Value {
    json!({"kind": "settled", "key": key, "index": index})
}

fn reinserted(key: i32, index: usize) -> Value {
    json!({"kind": "reinserted", "key": key, "index": index})
}

/// The whole reply, with `comparisons` and `swaps` counted from the hand-written `steps`.
fn reply(items: &[i32], steps: Vec<Value>, popped: Option<i32>) -> Value {
    let count = |kinds: &[&str]| {
        steps
            .iter()
            .filter(|step| kinds.iter().any(|kind| step["kind"] == *kind))
            .count()
    };
    let comparisons = count(&["compareParent", "compareChildren"]);
    let swaps = count(&["swap"]);
    json!({
        "items": items, "steps": steps, "comparisons": comparisons,
        "swaps": swaps, "popped": popped,
    })
}

fn assert_reply(request: &Value, expected: Value, behaviour: &str) {
    let bytes = request.to_string().into_bytes();
    let reply = step_log_request(&bytes).unwrap_or_else(|message| {
        panic!("step_log_request({request}) should succeed ({behaviour}), got Err({message:?})")
    });
    let reply: Value = serde_json::from_str(&reply).unwrap_or_else(|error| {
        panic!("step_log_request({request}) reply {reply:?} should be JSON: {error}")
    });
    assert_eq!(
        reply, expected,
        "step_log_request({request}): {behaviour};\n expected {expected},\n got      {reply}"
    );
}

/// Matches `needle` as a whole alphanumeric token (case-insensitive) so short field names cannot
/// match inside longer words or unrelated numbers.
fn contains_token(haystack: &str, needle: &str) -> bool {
    let bytes = haystack.as_bytes();
    let is_word = |b: u8| b.is_ascii_alphanumeric();
    haystack.match_indices(needle).any(|(pos, _)| {
        let before_ok = pos == 0 || !is_word(bytes[pos - 1]);
        let end = pos + needle.len();
        let after_ok = end == bytes.len() || !is_word(bytes[end]);
        before_ok && after_ok
    })
}

/// Must fail with a non-empty message containing every needle (ignoring case). Returns it.
fn assert_rejected(request: &Value, needles: &[&str], behaviour: &str) -> String {
    let reply = step_log_request(request.to_string().as_bytes());
    let message = reply.clone().err().unwrap_or_default();
    let lower = message.to_lowercase();
    let named = needles
        .iter()
        .all(|needle| contains_token(&lower, &needle.to_lowercase()));
    assert!(
        reply.is_err() && !message.trim().is_empty() && named,
        "step_log_request({request}): {behaviour}, so it should return Err with a non-empty message naming {needles:?}; got {reply:?}"
    );
    message
}

/// Reads `field` of the test's own request as a `T`, to call `heap::run` directly.
fn decode<T: serde::de::DeserializeOwned>(request: &Value, field: &str) -> T {
    let value = &request[field];
    serde_json::from_value(value.clone()).unwrap_or_else(|error| {
        panic!("test fixture broken: `{field}` {value} of request {request} should decode as {}: {error}", std::any::type_name::<T>())
    })
}

/// Must fail with exactly the message `heap::run` gives for the request's fields.
fn assert_run_error_unchanged(request: &Value, needles: &[&str], behaviour: &str) {
    let message = assert_rejected(request, needles, behaviour);
    let order: HeapOrder = decode(request, "order");
    let capacity: usize = decode(request, "capacity");
    let items: Vec<i32> = decode(request, "items");
    let op: HeapOp = decode(request, "op");
    let direct = heap::run(order, capacity, &items, op);
    assert_eq!(
        Err(message.clone()),
        direct,
        "step_log_request({request}): {behaviour}; the wire should return heap::run's error unchanged.\n wire      Err({message:?})\n heap::run {direct:?}"
    );
}

fn baseline() -> Value {
    request("max", 15, &[9, 4, 7], insert(8))
}

fn assert_baseline() {
    let steps = vec![
        append(8, 3),
        compare_parent(3, 1, true),
        swap(1, 3),
        compare_parent(1, 0, false),
        settled(8, 1),
    ];
    assert_reply(
        &baseline(),
        reply(&[9, 8, 7, 4], steps, None),
        "baseline: max insert(8) into [9, 4, 7] appends at 3, swaps past 4, stops below 9 at 1",
    );
}

fn with(mut request: Value, field: &str, value: Value) -> Value {
    request[field] = value;
    request
}

fn without(mut request: Value, field: &str) -> Value {
    if let Some(object) = request.as_object_mut() {
        object.remove(field);
    }
    request
}

#[test]
fn max_insert_sifts_part_of_the_way() {
    assert_baseline();
}

#[test]
fn binary_heap_wire_replies() {
    let full: Vec<i32> = (0..15).collect();
    let cases = [
        (
            request("min", 15, &[2, 4, 3, 5], insert(1)),
            reply(
                &[1, 2, 3, 5, 4],
                vec![
                    append(1, 4),
                    compare_parent(4, 1, true),
                    swap(1, 4),
                    compare_parent(1, 0, true),
                    swap(0, 1),
                    settled(1, 0),
                ],
                None,
            ),
            "min insert(1) into [2, 4, 3, 5] appends at 4, swaps past 4 then 2, settles at the root",
        ),
        (
            request("min", 15, &[], insert(5)),
            reply(&[5], vec![append(5, 0), settled(5, 0)], None),
            "min insert(5) into [] appends at 0 and settles there with no compare",
        ),
        (
            request("max", 15, &[], insert(5)),
            reply(&[5], vec![append(5, 0), settled(5, 0)], None),
            "max insert(5) into [] appends at 0 and settles there with no compare",
        ),
        (
            request("min", 15, &full, insert(3)),
            reply(&full, vec![json!({"kind": "heapFull", "key": 3})], None),
            "min insert(3) into 15 items at capacity 15 is heapFull, items unchanged",
        ),
        (
            request("max", 3, &[9, 4, 7], insert(8)),
            reply(
                &[9, 4, 7],
                vec![json!({"kind": "heapFull", "key": 8})],
                None,
            ),
            "max insert(8) into [9, 4, 7] at capacity 3 is heapFull, items unchanged",
        ),
        (
            request("max", 15, &[10, 9, 8, 3, 5, 6, 7], pop()),
            reply(
                &[9, 7, 8, 3, 5, 6],
                vec![
                    json!({"kind": "takeRoot", "key": 10}),
                    json!({"kind": "moveLastToRoot", "key": 7, "from": 6}),
                    compare_children(0, 1, Some(2), 1, true),
                    swap(0, 1),
                    compare_children(1, 3, Some(4), 4, false),
                    settled(7, 1),
                ],
                Some(10),
            ),
            "max pop of [10, 9, 8, 3, 5, 6, 7] takes 10, moves 7 to the root, swaps with 9, stops above 3 and 5",
        ),
        (
            request("min", 15, &[1, 2, 3, 4, 5], pop()),
            reply(
                &[2, 4, 3, 5],
                vec![
                    json!({"kind": "takeRoot", "key": 1}),
                    json!({"kind": "moveLastToRoot", "key": 5, "from": 4}),
                    compare_children(0, 1, Some(2), 1, true),
                    swap(0, 1),
                    compare_children(1, 3, None, 3, true),
                    swap(1, 3),
                    settled(5, 3),
                ],
                Some(1),
            ),
            "min pop of [1, 2, 3, 4, 5] moves 5 to the root, swaps with 2, then with 4 (right: null), settles at 3",
        ),
        (
            request("max", 15, &[7], pop()),
            reply(
                &[],
                vec![
                    json!({"kind": "takeRoot", "key": 7}),
                    json!({"kind": "poppedLast", "key": 7}),
                ],
                Some(7),
            ),
            "max pop of [7] takes 7 and ends with poppedLast, popped 7, items []",
        ),
        (
            request("min", 15, &[], pop()),
            reply(&[], vec![json!({"kind": "empty"})], None),
            "min pop of [] is empty, popped null",
        ),
        (
            request("max", 15, &[], pop()),
            reply(&[], vec![json!({"kind": "empty"})], None),
            "max pop of [] is empty, popped null",
        ),
        (
            request("min", 15, &[9, 4, 7], rebuild()),
            reply(
                &[4, 9, 7],
                vec![
                    json!({"kind": "startRebuild", "order": "min"}),
                    append(9, 0),
                    reinserted(9, 0),
                    append(4, 1),
                    compare_parent(1, 0, true),
                    swap(0, 1),
                    reinserted(4, 0),
                    append(7, 2),
                    compare_parent(2, 0, false),
                    reinserted(7, 2),
                    json!({"kind": "rebuilt", "order": "min"}),
                ],
                None,
            ),
            "rebuild of the max heap [9, 4, 7] as min re-inserts 9, 4, 7 in array order",
        ),
        (
            request("min", 15, &[], rebuild()),
            reply(
                &[],
                vec![
                    json!({"kind": "startRebuild", "order": "min"}),
                    json!({"kind": "rebuilt", "order": "min"}),
                ],
                None,
            ),
            "min rebuild of [] is startRebuild then rebuilt",
        ),
        (
            request("max", 15, &[], rebuild()),
            reply(
                &[],
                vec![
                    json!({"kind": "startRebuild", "order": "max"}),
                    json!({"kind": "rebuilt", "order": "max"}),
                ],
                None,
            ),
            "max rebuild of [] is startRebuild then rebuilt",
        ),
    ];
    for (req, want, behaviour) in cases {
        assert_reply(&req, want, behaviour);
    }
}

#[test]
fn rejects_missing_or_null_fields() {
    assert_baseline();
    for field in ["order", "capacity", "items", "op"] {
        assert_rejected(
            &without(baseline(), field),
            &[field],
            "a binary-heap request needs all of order, capacity, items and op",
        );
        assert_rejected(
            &with(baseline(), field, Value::Null),
            &[field],
            "a null value is the wrong type, so the message names the field",
        );
    }
}

#[test]
fn rejects_unknown_top_level_fields() {
    assert_baseline();
    let cases = [
        ("extra", json!(true)),
        ("slots", json!([])),
        ("key", json!(8)),
    ];
    for (field, value) in cases {
        assert_rejected(
            &with(baseline(), field, value),
            &[field],
            "a binary-heap request takes only algorithm, order, capacity, items and op",
        );
    }
}

#[test]
fn rejects_wrong_typed_fields_naming_the_field() {
    assert_baseline();
    let cases = [
        ("order", json!(1), "an order that is a number"),
        ("order", json!("Min"), "a capitalised order"),
        ("order", json!("MAX"), "an upper-case order"),
        ("order", json!("ascending"), "an unknown order"),
        ("capacity", json!("15"), "a capacity that is a string"),
        ("capacity", json!(-1), "a negative capacity"),
        ("capacity", json!(1.5), "a fractional capacity"),
        ("items", json!("9,4,7"), "items that are a string"),
        ("items", json!([9, 4.5, 7]), "a fractional item"),
        ("items", json!([9, "4", 7]), "an item that is a string"),
        ("items", json!([2_147_483_648_i64]), "an item past i32::MAX"),
        ("op", json!("insert 8"), "an op that is a string"),
        ("op", json!({"kind": "insert"}), "an insert with no key"),
        ("op", json!({"kind": "insert", "key": "8"}), "a string key"),
        (
            "op",
            json!({"kind": "insert", "key": 2_147_483_648_i64}),
            "a key past i32::MAX",
        ),
        ("op", json!({"kind": "push", "key": 8}), "an unknown kind"),
        (
            "op",
            json!({"kind": "insert", "key": 8, "extra": 1}),
            "an insert with an unknown field",
        ),
    ];
    for (field, value, behaviour) in cases {
        assert_rejected(
            &with(baseline(), field, value),
            &[field],
            &format!("{behaviour} is invalid"),
        );
    }
}

#[test]
fn forwards_heap_run_validation_errors_unchanged() {
    let cases: [(_, &[&str], _); 4] = [
        (
            request("max", 0, &[], insert(1)),
            &["capacity"],
            "capacity 0 is rejected by heap::run",
        ),
        (
            request("max", 2, &[9, 4, 7], pop()),
            &["2", "3"],
            "3 items at capacity 2 are rejected by heap::run, naming both numbers",
        ),
        (
            request("max", 15, &[20, 10, 15, 5, 11, 12, 16], insert(1)),
            &["4", "1"],
            "max items [20, 10, 15, 5, 11, 12, 16] break the heap first at index 4 (parent 1)",
        ),
        (
            request("min", 15, &[1, 3, 2], rebuild()),
            &["1", "0"],
            "min rebuild of the min heap [1, 3, 2], which is not a max heap at index 1 (parent 0)",
        ),
    ];
    for (req, needles, behaviour) in cases {
        assert_run_error_unchanged(&req, needles, behaviour);
    }
}
