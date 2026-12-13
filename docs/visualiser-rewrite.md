# Visualiser rewrite roadmap

The hash table, and the heap after it, run their algorithms in Rust. The
browser calls `crumbs.wasm`'s `step_log` export, gets back the steps the
algorithm took, and a TypeScript step player turns each step into motion made
from the shared drawing parts. The four older visualisers (linked lists, BSTs,
AVL trees and sorting) still run their algorithms in TypeScript, mixed in with
the drawing code.

This rewrite moves those four onto the same path, so every visualiser works
the same way and each algorithm exists once. Today Structs CRUMBS keeps a
second copy of most of them in Rust to score tries, and Vitest "parity" tests
check that the two copies agree. When the rewrite is done, crumbs scores and
animates from one Rust copy, and the TypeScript algorithms and the parity
tests are deleted.

None of the decisions below are final. Change this document when they change.

## Where things stand

The Rust side is less finished than it looks. `game-server/crumbs` has
algorithms for the crumb templates only, and their step logs are made for
scoring (a count of comparisons or rotations), not for drawing:

| Visualiser | Operations today (TypeScript) | Already in Rust |
|---|---|---|
| Sorting | bubble, insertion, selection, merge, quick; add and remove values | bubble (`bubble.rs`), insertion and merge (`insertion_beats_merge.rs`), quick (`quicksort.rs`). No selection sort |
| Linked list | append, prepend, insert at index, delete at index, search, the hidden `runOperations` | insert and delete at index (`linked_list_index_drift.rs`). No append, prepend or search |
| BST | insert, delete, rotate left, rotate right, three traversals, the hidden `insertAll` | insert only (`tree.rs`) |
| AVL tree | insert, delete, three traversals, the hidden `insertAll` | insert with rotations (`tree.rs`, `avl_rotations.rs`). No delete or traversals |

The crumbs page also draws with the TypeScript visualisers: it calls
`evaluateCrumb` in wasm for the score, then plays the TypeScript run.

## What gets deleted, and what stays

The goal deletes the TypeScript **algorithms**: the code in
`GraphicalBST`, `GraphicalAVL`, `GraphicalLinkedList`, `bstInsert.ts`,
`avlInsert.ts`, `avlRotate.ts`, `linkedListRun.ts`,
`sorting-visualiser/algorithms/` and the like that decides what happens next.
It also deletes the parity tests and the engine switch added below.

The **drawing parts** stay: `GraphicalBSTNode`, `GraphicalSortsElement`,
`GraphicalLinkedListNode`, the animation producers and their motions, and the
page. `.claude/rules/visualisers.md` requires every visualiser to be built
from them, and the hash table and heap already are. The rewrite changes what
calls those motions (a step player reading a Rust step log, as the hash table
does), not what the user sees.

## Branches

- The spec (before checkpoint 1) goes straight into `dev`, one PR per step.
  Those PRs only add tests that pass on today's visualisers, so they protect
  `dev` from the day they land.
- From checkpoint 1, `visualiser-rewrite` is the parent branch, created from
  `dev`. Every rewrite PR targets it.
- Merge `dev` into `visualiser-rewrite` regularly. The heap and hash table v2
  also add to `step_log_wire.rs` and `Services/crumbs/crumbs.ts`, so the
  merges keep those conflicts small.
- `visualiser-rewrite` merges into `dev` at the goal. Until then users get the
  TypeScript visualisers. Pushes to it don't deploy.
- Changes to the public API of the `crumbs` crate need a matching PR in
  snitch, which pins the crate by git rev.

## How progress is measured

The Playwright suite in `e2e/` is the spec. It checks what a user sees, so
the same tests run against both engines:

- `?engine=wasm` on a visualiser or crumbs URL picks the Rust engine for that
  page. Without it, the page uses the TypeScript engine, as it does today.
- `E2E_ENGINE=wasm` (`pnpm run e2e:engine-wasm`) runs the suite against the
  Rust engine, using `e2e/known-failures/engine-wasm.json`. CI runs both.
- The wasm list starts with every linked list, BST, AVL, sorting and crumbs
  test on it, and shrinks as each visualiser moves over. The summary at the
  end of each run gives the count.
- The tests describe today's behaviour, quirks included, so the Rust engine
  copies the quirks too. Each quirk a test writer finds goes under "Quirks to
  fix later" below and is fixed after the goal, with its test changed in the
  same PR.

Underneath, `cargo test` covers each Rust algorithm and its step log, and
Vitest covers each step player driving `VisualiserController`.
`.claude/rules/testing.md` applies throughout: tests first, written by a
different agent from the one writing the code.

