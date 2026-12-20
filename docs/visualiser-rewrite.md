# Visualiser rewrite roadmap

The hash table, and the heap after it, run their algorithms in Rust. The
browser calls `crumbs.wasm`'s `step_log` export, gets back the steps the
algorithm took, and a TypeScript step player turns each step into motion made
from the shared drawing parts. The four older visualisers (linked lists, BSTs,
AVL trees and sorting) still run their algorithms in TypeScript, mixed in with
the drawing code.

This rewrite moves those four onto the same path, so every visualiser works
the same way. It is a one-to-one copy: the Rust engine does everything the
TypeScript one does, step for step, quirks included, and nothing is cut,
merged or improved on the way. Fixes and improvements come after the goal.

Today Structs CRUMBS keeps a second copy of most of these algorithms in Rust
to score tries, and Vitest "parity" tests check that the two copies agree.
The rewrite leaves that scoring code alone. When it's done, the visualisers
and the crumbs page draw from the new Rust engine and the TypeScript
algorithms are deleted. Folding the crumb templates onto the new engine, so
each algorithm exists once, is a follow-up.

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
It also deletes the engine switch added below. The Vitest `*.parity.test.ts`
files that compare the TypeScript visualisers with the crumb templates are
rewritten to compare the new engine with them instead, and
`visualiser-parity.spec.ts` keeps checking the page against the recordings.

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
- Only the engine list is engine-specific. Today `e2e/support/test.ts` merges
  every file in `e2e/known-failures/`. 1a keeps loading the others (such as
  the debugger's `wasm.json`) on every run, and loads `engine-wasm.json` only
  when `E2E_ENGINE=wasm`.
- The wasm list starts with exactly the tests that fail on the Rust engine
  when 1a lands and aren't already on another list, found with a strict run
  (`E2E_STRICT=1 E2E_ENGINE=wasm`), not a hand-picked list. The debugger's
  existing entry stays in `wasm.json`, and tests that don't depend on the
  engine, such as the crumbs header, aren't on it. It shrinks as each visualiser moves over, and the
  summary at the end of each run gives the count.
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

The page around the drawing behaves the same for every visualiser, but most
of its tests use one topic, usually the linked list. 0a runs them on all four
(linked list, BST, AVL, sorting), table-driven, so a Rust engine that breaks
one topic's playback fails a test. Each item says whether a test exists today.

**Playback** (today: linked list only, timeline click on sorting)

- An operation plays to the end by itself.
- Pause stops it, and Play resumes from the same step.
- Rewind shows the data as it was before the operation, and moves the
  timeline to the start.
- Replay plays it again from the start.
- Step back and step forward move one step at a time, and the "Step N of M"
  readout follows.
- Clicking the timeline jumps to that point.
- Speeds from 0.25x to 5x are offered, and a chosen speed is used.
- A second operation started while one plays (new): what happens today, for
  example the first jumps to its end. The test writer finds out and pins it.

**Theme** (today: linked list and BST)

- After the run, while it plays, while it's paused, and during one Next step,
  a theme switch redraws in the new theme and keeps the run where it was.
- Pan and zoom survive a theme switch.

**Editing data and input errors** (today: linked list only)

For each kind of argument a topic takes (a value, an index, a list of
values), on that topic:

- An empty box, a value that isn't a whole number, a negative value, a
  decimal, and a value above 99 are each refused with today's message, only
  the wrong box is marked invalid, and the data doesn't change.
- An index past the end is refused (linked list insert and delete).
- Typing in a marked box clears the mark.
- New replaces the data with different random data, of the size that topic
  generates.
- Clear empties the structure, and every operation then runs on the empty
  structure without an error (what each draws is pinned in 0b to 0e).

**Code panel and narration** (today: one operation shows some C)

- Before any operation the panel is empty.
- Every operation on every topic shows its own C code, and the narration
  line names the operation and its arguments ("Insert 23").
- During a run, a line is highlighted at every step, and the last step's line
  stays highlighted at the end.

**Sharing** (today: each topic's link opens with its data; copy and reopen
on the linked list only)

- Copy link after an operation, on every topic, reopens the data as it was
  after the operation.
- A link with an odd number of digits, letters in it, or more values than a
  topic allows opens a usable page. What it draws today is pinned.

**Phone** (today: linked list only)

- On a phone, running an operation scrolls the drawing into view, and a
  refused one doesn't, so its error stays in view. On a desktop the page
  doesn't scroll.

**Errors** (new)

- No step of any test in 0a logs a console error.

**Done in #158.** 212 tests over the four topics, reviewed in three Sol
rounds and two Copilot rounds. The quirks it pinned are under "Quirks to fix
later".

### 0b. Sorting

The page shows the bars, their colours, the pointers under them and the code
line. The comparison and swap counts and quicksort's pivot card only show on
the crumbs page, so 0f pins those. Exact colours at every step are 0g's job.
0b pins what each sort does, read from the drawing and the readout.

**Every sort on every kind of input.** Bubble, insertion, selection, merge
and quick, each on: a mixed list, one already sorted, one in reverse, all the
same value, repeats, two values in order and out of order, one value, the
empty list, a list holding 0 and 99, and a long list (30 values, more than
New ever draws). For each: the values end sorted, the number of steps, and
the code line after every step.

**What each sort shows along the way**, at chosen steps:

- **Bubble:** the two bars compared are lit, a swap moves them past each
  other, and the sort stops after a pass with no swaps (a sorted list takes
  one pass).
- **Insertion:** the first bar is marked sorted, each next bar is lit and
  moves left until the bar before it isn't larger, then it's marked sorted.
- **Selection:** each round marks the front of the unsorted part, lights each
  bar it checks, moves the mark to each new minimum, swaps the minimum to the
  front (or doesn't, when it's already there), and at the end every bar
  flashes and goes back to plain.
- **Merge:** the range being merged is lit, bars move down to a second row
  in merged order, then back up, and the drawing has two rows mid-merge.
- **Quick:** the pivot is the leftmost bar of its range, the bars outside the
  range are greyed out, `i` and `j` appear under the bars and move one bar at
  a time, the two sides of the partition are coloured, the pivot is swapped
  into place, and at the end every bar is marked sorted and the pointers are
  gone.

**Adding and removing values**

- Add one value, several separated by spaces or commas, a value already
  there (repeats are kept), and 0. They go on the end of the row, with no
  steps.
- Add values after a sort: the new values go after the sorted ones.
- Remove one value, several, a value that repeats (every copy goes), one
  that isn't there (nothing changes), and every value. No steps.
- A sort run again on a list it has already sorted, and a sort after Add
  values.

**Keeping the work in view**

- With the 30-value list, on a desktop and a 390x844 phone, the bars the
  current step works on are on screen at every step.

### 0c. Linked list

The page shows the nodes, their arrows, the head arrow, `curr` and `prev`, and
the code line. 0c pins, after every Next step of each run, the code line and
the whole drawing: each node's value and colour (plain, lit, red), whether it
is on the row or below it, each arrow (straight, curved or hidden) and the node
it reaches, where the head arrow points, and the node `curr` and `prev` sit
under. Exact colours at every step are 0g's job.

- **Append** on an empty list, on 3 nodes and on 20 (more than New draws):
  the node appears lit past the tail, `curr` walks from the head to the tail
  one node per step, the tail's arrow reaches the new node, then `curr` hides
  and the node goes plain.
- **Prepend** on an empty list, on 3 nodes and on 20: the node appears lit in
  front, points to the old head, the head arrow swings to it, then everything
  slides into place.
- **Insert** at index 0 on an empty list and on 3 nodes, in the middle (the
  node appears below the gap, `curr` walks to the node before it, the new
  node points ahead, `curr`'s node points down to it, then it slides up), and
  at the length (linked as an append is). An index past the length is
  refused.
- **Delete** the head, a middle node, the tail and the only node: `prev` and
  `curr` take turns moving, each node `prev` passes turns red, the node `curr`
  stops at lights up; then the head arrow curves to the second node, `prev`'s
  arrow curves over the node, `prev`'s arrow disappears, or the head arrow
  disappears; the node fades, and a last step closes the gap. An index past
  the end, and any delete on an empty list, are refused.
- **Search** for the head, for a value further in, one that repeats (it stops at the
  first), one that isn't (every node turns red and `curr` stays on the tail),
  and in an empty list (code, but no steps).
- **`curr` and `prev`** move one node per step and are hidden at the end of
  every operation.
- **Keeping the work in view:** with 20 nodes, on a desktop and a 390x844
  phone, the stage fits the whole list at every step of every operation, so
  every node, arrow and pointer is on screen, clear of the stage's controls.
  The drawing after every step of these long runs is recorded in
  `e2e/fixtures/list-runs/long.json`.

### 0d. BST

The page shows the nodes, the edges between them and the code line. 0d pins,
after every Next step of each run, the code line and the whole tree: each
node's value, its spot in the layout (its column in order and its depth) and
its colour (plain, accent outline, filled, red outline), and each edge (shown
or hidden, plain or lit, and the two nodes it joins, arrowhead included). The
tree at rest is at today's exact layout. Exact colours at every step are 0g's
job.

- **Insert** into an empty tree (the node appears lit, then a step turns it
  plain), as the root's left and right child, and deep in the tree (left,
  right, and a path that turns): each node passed gets an accent outline and
  the edge taken lights; the edge to the missing child lights while it still
  points at a short stub; then the new node appears lit and the tree re-lays
  out in the same step, and a last step turns everything plain. A value
  already there: the walk ends on it with a red outline and nothing is added.
- **Delete** a leaf (on the left and on the right), a node with only a left
  child, with only a right child, and with two children (the successor is the
  right child itself, a leaf further down, or has a right child of its own);
  the root as the only node, with one child on either side, and with two
  children; a missing value, past a missing left child and past a missing
  right child (the walk goes down to where it would be, then all plain); and an empty tree (one step, nothing drawn). The node lights and
  is freed: a leaf's parent edge goes with it, while a parent's edge to a node
  with children stays lit, pointing at the empty spot. For two children the
  successor's edges are rejoined in one step, and it moves up only when the
  tree re-lays out, in the step that turns everything plain.
- **Rotate left and right** at the root and at an inner node on either side of
  the root, each with and without the inner subtree that changes parent, and
  deeper down on a walk that turns (left then right, right then left): the
  walk to the node is lit,
  the node and its child light, the node's edge moves to the inner subtree or
  is hidden, the child's edge reaches up to the node, then the tree re-lays
  out and turns plain in one step. A missing value, a leaf, a node with only
  the other child, and an empty tree show the code but have no steps.
- **Traversals** (inorder, preorder, postorder) on an empty tree (code, no
  steps), one node, and a full tree of 7: each node gets an accent outline
  when entered and fills when visited, in that traversal's order; each edge
  lights as the walk goes down it; going down to a missing child is a step on
  its own that changes nothing drawn; a last step turns everything plain.
- **Colours** read the same in the dark theme (delete of the root with two
  children).
- **Keeping the work in view:** a chain of 14 (sorted inserts) and a full
  tree of 31, on a desktop and a 390x844 phone: insert, delete, rotate and a
  traversal on each. The stage fits the whole tree at every step, so every
  node, number, edge and arrowhead is on screen, clear of the stage's
  controls. The drawing after every step of these long runs is recorded in
  `e2e/fixtures/tree-runs/long.json`.

### 0e. AVL tree

The AVL page draws with the BST's tree parts, so 0e reads it the way 0d reads
the BST: after every Next step of each run, the code line and the whole tree
(each node's value, its spot in the layout and its colour, each edge shown or
hidden, plain or lit, and the two nodes it joins). After every operation the
tree drawn at rest is at today's exact layout, holds the values expected in
order, and is a valid AVL tree. Exact colours at every step are 0g's job, and
`insertAll` and the rotation and nodes-passed counters are 0f's.

- **Insert** into an empty tree (the node appears lit, then turns plain, both
  on line 3), as the root's left and right child, and deep on either side with
  no rebalance: the walk down and the new node go as on the BST (lines 4 to 7,
  then 3), a second step on line 3 turns the new node plain, then each
  ancestor on the way back up fills on line 21 and turns plain with its edges
  to its children on line 22. A value already there, deep and at the root: a
  red outline on line 8, then everything plain on line 9, with no walk back
  up.
- **Insert rebalances**, each at the root and lower down: left-left and
  right-right (also with the inner subtree that changes parent) are one
  rotation, after the node out of balance fills on line 13 or 17; left-right
  and right-left (with the new node as the inner child's left and its right,
  and, for right-left, below the inner child, so one rotation or the other
  hands that new node on to another parent) fill the child on line 14 or 18
  and rotate it first. Each rotation is one
  step marking the line of its call (15, 16, 19 or 20): the tree re-lays out,
  and the rotated subtree turns plain while the nodes above keep their
  colours. After a rotation below the root the walk carries on up, each
  ancestor on lines 21 and 22, two levels of them in one test.
- **Inside one step**, watched on every frame at 1×: the deleted node's number
  fades out and the successor's fades in on line 19, and a rotation first
  moves the two edges that change ends (with an inner subtree) or fades the old
  edge out and the new one in (without), and only then moves the nodes, for a
  right and a left rotation each.
- **Heights carried between operations:** a root rotation, then inserts and a
  delete on the same page with no reload, where whether the root rotates
  again depends on the height of the node the first rotation demoted. Every
  other test loads its tree afresh, which works out every height again.
- **Delete** a leaf on each side (on the right, the rightmost and one that
  isn't), a node with only a left child (freed on
  line 15) and with only a right child (line 11), the root as the only node and
  with one child on either side, and a node with two children, the root
  included: the walk to the successor on line 18, the deleted node's number
  fades to the successor's on line 19, its right edge lights on line 20, a
  second walk down to the successor (lines 4, 5 and 8) changes nothing drawn,
  and the successor is freed on line 11, also when it has a right child of
  its own, which stays put until the last step. A leaf's parent edge goes with it; a
  parent's edge to a node with a child stays lit, pointing at the empty spot.
  On the way back up each ancestor in balance turns plain on line 37, and a
  last step re-lays out the tree. A missing value past a missing left child
  and past a missing right child (line 3 turns everything plain, then a line
  37 step per ancestor), and an empty tree (one step on line 3).
- **Delete rebalances:** each of the four at the root (lines 26 and 30, 31 and
  35, with the child on 27 and 28 or 32 and 33 first), left-left and
  right-right where the sibling's balance is 0 (one rotation), a rotation below
  the root followed by line 37 above it, and a delete that rotates at two
  ancestors in turn.
- **Traversals** (inorder, preorder, postorder) on an empty tree, one node and
  a full tree of 7 show exactly the BST's steps (the expectations are shared in
  `e2e/support/tree-traversals.ts`).
