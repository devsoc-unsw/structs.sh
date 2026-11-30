# Hash table visualiser (v2)

v1 (`docs/hash-table.md`) shipped one collision strategy: linear probing with
tombstones, in 11 buckets. v2 adds three more, so the same keys can be watched
landing in different places:

- **Separate chaining:** each bucket holds a linked list of the keys that hash
  to it.
- **Quadratic probing:** probe `h(k) + i²`.
- **Double hashing:** probe `h(k) + i · h₂(k)`.

A picker on the one `/visualiser/hash-tables` page switches between the four.
Switching re-inserts the table's keys under the new strategy, animated, and the
choice is kept in share links.

Comparing how strategies cluster is the core hashing lesson for COMP2521 and
for interview revision, and quadratic probing is needed by the "Linear vs
quadratic" daily puzzle idea.

Everything is built from the other visualisers' parts, as
`.claude/rules/visualisers.md` requires. Chains are the linked list
visualiser's nodes, arrows and `curr` marker. The probing strategies keep v1's
buckets and pointer, which are sorting's.

None of the decisions below are final. Change this document when they change.

## Branches

- `hash-table-v2` is the parent branch, created from `dev`. Every step's PR
  targets it.
- Merge `dev` into `hash-table-v2` regularly so the final merge stays small.
- `hash-table-v2` merges into `dev` once the goal is reached.
- Pushes to `hash-table-v2` don't deploy. `pre-merge` and `e2e` run on PRs into
  it as usual.

### Staying clear of the heap

The heap (`docs/heap.md`, on the `heap` branch) is being built at the same
time and is about to start its checkpoint 3, which wires it into the app.
Checkpoints 1 and 2 here touch only hash-table files, the linked list's parts
(the small changes listed under step 1b) and one wire variant per strategy in
`step_log_wire.rs`. The heap touches none of the linked list's files.

The strategy picker is the one shared piece. The heap's checkpoint 3 planned a
min | max toggle shown only for the heap, which the visualiser rule no longer
allows. Both should use one shared picker (decided below), and whichever of the
two gets there first builds it. The heap plan needs a matching change.

## How progress is measured

`.claude/rules/testing.md` applies throughout. Tests come first, written by a
different agent from the one writing the code.

| Layer | Runner | What it checks |
|---|---|---|
| Rust strategies and step logs | `cargo test` (`game-server/challenges`) | Each strategy's probe sequence or chain walk, set semantics, full tables, the exact step sequence |
| WASM boundary | Vitest (`client/src/Services/challenges/`) | The real `challenges.wasm` `step_log` export for each new `algorithm` tag |
| Step player | Vitest (`hash-table-visualiser/`) | Timestamps, code lines, stepping back and forward, re-theming and share links for each strategy |
| Browser behaviour | Playwright (`e2e/tests/hash-table.spec.ts`) | The v2 behaviours below |
| Looks | Screenshots and a video (desktop and `390px` phone, light and dark) | Next to an existing visualiser at the same speed, as the rule asks |

The v2 behaviours, each covered by an e2e test once its checkpoint is built.
Every run ends with a count such as `9/15 v2 behaviours working`.

| # | Behaviour | Checkpoint |
|---|---|---|
| 1 | Chaining: insert appends the key to the end of its bucket's chain | 1 |
| 2 | Chaining: inserting a key already in the chain changes nothing | 1 |
| 3 | Chaining: search walks the chain with `curr` and finds the key, or reaches the end | 1 |
| 4 | Chaining: delete unlinks the key's node, and the chain closes up | 1 |
| 5 | Chaining: a share link opens the same chains | 1 |
| 6 | Quadratic: insert probes `h, h+1, h+4, h+9, …` around the table | 2 |
| 7 | Quadratic: an insert can report "Table full" while empty buckets remain | 2 |
| 8 | Double hashing: insert probes in steps of `h₂(k)` | 2 |
| 9 | Quadratic and double hashing: search and delete step past tombstones, as linear does | 2 |
| 10 | Quadratic and double hashing: share links open the same table | 2 |
| 11 | Links shared before v2 still open as linear probing | 2 |
| 12 | The picker switches strategy and re-inserts the keys, animated | 3 |
| 13 | A share link made after switching opens with that strategy | 3 |
| 14 | Switching theme during a re-insert logs no console errors | 3 |
| 15 | A switch the keys don't fit (quadratic rejects a key, or a chained table holds more than 11) leaves the table and strategy as they were | 3 |

