# Graph visualiser

This is the plan for graphs in `structs.sh`, in two parts:

1. **Get it merged.** A DevSoc subcom team built a graph visualiser on
   `devsoc-unsw/structs.sh`'s `graphs-master` branch. A user can insert and
   delete vertices, and add and delete undirected edges, with the C code
   highlighted beside the drawing. Part 1 brings that work into this fork's
   `dev`, rebuilt on the parts the other visualisers use, with tests.
2. **Extend it.** Add weights and direction, ship BFS and DFS together,
   then add Dijkstra. Try compiled C for the traversals while keeping the
   editor in TypeScript. Graph puzzles follow when CRUMBS resumes.

Graphs are steps 1 to 4 of the visualiser track in
[`roadmap.md`](roadmap.md), and the graph templates are listed in
[`puzzle-ideas.md`](puzzle-ideas.md).

## Decisions made on 18 December 2026

- We own both parts, from integrating the subcom's work through the
  algorithms and puzzles. Of the graph work, only part 1 blocks the move.
- Keep #871's deterministic circular layout and straight undirected edges
  for v1. Reuse the BST nodes and animations. Edit the graph through the
  Operations panel. Direct editing on the canvas comes later.
- Preserve the original generator, vertex labels and animation steps.
  Disable Insert vertex at 20 vertices. Keep edge edits available.
- Ship BFS and DFS together, then Dijkstra. A student can run both
  traversals on the same graph and compare the queue with the stack.

## Where things stand