- **Keeping the work in view:** a tall minimal AVL tree of height 7 (a
  Fibonacci tree of 33) and a full tree of 31, on a desktop and a 390x844
  phone: on the tall tree an insert with a double rotation six levels down, a
  delete that rotates at three ancestors, a delete of the root that rotates
  after the successor takes its place, and an inorder traversal; on the full
  tree, which can't rotate after one insert or delete, a deep insert, the
  root's delete, a leaf's delete and a postorder traversal. The stage fits the
  whole tree at every step, clear of its controls. The drawing after every
  step is recorded in `e2e/fixtures/tree-runs/avl-long.json`.

### 0f. Crumbs

The crumbs tests already cover play, scoring, tries, reloads, tabs and
themes. They check each template's live counters on one to three inputs, and
never the final drawing on the stage or quicksort's Step card. This step adds
inputs that reach every branch that counts something, and checks the result.
The counters at every step are 0g's job.

The test page serves its own crumb, so an input doesn't have to come from a
real crumb. The client accepts repeated values and one-value crumbs, so those
are pinned too.

**For every template**

- After Skip, each live readout (the score card and the count beside each
  stage) equals the hand-worked count, and each stage draws the final
  structure: the bars in sorted order, each tree key's parent and side, or the
  list's values in order.
- On one input per template, Next step never lowers a counter, Previous step
  never raises one, and Back to the start resets them all to 0.