### Recordings of today's visualisers

The debugger rewrite compared the wasm debugger with GDB recordings at every
step, which caught bugs that tests at chosen lines missed. This rewrite does
the same with recordings of the TypeScript visualisers.

A script steps the TypeScript engine through each case with Next step and
saves what the page shows after every step: the highlighted code line, the
narration, every drawn label with its colour token and rounded position,
pointer markers, and the running counters. The recordings live in
`e2e/fixtures/visualiser-steps/<topic>/<case>.json`. A sample of them is
checked by hand before they're trusted.

`visualiser-parity.spec.ts` replays each case on the engine under test and
compares every step with its recording. On the TypeScript engine it checks
the recordings are still current. On the Rust engine it is the parity spec.
The Rust engine matches the recordings exactly, quirks included. A recording
is never edited to make the Rust engine pass.

## Before checkpoint 1: the spec

```
0a. Shared shell ──► 0b. Sorting ──► 0c. Linked list ──► 0d. BST ──► 0e. AVL ──► 0f. Crumbs ──► 0g. Recordings
```

The visualiser tests today cover one happy path per operation. This step
writes a test for every behaviour a user can reach, including the edges and
the errors, against the TypeScript engine. Each step is one PR into `dev`,
written by a test writer from the behaviour list below and from using the
app. There is no implementer: the tests pass on today's engine. A behaviour
that looks wrong is still tested as it is today, and goes under "Quirks to fix
later".

Each step starts by writing its behaviour list into this document, checked
against the code and the running app, and the user agrees to it before tests
are written. The lists below are the starting point.

### 0a. Shared shell, for every topic

The existing playback, theme, phone, sharing and editing tests each use one
topic. This step runs them on all four, table-driven, and adds:

- Each topic offers exactly its operations, hidden ones (`insertAll`,
  `runOperations`) excluded.
- Input errors for each argument kind: empty, non-numeric, negative, above
  99, a decimal, an index past the end. The data doesn't change, and the
  error names the argument.
- New (generate) and Clear, and an operation on the empty structure.
- Running an operation shows its C code, and the narration names it
  ("Insert 23").
- A share link for each topic round-trips, and a malformed link opens a
  usable page.

### 0b. Sorting

- Each of the five sorts on a random list, a sorted one, a reversed one, one
  with repeats, one value, and the empty list, ending sorted.
- The comparison count at the end of each run, worked out by hand for small
  inputs.
- What each step lights: the two bars compared, the bars swapped, the
  pointers in quick, insertion and selection, the halves in merge.
- Adding values, several at once, and up to the limit. Removing a value
  that's there, one that isn't, and one that repeats.

### 0c. Linked list

- Append and prepend, on an empty list and on a long one.
- Insert at index 0, in the middle, at the length, and past the length.
- Delete the head, the tail, a middle node, the only node, an index past the
  end, and on an empty list.
- Search for a value that's there, one that repeats (it stops at the first),
  one that isn't, and in an empty list.
- `curr` and `prev` walk one node per step and are hidden at the end.

### 0d. BST

- Insert into an empty tree, as a left and a right child, deep in the tree,
  and a value already there.
- Delete a leaf, a node with only a left child, only a right child, two
  children (the in-order successor moves up), the root, a missing value, and
  from an empty tree.
- Rotate left and right at the root and at an inner node, on a node without
  the child the rotation needs, and on a missing value.
- Each traversal on an empty tree, one node, and a full tree, lighting one
  node per step.

### 0e. AVL tree

- Insert with no rebalance, and each of the four rebalances (left-left,
  right-right, left-right, right-left), at the root and lower down. A value
  already there.
- Delete that needs no rebalance, delete that needs each of the four, delete
  that rebalances more than one ancestor, a node with two children, and a
  missing value.
- After every operation the drawn tree is a valid AVL tree with the expected
  values.
- Each traversal, as for the BST.

### 0f. Crumbs

The crumbs tests already cover play. This step checks that each template's
counters and final drawing are covered on enough inputs that a Rust engine
getting a count wrong fails a test, and adds what's missing.

### 0g. Recordings

The recording script, the recordings for every case in 0b to 0e, a hand check
of a sample, and `visualiser-parity.spec.ts`.

**Done when:** every behaviour in 0a to 0f has a test, each passes on the
TypeScript engine, and the parity
spec passes on the TypeScript engine. The total becomes the count every
checkpoint below is measured against.

## Checkpoints

