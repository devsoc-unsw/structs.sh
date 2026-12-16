# Binary heap visualiser (v1)

This is the plan for the second step-log visualiser in `structs.sh`: a
**binary heap** that can be switched between a min-heap and a max-heap. It
shows insert, pop and switching between the two orders, drawing the heap as a
tree and as the array underneath it at the same time. Its operations run in
Rust, compiled into the existing `crumbs.wasm`, through the step-log path
the hash table built (`docs/hash-table.md`).

The hash table proved that a step log can drive a visualiser. The heap is the
second user of that path, so it tests whether the path is general and not
shaped around one structure. The heap is also the priority queue that
Dijkstra (stage 2, step 4 in `docs/roadmap.md`) needs, and most of the heap
templates in `docs/puzzle-ideas.md` need a heap engine that the daily game can
reuse.

Build heap (bottom-up heapify), heapsort, changing a key's priority and daily
puzzle templates are left for later (see "Follow-ups").

None of the decisions below are final. Change this document when they change.

## Branches

- `heap` is the parent branch. It was cut from `hash-table`, not `dev`,
  because the step-log path (`step_log_wire.rs`, the `step_log` export, the
  `snapshotState`/`restoreState` hooks and the step player behind
  `AnimationProducer`) exists only there so far.
- Each step is one PR into `heap`, following `ship-a-step`.
- After each hash table PR merges into `hash-table`, merge `hash-table` into
  `heap`. Once `hash-table` has merged into `dev`, merge `dev` into `heap`
  instead, and from then on `heap` merges into `dev`.
- `heap` can't merge into `dev` before `hash-table` does. `hash-table` merged
  into `dev` with #117, and `dev` was merged into `heap` before checkpoint 3,
  so from now on `heap` takes `dev` and merges into it.
- Pushes to `heap` don't deploy. `pre-merge` and `e2e` run on PRs into it as
  usual.

### Staying clear of the hash table

The hash table work is still going on, so the heap doesn't edit the files it
owns until checkpoint 3:

- Checkpoints 1 and 2 add new files only. The shared files they touch are one
  `pub mod heap;` line in `lib.rs`, one variant in `step_log_wire.rs` and one
  function in `crumbs.ts`. The exception is the reuse in 2b, which makes
  the small changes listed there to BST's, AVL's and sorting's animation
  producers and to `common/GenericGraphicalTreeNode.ts`. The hash table
  doesn't own any of those files.
- Checkpoint 3's wiring (`typedefs.ts`, the factory, `topics.ts`,
  `VisualiserProvider`, `VisualiserHeader.tsx`, `ui/StructureArt.tsx`) waited
  for hash table step 3b, which is now in `dev` and merged into `heap`. The
  heap adds itself to the WASM-backed topic path that 3b built
  (`requiresWasm` in `topics.ts`), and doesn't build a second one.

## How progress is measured

`.claude/rules/testing.md` applies throughout. Tests come first, written by a
different agent from the one writing the code.

| Layer | Runner | What it checks |
|---|---|---|
| Rust heap and step log | `cargo test` (`game-server/crumbs/tests/heap_*.rs`) | Sift up, sift down, ties, min and max order, a full heap, an empty heap, the exact step sequence |
| WASM boundary | Vitest (`client/src/Services/crumbs/crumbs.heap.test.ts`) | The real `crumbs.wasm` `step_log` export with `algorithm: "binary-heap"`, and the decoded replies |
| Step player | Vitest (`client/src/visualiser-src/heap-visualiser/`) | `GraphicalHeap` driving `VisualiserController`: tree and array in step, code-line highlights, stepping both ways, re-theme mid-run, switching order, share encoding |
| Browser behaviour | Playwright (`e2e/tests/heap.spec.ts`) | The user-facing spec, written at the start of checkpoint 3 |
| Visual quality | Screenshots (desktop and `390px` phone, light and dark) | Tree layout, array strip, the comparison and swap highlights, the order picker |

Each checkpoint's **Done when** is a count of passing behaviours in one of
these suites.

## Checkpoints

```
Today ──► 1. The engine answers ──► 2. It plays ──► 3. It's in the app ──► Goal: into dev
           └──────────── tidy step at the end of each, tidy checkpoint before the goal ────────────┘
```

### 1. The engine answers

A TypeScript call into `crumbs.wasm` inserts into, pops from or rebuilds a
min-heap or max-heap and gets back the new array and the step log that
produced it.

The hash table already took the risk out of the WASM boundary, so this
checkpoint is small. It comes first because checkpoint 2 has nothing to play
without it, and because it shows early whether `step_log_wire.rs` takes a
second algorithm cleanly. If adding the heap means reshaping the wire format,
that change goes to the hash table thread before more is built on it.

**Done when** every behaviour in `tests/heap_*.rs` and
`crumbs.heap.test.ts` passes, with `cargo clippy` clean for
`wasm32-unknown-unknown`.

