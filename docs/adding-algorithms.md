# Adding algorithms and visualisers

Someone adding breadth-first search (BFS) to Graphs should be able to write
the traversal in Rust, show what each step does in TypeScript and supply the
C students read. They should be able to test the traversal without a browser
and work on the animation without recompiling Rust.

**Status** — Proposal, 20 December 2026. The commands and interfaces below
are examples of the intended workflow. Start with the existing heap, then
try the workflow on BFS and depth-first search (DFS) in
[graphs part 2](graphs.md#part-2-extend-it). The graph editor and the
[staging release](graph-staging.md) can ship independently.

## What a contributor writes

| Contribution | Work specific to it |
|---|---|
| An algorithm on an existing topic | Rust function and events, operation label and arguments, TypeScript handlers, C snippet and tests |
| A new data structure | Also its model, layout, initial data, editing operations, snapshot and share format, and topic registration |
| A CRUMBS puzzle on an existing algorithm | Constraints, scoring, generation, search and puzzle UI. Reuse the algorithm and player |

For example, from the repo root a contributor would run
`pnpm new:algorithm graphs bfs`, then `pnpm dev`. The first command would
create the files below and register the operation. The second would build
the engine, start the client and watch both languages for changes.

```text
game-server/algorithms/
  src/graphs/bfs.rs
  tests/bfs.rs
client/src/visualiser-src/graph-visualiser/algorithms/
  bfs.ts
  bfs.code.ts
  bfs.test.ts
```

The contributor fills in a failing example first. On a graph with edges
1–2, 1–3 and 2–4 and an isolated vertex 5, BFS from 1 visits 1, 2, 3, 4.
DFS visits 1, 2, 4, 3. Neither visits 5. Keep this example from the
[graph spec](graphs.md#5-bfs-and-dfs) all the way from Rust to Playwright.

## How one run works

The Rust function takes a validated graph, a start vertex and a function
to call for each event. The graph supplies neighbours in ascending order.
Here's the part of BFS that discovers a vertex.

```rust
for w in graph.neighbours(v) {
    emit(BfsStep::ExamineEdge { from: v, to: w });
    if visited.insert(w) {
        emit(BfsStep::Discover { from: v, to: w });
        queue.push_back(w);
        emit(BfsStep::Enqueue { vertex: w });
    }
}
```

The browser asks for the result and all events in one call. A CRUMBS
template can count events during the same run. For a puzzle about the
longest queue, update the current and maximum lengths on enqueue and
dequeue, including the initial enqueue. The generator can score thousands
of inputs without building a step vector for each one.

The TypeScript player gets a generated union of events. Each handler sees
only the fields of its event. It decides which line of C to highlight and
which existing motions to record.

```ts
type StepHandlers<Step extends { kind: string }, View> = {
  [K in Step['kind']]: (step: Extract<Step, { kind: K }>, view: View) => void;
};

const discover: StepHandlers<BfsStep, GraphView>['discover'] = ({ from, to }, view) => {
  view.code('discover');
  view.graph.markTreeEdge(from, to);
};
```

The snippet author marks the matching statement with
`visited[w] = true; // @discover`. The client strips the marker before
display and resolves it to a line in the displayed snippet. Moving the
statement moves the highlight with it. Rust knows nothing about the line
number, colour or animation duration.

## Checkpoints

### 1. Move one existing algorithm behind the new interface

Use the [heap](heap.md) as the first example. It already has a Rust
implementation, a step player, native and WASM tests, and two views of
the same data. That gives us a working visualiser to compare against
before adding a new one.

1. Pin the existing requests, replies and errors for insert, pop and
   rebuild. Include equal keys, a missing right child, empty and full heaps.
2. Extract a pure `algorithms` crate in the Rust workspace. Move the heap
   implementation there and re-export its existing public API from
   `crumbs`. Keep one browser build, `crumbs.wasm`, and the existing
   `step_log` export. Keep template rules, scoring and search in `crumbs`.
3. Let the algorithm emit events through a callback. Keep a recording
   wrapper for existing callers. Test that consuming events as they arrive
   gives the same counts as reading the recorded run.

**Done when** the existing heap player runs unchanged, the native and WASM
results agree on the pinned examples, and min and max heaps still play the
same steps in the tree and array views.

### 2. Generate the TypeScript interface and request dispatch

Today a heap change can touch [the Rust types](../game-server/crumbs/src/heap.rs),
[request decoding](../game-server/crumbs/src/step_log_wire.rs),
[a second set of types](../client/src/Services/crumbs/heapTypes.ts) and
[a browser wrapper](../client/src/Services/crumbs/crumbs.ts).

- Follow the [HTTP API's use of ts-rs](../game-server/api/src/lib.rs) to
  generate request, event and result types. Keep generation out of the
  browser build. Check for stale declarations in CI.
- Register each operation once with its wire name, input, output and Rust
  entry point. Use the same registry for dispatch and typed client calls
  such as `bfs({ graph, start: 1 })`. Keep memory management, loading and
  error handling in the existing shared bridge.
- Exercise the real WASM boundary. Check field names, tags, explicit nulls,
  unknown fields and the current field-specific error messages. Generated
  declarations alone cannot check what crosses the wire.
- Migrate the hash table as the second example. Remove handwritten copies
  once their callers use the generated interface.

**Done when** adding an event in Rust makes the TypeScript check flag a
missing handler, and registering the next algorithm needs no edits to the
WASM loader or hand-written request switch.

### 3. Rebuild on save

Add a root development command that builds the required WASM files and
bindings before starting the client. On a Rust edit, rebuild only the
affected engine with a development profile. Keep the release builds in CI
and production. On a TypeScript edit, leave Cargo alone.

Publish the matching bindings and WASM only after a successful build.
Reload the page to replace the cached module. Show build errors and recover
on the next save. Start with a full reload before considering a way to
preserve playback across engine changes.

**Done when** a fresh checkout can run the example with one command after
installing dependencies. Try a Rust edit, a broken build, a fix and an
animation-only edit. Record the time from each save to seeing the change.

### 4. Build BFS and DFS, then share the repeated parts

Build BFS first and DFS second. Ship them together as planned in
[graphs step 5](graphs.md#5-bfs-and-dfs). Keep the four graph editing
operations in TypeScript. The two traversals share the graph, start vertex
and playback controls.

- Give the Rust graph one validated representation for both traversals.
  Test non-consecutive labels, cycles, unreachable vertices and neighbour
  order. Mark a vertex discovered at the point the displayed algorithm does.
- Draw the queue and stack with sorting's boxes and pointers. Reuse the
  existing node and edge highlights. Compare the two runs side by side at
  the same theme and speed.
- Extract the repeated work from the two players. A shared helper records
  each step, highlights its code, sets focus and finishes the sequence,
  including steps with no visible motion. Keep playback, rewind, theme
  changes and timing in the existing shell and animation producers.
- Keep drawing helpers small. For example, a queue and stack can share
  array boxes and a pointer. Dijkstra can reuse graph highlights without
  taking on either traversal's rules for visiting vertices. Add helpers
  as the second use appears.
- Require one typed handler per event kind. Check that every referenced
  code marker exists exactly once in its snippet. Distinguish the initial
  enqueue from later enqueues when they run different lines of C.

**Done when** the example at the top passes in Rust, through WASM and in
the browser. Next step shows the right queue or stack, graph and C line.
Inserting a blank line in the snippet keeps the right statement highlighted.

### 5. Turn the examples into contributor tools

1. Add the scaffold command shown above. Generate the registration, starter
   files and a test to fill in from the patterns that survived both
   traversals. Reject an unknown topic or duplicate name without overwriting
   work. Document how to do the same steps by hand.
2. Share test helpers for recording native runs, comparing WASM replies and
   playing a real trace in Vitest. Run the applicable existing Playwright
   cases for stepping, rewind, theme switching and sharing on new topics.
3. Add a development-only playground. Select an input, inspect the event,
   C line and counters beside each frame, and save the starting state and
   trace as a fixture. Replay the fixture without loading Rust. Keep a
   separate test that regenerates it with the real engine and reports drift.

**Done when** a contributor can add an operation on an existing topic
without editing shared playback, serialisation or drawing code. A second
contributor can reproduce an animation bug from the fixture alone.

### 6. Try the workflow on Dijkstra and CRUMBS

Use the scaffold for [Dijkstra](graphs.md#6-dijkstra). Extend the heap's
sift logic to order entries by distance, then vertex number. Reuse the
graph player, heap array and sorting boxes for the distance table.

Test a graph where two vertices tie. From 1, both 2 and 3 cost 1 to reach.
The edge from 2 to 4 costs 5 and the edge from 3 to 4 costs 2. Visiting 2
first gives vertex 4 a tentative distance of 6, then visiting 3 corrects it
to 3. The first discovery and the later correction are distinct events.

**Done when** the player shows that correction and “Dijkstra changes its
mind” scores exactly one correction on the same input. Compare recorded
and score-only runs across small weight assignments. Add “Fool BFS” using
the existing traversals and distances, and note any shared code it still
needed to change.

## How this fits the existing plans

- [Graphs part 2](graphs.md#decisions) currently puts the algorithms in
  `crumbs`. This proposal moves their implementations into `algorithms`
  and keeps the browser entry point in `crumbs`. Settle the crate split
  before placing the first traversal. The graph work owns the student-facing
  behaviour and release order.
- The [visualiser rewrite](visualiser-rewrite.md#decisions) keeps its
  recordings, one-to-one playback and order of sorting, lists, then trees.
  Use the shared tools for those ports. Preserve every Next step, including
  steps that change only the highlighted line.
- The agreed rewrite leaves existing scoring alone until its
  [follow-up](visualiser-rewrite.md#follow-ups). At that point move one
  template at a time to the shared implementation. Compare scores, solved
  status and counters with the old version before deleting it. Keep stored
  puzzle versions reproducible. Coordinate public `crumbs` API changes with
  the matching snitch PR. New graph puzzles can share the algorithm from
  their first version.