The editor branch includes [upstream #871](https://github.com/devsoc-unsw/structs.sh/pull/871)
at `0f933fa0` as a merge parent. The [drawing notes](../client/src/visualiser-src/graph-visualiser/ARCHITECTURE.md)
describe the port. The graph model, generator and circular layout come
from the DevSoc team. The fork provides the controls, drawing primitives,
theme, playback and share links.

## Branches

- [PR #169](https://github.com/gyoumi/structs.sh/pull/169) landed on
  `graphs` by fast-forward to `e321b4c1`. The import merge `1c77947d`
  preserves the DevSoc team's original commits.
- [PR #170](https://github.com/gyoumi/structs.sh/pull/170) brought that
  history into the fork's `dev` at `e55099ad`. Repeat the
  [ancestry checks](move-to-upstream.md#1a-graphs) before staging.
- Each part 2 checkpoint gets its own parent branch from `dev`
  (`graphs-weights`, `graphs-traversals`, `graphs-dijkstra`), merged into `dev` when
  the checkpoint is done.
- A change to the `crumbs` crate's public API needs a matching PR in snitch,
  which pins the crate by git rev.

## How progress is measured

- **Vitest** for `Graph.ts`, the layout maths, share-link encoding and
  operations driven through `VisualiserController`.
- **Compiler tests** for each C prototype. Run the real compiled operations
  and compare their steps with worked examples in Vitest.
- **Playwright** in [the normal suite](../e2e/README.md#graph-editor-baseline).
  Keep the examples from the original UI and the selectors in `e2e/support/`.
- **Screenshots** next to the BST visualiser at the same speed and theme,
  shown to the user.
- Write each failing test first and check the reason it fails. Every
  assertion gives the input, the behaviour and the expected value.

## Part 1: get it merged

The [graph editor and staging plan](graph-staging.md) covers four
areas of the editor PR. It includes the screen layout, a worked example for visual
review and the release checks for the new homepage and browser debugger.

```
1. It's in the fork ──► 2. It looks like the others ──► 3. It's in the app ──► Goal: into dev
```

### 1. It's in the fork

The subcom's visualiser runs on `graphs`, on this fork's shell, with every
CI check green, and `Graph.ts` is covered by unit tests.

**Done when** `/visualiser/graphs` inserts, deletes and connects vertices on
the fork's shell, and `pnpm run tsc`, `pnpm run lint` and `pnpm test` pass in
`client/`.

The editor passed all 11 checks on the original integration PR.

#### 1a. Merge and register

- The fork imported `graphs-master` at `0f933fa0`. Reconcile the final
  upstream change through [move step 1a](move-to-upstream.md#1a-graphs).
  A trial merge with the fork's `dev` (`4f7489ff`) found six conflicts in `.gitignore`,
  `TopicCard.tsx` (deleted on `dev`), `GraphicalDataStructureFactory.ts`,
  `typedefs.ts`, and the linked list's `LinkedListAnimationProducer.ts` and
  `util/constants.ts`.
- Keep `TopicCard.tsx` deleted. Register `DataStructure.GRAPH`, the
  factory entry, the slug and operations in `visualiser/topics.ts`, and a
  drawing in the structure picker.
- Give the two edge inputs distinct accessible labels such as "Vertex A"
  and "Vertex B". Keep
  labels and input limits consistent across the keypad, typing and loading.
- Update the C snippets to use the actual vertex labels and neighbours.
  Keep the highlighted lines in sync with the operations.
- Drop the comment-only edits to the linked list files and the comments
  that explain the graph's own code.
- Replace the hex colours with `canvasTheme` tokens. `#000000`, `#EBE8F4`
  and `#39AF8E` are already `ink`, `nodeFill` and `accent`. The delete colour,
  `#F84F79`, has no token, and the nearest is `danger`.

#### 1b. Unit tests for the model and the layout

Vitest, written from `Graph.ts`'s public interface:

- `insert`, `delete`, `addEdge` and `deleteEdge` return `true` only when the
  graph changed.
- A self-loop or a duplicate edge is refused, in either direction.
- Deleting a vertex deletes every edge that touches it.
- `edges` returns each edge once, as `[min, max]`, and `neighbours` returns
  them in ascending order.
- `circularPositions` puts one vertex at the centre, keys positions by
  vertex number (so `{5, 6, 7}` gives keys 5, 6 and 7), never returns `NaN`,
  and keeps neighbouring vertices `MIN_NODE_SPACING` apart.

The last group comes from four layout bugs the subcom's spec recorded
before it was removed from the branch. Each passed `tsc` and drew nothing on
screen.

### 2. It looks like the others

The graph is drawn and animated with BST's parts, follows both themes, and
keeps itself in share links.

**Done when** the Vitest suite for `GraphicalGraph` passes, and screenshots
of the graph next to the BST visualiser have been looked at and agreed.

The port uses the shared drawing and playback code. Check both themes
against BST before merging.

#### 2a. Drawing and animation

Every drawn element and every motion, and where it comes from:

| Element or motion | Part |
|---|---|
| A vertex | `GraphicalBSTNode.vertex(key)`, sized by `nodeDiameter` and styled by `nodeStyle` and `textStyle` |
| A vertex appearing | `BSTAnimationProducer.createNode` |
| A vertex disappearing | `BSTAnimationProducer.freeNode` |
| Vertices moving to the new circle after an insert or delete | `BSTAnimationProducer.updateNode` (400 ms) |
| A vertex highlighted, and unhighlighted | `highlightNode` (500 ms fade) and `unhighlightNode` |
| An edge | An SVG line with `lineStyle` and `strokeWidth`. Let `getPointerStartEndCoordinates` trim both ends at the rim when there is no arrowhead |
| An edge appearing and disappearing | `BSTAnimationProducer.showLine` and `hideLine` |
| An edge highlighted and reset | `BSTAnimationProducer.highlightLine` and `unhighlightLine` |
| Colours | `canvasTheme` tokens only |
| The page | `Stage`, `Transport`, `Operations`, `DataActions`, `ZoomControls` and `CodePanel`. The narration line names the operation ("Add edge 2, 4") |

Two aspects of the drawing come from #871.

- **The circular layout** (`circularPositions`). Trees place nodes by depth,
  lists and arrays in a row. Nothing places nodes on a circle. The radius
  depends only on the vertex count. Place vertices in ascending label order
  so adding an edge moves nothing and replays look the same every time.
- **An edge between any two vertices.** BST's lines always join a parent to
  a child and end in an arrowhead. A graph edge joins any pair and, while
  graphs are undirected, has no arrowhead. Make the marker optional when
  highlighting and resetting lines. Test that BST and AVL keep their arrows.

#### 2b. Rebuild `GraphicalGraph` on the agreed parts

Delete `GraphicalGraphNode` and the graph's copies of the linked list's
constants, and draw with the parts in 2a. Vitest drives the four operations
through `VisualiserController` and checks what the canvas ends with, as the
heap's 2c does.

#### 2c. Share links, reload and New

- Vitest for the branch's `data` and `load`: a graph round-trips with its
  edges, and `load` ignores data it can't read without throwing.
- Give graphs a topic-specific share format. Copy link and reload must
  preserve empty graphs, isolated vertices, nonconsecutive labels and edge
  pairs. Check malformed counts, missing endpoints and incomplete pairs.
  Keep these links readable when weights, direction and replay arrive.
  Open the finished graph directly. Part 1 needs only the snapshot.
- `snapshotState` and `restoreState` keep the graph across theme changes
  and resizes, as the other visualisers do.
- Keep #871's New command. It draws 8 to 12 labels, drops duplicates,
  builds a random spanning tree and may add more edges. Check connectivity
  without requiring a particular cycle count or retrying duplicate draws.

#### 2d. Tidy

Remove redundant comments, check every test still explains its failures,
and check the files are under the size limits.

### 3. It's in the app

**Done when** every behaviour in `e2e/tests/graphs.spec.ts` passes in CI, and
desktop and `390px` phone screenshots in both themes have been checked.

The [Playwright scenarios](../e2e/tests/graphs.spec.ts) now run with the
other visualisers, including the 20-vertex limit and the phone layout.

#### 3a. e2e spec

The behaviours `tree-operations.spec.ts` checks for BSTs, for graphs:

- Each operation, including refused ones: a duplicate edge, an edge to a
  missing vertex, a self-loop.
- Connect 5 to 6 and 6 to 7. Delete 6. Check that both edges disappear
  together during the highlighted removal loop and only vertices 5 and 7 remain.
  Rewind to restore both edges, then play to the end again. Check the
  two input labels by name.
- Copy a link after deleting 6. Open it in a fresh page and check that
  only 5 and 7 appear, with no edges and no deletion playing.
- Theme switching keeps the drawing.
- Insert vertex disables at 20 and becomes available after a deletion.
  Check that editing an edge still works at capacity.
- Playback: rewind, step and scrub through a delete that removes edges.
- Phone layout.

Keep selectors in `e2e/support/` and reuse `VisualiserPage` in the new shell.

#### 3b. Visual pass and tidy

Screenshots next to BST at the same speed and theme, and a 20-vertex graph
zoomed out, shown to the user.

### Merged into dev

All 11 checks passed on `e55099ad`. The next check is the
[staging walkthrough](graph-staging.md#ship-the-ui-graph-editor-and-browser-debugger-together)
with the browser debugger.

## Part 2: extend it

The [contributor workflow](adding-algorithms.md#graph-traversals) describes
the compiler experiment. This plan owns the editor, traversal behaviour and
release order. Only part 1 is needed for the move upstream.

### Decisions

- **Keep editing in TypeScript.** The model owns the finished graph even
  during playback. Keep the circular layout, original random generator,
  20-vertex limit and links that open the final structure. A traversal
  reads a snapshot and leaves it unchanged.
- **Try compiled C before choosing a traversal engine.** The BST compiler
  understands trees. A graph can have cycles, multiple incoming edges and
  isolated vertices. Start with an explicitly described adjacency list.
  Recognising arbitrary student graphs in the debugger is separate work.
- **Visit neighbours in ascending label order.** The same start vertex
  and graph must give the same run regardless of the order of edge edits.

### Before changing the editor

The [graph recordings](../e2e/fixtures/visualiser-steps/graphs) use the
[worked example](graph-staging.md#a-worked-example-for-design-review-and-tests)
to check all four edits. They also cover deleting an isolated vertex and
inserting the first vertex. [Replay them](../e2e/README.md#graph-editor-baseline)
to compare positions, edge endpoints, emphasis, narration and the
highlighted C line at each step.

The [Playwright scenarios](../e2e/tests/graphs.spec.ts) check rewind,
scrubbing and sharing during a paused deletion. They also sample motion
to catch an edge detaching from a moving vertex.
The [Bombadil checks](../bombadil/visualiser/graphProperties.ts) cover random edits and settled drawings. The
recordings pin the exact sequence for a known input.

### 4. Weights and direction

- Edges get an optional weight and a direction. A picker in the header's
  shared variant picker switches between undirected and directed, as the
  heap's min and max do.
- Directed edges end in BST's arrowhead marker.
- A weight is drawn on its edge. No visualiser draws a label on a line, so
  this is a new part, agreed before it's built.
- Share links carry weights and direction. Keep existing links readable
  as undirected, unweighted graphs.

Before implementation, decide how switching modes handles opposing
edges, which weight range and default to use, and how labels and arrows
stay legible. Compare the return arrows in the debugger's
[list work](visualiser-rewrite.md#checkpoints) before adding a new shape.

**Done when** Vitest and e2e cover adding, deleting and sharing weighted and
directed edges, and screenshots are agreed.

### 5. BFS and DFS

- Prototype BFS first and DFS second. Map sorted labels to compact indices
  for C and back to the original labels for the drawing and code panel.
  The [snapshot format](../client/src/visualiser-src/graph-visualiser/util/shareEncoding.ts)
  accepts non-negative safe integers. Test labels 0 and 4294967296 together
  so converting both to the same 32-bit integer cannot go unnoticed.
- Identify the current vertex, each edge examined, first discovery,
  visit and queue or stack changes from the run. Show how to distinguish
  a second encounter with a vertex from its discovery. Check what happens
  on a cycle, a disconnected graph and a missing start vertex.
- Use the same start vertex and playback controls for both traversals.
  With edges 1-2, 1-3 and 2-4, start at 1. BFS visits 1, 2, 3, 4 and
  DFS visits 1, 2, 4, 3. Leave an isolated vertex 5 unvisited in both.
- The queue or stack is drawn under the graph with sorting's
  `GraphicalSortsElement` boxes and pointer, as the heap draws its array.
- Visited vertices use `highlightNode`. Tree edges use `highlightLine`.
- The C code panel follows each step, as every visualiser's does.

**Choose the engine** after both prototypes reproduce the example, step
through cycles without duplicate visits and keep queue or stack contents
in sync with the displayed C. If a step cannot be derived, record the
smallest failing example before extending the compiler.

**Done when** Vitest covers the runs and player, and Playwright checks
both traversals on the same graph, including rewind and code highlights.

### 6. Dijkstra

- Use non-negative weights. Order entries by distance, then vertex
  label. The current Rust heap stores integers. Reuse its drawing and
  decide how to store vertex and distance together in the chosen engine.
  On improvement, update the priority or skip stale entries when popped.
- Test equal distances and corrections. From 1, edges to 2 and 3 both
  cost 1. Edges 2–4 and 3–4 cost 5 and 2. Processing 2 first gives 4 a
  distance of 6, then processing 3 improves it to 3. Count one correction.
- The queue is drawn with the heap's array view, and the distance to each
  vertex as a row of sorting's boxes.
- Each relaxation highlights the edge, and each improved distance updates
  its box, so a user sees Dijkstra correct a distance.

**Done when** the algorithm tests check distances and correction counts,
and Playwright shows the correction above.

### 7. CRUMBS templates

From [`puzzle-ideas.md`](puzzle-ideas.md), in order: "Dijkstra changes its
mind", "Fool BFS", then the BFS templates (layer sizes, long queue). Each
template is brute-forced at small sizes and has a panel for the counts it
scores, as the launch templates do.

## Follow-ups

- After the current Bombadil work, extend the properties from
  [#190](https://github.com/gyoumi/structs.sh/pull/190) for weights and
  direction. The existing 190-edge limit assumes an undirected graph
  with 20 vertices. Check ordered pairs and arrow direction separately
  for directed graphs, and preserve weights across a share round trip.
- Revisit adjacency lists and matrices alongside BFS, DFS and Dijkstra.
  A student could follow the neighbours each algorithm considers and
  see how weights change the representation.
- Let users drag vertices to reposition them and click or tap two vertices
  to add an edge. Keep the Operations panel available for keyboard users.
- Prim and Kruskal, once union-find is in (step 6 of the visualiser track).
- Topological sort and cycle detection on directed graphs.
- A layout that suits more than about 20 vertices. A force-directed layout
  draws a different picture on every replay, so it would need a fixed seed.
