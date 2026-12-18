# Graph editor and the first upstream release

The first upstream staging build should let a student open Graphs from the
new homepage, edit a graph, share it, then open the debugger and step
through C in the browser. Use the fork's existing UI and debugger for the
whole release. The graph editor is the missing visualiser.

The fork's `dev` already contains the [UI overhaul](https://github.com/gyoumi/structs.sh/pull/10)
and the [browser debugger](https://github.com/gyoumi/structs.sh/pull/35).
The [upstream graph PR](https://github.com/devsoc-unsw/structs.sh/pull/871)
grew from the older UI. Bring that work into the fork first. A direct
merge of #871 into upstream's `dev` would start the old deployment workflow.

This is the delivery plan for [graphs part 1](graphs.md#part-1-get-it-merged).
It ends with the [move through staging](move-to-upstream.md#3-staging).
Weights, direction, traversals, dragging vertices, clicking to connect
them and replaying shared histories all come later. The debugger tips and
stack view can also ship separately.

## What the student sees

Use the binary search tree page as the reference at the same speed, theme
and viewport. Reuse the existing workspace in `visualiser/Visualiser.tsx`.

| Surface | Graph v1 |
|---|---|
| Pick a structure | A Graphs tile and matching detail illustration. Use a small cycle with a branch so it reads as a graph even at header size. The action says "Open Graphs". |
| Header | The usual structure navigation, including More on narrow screens. Keep Debugger, shortcuts and theme switching. No graph mode picker yet. |
| Operations | Two rows of two buttons. Insert vertex and Delete vertex take one field, Vertex. Add edge and Delete edge take Vertex A and Vertex B. Use the shared keypad and Run button. |
| Stage | Numbered BST circles on the dotted canvas. Straight lines sit behind the labels and meet both rims. New graph, Clear, Copy link, pan, zoom and Fit keep their usual positions and behaviour. |
| Playback | The existing transport steps through the latest operation. An edge edit leaves every vertex still. A vertex edit moves surviving vertices and their edges together. |
| Code | The existing C listing and highlighted line follow the drawing. The shared narration reads "Add edge 5, 12". |

**New graph.** Keep #871's generator unchanged. It draws 8 to 12 labels
and drops duplicates, so a graph can have fewer than eight vertices.
It builds a random spanning tree and gives each unused pair a 15% chance
of an edge. Keep the result even if it has no cycles. Clear leaves a blank
graph. Opening a link always uses its saved graph, including an empty one.

**Labels and capacity.** Keep the labels students enter, including gaps.
Deleting a vertex leaves every other label alone. Reusing its label
creates an isolated vertex. At 20 vertices disable Insert vertex. Keep
New graph, Clear, Delete vertex and both edge commands available.

### A worked example for design review and tests

Use the same example in both themes. Start with labels 2, 5, 9, 12 and 17
clockwise from the top, with edges 2-5, 5-9, 9-12 and 12-17.

| Action | Expected result |
|---|---|
| Add edge 5, 12 | The new line appears once, forming a cycle. All five centres stay fixed. The code updates both adjacency lists. |
| Add edge 12, 5 | Show "5 and 12 are already connected." Keep the graph and last successful timeline. |
| Delete vertex 5 | Highlight 5. Fade its three edges together in one step while the C loop removes them. Fade 5, then move 2, 9, 12 and 17 to the new circle. Vertex 2 is isolated. |
| Step back, then rewind | The code follows each step backwards. At the start all five vertices and five edges are visible again. |
| Finish and copy the link | A fresh tab immediately shows 2, 9, 12 and 17 with only 9-12 and 12-17. No history plays. |
| Insert vertex 5 again | It returns without its old edges. Delete edge 17, 12 and check that 9-12 remains. |

## Build in four PRs on the fork

Cut `graphs` from the fork's current `dev`. Run each new test against
the previous behaviour first and confirm why it fails. Keep unfinished
work on `graphs` until the release checks below pass.

Before the import, [run the graph Playwright suite](../e2e/README.md#graph-editor-baseline)
on #871 at `0f933fa0`. Use the same examples and animation stops throughout
the port. Keep the UI controls, link encoding and SVG styling in the page
object so those can change independently of the expected graph.

### 1. Import #871 and make the editor reachable

- Start the integration branch from `graphs` and merge the latest
  `upstream/graphs-master` into it. Preserve that merge when landing the
  PR on `graphs`. Check that the #871 head is an ancestor afterwards.
- For the six [known conflicts](graphs.md#1a-merge-and-register), keep the
  fork's ignore rules, deleted TopicCard and linked list implementation.
  Add Graphs alongside the existing enum and factory entries. Check the
  auto-merged linked list and common constants for unrelated comment edits.
- Keep the upstream model, layout maths, C examples and attribution.
  Replace hardcoded colours and linked list style imports with shared tokens.
  Test undirected edge identity, isolated vertices, sparse labels and
  deletion of all incident edges. Check the layout for zero, one and two
  vertices before trying larger graphs.
- Add `graphs` to `visualiser/topics.ts` and its illustration to
  `ui/StructureArt.tsx`. Both the picker and header read the registry.
  Use the existing route `/visualiser/graphs`. The four TypeScript
  operations have no wasm prerequisite.
- Add the topic and operation names to `e2e/support/topics.ts` and
  `e2e/tests/visualiser-navigation.spec.ts`. Test entry from the picker,
  header and More menu, including switching away during playback.
- Move `e2e/graphs/graphs.spec.ts` into `e2e/tests/` and remove its separate
  config. Adapt `GraphPage` to the shared visualiser controls. Run these
  tests in normal CI from the first PR that exposes Graphs.

**Review when** the fork's shell can run all four commands from a direct
link, all previous topics still open, and the import retains #871's history.

### 2. Make both endpoint fields work

- Use unique field IDs and optional display labels in operation metadata.
  Preserve #871's vertex input behaviour across all three fields.
  Today `argLabel` defaults
  both endpoints to "Value", `Keypad` limits only `value` to two digits
  and `controller/operationArgs.ts` range-checks only `value` or `values`.
  Keep existing field names, index behaviour and list parsing working.
- Check typing, pasting, Enter, keypad focus and backspace in the second
  field. Test sparse labels, zero and blank fields against the old UI.
- Test insertion at 19, 20 and after deleting back to 19. Use the vertex
  count, since the saved data also contains edge pairs. At 20, disable
  insertion even if the form is still selected and the user presses Enter.
  Verify edge edits still work and Clear enables insertion again.
- Validate graph rules before replacing the previous timeline. A rejected
  operation in #871 returns an empty producer, which the current controller
  treats as success. Use a pure validation step exposed through the
  structure, then the existing form status area for feedback. Keep the
  student's input so they can fix it. Highlight the existing vertex or
  edge where practical. Avoid topic checks in shared UI.

| Example | Suggested feedback |
|---|---|
| Insert 9 twice | Vertex 9 already exists. |
| Delete 8 or use it as an endpoint when absent | Vertex 8 does not exist. |
| Add 9-9 | Choose two different vertices. |
| Delete a missing 2-12 edge | 2 and 12 are not connected. |

**Review when** keyboard and touch users can complete the worked example,
invalid edits leave the previous run usable and the other topics' keypads
pass their existing tests.

### 3. Match BST drawing, playback and code

- Use the [shared drawing parts](graphs.md#2a-drawing-and-animation).
  Keep graph edges separate from the two child lines created by a BST
  node. Never show child stubs or arrowheads in the undirected graph.
  Test that trees still display their arrows.
- Use one coordinate system for nodes, edges and bounds. #871 centres a
  nested SVG at 50% of the canvas. The fork's Stage already positions the
  drawing. Use its active canvas target, centre the layout at the origin
  and let Stage fit it around the toolbar and zoom controls.
- Key each line by its ordered pair of labels. Compute the next layout
  once per vertex edit. Schedule endpoint motion with the same timeline
  group as the two circles. Provide the target bounds before movement.
  Keep faded elements available for rewind and out of the final fit.
- Keep #871's animation order. Insert moves the vertices, highlights the
  new one and resets its colour. Delete follows the worked example and
  skips the edge fade for an isolated vertex. Add edge reveals the line.
  Delete edge highlights it before it fades. Check each stop in Playwright.
- Walk actual neighbours in the deletion snippet. A loop from zero to
  the vertex count misses labels such as 12 and 17. Tie highlights to
  the model change and verify them at each stop in the worked example.
- Test a paused deletion across theme changes, speed changes, scrubbing
  and resizing. Preserve the step and manual zoom when changing theme.
  Clear and New must drop the previous run.

**Review when** comparison captures show matching type, line weight,
colour, animation and spacing alongside BST, and rewind restores exactly
the original drawing.

### 4. Share the result and check smaller screens

- Use the topic's `share` encoder and decoder. Preserve the vertex list
  independently of edge pairs so isolated vertices survive. Test a
  snapshot with zero vertices separately from a URL with no data.
  Validate counts, labels, duplicate pairs, self-loops and endpoints
  before drawing anything. Never restore a partial graph.
- Use the normal session snapshot for Copy link. Verify the finished graph
  opens in a fresh tab, including when copied with the animation paused.
  Test reload and theme changes. Keep operation history out of v1 links.
- Keep selectors in the Playwright page objects. Check visible labels
  and line endpoints, not just the number of SVG elements. Include the
  example above, a single isolated vertex, a connected New graph and a
  20-vertex zoom and fit check.

| Viewport | Visual checks in light and dark at 1x |
|---|---|
| 1440 x 900 | Operations left, drawing and transport centre, code right. Compare directly with BST. |
| 1024 x 768 | Code wraps into the lower row. All four operation labels fit and the drawing clears the toolbar. |
| 390 x 844 | Stage and transport first, operations next, code last. Both inputs are usable, the graph clears the right zoom column and running an operation brings the drawing into view. |

**Review when** the worked example passes in Playwright and the visual
comparisons have been checked. Merge `graphs` into the fork's `dev` with
a merge commit and verify #871 ancestry again.

## Ship the UI, graph editor and browser debugger together

Prepare the [other upstream work](move-to-upstream.md#1-the-fork-has-everything)
while the editor is being built. Keep the two repositories separate until
the combined candidate passes.

1. **Fork release build.** Build the actual client image with CRUMBS
   hidden. Test the landing page's default selection, hero links, every
   visualiser header and direct visits to `/crumbs`. Keep the wasm engine
   available to hash tables and heaps. Run the existing game tests with
   CRUMBS enabled as well.
2. **Upstream staging.** Record the full candidate commit and previous
   deployed image tags. Check the latest upstream refs, CI, environment
   reviewers and infrastructure handoff. Follow the fast-forward procedure
   in the move plan. Confirm the deployed `structs-staging-client` tag
   matches the candidate. Check the response headers and asset requests
   from a cold cache.
3. **Staging walkthrough.** In a fresh profile, open Graphs from the new
   homepage, run the worked example and open the copied link. From its
   header, open Debugger, compile a bundled C example, step, run to
   completion and restart. Check the compiler and worker assets load and
   the client makes no requests to `/dapi`. Run one operation on each
   older topic, including the two wasm topics, then repeat on a phone.
4. **Production decision.** Record the tested commit, deployed tag,
   screenshots and results. If a check fails, fix it in the fork and
   repeat staging. If staging needs restoring, coordinate redeployment
   of the previous image with infrastructure. Keep branch history intact.
   Promote only the tested commit through the production approval process.
   The workflow rebuilds `structs-client` for production, so repeat the
   smoke tests on that image even when the source commit matches.
   Verify the new client and confirm retirement of the old GDB service
   and route with infrastructure.