- A crumb with one value (sorts and trees): its counters and drawing.
- A crumb with a repeated value: how each sort counts and draws it. The tree
  insert counts the repeated key as a node passed and doesn't add it. The score
  comes from the crumbs engine, which may count differently. Both are pinned,
  and a difference goes under "Quirks to fix later".

**Quicksort: most comparisons** (Comparisons, the Step card)

- Comparisons after Skip on a sorted, a reverse-sorted and the existing
  arrangements.
- The Step card before Run shows `–` for the pivot and the comparison.
- While stepping, Pivot shows the pivot of the partition in progress. On a
  comparison step the card shows the comparison, with its colour swatch and ✓
  or ✗, for each of the three comparisons (`a[i] ≤ pivot` in the pointer
  colour, `pivot < a[j]` in the danger colour, and the final `a[i] < pivot` in
  the compare colour). A step between comparisons keeps the pivot and clears
  the comparison.
- At the end both show `–` again. Previous step brings back the earlier
  step's pivot and comparison.
- On a phone, the strip above the array shows the same comparison, the
  primary count against the goal, and the tries left.

**Bubble sort: exactly k passes** (Passes, Swaps)

- A sorted fill (1 pass, 0 swaps), and a fill whose last swapping pass has one
  swap, plus the existing fills (including n − 1 passes, every one swapping;
  `bubble.ts`'s outer loop stops at i = n − 2, so there is no empty last
  iteration to count).