## Checkpoints

```
Today ──► 1. It chains ──► 2. It probes three ways ──► 3. Pick a strategy ──► Goal: into dev ──► Tidy
           └──────────────── tidy step at the end of each ────────────────┘
```

### 1. It chains

A link such as `/visualiser/hash-tables/c…` opens a table using separate
chaining. Buckets sit in a column and each chain runs right from its bucket, as
a row of the linked list visualiser. Insert, search and delete play step by
step with the C code following along.

This comes first because it carries the most risk: it's the first visualiser
to mix two others' parts (sorting's buckets and the linked list's rows), the
list's parts have to learn to draw at more than one height, and 11 rows have to
fit on a phone with zoom. It also adds the strategy everywhere it's needed
(the wire, share links, code snippets), which checkpoint 2 then reuses.

**Done when:** behaviours 1 to 5 pass. That's 5/15.

**Status:** not started.

### 2. It probes three ways

Links starting `q…` and `d…` open tables using quadratic probing and double
hashing. They look and move like v1, with their own probe sequences and C code.
Links shared before v2 still open as linear probing.

Mostly a new probe sequence in Rust and new C snippets on top of checkpoint 1's
plumbing, so it's small.

**Done when:** behaviours 6 to 11 pass, as well as 1 to 5. That's 11/15.

**Status:** not started.

### 3. Pick a strategy

The page has a picker for the four strategies. Changing it re-inserts the
table's keys under the new strategy, animated, and share links keep the choice.

This waits for the shared picker, which may come from the heap's checkpoint 3.

**Done when:** all 15 behaviours pass, and the screenshots and video have been
checked side by side with sorting and the linked list.

**Status:** not started.

### Goal: into dev

`hash-table-v2` merges into `dev` with every check passing, after the tidy
checkpoint.

---

## Decisions

Agreed on 1 December 2026.

- **Strategies plus a picker for v2.** Resizing, map mode (`put` and `get` with
  values), cuckoo hashing, the daily puzzles and renaming `challenges.wasm` are
  follow-ups.
- **Chaining layout: buckets in a column, chains running right.** Each chain is
  a row of the linked list visualiser, and `curr` sits under the node as it
  does there. The probing strategies keep v1's horizontal strip, so switching to
  or from chaining moves the buckets between a row and a column.
- **One shared picker.** A topic can declare variants, and the visualiser header
  shows a picker for any topic that does. The heap's min | max order uses the
  same picker. It's a feature for every visualiser that has variants, not one
  for the hash table.
- **Quadratic probing makes 11 probes, then reports full.** The probe offsets
  are `i² mod 11` for `i = 0 … 10`, which is `0, 1, 4, 9, 5, 3, 3, 5, 9, 4, 1`:
  only 6 different buckets. The pointer visibly comes back to buckets it has
  seen, and an insert can end with "Table full" while empty buckets remain,
  which shows why quadratic probing needs a load factor under ½.
- **Switching strategy re-inserts the keys, animated.** The keys are re-inserted
  in bucket order (for chaining: bucket by bucket, each chain from its start),
  the way the heap rebuilds when its order changes. Tombstones don't carry
  over.
- **A switch never loses a key.** Some tables can't be rebuilt under another
  strategy. Linear probing stores `0, 11, 22, 33, 44, 55, 66` (all hash to 0),
  but quadratic probing from bucket 0 reaches only 6 buckets, so `66` doesn't
  fit. A chained table can hold more than the 11 keys any probing table holds.
  Rust runs the whole rebuild before anything plays. If a key doesn't fit, the
  table and strategy stay as they were and the picker goes back to the current
  strategy. How the page says which key didn't fit is one of checkpoint 3's
  open questions.

Defaults chosen without asking, to change if they turn out wrong:

