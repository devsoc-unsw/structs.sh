# Roadmap of roadmaps

Every piece of work going on in `structs.sh`, with its plan, where it stands,
what comes next, and what it waits on. [`roadmap.md`](roadmap.md) is the
product plan: the stages from the debugger rewrite to accounts and
leaderboards. This page is the work list underneath it.

The compiler, graph and rewrite plans were reconciled in December 2026.
Update this page when work starts, finishes a checkpoint or changes order.

## At a glance

| Workstream | Plan | Status | Next |
|---|---|---|---|
| [Graphs](#graphs) | [`graphs.md`](graphs.md) | Editor on `dev` (#170) with step recordings | Verify on staging before adding weights and direction |
| [Adding algorithms and visualisers](#adding-algorithms-and-visualisers) | [`adding-algorithms.md`](adding-algorithms.md) | Compiled C works for BST on the compiler branch | Try the workflow on linked lists, then prototype BFS and DFS |
| [Visualiser rewrite](#visualiser-rewrite) | [`visualiser-rewrite.md`](visualiser-rewrite.md) | Spec 0a to 0g on `dev` (#177), BST and debugger trees on `structs-compiler` | Record debugger drawings before migrating lists |
| [Hash table v2](#hash-table-v2) | [`hash-table-v2.md`](hash-table-v2.md) | Strategy picker merged into `hash-table-v2` (#157) | 3c (re-insert keys on switch) |
| [Heap](#heap) | [`heap.md`](heap.md) | v1 merged (#163) | Its follow-ups |
| [Regression testing](#regression-testing) | This page and [`bombadil-roadmap.md`](bombadil-roadmap.md) | Step recordings for five visualiser topics and CRUMBS | Screenshot baselines |
| [Debugger tips](#debugger-tips) | To write: `debugger-tips.md` | Not started | Write the plan |
| [Call stack view](#call-stack-view) | To write: `call-stack.md` | Not started | Write the plan |
| [Share links](#share-links) | This page | Links open the finished structure, including graphs | Optional replay comes later |
| [Monitoring](#monitoring) | This page | Removed with the GDB debugger | Pyroscope in the game server, Faro in the client |
| [Dependencies and front-end fixes](#dependencies-and-front-end-fixes) | This page | Renovate config written, not running on the fork yet | Turn Renovate on |
| [Moving to the main repo](#moving-to-the-main-repo) | [`move-to-upstream.md`](move-to-upstream.md) | First staging manifest updated. Upstream merged #871 separately | Reconcile histories and verify the new candidate on upstream staging |

## Order

```
Now      Upstream preparation · Compiler branch (lists) · Bombadil · Renovate config
  │
Soon     The move to the main repo, through staging to production
  │
Next     Screenshot baselines · Dependency majors · Debugger tips · Monitoring
  │
Then     Call stack view · Graphs part 2 · Review remaining compiler ports
  │
Always   Front-end fixes, in small PRs
```

What decides the order:

- **Tests before upgrades.** The dependency majors (MUI, React Router,
  zustand) change code under every visualiser. The screenshot baselines go
  in first, after the rewrite's spec, so an upgrade that changes
  what a user sees fails CI.
- **Keep debugger checks current.** When the debugger changes its
  drawings or replaces the tour with tips, check the existing Bombadil
  scenarios against the new controls and rendered shapes.
- **Tips before the call stack view.** One of the tips points at the stack
  the first time a program calls a function, and the stack view gives it
  something worth pointing at. The two can be built in either order, but
  they ship better together.
- **Record before replacing.** Compiler work can proceed on its own
  branch during the upstream move. Use the existing page recordings and
  capture debugger drawings before changing how lists render. Capture
  graph editor steps before adding weights and direction.
- **Graphs part 2 waits for part 1.** Dijkstra needs a priority queue that
  keeps a vertex with each distance. The existing Rust heap stores integers.
- **The move waits for a production-ready fork.** Account for the remaining
  upstream work and test the release on staging. New work
  starts upstream after the move.

## Graphs

[PR #169](https://github.com/gyoumi/structs.sh/pull/169) integrated the
DevSoc team's graph editor with the new UI. The [staging walkthrough](graph-staging.md#ship-the-ui-graph-editor-and-browser-debugger-together)
checks graph editing and sharing alongside the browser debugger.
After the move, add weights and direction, ship BFS and DFS together,
then follow with Dijkstra and CRUMBS puzzles.

[`graphs.md`](graphs.md) has the plan.

## Adding algorithms and visualisers

The [contributor roadmap](adding-algorithms.md) explains how to run
the displayed C and turn the recording into animation steps. The
earlier Rust crate extraction is paused. The heap and hash table keep
their existing Rust implementations. CRUMBS scoring stays unchanged
until after the move upstream.

## Visualiser rewrite

The [behaviour spec](visualiser-rewrite.md) is on `dev` through 0g
([#177](https://github.com/gyoumi/structs.sh/pull/177)). Its recordings
cover sorting, lists, BSTs, AVL trees and CRUMBS. The same suite now
replays the [graph editor recordings](graphs.md#before-changing-the-editor).

On [`structs-compiler`](https://github.com/gyoumi/structs.sh/blob/structs-compiler/docs/structs-compiler.md)
the BST page runs compiled C and the debugger draws trees. The next
[checkpoint](visualiser-rewrite.md#checkpoints) covers both linked list
surfaces. The page keeps its existing behaviour while the debugger
adopts the shared drawing parts. Keep this branch separate from the
move upstream. [Fork staging](staging.md) serves `dev`.

## Hash table v2

Adds separate chaining, quadratic probing and double hashing to the hash
table, with a picker that re-inserts the keys under the chosen strategy.

[`hash-table-v2.md`](hash-table-v2.md) has the plan.

## Heap

Min-heap and max-heap, drawn as a tree and an array, merged with #163.
Build-heap, heapsort, changing a key's priority and CRUMBS templates are the
follow-ups in [`heap.md`](heap.md).

## Regression testing

Each layer catches a different kind of break:

| Layer | Catches | State |
|---|---|---|
| Vitest and `cargo test` | Logic: parsers, stores, state machines, Rust algorithms | In CI |
| Playwright e2e | A behaviour a user sees changing: each operation, playback, sharing, the debugger's every-step and GDB comparisons, CRUMBS | In CI, with the rewrite's spec (0a to 0g) and its recordings of every visualiser step |
| Screenshot baselines | A drawing or layout changing: a node in the wrong place, a colour that ignores the theme | Not started |
| Bombadil | Sequences nobody scripted, such as a second operation mid-run or a theme change during playback | Visualisers, debugger and CRUMBS covered. Runs nightly |
| Other browsers and staging | Browser differences and a broken deploy | [Firefox and WebKit](../e2e/README.md#firefox-and-webkit) run nightly. [Chromium checks](move-to-upstream.md#where-things-stand) run on staging |

Playwright stays the spec for exact behaviour. Bombadil doesn't replace it.
It explores the app at random and shrinks any failure to a short trace, so it
finds the interleavings a scripted test doesn't try.

Steps:

1. **The rewrite's spec steps** 0a to 0g are merged (#177) and protect
   `dev`.
2. **Graph recordings.** Bombadil has heap (#189) and graph (#190)
   properties. Use [Playwright recordings](graphs.md#before-changing-the-editor)
   for exact playback. Extend the properties when graph modes change.
3. **Screenshot baselines.** Playwright's `toHaveScreenshot` on settled
   states (never mid-animation) for each topic, in both themes, on desktop
   and phone. Run them in Docker so fonts render the same everywhere, with
   one command to update the baselines when a change is meant.
4. **Firefox and WebKit** run a [nightly subset](../e2e/README.md#firefox-and-webkit)
   of the Chromium suite. The graph test edits edges at the vertex limit.
   Before extending coverage, investigate the Firefox tab crash on Windows
   in the [step-by-step edge test](../e2e/tests/graphs.spec.ts) and find a
   portable way to test pasting in the phone keypad test. Playwright's
   Firefox rejects the `clipboard-read` permission.
5. **Automate staging checks** after each deploy. Load the landing page, run an
   operation on each visualiser and step through hello world. Check CRUMBS
   stays hidden until launch, then check that today's puzzle loads.
6. **A bundle size limit** in CI. A first visit to the debugger downloads
   about 27 MB of compiler.
7. **Bombadil.** The planned coverage is done. Next, fix the
   [bugs it found](bombadil-findings.md) and remove each one's temporary gate.

See the [Bombadil roadmap](bombadil-roadmap.md)
for the detailed plan.

## Debugger tips

The debugger opens with a long react-joyride tour (`onboardingStore.ts`), and
several of its steps wait for the user to do something before moving on.
Tips that appear at the moment they're needed replace it, one at a time.

1. **List the moments.** For each: the event that triggers it, one line of
   text, and what it points at. For example, an empty editor ("Pick an
   example or write C, then Compile"), the first successful compile (the step
   controls), the first step into a function (the stack), the first struct
   drawn on the heap, the first time `scanf` waits for input, and a compile
   error (its line).
2. **A tip engine.** A pure reducer: one tip at a time, each shown once,
   none while a program is playing or the user is typing. Seen tips are kept
   in localStorage. Vitest first.
3. **Wire the triggers** to the debugger store's events, with e2e tests
   that a tip shows once, stays dismissed after a reload, and can be
   dismissed.
4. **Delete the tour and react-joyride.** The onboarding button becomes a
   short help sheet listing the controls, with "Show tips again".
5. **Ease-of-use fixes** from the follow-ups in the debugger rewrite's plan:
   crash messages that read "unreachable", the console's made-up `gcc` line
   for a program clang compiled, and exit codes not masked to 0 to 255.
6. **Watch 3 to 5 students** who haven't used the debugger try it, before and
   after.

## Call stack view

Students asked for a way to watch recursion. The recorder tracks live calls
and uses pointers from across the stack to find heap objects (`heap.ts`).
Each saved step has the active function, line, depth and local variables
(`recording.ts`). Showing callers' locals requires recording them too.
`StackInspector.tsx` is a placeholder.

1. **Spec.** Frames stacked with the innermost on top, each with its
   function, arguments, locals and the line it was called from. A call
   pushes a frame, and a return pops it and shows the return value. Pointers
   in a frame draw arrows into the heap drawing. Deep recursion shows the top
   and bottom frames with a count of those in between. Example programs:
   factorial, Fibonacci, recursive BST insert, recursive list functions,
   merge sort.
2. **Recorder.** Each step exposes its frames with function names, call lines
   and return values, tested with Vitest on programs compiled by clang. Any
   claim that it matches GDB cites a recording in `e2e/fixtures/gdb-steps/`.
3. **The panel.** Replaces `StackInspector`. Its plan lists the existing part
   each element is drawn with and gets new ones agreed, as the visualiser rule
   asks. The every-step e2e checks still pass: nothing disappears and comes
   back, and nothing is logged as a console error.
4. **A call tree.** Fibonacci or permutations drawn as a tree from BST's
   nodes, with repeated calls highlighted. This could become a "Recursion and
   backtracking" topic of its own for interview revision.

## Share links

Open the finished structure immediately. For now, share only the snapshot.
Graph v1 saves edges and all vertices, even those with no edges.

In `client/src/visualiser/topics.ts`,
`shareLink` and `parseSharedInitial` use the topic's encoder and decoder
when available. Heap links preserve min or max order. Hash table links
preserve slot positions and tombstones. Other topics currently use two
digits per value or `empty`.

### Future option to replay operations

Keep the finished structure as the opening view. If a link includes a
history, offer a Replay button. Store the history in the URL so the
feature needs no snapshot server (upstream #857 and #860).

1. **Format.** Give replay links a distinct version prefix. Keep the finished
   snapshot for opening the link. Add the starting snapshot in the topic's
   own format, followed by the ordered commands and arguments. For a
   random start, capture the generated structure. Keep
   existing links on their current decoders. Bound the decoded size and
   operation count and validate the whole history before applying it.
2. **Shorter links.** Compress the segment (for example deflate, then
   base64url). A hash would be shorter still but can't be read back without
   a server storing what it points to, so it's ruled out while there's no
   backend.
3. **Replay.** When the user selects Replay, restore the starting snapshot
   and run the operations through the usual controller and playback controls.
4. **Tests.** Open existing links and round-trip replay links for every
   topic. Cover both heap orders, hash tables with tombstones, graphs with
   isolated vertices and edges, empty structures and over-limit histories.
   Open a link in a fresh page and check the finished structure appears
   without autoplay. Select Replay and check the starting state, an
   intermediate step and the final result.

## Monitoring

Upstream ran Grafana and Pyroscope in `docker-compose.yml` to profile the
GDB debugger, the only server it had. The fork deleted both with the
debugger. Now the debugger runs in the browser, and the game server is the
only backend, so monitoring covers both.

### The game server

1. **Profiling.** Pyroscope's Rust agent in `crumbs-server`, sending
   profiles when an address is set and doing nothing otherwise.
2. **Local stack.** Grafana and Pyroscope back in a compose file next to
   `docker-compose.crumbs.yml`, with Grafana's Pyroscope data source.
3. **Production.** Ask DevSoc's infrastructure team what the cluster offers
   for logs, metrics and profiles, and use that rather than running our own.

### The browser

Pyroscope has no browser SDK that we found. Grafana's
[Faro](https://grafana.com/docs/alloy/latest/reference/components/faro/faro.receiver/)
is its browser counterpart, and its data lands in the same Grafana as the
game server's.

4. **Errors and timings.** The Faro Web SDK in the client, sending errors,
   page-load timings, and timings of the debugger's slow parts: the 27 MB
   compiler download, compiling, the run, and each step. The compiler and
   the runner run in web workers (`compiler.worker.ts`, `runner.worker.ts`),
   so the timings are taken there and posted back to the page.
5. **Receiver.** Grafana Alloy's `faro.receiver`, passing logs to Loki and
   traces on to a trace store. Browsers send to it directly, so it needs a
   public route such as `structs.sh/collect`, which is a request for the
   infrastructure team. Its source map downloads are turned off or limited
   to `structs.sh`, since by default it fetches any URL a browser sends.
6. **Privacy.** Send only approved timing fields and error codes. Exclude
   raw diagnostics, URLs, C code, input and program output. Check the
   outgoing payload in an e2e test and explain collection on the site.
7. **Profiling, only if the timings can't explain something.** The browser's
   [JS Self-Profiling API](https://developer.mozilla.org/en-US/docs/Web/API/JS_Self-Profiling_API)
   works in Chromium only, needs nginx to send
   `Document-Policy: js-profiling`, and has only recently reached dedicated
   workers, where our compiler runs.

## Dependencies and front-end fixes

1. **Renovate.** [`renovate.json`](../renovate.json) says what comes when.
   npm and Cargo minor and patch updates each come as one weekly PR. A minor
   update before 1.0, and a package that needs checks of its own, gets its own
   PR. Majors wait for a tick on the dependency dashboard, an issue Renovate
   keeps. GitHub Actions stay pinned to a commit SHA with a version comment,
   which `check:workflows` enforces in CI, so a bump changes the SHA and the
   comment together. No update merges itself. Work each PR with the `bot-pr`
   skill.

   Renovate runs on the main repo, so these rules start there with the move.
   To start sooner, install its GitHub app on the fork and turn on the fork's
   issues, which the dashboard needs. To see what it would open, run
   `LOG_LEVEL=debug npx renovate --platform=local` in a checkout and look for
   "packageFiles with updates". Without a GitHub token it leaves out the
   Actions.

   Track upstream [#826](https://github.com/devsoc-unsw/structs.sh/pull/826)
   and [#827](https://github.com/devsoc-unsw/structs.sh/pull/827) here.
   The fork requests `@pigment-css/react` at `^0.0.29` and
   `@pigment-css/vite-plugin` at `^0.0.30`. Both updates target
   `^0.0.31`. Check the debugger in a Windows production build when
   testing them, including the theme imports in [Vite](../client/vite.config.ts).
2. **Major upgrades**, one PR each, after the screenshot baselines:
   - zustand 4 to 5. Version 5 drops the default export that
     `onboardingStore.ts` and `toastStateStore.ts` import as `create`.
   - React Router 6 to 7.
   - MUI 6 to 7, checking Pigment CSS still builds.
   - framer-motion 11 to `motion`.
   - `@types/node` aligned between the client (22) and the root (26).
   - react-joyride goes with the debugger tips.
3. **Front-end fixes**, in small PRs:
   - Names left from the GDB debugger: the misspelled `Visulizer/` folder,
     `VisualizerState`, `frontendStateStore` and `useCursor`.
   - The console caret's blink timer in `useCursor.ts` is recreated on every
     render, so it's never cancelled.
   - The console draws each character as its own element, which stalls very
     long output for about 0.3 s.
   - `console.log` calls left in `onboardingStore.ts`.
   - Offline, a run cut short breaks the next one until the network is back.
     A service worker would fix it, along with opening the debugger offline.

Dependency PRs go into `dev`. Merge `dev` into active parent branches,
including `structs-compiler`, to test the upgrade there too.

## Moving to the main repo

The move pushes the fork's `dev` to upstream as a fast-forward, staging
first and then production. [PR #171](https://github.com/gyoumi/structs.sh/pull/171)
integrated the security updates and [PR #172](https://github.com/gyoumi/structs.sh/pull/172)
hid CRUMBS in the release build. The [branch inventory](move-to-upstream.md#1e-review-the-remaining-work)
records which PRs the fork supersedes and which work stays on separate
branches. The linked list snapshot PRs (upstream #857 and #860)
were closed in favour of client-side sharing. Serving the wasm debugger
in production and removing the GDB server finishes stage 0 of
[`roadmap.md`](roadmap.md).

The [integration merge](move-to-upstream.md#1a-graphs) preserves the
final #871 changes and the fork's graph editor. Verify ancestry and
repeat staging. The [readiness checklist](move-to-upstream.md#2-upstream-is-ready)
records the settings to copy and the remaining coordination.