**Insertion beats merge** (Insertion comparisons, Merge comparisons)

- A sorted and a reverse-sorted arrangement, plus one where a merge's left half
  runs out first and one where its right half does. Both stages end sorted.

**AVL: most rotations** (Rotations)

- An order with no rotation, one with a single left-left, a single right-right,
  a single left-right (counts 2), a single right-left (counts 2), and the
  existing mixes. Each one's final tree.

**BST: forced order** (the Increasing run readout is fixed, the stage builds
the BST)

- The final tree on a solved order equals the target tree, and on an unsolved
  order it's the tree that order builds. Ascending order draws a path down the
  right.

**Upset: BST builds cheaper** (BST nodes passed, AVL nodes passed, Margin)

- Ascending order (the BST is a path, the AVL tree rotates), an order that
  builds the same tree in both (Margin 0), and the existing solved and unsolved
  orders. What Margin shows when the BST passes more (a negative number today,
  or not) is pinned. Both stages' final trees.

**Linked list: index drift** (Operations, Nodes walked, Cost)

- One run per branch: insert at 0 into a list with nodes, insert in the middle,
  insert at the end (index equals the length), insert past the end (it walks
  the length and appends), delete(0) with nodes after it, delete(1) (it has its
  own first move), delete in the middle, delete the last node, and delete down
  to an empty list followed by an insert into it. Each one's counters and final
  list.