- **Double hashing uses `h₂(k) = 7 − (k % 7)`.** It's never 0, and every step
  from 1 to 10 reaches all 11 buckets because 11 is prime.
- **Chaining appends at the end of the chain.** Set semantics walk the whole
  chain anyway to check the key isn't there, so `curr` is already at the end.
  It also keeps a chain in insertion order.
- **No limit on chain length.** Keys are `0` to `99`, so a chain holds at most
  10 keys (`0, 11, …, 99`). The stage's zoom keeps it in view.
- **Chaining has no tombstones.** Delete unlinks the node.
- **Every strategy keeps v1's narration.** The line under the code panel's
  "Code" heading names the operation ("Insert 23"), as every visualiser does.
  The formula appears in the C code, not in a status line.

---

## Checkpoint 1, step by step

```
1a. Rust chaining ──► 1b. Linked list rows at any height ──► 1c. Chaining drawing & step player ──► 1d. Tidy
```

### 1a. Rust chaining

- A `strategy` for the hash table in `game-server/challenges`, with chaining as
  its own module next to `hash_table.rs` (which keeps the probing strategies).
- Chaining's state is one list of keys per bucket. Its steps, like v1's, say
  only what the algorithm did: the hash, each node `curr` visits, the append,
  the unlink, and how the operation ended (placed, already present, found, not
  found).
- A new `algorithm` tag on the wire, `hash-table-chaining`, next to
  `hash-table-linear` in `step_log_wire.rs`, and its decoder in
  `client/src/Services/challenges/`.

**You'll know it's done when** `cargo test` and the Vitest boundary tests pass
for insert, search and delete on empty chains, long chains, the first and last
node, and keys already present.

### 1b. Linked list rows at any height

The linked list's nodes, arrows, `curr` marker and motions all assume one list
at a fixed height (`topOffset` in `linked-list-visualiser/util/constants.ts`,
used by `nodePosition` and `pointerPosition` in `LinkedListAnimationProducer`).
Give them a row origin, defaulting to today's, so a chain can be drawn level
with its bucket.

Nothing the linked list visualiser shows changes, and every existing test
passes unchanged. That's the rule's "change the shared part a little".

**You'll know it's done when** the linked list's tests and e2e pass with no
edits, and a new test draws a list at a second height.

### 1c. Chaining drawing and step player

Every element and motion, and where it comes from:

| Element or motion | From |
|---|---|
| Bucket boxes, their index labels and highlights | v1's buckets (`GraphicalSortsElement` boxes and `SortsAnimationProducer.highlightItem`), placed in a column instead of a row |
| The arrow from a bucket to its first node | The linked list's arrow (`getPointerPath` with `pathAttributes` and the `markerLength` marker), starting at the bucket's right edge |
| Chain nodes and their arrows | `GraphicalLinkedListNode.from(key)` |
| `curr` | `drawPointerMarkers()`, then `LinkedListAnimationProducer.initialisePointer` and `movePointerToNext` |
| Found, and not the key | `highlightRightNode` and `highlightNotRightNode` |
| Append | `linkLastToNew` and `createNodeAt` |
| Delete | `LinkedListDeleteAnimationProducer`'s unlink motions (`morphNextPointerToArc`, `deleteNode`, `pointHeadToNext`) |
| Timing | Whatever those parts already do. No new durations |
| Zoom to the chain being walked | `focusOn` and `setTargetBounds`, as the linked list uses them |

Nothing here is drawn new. The v1 probe pointer and wrap arc aren't used,
because chaining goes straight to `h(k)`.

The hash table producer currently extends `SortsAnimationProducer`, and this
step needs the linked list's motions too. The step's plan picks the smallest
way to have both (for example, moving `highlightItem` into a helper both
producers call), under the rule's "when a part doesn't quite fit".

