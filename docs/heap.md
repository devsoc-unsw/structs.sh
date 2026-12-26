# Binary heap visualiser (v1)

Shipped in [#163](https://github.com/gyoumi/structs.sh/pull/163). The full
pre-implementation checkpoint plan (1a–3d and Ta–Td) is preserved in git
history; this file keeps only the surviving design decisions and follow-ups.

## What shipped

A min/max binary heap visualiser backed by Rust (`game-server/crumbs/src/heap.rs`)
through the existing `crumbs.wasm` `step_log` path (`algorithm: "binary-heap"`),
drawing the tree and underlying array simultaneously with shared BST and sorting
primitives.

### Surviving decisions

- **Operations:** `Insert`, `Pop` (removes root), and `Rebuild` (animated
  order switch that re-inserts keys one at a time in array order). Switching
  order mid-run behaves like starting any other operation mid-run.
- **Min/max picker:** uses the shared header variant picker (same control as
  hash table collision strategies). Every Rust operation takes the order as an
  input through one comparison helper.
- **0-indexed array, capacity 15:** children of `i` are `2i + 1` and `2i + 2`,
  parent is `(i - 1) / 2`. Capacity 15 (four full levels) fits on a phone at
  BST node sizes; inserting into a full heap stops with `HeapFull`.
- **Duplicates and ties:** equal keys are allowed and never swap (sift up stops
  at an equal parent; sift down stops when neither child is strictly better).
  On a tie between two children, sift down picks the left child.
- **Input validation & key range:** Rust accepts any `i32` and rejects requests
  whose array violates the heap property (naming the first bad index). The UI
  and two-digit share encoding take keys `0..99`.
- **Layout and visual reuse:** the array sits underneath the tree on both
  desktop and phone. The tree reuses BST nodes and motion; the array reuses
  sorting bars and motion. Swaps animate both views together; views are linked
  by highlight colour rather than connector lines. No step-by-step banner text
  (code panel title names the operation).
- **Defaults and share links:** opens with 7 random keys in a max-heap; `Clear`
  empties it. Share links prefix the order (`max-340712`, `min-...`); plain key
  lists or invalid-heap links load by inserting keys in order into a max-heap.
  Order survives `snapshotState`/`restoreState` across mid-run re-themes.
- **Strict lints:** `client/src/visualiser-src/heap-visualiser/**/*.{ts,tsx}`
  is enrolled in `COLOURS_STRICT`, `structs/ban-ts-comment`, and
  `STRICT_STATE_MACHINE_FILES` (pinned by `scripts/lint-heap-strict.test.mjs`).

## Follow-ups

- **Build heap (bottom-up heapify).** Needed by the "Heavy heapify", "Insert vs
  heapify" and "Upset: inserting beats heapify" templates in
  [`docs/puzzle-ideas.md`](puzzle-ideas.md). Adds a new `HeapOp` reusing the
  sift-down steps.
- **Heapsort.** Build heap, then pop into a sorted tail region in the array
  view (needed by the "Heapsort" template).
- **Changing a key's priority.** Increase/decrease key and sift (needed by
  Dijkstra).
- **Daily templates.** The Rust `heap::run` engine can score them directly once
  daily templates are scheduled.
- **Binary heap vs Fibonacci heap** (stage 2, step 9 in
  [`docs/roadmap.md`](roadmap.md)).