- A run stops before a delete that's out of range. The page can't reach that,
  because the operation builder refuses such a delete, so the Rust engine's own
  tests cover it.

**Pinned by** `crumbs-quicksort-counts.spec.ts`, `crumbs-sort-counts.spec.ts`,
`crumbs-tree-counts.spec.ts` and `crumbs-list-counts.spec.ts` (58 tests). Their
inputs, each count worked by hand in a comment, are in
`e2e/support/crumbs-sorting-cases.ts` and `crumbs-structure-cases.ts`; the
existing crumbs' counters stay pinned where they were, and these files add
those crumbs' final drawings (#23's start and doubles orders, both stages of
#25's start and solved orders).

- After Skip, every live readout and the count beside each stage (which must
  be visible) are read together once playback settles, and the evaluator's
  Score text (or, for an unsolved try, the whole Try result text, which names
  each count beside its algorithm) is checked exactly against the same hand
  count. They agree on every input, repeated keys included: the crumbs engine
  also counts the node a repeated key stops on and adds nothing.
- Each sort's repeated-value input gives a different count if a tie went the
  other way: quicksort's `a[i] <= pivot`, `pivot < a[j]` and final
  `a[i] < pivot` each have their own input, bubble's equal neighbours don't
  swap, insertion stops on an equal key, and merge takes an equal key from the
  left half. Flipping each of those comparisons in a scratch build failed that
  input's test and none of the tests on distinct values.
- Each stage's final drawing is read with the visualisers' own readers
  (`sorting-view.ts`, `tree-view.ts`, `list-view.ts`, through
  `e2e/support/crumbs-drawings.ts`) and must be the structure at rest in
  today's exact layout: plain bars in order with nothing below the row and no
  pointers, every tree key at its column and depth with every edge, or the
  list with its head arrow and no pointers. `TreeDrawing` and `SortingDrawing`
  take the stage's canvas (`#crumbs-bst-canvas` and the like) for two-stage
  crumbs.
- One input per template is stepped from Back to the start to the end with Next
  step and back with Previous step (`stepThrough` and `counterProblems` in
  `e2e/support/crumbs-readouts.ts`). Each press must move the step readout
  exactly one step, except bubble's first Previous step from the last step,
  which moves two (the 0a quirk below). Forced order's Increasing run is
  checked to stay fixed at every step, and upset's Margin to be AVL − BST at
  every step and 0 at Back to the start.