```
Spec ──► 1. Sorting plays from Rust ──► 2. Lists play from Rust ──► 3. Trees play from Rust ──► Goal: TypeScript algorithms deleted
          └──────────── tidy step at the end of each, tidy checkpoint before the merge into dev ────────────┘
```

### 1. Sorting plays from Rust

With `?engine=wasm`, every sort, and the sorting crumbs, play from step logs
made in Rust. Each crumb template counts from the same step log the
visualiser plays, so sorting has one copy of each algorithm.

This goes first because the unknown is whether a step player can match an
existing visualiser at every step, not only draw a new one as the hash table
did. Sorting answers that most cheaply: the drawing is a row of bars, and
four of the five sorts are already in Rust. It also makes the `step_log`
wire format take a second family of algorithms before the harder ones depend
on it.

Steps, roughly: 1a the engine switch and the wasm known-failures list, 1b
selection sort and visualiser-grade step logs for the other four in Rust,
1c the sorting step player, 1d crumbs' sorting stages on the same engine.

**Done when:** the sorting, shared-shell (sorting rows) and sorting crumbs
tests pass on wasm, and the sorting parity recordings match at every step.

### 2. Lists play from Rust

The same for the linked list: all five operations and `runOperations`, and
the index drift crumb. Rust gains append, prepend and search.

**Done when:** the linked list and linked list crumbs tests pass on wasm,
with the recordings matching at every step.

### 3. Trees play from Rust

The same for the BST and AVL tree, and the tree crumbs. This is the largest
checkpoint: Rust gains BST delete, rotations and traversals, and AVL delete
and traversals, and the step player has to drive the tree's layout and its
delete and rotation motions. It is split small, for example 3a the tree
engine with insert and traversals, 3b BST delete, 3c rotations, 3d AVL
insert, 3e AVL delete, 3f the tree crumbs.

**Done when:** every test passes on wasm, `engine-wasm.json` is empty, and
every recording matches.

### Goal: TypeScript algorithms deleted

- 4a. Make the Rust engine the default, keeping `?engine=ts` for one
  release in case something was missed.
- 4b. Delete the TypeScript algorithms, the parity tests, the engine switch
  and the recordings script (the recordings stay as the
  parity spec).
- Tidy checkpoint (structure, comments, tests, checks), then merge
  `visualiser-rewrite` into `dev` with a side-by-side video of each
  visualiser on both engines, and keep an archive branch of the TypeScript
  engine.

## Decisions

Agreed on 13 December 2026:

- **The goal deletes the TypeScript algorithms only.** The drawing parts and
  animation producers stay, as the visualiser rule requires.
- **The spec describes today's behaviour, quirks included.** The Rust engine
  copies them, so the move changes nothing a user sees. Quirks are listed
  below and fixed after the goal.
- **Sorting, then lists, then trees.**
- **The spec lands straight in `dev`.** `visualiser-rewrite` starts at
  checkpoint 1.
- **The algorithms move to a crate of their own**, separate from `crumbs`,
  which depends on it. The hash table v1 plan and the hash table v2
  follow-ups already pointed this way (an `algorithms` crate, and renaming
  `crumbs.wasm` to `algorithms.wasm`). Its name, whether the hash table and
  heap move into it, and whether the browser loads one wasm file or two, are
  still to be discussed.

### Open before checkpoint 1

- **The new crate's name**, and the questions that come with it (above).
- **What a step in the Rust log describes.** Quicksort shows the difference.
  The Rust log today has two kinds of step, `Compare` and `Swap`, which is
  all scoring needs. The visualiser shows more: the pivot lights up (line
  11), `i` appears (12), `i` and `j` move (14, 15), the two halves are
  coloured (16), and so on, each a Next step with its own code line. The
  Rust log has to carry all of that. It can do it in two ways:
  - **What happened.** Rust logs events like `ChoosePivot`, `MovePointer`,
    `Compare`, `Swap` and `PlacePivot`, with no line numbers. The step player
    in TypeScript picks the code line and the motion for each event. This is
    how the hash table works. The C shown can change without touching Rust,
    but the step player's table of events to lines can drift from the code.
  - **Which line ran.** Rust logs each line of the shown C it runs, with its
    line number and the values that changed. The highlight can't drift, but
    Rust has to know the line numbers of C that lives in TypeScript, so
    editing the C means editing Rust too.

  Either way, the step player groups the log into the same Next steps the
  TypeScript visualiser has, and the recordings check that at every step.

## Quirks to fix later

Behaviours the spec found that look wrong, each with the test that pins it.
Fixed after the goal, one PR each, changing the test in the same PR.

None yet.

## Follow-ups

None yet.