Also: chaining's C snippets for insert, search and delete, written in COMP2521
style, and its share format (prefix `c`, then each bucket's keys).

**You'll know it's done when** behaviours 1 to 5 pass, and screenshots of a
table with three chains of different lengths, next to the linked list
visualiser, look like one app on desktop and on a `390px` phone.

### 1d. Tidy

The tidy rules (size, stages, comments, tests) over checkpoint 1's files.

---

## Checkpoint 2, step by step

```
2a. Rust quadratic & double hashing ──► 2b. Their code, share links & step player ──► 2c. Tidy
```

### 2a. Rust quadratic probing and double hashing

- Linear, quadratic and double hashing share one probing loop in
  `hash_table.rs`, differing only in the offset of probe `i`: `i`, `i²` or
  `i · h₂(k)`. v1's insert, search and delete rules (tombstones, set semantics,
  at most 11 probes) stay the same.
- Double hashing's log also records `h₂(k)`.
- Wire tags `hash-table-quadratic` and `hash-table-double`.

**You'll know it's done when** `cargo test` passes for each probe sequence
(including quadratic's repeats and "Table full" with empty buckets), and v1's
linear tests pass unchanged.

### 2b. Their code, share links and step player

- C snippets for each strategy.
- Share prefixes `q` and `d`, with the same 22 characters after them as v1's
  `s`. Links with `s`, `empty` or a list of keys open as linear probing.
- The wrap arc fades in whenever a probe passes the end of the table, not only
  on `10 → 0`. Its drawing doesn't change.

| Element or motion | From |
|---|---|
| Everything | v1's buckets, pointer, tombstone, wrap arc and motions, unchanged |

**You'll know it's done when** behaviours 6 to 11 pass.

### 2c. Tidy

The tidy rules over checkpoint 2's files.

---

## Checkpoint 3, step by step

```
3a. e2e spec ──► 3b. Shared picker ──► 3c. Re-insert on switch ──► 3d. Looks & phone pass ──► 3e. Tidy
```

Its open questions get asked before 3a, once the heap's checkpoint 3 shows
whether it has built the picker.

### 3a. e2e spec

The tests for behaviours 12 to 15, written by a separate test writer against
`e2e/support/`.

**You'll know it's done when** they run and fail only because there's no
picker yet.

### 3b. Shared picker

`Topic` gains optional variants. The visualiser header shows a picker for any
topic that declares them, and the share link carries the chosen variant
through the topic's share codec. If the heap has built this already, this step
only adds the hash table's four variants.

**You'll know it's done when** the picker shows for the hash table (and the
heap, if it's merged) and for no other topic.

### 3c. Re-insert on switch

Changing strategy re-inserts the keys under the new one, as one animated run,
using each strategy's own insert motions. The step's plan follows how the heap
built its rebuild, so the two work the same way. A rebuild that would drop a
key changes nothing, as the decisions above say.

**You'll know it's done when** behaviours 12 to 15 pass, including the
quadratic table that can't take `0, 11, …, 66` and a chained table of 12 keys.

### 3d. Looks and phone pass

Screenshots and a video of all four strategies, on desktop and a `390px`
phone, light and dark, with sorting and the linked list beside them at the same
speed. Fix whatever they show.

### 3e. Tidy

The tidy rules over checkpoint 3's files.

---

## Tidy checkpoint

```
Ta. Structure ──► Tb. Comments ──► Tc. Tests ──► Td. Checks ──► Into dev
```

Its scope and rules get agreed before it starts. The debugger rewrite's are the
starting point: 300 lines per source file and 500 per test file, stages as one
named value instead of loose flags, the no-comments skill, and tests pruned
without coverage dropping.

---

## Follow-ups

- **Resizing and rehashing.** A configurable size and an animated rehash past a
  load factor. 23 buckets won't fit a phone as a row, so this needs a layout
  decision, and share links become variable length.
- **Map mode.** `put(key, value)`, `get(key)` and `delete(key)`, with each
  bucket and chain node showing `key → value`. The keypad needs a second input.
- **Cuckoo hashing.** Two tables and eviction cycles. Needs resizing first.
- **Daily puzzles.** Pile-up, Tombstone maze, and Linear vs quadratic (in
  `docs/puzzle-ideas.md`). They need the daily game launched (#101).
- **Rename `challenges.wasm` to `algorithms.wasm`.** It touches every step-log
  file the heap is changing, so it waits until the heap has merged.