- Quicksort's Step card is pinned at every step of one run on `[2, 4, 1, 3]`
  (`STEP_CARD_RUN`): Comparisons, the pivot, and each comparison with its
  operator, ✓ or ✗, swatch colour token and accessible name, all three kinds
  both true and false. Previous step is checked to bring back each step
  exactly. The desktop card's comparison and swatch must be visible. On a
  390x844 phone the strip above the array is checked before Run, at the end
  (once the try is saved and it reads 2 tries left), and at the first 14 steps,
  which reach all three comparison kinds: shown, with the count against the
  goal and the Step card's comparison.

### 0g. Recordings

The recording script, the recordings for every case in 0b to 0e, a hand check
of a sample, and `visualiser-parity.spec.ts`.

It also records the crumbs stages, for every template on fixed inputs:
the hidden `insertAll` and `runOperations` runs, and at every step the
counters and quicksort's pivot and comparison card, which only show on the
crumbs page.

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
made in Rust. The crumb templates still score with their own code, unchanged.

This goes first because the unknown is whether a step player can match an
existing visualiser at every step, not only draw a new one as the hash table
did. Sorting answers that most cheaply: the drawing is a row of bars, and
four of the five sorts are already in Rust. It also makes the `step_log`
wire format take a second family of algorithms before the harder ones depend
on it.

Steps, roughly: 1a the engine switch, the wasm known-failures list, and
loading each engine's list only for that engine, 1b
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

- 4a. Make the Rust engine the default. `?engine=ts` still picks the
  TypeScript engine, in case something was missed.
- Tidy checkpoint (structure, comments, tests, checks), then merge
  `visualiser-rewrite` into `dev` with a side-by-side video of each
  visualiser on both engines. Users get the Rust engine from the next
  deploy, with `?engine=ts` as the fallback.
- 4b. After that deploy has been out for a while with nothing found, a PR
  into `dev` deletes the TypeScript algorithms, the engine switch, the
  TypeScript run of the e2e suite, and the recordings script. An archive
  branch keeps the TypeScript engine.
  - `visualiser-parity.spec.ts` and its recordings stay, and keep checking
    the page at every step.
  - The Vitest `*.parity.test.ts` files, which compare the TypeScript
    visualisers with the crumb templates' scores, are rewritten to compare
    the new engine with the templates, so scoring stays covered.

## Decisions

Agreed on 13 December 2026:

- **The goal deletes the TypeScript algorithms only.** The drawing parts and
  animation producers stay, as the visualiser rule requires.
- **The spec describes today's behaviour, quirks included.** The Rust engine
  copies them, so the move changes nothing a user sees. Quirks are listed
  below and fixed after the goal.
- **Sorting, then lists, then trees.**
- **The port is a one-to-one copy.** The Rust engine handles every
  behaviour the TypeScript engine has: every branch, every Next step and its
  code line, every highlight and colour, every comparison readout and
  counter, the hidden operations (`insertAll`, `runOperations`) and the edge
  cases, quirks included. Nothing is cut, no two steps are merged, and
  nothing is optimised. Each port step starts by listing every branch and
  every animation call in the TypeScript it replaces, each mapped to the Rust
  step that copies it, and the reviewer checks that list against the
  TypeScript file. Fixes and improvements wait until after the goal.
- **The crumb templates' scoring code isn't touched.** Scores stay exactly as
  they are, and snitch needs no change during the rewrite.
- **The spec lands straight in `dev`.** `visualiser-rewrite` starts at
  checkpoint 1.
- **The algorithms move to a crate of their own**, separate from `crumbs`,
  which depends on it. The hash table v1 plan and the hash table v2
  follow-ups already pointed this way (an `algorithms` crate, and renaming
  `crumbs.wasm` to `algorithms.wasm`). Its name, whether the hash table and
  heap move into it, and whether the browser loads one wasm file or two, are
  still to be discussed.

### Open before checkpoint 1

[Adding algorithms and visualisers](adding-algorithms.md) proposes trying
the crate split, generated bindings and named C code markers on the heap
and graph traversals before porting the older visualisers.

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

  Either way, because the port is one-to-one, each Next step in the
  TypeScript visualiser becomes exactly one step in the Rust log, with
  nothing merged or skipped, and the recordings check that at every step.