**Status:** done. 1a (#108), 1b (#109) and the tidy 1c (#110).

### 2. It plays

`GraphicalHeap` draws the heap as a tree with the array beneath it. Each
comparison highlights the same two keys in both views, and each swap moves
them in both. The C code panel follows along, and the order toggle switches
between min and max. All of it is driven by `VisualiserController` in Vitest,
before there's a route.

This is where the new risk is: two views of one structure animating in step,
a swap that has to look right in both, and a toggle that changes the code and
the heap. It comes before the wiring so that layout problems are found while
nothing else depends on the layout.

**Done when** every behaviour in the heap visualiser's Vitest suite passes, and
screenshots from the test harness have been looked at.

**Status:** done. 2a (#111), 2b (#121, redone on BST's and sorting's parts,
replacing #112), 2c (#127, replacing #115, which was closed unmerged) and the
2d tidy (#130).

### 3. It's in the app

The heap is live at `/visualiser/heaps`, with min | max in the header's
shared variant picker, a drawing in the landing page's structure picker, the WASM loading and
retry states from hash table 3b, both themes, phone and desktop layouts, and
share links that keep the heap's order.

This is the largest checkpoint, and it waits on the hash table: its wiring
reuses what hash table 3b adds.

**Done when** every behaviour in `e2e/tests/heap.spec.ts` passes in CI, and
desktop and `390px` phone screenshots in both themes have been checked.

**Status:** done. 3a and 3b (#138), 3c (#140) and the 3d tidy (#141).

### Goal: into dev

`heap` merges into `dev` after `hash-table` has, with every check green, and
`docs/roadmap.md` lists the heap.

---

## Checkpoint 1, step by step

```
1a. Rust heap module ──► 1b. step_log variant & TS bridge ──► 1c. Tidy
```

### Decisions

Agreed on 28 November 2026:

- **Step log, built from `hash-table`.** The heap uses the hash table's
  step-log path and doesn't edit it.
- **Min and max, chosen in the shared variant picker.** Every operation takes
  the order as an input. The Rust code has one comparison helper that both
  orders go through, so no operation is written twice. On the page, the order
  is picked with the same header picker the hash table uses for its collision
  strategies (see "Shared variant picker" under checkpoint 3), not a control
  of the heap's own.
- **Insert and pop, plus the rebuild below.** Pop removes the root. Build
  heap, heapsort and changing a key's priority are follow-ups.
- **0-indexed array.** The children of `i` are `2i + 1` and `2i + 2`, and its
  parent is `(i - 1) / 2`. This matches LeetCode, Python's `heapq` and C++'s
  `priority_queue`.
- **Switching order rebuilds the heap, animated.** The keys are re-inserted
  one at a time, in array order, under the new order. That's a third
  operation, `Rebuild`, and it's in the Rust engine so its steps come from the
  same step log as insert and pop. (Agreed while planning checkpoint 2, but it
  belongs in checkpoint 1's contract.)
- **Capacity of 15.** That's four full levels, so the tree fits on a phone at
  the size the BST nodes use. Inserting into a full heap stops with
  `HeapFull`.
- **Duplicates allowed.** A priority queue holds equal priorities. Equal keys
  never swap: sift up stops at an equal parent, and sift down stops when
  neither child is strictly better.
- **On a tie between two children, sift down picks the left.**
- **Rust checks its input.** A request whose array isn't a valid heap for its
  order is rejected with an error naming the first index that breaks the heap
  property. That catches a drawing bug that corrupts the array before it
  reaches the engine.
- **The visualiser takes keys `0..99`,** the same as the keypad and the
  two-digit share encoding. Rust accepts any `i32`.

### 1a. Rust `heap` module

**Done in #108.**

Add `game-server/crumbs/src/heap.rs` (`pub mod heap;` in `lib.rs`) and
its tests in `game-server/crumbs/tests/heap_*.rs`. The test writer writes
the tests from the contract below. The implementer writes `src/heap.rs`
without reading them.

**Public interface** (serde attributes as in `hash_table.rs`: tagged by
`kind`, camelCase, `deny_unknown_fields`):

- `pub const DEFAULT_CAPACITY: usize = 15;`
- `HeapOrder`: `Min`, `Max` (on the wire, `"min"` and `"max"`).
- `HeapOp`: `Insert { key: i32 }`, `Pop`, `Rebuild`. For `Rebuild`, `items`
  is a heap of the *other* order, and `order` is the order to rebuild it in.
- `HeapStep`, describing only what the algorithm did, with no line numbers:
  - `Append { key, index }`: insert puts `key` at the end of the array.
  - `CompareParent { index, parent, swap: bool }`: one sift-up comparison.
    `swap` is true when the key at `index` is strictly better than its
    parent's.
  - `TakeRoot { key }`: pop removes the root.
  - `MoveLastToRoot { key, from }`: pop moves the last key to the root. It
    isn't emitted when the heap had one key.
  - `CompareChildren { index, left, right: Option<usize>, best, swap: bool }`:
    one sift-down comparison. `best` is the better child (left on a tie), and
    `swap` is true when it's strictly better than the key at `index`. It's
    emitted only when `index` has a left child.
  - `Swap { parent, child }`: used by both sift up and sift down.
  - `StartRebuild { order }`: a rebuild empties the heap. Then each key in
    the old array goes through `Append`, `CompareParent` and `Swap` as an
    insert does, ending with `Reinserted { key, index }` instead of `Settled`.
  - The step log ends with exactly one of these terminal steps:
    - `Settled { key, index }`: the inserted key, or the key moved to the
      root, has stopped at `index`.
    - `PoppedLast { key }`: a pop emptied the heap.
    - `Empty`: a pop on an empty heap.
    - `HeapFull { key }`: an insert into a full heap.
    - `Rebuilt { order }`: a rebuild finished. A rebuild of an empty heap is
      `StartRebuild` followed by `Rebuilt`.
- `HeapRunResult`: `items: Vec<i32>`, `steps: Vec<HeapStep>`,
  `comparisons: u32`, `swaps: u32`, and `popped: Option<i32>`.
- `pub fn run(order: HeapOrder, capacity: usize, items: &[i32], op: HeapOp) -> Result<HeapRunResult, String>`
  rejects `capacity == 0`, `items.len() > capacity` (naming both numbers), and
  an `items` that isn't a heap for `order`, or for the other order when the
  operation is `Rebuild` (naming the index and its parent).

**Exact step order.** "Better" means strictly greater for a max-heap and
strictly smaller for a min-heap, so equal keys are never better than each
other.

- **Insert**, when `items.len() == capacity`: the log is `[HeapFull { key }]`
  and `items` is returned unchanged. Otherwise `Append { key, index: len }`,
  then, while `index > 0`, `CompareParent { index, parent, swap }`. When
  `swap` is true, `Swap { parent, child: index }` follows and the key moves up
  to `parent`. When it's false, sifting stops. The log ends with
  `Settled { key, index }` at the key's final index.
- **Pop**, on an empty heap: `[Empty]`. On a heap of one key:
  `[TakeRoot { key }, PoppedLast { key }]`. Otherwise `TakeRoot { key: root }`,
  `MoveLastToRoot { key: last, from: len - 1 }`, then, while the moved key's
  index has a left child in the shrunk heap,
  `CompareChildren { index, left, right, best, swap }`. When `swap` is true,
  `Swap { parent: index, child: best }` follows and the key moves down to
  `best`. When it's false, sifting stops. The log ends with
  `Settled { key, index }`. `popped` is the old root on a successful pop and
  `None` otherwise.
- **Rebuild**: `StartRebuild { order }`, then, for each key of the old
  `items` in index order, the same `Append`, `CompareParent` and `Swap` steps
  an insert into the heap built so far would emit, ending with
  `Reinserted { key, index }` instead of `Settled`. The log ends with
  `Rebuilt { order }`.
- `comparisons` counts `CompareParent` and `CompareChildren` steps, and
  `swaps` counts `Swap` steps.
- On the wire: `HeapOrder` is the plain string `"min"` or `"max"`. `HeapOp` is
  `{"kind": "insert", "key": 5}`, `{"kind": "pop"}` or `{"kind": "rebuild"}`.
  Steps look like `{"kind": "compareChildren", "index": 0, "left": 1,
  "right": null, "best": 1, "swap": true}`, with a missing `right` written as
  `null` rather than left out. `HeapRunResult` is `{"items": [..],
  "steps": [..], "comparisons": 2, "swaps": 1, "popped": null}`.
- `HeapOrder`, `HeapOp` and `HeapStep` derive `Debug`, `Clone`, `PartialEq`,
  `Eq`, `Serialize` and `Deserialize`. `HeapRunResult` derives `Debug`,
  `Clone`, `PartialEq`, `Eq` and `Serialize`.
- Validation runs in this order: `capacity == 0`, then too many items, then
  the heap check, for every operation (including a pop on an empty heap and
  an insert into a full one). The capacity error contains the word
  "capacity" and doesn't depend on the items. The heap check names the
  smallest index `i` whose key is better than its parent's (for `Rebuild`,
  better under the other order) and that index's parent, and doesn't name any
  later bad index. Numbers in errors are written as plain decimal numbers.
- An insert into a full heap isn't an error: it's `Ok` with `[HeapFull]`. A
  rebuild of a full heap rebuilds normally.
- `HeapOrder` is case-sensitive: `"Min"`, `"MAX"` and `0` are rejected.
  Variants with fields reject unknown fields and require every field. Serde
  ignores extra keys on tagged unit variants (`pop`, `rebuild`, `empty`),
  and that's allowed.
- `HeapRunResult`'s JSON has exactly the fields `items`, `steps`,
  `comparisons`, `swaps` and `popped`. `popped` is `None` for insert, rebuild
  and a pop on an empty heap.
- A capacity above 15 is allowed, and nothing depends on it.

**Behaviours the tests cover**, each for both min and max. They're split
across `tests/heap_insert.rs`, `heap_pop.rs`, `heap_rebuild.rs`,
`heap_validation.rs`, `heap_invariants.rs` and `heap_wire.rs`, with helpers
in `tests/common/`, to stay under the 500-line limit for test files:

- Insert into an empty heap.
- Insert that stops at once, sifts part of the way, or sifts all the way to the
  root.
- Insert of a key equal to its parent, which doesn't swap.
- Insert into a full heap, which returns `HeapFull` and leaves the array as it
  was.
- Pop from a heap of one key (`PoppedLast`) and from an empty heap (`Empty`).
- Pop where the moved key sifts down past nodes with two children, nodes with
  only a left child, and a tie between the children.
- The same keys inserted as a min-heap and as a max-heap give mirror-image
  results.
- Rebuild from max to min and from min to max: the result is a valid heap of
  the new order, holding the same keys, built by inserting them in their old
  array order. Rebuilding an empty heap and a heap of one key.
- Every request is rejected that should be: capacity 0, too many items, an
  array that isn't a heap.
- Step log invariants: the terminal step comes last and only once,
  `comparisons` and `swaps` match the steps, and every `Swap` follows a compare
  step with `swap: true`.
- The camelCase JSON shape on the wire.

**You'll know it's done when** `cargo fmt --check`,
`cargo clippy --all-targets -- -D warnings` and `cargo test` pass in
`game-server/` and PR 1a merges into `heap`.

### 1b. `step_log` variant and TypeScript bridge

**Done in #109.**

- Add a `BinaryHeap { order, capacity, items, op }` variant, tagged
  `"binary-heap"`, to `StepLogRequest` in
  `game-server/crumbs/src/step_log_wire.rs`, and dispatch it to
  `heap::run`. Update the request list in `wire.rs`'s module docs.
- Add `client/src/Services/crumbs/heapTypes.ts`, with types matching the
  Rust ones, and `runHeapStepLog(request)` in `crumbs.ts`. It's synchronous
  once `loadCrumbs()` has resolved, like `runHashTableStepLog`.
- Add Rust wire tests and Vitest contract tests
  (`crumbs.heap.test.ts`) against the real `crumbs.wasm`, covering
  both orders, all three operations, a full heap, an empty heap and every
  rejected request.

**You'll know it's done when** `pnpm run crumbs`,
`cargo clippy -p crumbs --release --target wasm32-unknown-unknown -- -D warnings`,
`cargo test` and `cd client && pnpm test` all pass, and PR 1b merges into
`heap`.

### 1c. Tidy

**Done in #110.** Doc comments that only repeated a name are gone,
`push` is `push_and_sift_up`, and 63 heap tests became 57 with the same
coverage of `heap.rs`.

Run the tidy rules over checkpoint 1's files. Open a PR into `heap` if
anything changes. Otherwise record it here as done with no PR.

---

## Checkpoint 2, step by step

```
2a. Share encoding & order state ──► 2b. Tree and array renderer ──► 2c. Step player & GraphicalHeap ──► 2d. Tidy
```

### Decisions

Agreed on 28 November 2026:

- **Switching order is an animated rebuild** (the `Rebuild` operation from
  checkpoint 1). Its title in the code panel is "Switch to min-heap" or
  "Switch to max-heap". Switching mid-run behaves the same as starting any
  other operation mid-run.
- **The array sits under the tree**, on desktop and on phones alike. There's
  one layout to test.
- **The heap reuses the other visualisers' drawing and motion** (agreed 30
  November 2026, replacing the first 2b). The tree is BST's nodes and
  animations, and the array is sorting's bars and animations. The heap adds
  only what a heap needs: where each slot goes, index labels and the step
  player. See 2b.
- **A swap moves both views at once.** The two tree nodes trade places in
  straight lines, with the move BST uses for each node in a rotation, and the two bars slide past
  each other, as sorting swaps them.
- **The views are linked by colour, not lines.** The node and cell being
  compared share a highlight colour. Other nodes have no index labels, which
  keeps a heap of 15 keys readable.
- **No step-by-step text line.** The code panel's title names the operation
  ("Insert 42", "Pop"), as it does for linked lists, BSTs, AVL trees and
  sorting. The hash table's banner isn't copied.
- **It opens with 7 random keys in a max-heap**, which is a full three-level
  tree. `Clear` empties it.
- **Share links carry the order as a prefix**, for example `max-340712`
  (two-digit keys in array order). A plain key list such as `120734` inserts
  the keys in order into a max-heap. A link whose keys aren't a valid heap of
  its order loads by inserting them in order too.

### 2a. Share encoding and order state

**Done in #111.**

Pure TypeScript: encoding and decoding the order and the array, and keeping the
order through `snapshotState`/`restoreState` so a re-theme mid-run redraws the
same heap in the same order.

The contract, in `client/src/visualiser-src/heap-visualiser/util/`:

- `heapState.ts`:
  - `HEAP_CAPACITY = 15`, the same as the engine's `DEFAULT_CAPACITY`.
  - `type HeapState = { order: HeapOrder; items: number[] }`, the whole heap.
    It's what `GraphicalHeap.snapshotState()` will return in 2c.
  - `isHeap(order, items)`: true when no key is better than its parent, using
    the engine's rule. "Better" means strictly greater for max and strictly
    smaller for min, so equal keys are fine.
  - `readHeapState(state: unknown): HeapState | undefined`: what
    `restoreState` will use. It returns a fresh copy for an object with
    `order` `'min'` or `'max'` and `items` an array of at most 15 integers
    from 0 to 99 that is a heap of that order. Anything else gives
    `undefined`.
- `shareEncoding.ts`:
  - `encodeHeapShare(state)`: the order, then a dash, then each key as two
    digits in array order, for example `max-340712`. An empty heap is the order
    alone (`max`, `min`). It throws for more than 15 keys, a key outside 0 to
    99, or items that aren't a heap of the order, since none of these can come
    from the visualiser.
  - `type ParsedHeapShare = { kind: 'heap'; state: HeapState } | { kind: 'insertInOrder'; order: HeapOrder; keys: number[] }`.
    `'heap'` loads as it stands. `'insertInOrder'` loads by inserting the keys in order
    into an empty heap of that order.
  - `decodeHeapShare(segment: string | undefined): ParsedHeapShare | undefined`:
    - `max` or `min` alone gives an empty `'heap'`.
    - `max-` or `min-` followed by 1 to 15 two-digit keys gives `'heap'` when
      the keys are a heap of that order, and `'insertInOrder'` with that order when they
      aren't.
    - 1 to 15 two-digit keys with no prefix (`120734`) give `'insertInOrder'` with order
      max.
    - The prefix isn't case-sensitive (`MAX-12`), like the hash table's `S`.
    - Anything else gives `undefined`: a missing or empty segment, an unknown
      prefix, an odd number of digits, a character that isn't a digit, a dash
      with no keys (`max-`), or more than 15 keys.
- **Re-theming.** The session already rebuilds a run from the state it started
  on (hash table step 2a), so the heap needs no new session code. The tests
  check, with a stand-in heap structure that keeps a `HeapState`, that
  re-theming while idle and mid-run keeps the order and items for both orders,
  including in the middle of a switch of order.

**You'll know it's done when** Vitest covers round trips, malformed links and
re-theming with each order.

### 2b. Tree and bars, drawn with BST's and sorting's parts

**Done in #121.** It replaces the first 2b. That one (#112) drew and animated the heap with code of its
own: smoothstep curves, arcing swaps, colours that switched in one frame, and
its own node sizes. It didn't feel like the other visualisers. On 30 November
2026 we agreed to throw that away and build the heap from the parts BST, AVL
and sorting already use. This step deletes `data-structure/HeapCanvas.ts`,
`util/layout.ts`, their tests and `client/src/test/heapVisualiser.ts`, and
starts again. The first 2c (#115) was built on them and is closed unmerged.

#### Reused as they are

- **Tree nodes** are made with `GraphicalBSTNode.from(key)`, the factory BST
  uses. It returns a `GenericGraphicalTreeNode` (for BST too), with the 50px
  circle, the 24px label, 3px edges with arrowheads, and hidden stub edges for
  missing children. Node `i`'s `left` is node `2i + 1` and its `right` is
  node `2i + 2`.
- **Edges stay with their slots.** A heap's shape depends only on how many
  keys it holds, so an edge never needs to move. Each node's two edges are
  plotted once, when it's drawn, from its slot to its two child slots, and
  stay hidden until that child slot holds a key. When two nodes trade slots,
  they trade their edges too, so every edge stays where it was, with the same
  visibility. Nothing morphs an edge toward a stub, and no stub is ever
  visible.
- **Tree motion** is `BSTAnimationProducer`'s and `BSTInsertAnimationProducer`'s:
  - a new node appears with `createNode(node)`, fading in over 400 ms. Its
    parent's edge to it, already plotted, fades in with `showLine` over the
    same 400 ms. `createNode` plots the new node's own edges as stubs, so the
    heap calls it first and then plots those edges to the node's child slots,
    while they're still hidden and before the run plays. A node in the bottom
    level (slots 7 to 14) has no child slots, so its edges stay as hidden
    stubs and are never shown. (`createNodeLeft`, `createNodeRight` and
    `createAndLayoutNode` aren't used: they reveal or re-plot the parent's
    stub while it's visible.)
  - a node moves with `updateNode(node, x, y)`, the per-node move inside
    `updateBST`: a straight line over 400 ms with svg.js's default easing.
    `updateBST` itself isn't used, because it re-plots every edge;
  - an edge whose child slot empties fades out with `hideLine` (400 ms)
    where it stands;
  - colour changes use `highlightNode` and `unhighlightNode`, a 500 ms fade;
  - a node leaves with `freeNode`, fading its circle and label, and its own
    edges (hidden by then), to opacity 0, as a BST delete does.
- **Bars** are `GraphicalSortsElement`s made with `GraphicalSortsElement.from(key)`:
  a bar whose height grows with the key (`getBarHeight`, which follows the
  theme's `sortBarScale`) and the key's number under it, at sorting's
  positions (`getX`, `getY`, `getCx`, `textCy`).
- **Bar motion** is sorting's:
  - a new bar is placed and faded in with the calls `addBlock` makes. Sorting
    starts those fades straight away, outside any sequence, because adding
    bars there isn't animated. The heap adds them to its sequence, so a bar
    stays hidden until its step plays and hides again when stepping back;
  - two bars swap with the calls `swap` makes: each slides straight along the
    row to the other's place, passing through the other;
  - colour changes use the calls `highlightItem` makes. Like sorting's, they
    switch at once rather than fading.

#### Small changes to the shared code

Each one keeps every BST, AVL and sorting test passing, and changes nothing a
BST, AVL or sorting user sees.

- `GenericGraphicalTreeNode.swapEdges(other)` trades the two nodes' edge
  and arrowhead elements, so edges can stay with slots. BST and AVL don't
  call it.
- `freeNode` moves from `BSTDeleteAnimationProducer` up into
  `BSTAnimationProducer`, with its `parent` allowed to be `null`, so a
  producer that isn't a BST delete can use it. `AVLAnimationProducer` has an
  identical copy, which is deleted.
- `BSTAnimationProducer.highlightNode(node, colour = canvasTheme.accent)`,
  so the heap can light a node in `compare`, `pointer` or `danger` as well as
  `accent`, with the same 500 ms fade. The text stays `onAccent`.
- The bodies of sorting's `addBlock`, `swap` and `highlightItem` move into
  functions in `sorting-visualiser/animation-producer/` that place the
  elements and return their runners, so a producer that doesn't extend
  `SortsAnimationProducer` can add them to its sequence. Sorting's `swap` and
  `highlightItem` add the runners as they do now, and its `addBlock` still
  starts them without a sequence.

#### The heap's own code

What only a heap needs, under `client/src/visualiser-src/heap-visualiser/`,
with source files at most 300 lines and tests at most 500:

- `util/layout.ts`:
  - **Tree slots.** `treeSlot(index)` gives the centre of slot `index`
    (`0..14`) in a four-level complete tree. Levels are `lineDiffY` (75, from
    `common/settings`) apart. Leaves are two bar pitches apart
    (`2 * (boxWidth + whitespace)`, 120), so a full tree is as wide as a full
    row of 15 bars. Every parent sits halfway between its children.
  - **Where the bars go.** The bars live in one group, `<g data-heap-bars>`,
    translated so sorting's coordinates land under the tree. For `count`
    keys, `barsOffset(count)` centres the row under the root and puts the top
    of the tallest possible bar (key 99) a fixed gap below the deepest level
    in use.
  - **Index labels.** Each bar has its index (`0`, `1`, …) under its number,
    in sorting's text style, inside the same group. Sorting has no index
    labels, but a heap needs them to show that `i`'s children are `2i + 1`
    and `2i + 2`.
  - **Edges behind nodes.** The BST factory draws each node's edges just
    before its own circle, so a later node's edge can cross an earlier node
    while it moves. The heap moves every node's two edges into one group,
    `<g data-heap-edges>`, behind all circles and labels. Their arrowheads
    still work.
  - `restingBounds(count)` and `stepFocus(count, indices)` for `Stage`: the whole
    drawing for `count` keys, and the nodes, bars and labels at `indices`.
    Both follow the theme's `sortBarScale`. A step that changes the count
    (append, pop, rebuild) publishes the union of the resting drawing for the
    old and the new count, plus every bar and index label that enters or
    leaves in that step, measured at both the old and the new group offset.
    So nothing that moves or fades during the step is outside the frame,
    including a new bar that fades in while the group slides.
- `data-structure/heapScene.ts`: `drawHeap(items)` clears the canvas and draws
  a heap of 0 to 15 keys at rest, fully visible, with no animation. It returns
  the scene: `nodes` (`GraphicalBSTNode[]`, linked as above), `bars`
  (`GraphicalSortsElement[]`) and `indexLabels`, all in array order.
- `animation-producer/HeapAnimationProducer.ts`, which extends
  `BSTInsertAnimationProducer` (as `AVLAnimationProducer` does), with one
  method per kind of change. Each adds to the current sequence and keeps the scene's arrays in array order:
  - `appendKey(scene, key)`: the new node and its parent edge fade in at the
    next slot, the new bar and its index label fade in at the end of the row,
    and the bars group slides to `barsOffset(count + 1)` over 400 ms with the
    default easing.
  - `highlightKey(scene, index, tone)`: lights node `index` with
    `highlightNode` and bar `index` with the `highlightItem` calls, both in
    `canvasTheme[tone]`, where `tone` is `accent`, `compare`, `pointer` or
    `danger`. `null` puts both back to rest with `unhighlightNode` and ink.
  - `swapKeys(scene, a, b)`: the two nodes trade slots and edges, the links
    are set again, and `updateNode` moves each to its new slot. Bars `a` and
    `b` swap with the `swap` calls. A highlight stays with its key.
  - `replaceRootWithLast(scene)`: first the last node and the root trade edges
    with `swapEdges`, because `freeNode` fades whichever edge elements the
    node holds when it's called. Then the old root's node fades out with
    `freeNode`, which now only fades the old last slot's hidden edges, and its
    bar fades out. The last node, now holding the root's edges, moves to the
    root's slot with `updateNode`. The edge into the old last slot fades
    out with `hideLine`. The last bar slides to index 0 along the row. The
    last index label fades out, and the group slides to the new count's
    offset.
  - `removeOnlyKey(scene)`: the only node fades out with `freeNode`, and its
    bar and index label fade out.
  - `clearForRebuild(scene)`: everything fades out and the scene is left
    empty, ready for `appendKey`.

**You'll know it's done when:**

- Vitest shows that:
  - the heap's nodes and bars are drawn as BST's and sorting's are: the same
    circle size, label size, edge width and arrowhead marker as a node made
    by `GraphicalBSTNode.from`, and the same bar size and colours as one made
    by `GraphicalSortsElement.from`;
  - after each method's sequence finishes, every node, edge, arrowhead, bar
    and label is where the array says, and only edges to existing children
    are visible;
  - a node, edge, bar or index label added in a later step stays hidden
    until that step plays, and stepping back hides it again;
  - halfway through a swap, every visible edge is still where it was before
    the swap;
  - runners take the source methods' times: 400 ms for tree moves, node
    fade-ins, edge show and hide and `freeNode`; 500 ms for node colours;
    400 ms for bar swaps, fade-ins and the group's slide; and a 1 ms colour
    change plus a 400 ms hold for a bar highlight. These are runner times.
    The controller's own 25 ms per sequence isn't counted;
  - the BST, AVL and sorting suites still pass.
- Screenshots of 1, 7 and 15 keys in both themes at desktop and 390px have
  been looked at and shown to you, next to a BST screenshot so the nodes can
  be compared.

### 2c. Step player and `GraphicalHeap`

**Done in #127.** `playSteps` lives on `HeapStepPlayer`, a subclass of
`HeapAnimationProducer`, so the drawing methods and the step rules stay in
separate files.

- `util/codeSnippets.ts`: C for `insert` and `pop`, 0-indexed, with the
  comparison written as `>` for a max-heap and `<` for a min-heap. The snippet
  changes when the order does.
- `util/codeSnippets.ts`, `util/stepLines.ts` and `util/generateKeys.ts`, with
  their tests, come over unchanged from the first 2c (#115, branch
  `feat/heap-2c-step-player` at `b1c5486d`). They don't draw anything.
- `HeapAnimationProducer.playSteps(steps)`: plays `HeapStep[]` from
  `runHeapStepLog` as one timestamped sequence per step, highlights the C line
  for each, and animates each step only with 2b's methods. Each step lights
  exactly the keys below, and every other lit key goes back to rest in the
  same step. These are the first 2c's rules:
  - `append`: the new key in `accent`.
  - `compareParent`: the moving key in `accent`, its parent in `compare`.
  - `compareChildren`: the moving key in `accent`, the better child in
    `compare`, the other child (if there is one) in `pointer`.
  - `swap`: the two swapped keys stay lit in the colours they had (or
    `accent` and `compare` if they weren't lit) as they trade places. Any
    other lit key, such as the child that wasn't chosen, goes back to rest.
  - `takeRoot`: the root in `danger`.
  - `moveLastToRoot`, `poppedLast`, `startRebuild`, `settled` and
    `reinserted`: nothing lit.
  - Any step that ends up with no drawing runners (for example `heapFull`,
    `empty`, `rebuilt`, a `startRebuild` on an empty heap, or a `settled`
    after the highlights were already cleared) still holds for 400 ms, so its
    code line can be read. The hold is the same `animate()` hold sorting's
    `highlightItem` uses.
- `GraphicalHeap extends GraphicalDataStructure`: `insert(value)`, `pop()`,
  `rebuild(order)`, `generate()` (7 random keys, max-heap), `load`, and
  `snapshotState`/`restoreState` keeping the order.

**You'll know it's done when** Vitest tests driving `VisualiserController`
with the real `crumbs.wasm` pass for insert, pop and rebuild in both
orders, including code-line highlights, stepping forward and back, a full
heap, an empty heap, a 7-key starting heap and a re-theme mid-run. A
screen recording of insert, pop and a rebuild, next to a BST insert at the
same speed, has been shown to you.

### 2d. Tidy

**Done in #130.** Both fixes below are in, and a sift-up that reaches the root
now highlights `while (i > 0)`. Every switch over a step's kind names every
kind and ends in `satisfies never`, so a new kind from the engine won't
compile until each one handles it. The tests went from 2152 to 2057 with no
loss of coverage.

Same rules as 1c, over checkpoint 2's files. It also fixes two things the
review of #127 found:

- When an inserted key sifts up to the root, its `settled` step highlights
  the closing brace of `insert` (line 16 of the snippet). It should highlight
  `while (i > 0)` (line 7), the check that ends the loop. A rebuild's
  `reinserted` has the same problem: after a swap it highlights the `for`
  loop's closing brace (line 20) instead of `while (i > 0)` (line 11). Both
  are in `util/stepLines.ts`.
- No test checks that a `startRebuild` on an empty heap, or a `settled` after
  a two-key pop, holds for exactly 400 ms.

---

## Checkpoint 3, step by step

```
3a. e2e spec ──► 3b. App wiring ──► 3c. Visual & phone pass ──► 3d. Tidy
```

Merging `dev`, which has hash table 3b, into `heap` unblocked it. That merge
also brought the daily game's rename to Structs CRUMBS (#118), so the
heap's Rust module is in `game-server/crumbs` and its TypeScript bridge is
`runHeapStepLog` in `client/src/Services/crumbs/crumbs.ts`.

### 3a. e2e spec

**Done in #138.** `e2e/tests/heap.spec.ts` covers the heap flow and `New heap` / `Clear` order preservation.

`e2e/tests/heap.spec.ts`, written by a separate test writer against
`e2e/support/visualiser-page.ts`. It should cover reaching the heap from
navigation and from the landing page's structure picker, the 7-key max-heap it
opens with, insert and pop in both orders, switching order with the header's
variant picker (which rebuilds the same keys), a full heap and an empty heap, playback
controls with the code panel, switching theme mid-run with no console errors,
and share links that keep the order.

An insert into a full heap (15 keys) or a pop from an empty heap plays as
usual: the code panel lights the early return (`return;` or `return -1;`) and
the heap stays as it was. Neither button is disabled. This matches the hash
table, where inserting a key that's already there plays its steps and changes
nothing. Agreed with the user on 1 December 2026.

**You'll know it's done when** the tests run and fail only because
`/visualiser/heaps` isn't wired yet.

### 3b. App wiring

**Done in #138.** Wired `GraphicalHeap`, `heaps`, `StructureArt` and the shared `VariantPicker`.

- `DataStructure.HEAPS` in `typedefs.ts`, `GraphicalHeap` in the factory, and
  a `heaps` topic in `topics.ts`, marked as WASM-backed the way hash table 3b
  marks its topic.
- Min and max as the heap's variants in the shared variant picker (below).
  Changing it runs the rebuild. "New heap" and "Clear" keep the order the
  picker shows: on a min-heap they give a fresh min-heap or an empty one.
  Agreed with the user on 2 December 2026.
- The share link, with the order prefix, written by the heap's share codec.
- A small tree-and-array drawing for the heap in the landing page's structure
  picker (`ui/StructureArt.tsx`), like the four existing entries.

**You'll know it's done when** `pnpm run e2e -g "heap"` passes.

#### Shared variant picker

`.claude/rules/visualisers.md` doesn't allow UI in shared code that only one
topic uses, so the heap doesn't get a header toggle of its own. Instead,
`Topic` gains optional variants, and `VisualiserHeader.tsx` shows a picker for
any topic that declares them. The heap declares min and max. Hash table v2
(`docs/hash-table-v2.md`, step 3b) declares its four collision strategies on
the same picker. Agreed with the user on 1 December 2026.

Whichever of the heap's 3b and the hash table's 3b comes first builds the
picker, and the other only declares its variants. The picker shows for no
topic without variants, so no existing visualiser changes.

### 3c. Visual and phone pass

**Done in #140.** Fixed picker right padding, wrapped header Tab order, and focus preservation across 1120px.

Screenshots of `/visualiser/heaps` on desktop (`1440x900` and `1280x800`) and a `390px` phone (`390x844`), in light and dark, with a heap of 15 keys mid-swap, plus desktop and phone recordings alongside BST and sorting. Fix whatever they show:

- Added `3px` right padding on `VariantPicker.module.css` `.picker` so a checked rightmost radio's `translate(3px, 3px)` shift stays inside its box (was overflowing by `3px`).
- Rendered the `VisualiserHeader.tsx` variant slot at the end of `<header>` below `1120px` and removed `order: 1` in `VisualiserHeader.module.css`, so keyboard Tab order follows row 1 then row 2 instead of jumping back up to `Debugger`.
- Kept straight-line mid-swap overlap (step 2b) and whole-heap fitting on `390px` (`0.307` scale at 15 keys) unchanged; adding a phone `minScale` would apply to all visualisers in `Visualiser.tsx`.

### 3d. Tidy

**Done.** Same rules as 1c, over checkpoint 3's files:

- Removed two Checkpoint 3 internal comments (`VariantPicker.tsx` and `Visualiser.tsx`).
- Extracted `HeaderVariantPicker` to `e2e/support/header-picker.ts` (224 lines), reducing `e2e/support/heap-page.ts` from 500 to 330 lines.
- Deduplicated idle 7-key heap checks into `expectIdleRandomHeap` (`e2e/support/heap-checks.ts`, `e2e/tests/heap.spec.ts` 499 to 479 lines).
- Moved `readParsedHeapShare` unit tests into `shareEncoding.test.ts` (`topics.heap.test.ts` 115 to 84 lines, `shareEncoding.test.ts` 274 to 309 lines).
- Reused `expectDrawn` and added `restoreState(ParsedHeapShare)` tests in `GraphicalHeap.test.ts` (473 to 491 lines).
- Naming review: renamed VisualiserHeader's ref prop to `variantSlotRef`, `GraphicalDataStructure.emptyState()` to `emptyVariantState()`, `HeaderVariantPicker`'s `HeaderLayout`/methods to `HeaderPickerLayout` and non-redundant names, and e2e's `HeapState` to `HeapPageState`.

---

## Tidy checkpoint

```
Ta. Structure ──► Tb. Comments ──► Tc. Tests ──► Td. Checks ──► Into dev
```

The scope is every file the heap added or changed. The repo already checks
file sizes (`scripts/check-file-sizes.mjs`) and several of the lint rules the
debugger rewrite's tidy added, so Td may have nothing to add. Agree the scope
and rules before Ta, and record any new check here. `Ta. Structure` covers the
earlier-checkpoint naming cleanup (`seekableSlideBars`, `clearForRebuild` /
`removeOnlyKey`, `plotNeverShownStubsLikeBst`, `indexLabelY`, `load` / `loadKeys`).

### Decisions

Agreed on 10 December 2026:

- **Sync `dev` into `heap` before `Ta`**, so `Ta`-`Td` check the heap code
  against `dev`'s newest lint rules (`#144`, `#147`).
- **Mechanical caller and test renames are allowed in `Ta. Structure`** (no
  assertion changes and no added or removed tests), so public symbols can be
  renamed cleanly.
- **Run `Ta`, `Tb`, `Tc` and `Td` in order**, opening a PR only when an audit
  finds real changes and recording clean skips here.

### Ta. Structure

**Done in #156.** Every heap source and test file is already within its line limit
(largest: `session.ts` at 296 source lines and `wire_step_log_heap.rs` at 493
test lines), and no loose stateful booleans remain. Renamed and simplified:

- `HeapAnimationProducer` and `HeapStepPlayer`: `seekableSlideBars` to
  `slideBars`, and `clearForRebuild` to `clearScene` (used by both rebuild and
  `removeOnlyKey`, with mechanical test caller updates).
- `heapScene.ts` and `layout.ts`: `plotNeverShownStubsLikeBst` to
  `plotLeafEdgeStubs` and `indexLabelY` to `INDEX_LABEL_Y`.
- `sortsRunners.ts` and `SortsCreateAnimationProducer.ts`: removed the
  single-caller `placeAndFadeInOutsideAnySequence` wrapper and called
  `placeAndFadeInRunners` directly.
- `GraphicalHeap.ts`: aligned `load(keys)` and `insert(key)` parameter names
  with `loadKeys`, keeping the `load`/`loadKeys`/`loadState` prefix to separate
  instant loaders from animated operations.

### Tb. Comments

**Skipped (clean audit).** Audited all 40 non-test source files added or
changed on the heap branch: `pnpm run report:comments` found 0 new plain
comments, and a full scan found 0 narration comments and 0 new lint or type
suppressions, leaving only public API JSDoc and Rustdoc. No PR was opened.

### Tc. Tests

**Done in #161.** Cleaned up the Rust, TypeScript, and Playwright heap tests with no
product code changes, preserving behavioural coverage (and keeping the wire
and WASM boundary capacity-forwarding and malformed-field checks):

- **Rust and crumbs bridge (`wire_step_log_heap.rs`, `crumbs.heap.test.ts`,
  `heap_pop.rs`, `heap_rebuild.rs`):** Grouped wire reply cases and validation
  forwarding into tables, removed cross-layer algorithm duplicates already
  tested in `heap_*.rs` (keeping capacity-3 `heapFull` and malformed-`capacity`/
  `op` boundary checks at the wire and WASM bridge), matched field names by
  whole token rather than backticks, and dropped duplicate empty-heap mirror
  runs and a misplaced step-log legend.
- **Client visualiser tests and helpers:** Removed stale pre-3b factory mocks
  and private spy wrappers in `session.retheme.heap.test.ts`, `heapStops.ts`,
  and `GraphicalHeap.stepping.test.ts` (replacing the prototype spies with
  observable mid-step motion and fade checks); moved `VisualiserSession` heap
  tests into `session.heap.test.ts`; inlined single-caller helpers out of
  `heapScene.ts`; converted `shareEncoding.test.ts` to `it.each`; and checked
  the fade targets in `HeapAnimationProducer.steps.test.ts`.
- **End-to-end (`heap-checks.ts`, `heap-page.ts`, `heap.spec.ts`):** Unexported
  internal check helpers and shared `advanceSteps` and `playToEnd` on
  `HeapPage`.

### Td. Checks

**Done in #162.** Audited the repo lint, CSS, workflow, e2e, and Rust clippy rules
against the heap files. File sizes (`scripts/check-file-sizes.mjs`), CSS lint (`heaps?` in
`scripts/lint-css.mjs` across shared visualiser styles; the heap visualiser has
no standalone CSS files), visualiser rules (`heaps` and duration
constants in `scripts/lint-visualiser-rules.mjs`), e2e lint
(`eslint.config.mjs`), and Rust clippy bool limits (`game-server/clippy.toml`
and `game-server/Cargo.toml`) already cover the heap.

Added `src/visualiser-src/heap-visualiser/**/*.{ts,tsx}` to the three remaining
strict client lint lists (with regression tests in
`scripts/lint-heap-strict.test.mjs`):

- `COLOURS_STRICT` (`structs/no-hardcoded-colour` at error severity) in
  `client/eslint.config.mjs`.
- `structs/ban-ts-comment` (`@typescript-eslint/ban-ts-comment`) in
  `client/eslint.config.mjs`.
- `STRICT_STATE_MACHINE_FILES` (`@typescript-eslint/switch-exhaustiveness-check`
  with `considerDefaultExhaustiveForUnions: false`, `structs/one-stage-value`
  with `checkMultipleNullableStates: true`, and
  `structs/no-exhaustive-deps-disable` via `createDisableDirectiveLinter`) in
  `scripts/check-exhaustive-deps-disables.mjs`.

## Goal: into dev

1. Once `hash-table` has merged into `dev`, merge `dev` into `heap`.
2. Run every check: `cargo fmt --check`, `cargo clippy` and `cargo test` in
   `game-server/`, `pnpm run wasm`, `pnpm run tsc`, `pnpm run lint`,
   `pnpm test` and `pnpm run build` in `client/`, and `pnpm run e2e:typecheck`
   and `pnpm run e2e`.
3. Add the heap to the visualiser track in `docs/roadmap.md`.
4. Open the PR from `heap` into `dev`, and merge it only on your go-ahead.

## Follow-ups

- **Build heap (bottom-up heapify).** Needed by the "Heavy heapify", "Insert vs
  heapify" and "Upset: inserting beats heapify" templates in
  `docs/puzzle-ideas.md`. It's a new `HeapOp` and reuses the sift-down steps.
- **Heapsort.** Build heap, then pop into the sorted tail of the array. The
  array view needs a sorted region. The "Heapsort" template needs it.
- **Changing a key's priority.** Increase or decrease a key and sift. Dijkstra
  needs it.
- **Daily templates.** Leave them until the daily game branches settle. The
  Rust `heap::run` from checkpoint 1 can score them directly.
- **Binary heap compared with a Fibonacci heap** (stage 2, step 9 in
  `docs/roadmap.md`).