## Quirks to fix later

Behaviours the spec found that look wrong, each with the test that pins it.
Fixed after the goal, one PR each, changing the test in the same PR.

Found in 0a:

- **Previous step skips a step at the end of bubble sort.** From "Step 10 of
  10" on `[30, 10, 20]`, Previous step lands on step 8, because the last two
  steps are under 25 ms apart. Pinned by "playback › sorting-algorithms ›
  step back and step forward".
- **A second run finishes the first.** Running an operation while another
  plays jumps the first to its end and keeps its result, so Back to the start
  shows the data after the first operation, not before it. Pinned by "a
  second operation run while one plays".
- **Add values and Remove values have no code and no steps.** They show only
  the narration and "No steps yet", and running one after a sort clears the
  code panel. Pinned by the sorting code panel tests.
- **Delete on an empty linked list is refused** ("The list is empty, so there
  is nothing to remove."), while every other operation runs on an empty
  structure. Pinned by "editing data › linked-lists › delete runs on the
  cleared structure".
- **Malformed share links are read loosely.** `12345` draws `[12, 34]`,
  `1a2b` draws `[1, 2]`, `ab12` draws `[12]`, `abcd` draws random data,
  `-1020` draws `[-1, 2]` (a negative value the boxes refuse), and there is no
  limit on how many values a link holds. Pinned by the sharing tests.
- **Typos in the C code shown:** `struce node` in BST rotate right,
  `a[j-1]))` in insertion sort, `null` instead of `NULL` in the AVL code, and
  a stray `// DOD{...}` comment in BST delete. Pinned by the code panel tests.
- **An index of 100 gets the index message** ("Index needs to be between 0
  and N."), not the 0 to 99 one. Pinned by "operation input errors".
- **After Run, the readout says "Step 0 of M" while a line is already
  highlighted.** After Back to the start, step 0 has no highlighted line.
- **Copy link copies the run's result, not what's on screen.** After Back to
  the start of a run, the link still holds the data from the end of the run.
  Pinned by "Copy link after going back to the start of a run copies the data
  from the end of the run".
- **A timeline click lands part-way into the next step.** The drawing is
  mid-animation into step k+1 while the readout shows step k. Pinned by
  "clicking the timeline jumps to that point", which accepts either step.
- **Runs on an empty structure have uneven steps.** Selection sort has 1 step
  and quick sort 2, while bubble, insertion and merge have none. Linked-list
  search has no steps, while append, prepend and insert have 3. BST and AVL
  traversals and rotations have none. Pinned by "<command> runs on the
  cleared structure".

Found in 0b (pinned by the `sorting-*.spec.ts` files):

- **Merge sort on one value shows "No steps yet"**, while the other four
  sorts take a step or two.
- **Quick sort draws pointers off the row for an empty range.** On
  `[30, 40, 10, 50, 20]`, `j` appears left of the first bar (step 31) and `i`
  right of the last (step 48).
- **Quick sort's sorted bars stay faded, with plain numbers.**
- **Quick sort's end never shows the sorted marks.** Every bar is marked
  sorted at the second-to-last step, and the last step turns them all back
  to plain.
- **Insertion sort marks a bar sorted a step early.** When 20 stops moving at
  step 21, the bar before it (10) turns sorted one step before 20 does.
- **Merge sort moves bars back up in the step that lights the next range**,
  not in a step of their own.

Found in 0c (pinned by the `linked-list-*.spec.ts` files):

- **The last step of most list operations marks no new code line.** Append,
  prepend, delete and insert past the head end with a step that only resets
  the drawing, so the line before stays marked (13, 4, 16 and 20). Insert at
  index 0 ends on line 9 and search on line 6, each a line of its own.
- **Insert at the length never marks line 19** (`new_node->next =
  curr->next`): it goes from line 16 to line 20.
- **Deleting the head never lights it.** Every other delete lights the node
  `curr` stops at before unlinking it; at index 0 `curr` doesn't move, and
  the node stays plain.
- **A curved head arrow starts left of the word `head`.** After deleting the
  head, the head arrow curves from (18, 132) in the drawing, drawn as if from
  a node at x = 0, while a straight one leaves the word at x = 52.
- **Append's code has no semicolon** after `curr->next = new_tail`. Pinned by
  the code panel tests.
- Search on an empty list has no steps while append, prepend and insert take
  3 (listed under 0a); now also pinned step by step.

Found in 0d (pinned by the `bst-*.spec.ts` files):

- **Inserting the root's value marks no code line** at its first step, where
  the root turns red. A value further down turns red with no line of its own
  either, so the line before (8 or 6) stays marked.
- **Inserting a value already there ends with two steps on line 9**, the
  second changing nothing drawn.
- **Delete re-lays out the tree in the step that turns everything plain**
  (line 22), so a child or successor moves up at the same step the colours
  clear. Rotations do the same at line 6.
- **A two-children delete rejoins the successor's edges in one step** (line
  18): the parent's edge to the successor goes and the successor's new edges
  appear together, where the code makes two or three moves.
- **The parent's edge to a freed node with children stays lit, pointing at
  the empty spot**, until the last step re-lays out the tree. A freed leaf's
  edge disappears with it.
- **The last step of every traversal marks no new line**: it turns everything
  plain with line 7 still marked.
- **Going down to a missing child is a step that changes nothing drawn** in a
  traversal, and the edge lit on the way in insert points at a stub before
  the new node appears.
- **Delete on an empty tree takes one step** (line 3, nothing drawn), while
  traversals and rotations on an empty tree have none (listed under 0a).

Found in 0e (pinned by the `avl-*.spec.ts` files):

- **A rotation turns only the rotated subtree plain.** The nodes above it keep
  their outline, and the parent's lit edge, now reaching the subtree's new
  root, stays lit until the walk back up reaches the parent. In a double
  rotation the node out of balance stays filled through the first rotation.
- **Lines 15, 16, 19, 20 (insert) and 28, 30, 33, 35 (delete) are only marked
  by the rotation step that follows them.** No step highlights the call on its
  own; the rotation's re-layout marks it.
- **Inserting a new node takes two steps on line 3**: it appears lit, then a
  step marking no new line turns it plain.
- **Line 22 and line 37 turn a node's edges to its children plain, not the edge
  to it**, so each lit edge on the walk turns plain one ancestor later.
- **A delete's walk back up still marks line 37 for every ancestor when the
  value is missing**, after line 3 has turned everything plain, so each of those
  steps changes nothing drawn.
- **A delete that removes a node and leaves a tree ends with a step that
  re-lays it out with no line of its own** (37, 15, 11, 30 or 35 stays
  marked). After a rotation it changes nothing drawn, because the rotation
  already re-laid out the whole tree, and after deleting the rightmost leaf it
  changes nothing either; after deleting any other leaf, the right leaf 40 in
  a full tree of 7 included, the nodes to its right move one column left in
  it. A delete that empties the tree (line 11) or misses (line 3, or 37 when
  the tree isn't empty) has no such step.
- **The second walk to a two-children delete's successor changes nothing
  drawn**: the walk on line 18 already outlined the nodes and lit the edges it
  passes, so lines 4, 5 and 8 repeat them.
- **A freed node's parent edge to its child is left pointing at the empty
  spot**, and line 37 turns it plain still pointing there, until the last step
  re-lays out the tree (as on the BST, where it stays lit).

Found in 0f (pinned by the `crumbs-*-counts.spec.ts` files): nothing new.
Every count matched its hand count, and the live counters and the evaluator's
Score agree on every input tried. The crumbs bubble stage has 0a's "Previous
step skips a step at the end of bubble sort" too: from "Step 15 of 15" on
`[2, 3, 1, 4]` it lands on step 13, because bubble's last step (line 11) has no
timestamp of its own and lasts 26 ms. One unevenness is pinned but isn't a quirk to
fix: a one-value bubble crumb is a single step, so its run is over as soon as
Run is pressed and Skip is never enabled, while one-value quicksort and
insertion-vs-merge crumbs play long enough to Skip.

## Follow-ups

- **One copy of each algorithm.** Move the crumb templates onto the new
  engine, so scoring counts from the same step log the visualiser plays, and
  delete the templates' own copies. Scores must not change: the templates'
  `cargo test` suites and today's parity tests (rewritten to compare the
  templates with the new engine) prove it. Needs a matching snitch PR.
- Fixes for everything under "Quirks to fix later".
