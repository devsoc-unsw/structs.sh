# Bombadil coverage roadmap

[Bombadil](https://github.com/antithesishq/bombadil) is a property-based
testing tool for browser UIs. Instead of scripted journeys like Playwright, it
explores the running app autonomously and checks temporal properties (`always`,
`eventually`) on every observed state, shrinking violations to a smaller trace.

This roadmap covers bringing Bombadil across everything currently in `dev`:
the visualiser (all seven topics), the browser WASM debugger, and Structs CRUMBS
(seven templates).

None of the decisions below are final. Change this document when they change.

## Scope and boundaries

Bombadil complements the existing test suites rather than replacing them:

- **Playwright (`e2e/`)** remains the spec for exact behaviour: GDB step parity
  (`e2e/tests/gdb-parity.spec.ts`), visualiser step recordings
  (`docs/visualiser-rewrite.md`), multi-tab sync (`crumbs-two-tabs.spec.ts`),
  and full-stack clock rollover (`crumbs-stack.spec.ts`).
- **Vitest and `cargo test`** remain the place for fast pure-algorithm and
  state-machine unit tests.
- **Bombadil (`bombadil/`)** owns stateful UI fuzzing and universal invariants:
  unexpected operation/playback interleavings, SVG geometry sanity, deadlocked
  UI controls, input edge cases, and shrinking counterexamples.

Because the visualiser Bombadil specs inspect the rendered DOM, they will also
cover `?engine=wasm` once the visualiser rewrite (`docs/visualiser-rewrite.md`)
adds the engine switch.

## Branches

- `bombadil` was the parent branch while coverage was built. Every coverage PR
  targeted it, and `dev` was merged into it regularly.
- All checkpoints below are done, so `bombadil` merged into `dev`.
- Starting from checkpoint `1a`, each sub-checkpoint splits into smaller
  sub-sub-checkpoints (e.g. `1a.1`, `1a.2`) before implementation begins.

## Checkpoints

```
0. Harness & CI ──► 1. Visualiser ──► 2. Debugger ──► 3. Crumbs ──► Goal: full coverage
```

---

### 0. Harness, shared primitives and CI

```
0a. Workspace & local runner ──► 0b. CI workflow & trace artifacts
```

- **0a. Workspace and local runner.**
  - Add `@antithesishq/bombadil` as a root dev dependency (it ships the
    TypeScript types and the macOS/Linux CLI binaries).
  - Add `bombadil/` with `tsconfig.json`, ESLint and `knip` coverage, shared
    SVG/viewport geometry helpers (`bombadil/shared/geometry.ts`), base browser
    properties (`bombadil/shared/defaults.ts`), a smoke spec
    (`bombadil/specs/smoke.ts`), and a local runner (`bombadil/run.mjs`) that
    builds and serves the production client via `vite preview` (matching
    `e2e/playwright.config.ts`).
  - Document reproducing and shrinking traces with
    `pnpm exec bombadil browser shrink --headless --trace <file> <url> <spec>`.
- **0b. CI workflow and trace artifacts.**
  - Add `.github/workflows/bombadil.yml` reusing the existing `wasm-cache` key
    (`instrumenter.wasm` and `crumbs.wasm`).
  - Run a short smoke check on PRs against `bombadil` immediately; the nightly
    `schedule` and manual `workflow_dispatch` triggers in the same workflow
    activate once `bombadil` merges into the default branch (`dev`). Fail on
    exit code `2` (property violation) or `1` (harness error) and upload traces
    on failure.

**Done in #160.** Harness, shared defaults, production runner (`bombadil/run.mjs`),
smoke specs, 73 unit tests, and `.github/workflows/bombadil.yml` landed on
`bombadil`.

---

### 1. Visualiser (all seven topics and shared shell)

```
1a. Shared shell ──► 1b. Linked list & sorting ──► 1c. BST & AVL ──► 1d. Hash tables, phone & engine flag ──► 1e. Heaps & graphs
```

Each sub-checkpoint below splits into sub-sub-checkpoints before work starts.

- **1a. Shared shell invariants and guided actions.**
  ```
  1a.1 Extractors & actions ──► 1a.2 Playback & code panel ──► 1a.3 Input validation, DataActions & share links ──► 1a.4 Theme, zoom, shortcuts & 5-topic CI
  ```
  - **1a.1. Shared visualiser extractors and guided action generators. (Done in #176.)**
    - Pure DOM parsers (`bombadil/visualiser/parsers.ts`), Bombadil extractors
      (`bombadil/visualiser/extractors.ts`), weighted action generators
      (`bombadil/visualiser/actions.ts`), runnable `visualiser-shell.ts` spec,
      and unit-suffixed SVG geometry detection in `bombadil/shared/geometry.ts`.
  - **1a.2. Playback, stepping and code-panel temporal properties. (Done in #179.)**
    - `always`: idle (`"No steps yet"`) disables transport buttons and the
      `Animation progress` slider; active (`Step N of M`) satisfies `0 <= N <= M`,
      `M >= 1`, finite slider progress in `[0, 100]`, and enabled transport
      buttons; at most one code line is `[data-current]` in `[1, lineCount]`
      with narration matching completion state.
    - `eventually`: while playing, the slider moves or playback stops within 8s,
      so interrupting mid-run (second operation, Rewind, Clear, Step, slider
      scrub) never wedges playback controls.
  - **1a.3. Input validation, `DataActions` and share-link resilience. (Done in #180.)**
    - Fuzz invalid operation inputs (empty, negative, decimals, `> 99`,
      letters, out-of-range index), `Clear`/`New`/`Copy link`, and malformed
      `/visualiser/:topic/:data` share URLs.
    - `always`: operations panel error text agrees with invalid field markers
      and never leaks raw engine validation text; `DataActions` renders all
      three enabled buttons with valid `Copy link` states.
    - `eventually`: `Copy link` feedback resets back to `"Copy link"` within 5s;
      every `/visualiser/:topic/:data` share route (including malformed
      segments) loads a ready workspace with finite stage geometry within 8s.
  - **1a.4. Theme, zoom/pan, shortcuts dialog and 5-topic CI. (Done in #181.)**
    - Verify theme switches (idle, playing, paused, stepping — page theme,
      root `data-structs-theme`, `ThemeToggle` `aria-pressed`, and transient
      `data-theme-switching` cleanup), `ZoomControls` and stage drag-pan
      camera transforms (finite coordinates and scale in `[0.05, 3]`),
      `ShortcutsDialog` open/close structure, and `StructureNav` topic
      switching (`bombadil/specs/visualiser-nav.ts`).
    - Wire all five topics into `.github/workflows/bombadil.yml` using a single
      build job (building wasm + production client once and sharing
      `client/build`) feeding a parallel 5-topic matrix job plus landing and
      cross-topic nav checks.
- **1b. Linked list and sorting domain properties.**
  ```
  1b.1 Linked list ──► 1b.2 Sorting
  ```
  - **1b.1. Linked list (`append`, `prepend`, `insert`, `search`, `delete`). (Done in #182.)**
    - Dedicated spec (`bombadil/specs/visualiser-linked-lists.ts`), pure SVG
      predicates (`bombadil/visualiser/linkedListChecks.ts`), and extractor:
      settled node count matches rendered chain and `Index` range hint;
      `head`/`curr`/`prev` markers never duplicate or float detached and hide
      once settled; out-of-range index marks only the index input invalid and
      leaves the rendered list unchanged; empty-list operations never throw.
    - Wire `linked-lists` in `.github/workflows/bombadil.yml` to run
      `bombadil/specs/visualiser-linked-lists.ts`.
  - **1b.2. Sorting (`append`, `delete`, `bubble`, `insertion`, `selection`, `merge`, `quick`). (Done in #183.)**
    - Dedicated spec (`bombadil/specs/visualiser-sorting.ts`): every sort
      preserves the multiset of bar values and ends sorted; completed sorts
      clear `i`/`j` pointers and merge's second row; adding/removing values
      takes zero steps.
    - Wire `sorting-algorithms` in `.github/workflows/bombadil.yml` to run
      `bombadil/specs/visualiser-sorting.ts`.
- **1c. BST and AVL domain properties.**
  ```
  1c.1 BST ──► 1c.2 AVL
  ```
  - **1c.1. BST (`insert`, `delete`, `rotateLeft`, `rotateRight`, traversals). (Done in #185.)**
    - Shared tree checks/extractor/actions (`bombadil/visualiser/treeChecks.ts`,
      `treeExtractor.ts`, `treeActions.ts`, `treeProperties.ts`) and dedicated
      spec (`bombadil/specs/visualiser-bst.ts`): when settled, every edge
      connects two existing nodes, node bounding boxes do not overlap, the
      rendered graph forms a single valid binary tree satisfying strict BST
      ordering, and traversals/rotations preserve the set of node values.
    - Wire `binary-search-trees` in `.github/workflows/bombadil.yml` to run
      `bombadil/specs/visualiser-bst.ts`.
  - **1c.2. AVL (`insert`, `delete`, traversals). (Done in #186.)**
    - Dedicated spec (`bombadil/specs/visualiser-avl.ts`) reusing the shared
      tree layer: all BST properties plus every node's balance factor stays in
      `[-1, 0, 1]` after every settled insert or delete sequence.
    - Wire `avl-trees` in `.github/workflows/bombadil.yml` to run
      `bombadil/specs/visualiser-avl.ts`.
- **1d. Hash tables (`crumbs.wasm`), phone viewport and `?engine=wasm`.**
  ```
  1d.1 Hash tables ──► 1d.2 Phone viewport & ?engine=wasm
  ```
  - **1d.1. Hash tables (`insert`, `search`, `delete`). (Done in #187.)**
    - Dedicated spec (`bombadil/specs/visualiser-hash-tables.ts`), pure checks
      (`bombadil/visualiser/hashTableChecks.ts`), extractor and guided actions:
      always 11 rendered buckets; every occupied key is reachable by linear
      probing from `key % 11` with no empty bucket in between; tombstones
      (`DEL`) behave properly on search, delete and re-insert; share links
      round-trip cleanly.
    - Wire `hash-tables` in `.github/workflows/bombadil.yml` to run
      `bombadil/specs/visualiser-hash-tables.ts`.
  - **1d.2. Phone viewport (`390x844`) and `?engine=wasm`. (Done in #188.)**
    - Support `--viewport phone` across visualiser specs and wire cross-topic
      nav and sorting at phone width into CI (`bombadil-phone`), checking no
      horizontal page overflow and active sorting bars staying in view. Extend
      `bombadil/visualiser/actions.ts` for phone layouts: open the collapsed
      header's "More" menu to toggle Dark mode (`role="menuitemcheckbox"` inside
      `[role="menu"]`), and add scrolling so controls below the fold (Run button
      and lower keypad rows) are exercised.
    - Allow `?engine=wasm` in the runner/specs so the visualiser rewrite can
      fuzz the Rust engine with the same specs.
- **1e. Heaps (`crumbs.wasm`) and graphs.**
  ```
  1e.1 Heaps ──► 1e.2 Graphs
  ```
  - **1e.1. Heaps (`insert`, `pop`, min/max variant picker & rebuild). (Done in #189.)**
    - Dedicated spec (`bombadil/specs/visualiser-heaps.ts`), pure checks
      (`bombadil/visualiser/heapChecks.ts`), extractor and guided actions:
      settled tree and array views stay synchronized with `[0..n-1]` index
      labels and satisfy the active min-heap or max-heap invariant; switching
      min/max variant rebuilds cleanly; share links round-trip cleanly.
    - Wire `heaps` into `.github/workflows/bombadil.yml` matrix.
  - **1e.2. Graphs (vertex/edge creation, deletion, save/load, share links). (Done in #190.)**
    - Every rendered edge connects two existing vertices, node boxes do not
      collapse onto `NaN`, and share links round-trip cleanly.
    - Wire `graphs` into `.github/workflows/bombadil.yml` matrix.

**Done when** all seven visualiser topics pass sustained desktop and phone fuzz
runs with zero violations, and each domain property catches a seeded mutation.

---

### 2. Debugger (`/debugger`)

```
2a. Compile/worker harness ──► 2b. Stepping, timeline & console ──► 2c. Files, annotations & SVG visualiser
```

The first compile downloads `@yowasp/clang` in a worker, and the Joyride
onboarding tour can intercept clicks if triggered randomly, so `2a` addresses
both before fuzzing deeper debugger workflows.

- **2a. Compile lifecycle and editor resilience.**
  ```
  2a.1 Compile lifecycle ──► 2a.2 Editor edits, onboarding tour & broken code
  ```
  - **2a.1. Extractors, guided actions and the compile lifecycle. (Done in #191.)**
    - Dedicated spec (`bombadil/specs/debugger.ts`). Actions skip the Joyride
      tour, open the bundled examples and every program in `e2e/programs/`
      (including `compile_error.c`), and click Compile, both waiting for the
      result and interrupting it with another Compile, a file switch or a
      reload.
    - A pure `transition(state, event)` reducer
      (`bombadil/debugger/compileWatch.ts`) follows each compile as `idle`,
      `compiling`, `started` or `rejected`.
    - Properties: the compiler download finishes; every compile settles; valid
      programs start a session and `compile_error.c` reports its error in
      `Console` with the step controls idle; a superseded compile never shows
      its result; the console never reports a crashed compiler or runner.
    - Wire a `bombadil-debugger` job into `.github/workflows/bombadil.yml`.
  - **2a.2. Editor edits, the onboarding tour and broken code. (Done in #192.)**
    - `bombadil/specs/debugger.ts` also edits the open file: it appends
      snippets that keep or break compilation (`programEdits.ts`), types short
      C fragments into Ace, tries Undo even just after a file switch, restores a
      program's source, and clicks the theme and the inspector tabs, also
      during a compile. Each compile's expected outcome comes from the text
      compiled (`starts`, `compileError`, or `either` for hand-typed code).
    - A second pure reducer (`bombadil/debugger/editorWatch.ts`) follows the
      open file and whether it has received an edit since opening. After
      #257, Undo before the first edit must leave every stored file unchanged.
    - Properties: edited code starts a session or reports its own error, and
      an edit during a compile never changes its outcome; Ace's text is the
      stored file; stored files change only by the open file's edits and
      survive reloads and file switches; a file never shows another file's
      code (B4); some inspector tab stays selected (B5) and theme and tab
      change only when clicked, surviving reloads.
    - A new spec (`bombadil/specs/debugger-tour.ts`) walks the Joyride tour
      instead of skipping it (Next, Back, X, Skip, the beacon and the three
      task steps) and restarts it. Properties: the tour never dead-ends,
      settles on another step within 6s of a click and ends within 30s. Skip,
      the last step or a new compile failure showing diagnostics can end it.
      Compile must be clickable within 2s of closing.
    - After #248 restarting the tour preserves the open file and compilation.
      Clicking the same file must also advance the tour. File buttons and folder
      labels are read separately. At 390x844 the debugger specs can switch back
      to Files, open Variables for Configure and open Diagram for drawing and
      view checks. The debugger job runs all ten specs on desktop and phone.
      Use `--viewport phone` for the phone run locally. While Files is visible
      on a phone, the editor spec waits for a potentially failing compile
      before tapping a file. Diagnostics can switch the panel under the tap.
    - Run both specs as a matrix in the `bombadil-debugger` job.
- **2b. Stepping, buffering, timeline scrubbing and console I/O.**
  ```
  2b.1 Stepping forward and back ──► 2b.2 Play/pause, buffer & slider ──► 2b.3 Console input & recompiling while waiting
  ```
  GDB-exact line parity remains owned by Playwright (`e2e/known-failures/wasm.json`).
  - **2b.1. Stepping forward and back. (Done in #193.)**
    - A new spec (`bombadil/specs/debugger-stepping.ts`) skips the tour,
      seeds the file system and compiles programs, then mostly clicks
      `Step forward` until each program ends (short programs several times a
      minute, a long one at least once), steps back and forward again, also
      after the end, and now and then opens another file, edits, toggles theme
      and tabs, recompiles, or clicks `Step forward` and `Compile` in one go
      (`stepThenCompile`). While a step is fetched or the step buttons recover
      it only waits (`bombadil/debugger/stepActions.ts`).
    - A pure model of the timeline (`bombadil/debugger/stepWatch.ts`, states
      `noSession`, `ready`, `fetching`, `finished`, `broken`) remembers each
      step's line and variables as first seen and checks every state against
      them; `stepExtractor.ts` feeds it the compile watch and the step clicks.
    - Properties (`bombadil/debugger/stepProperties.ts`): stepping never
      contradicts the timeline (`steppingConsistent`: index and last step,
      lines, the session ending only after `Step forward`, the step buttons,
      and each step's variables); a fetched step arrives
      within 15s (`stepSettles`); the step buttons recover within 5s
      (`stepControlsRecover`); a finished session's console reports its end
      exactly once (`endReported`); the same source steps through the same
      lines and ends at the same step (`sameProgramSameSteps`). The compile and editor properties still
      apply; a started compile may now show Play disabled once the program has
      been stepped to an end the console reports.
    - Run it as a third entry in the `bombadil-debugger` matrix.
  - **2b.2. Play, the 30-step buffer and the timeline slider. (Done in #194.)**
    - `Play` does not animate: it loads up to 30 more steps (a buffer) without
      moving the index, or nothing with 30 or more steps ahead.
    - A new spec (`bombadil/specs/debugger-timeline.ts`) skips the tour,
      seeds the file system and opens every folder, then compiles short and
      long programs and mostly clicks `Play` (also on a fresh session and with
      30 or more steps ahead), `Step forward` and `Play` in one go
      (`stepThenPlay`), the slider (clicks, drags released inside, past either
      end or above it, and the arrow, Page and Home/End keys while its input
      has focus) and the step buttons, also after the end, and now and then
      `Play` and `Compile` in one go (`playThenCompile`)
      (`bombadil/debugger/timelineActions.ts`, `sliderActions.ts`). `Step
      forward` and a slider move in one go (`stepThenSlide`) check that the page
      stays on the step chosen (B10); otherwise it only waits while a single
      step is fetched.
    - A buffer keeps the page busy for its 60-110ms: Bombadil captures a state
      only once the page stops repainting, and timers and real input wait
      until the buffer is over. So `playThenMove` (`bufferMoves.ts`) clicks
      `Play`, waits inside the page until the buffer has loaded some steps,
      records what the page shows then, and at once clicks a step button,
      `Play` or `Compile`, or moves the slider with the mouse and key events
      MUI listens for; `stepExtractor.ts` observes the recorded page as a
      state of its own.
    - The pure timeline model gains `fetchingThenPlay` and `buffering` (with
      `from`, the number of steps when it started; `bufferWatch.ts`), slider
      jumps (`{ jumpTo }`, the steps the pointer or key may land on, from
      `sliderJumps.ts`), and steps a buffer loaded but nothing has shown yet
      (`line: null`), which are filled in when first shown.
    - Properties: every stepping property, now checking that a buffer loads
      exactly 30 steps unless the program ends or waits for input, never moves
      the index or shrinks the timeline, keeps `Play` and the step buttons
      right while the spinner shows, and that jumps land where the pointer or
      key says (`steppingConsistent`); a buffer is over within 15s
      (`bufferSettles`); a step fetched before a buffer arrives within 15s
      (`stepSettles`); the end is reported once a buffer reaches it
      (`endReported`); steps loaded by a buffer show the same lines in every
      session of the same source (`sameProgramSameSteps`).
    - Run it as a fourth entry in the `bombadil-debugger` matrix.
  - **2b.3. Console input and recompiling while a program waits. (Done in #195.)**
    - A new spec (`bombadil/specs/debugger-console.ts`) skips the tour, seeds
      the file system and opens every folder, then mostly compiles the two
      programs that read stdin (`sum_input.c`, `list_length_recursive.c`),
      sometimes one that reads nothing. It focuses `Console`, types a line
      (small numbers, a list size from 0 to 3 then values, negatives and
      rarely junk or a blank line), presses Enter and follows the program
      with `Step forward`, `Play` and a click at the slider's end until it
      waits again or ends; now and then it ends the input (Ctrl+D), rarely
      stops the program (Ctrl+C), recompiles or opens another file while a
      program waits (also with a half-typed line), and types digits at the
      prompt after the end (words are shell commands, 2c). Bombadil's
      `PressKey` has no modifiers, so Ctrl+D and Ctrl+C are keydowns
      dispatched on the console's input, and custom actions press Enter on
      the draft together with `Step forward` (`enterAndStep`, either order, or
      with Ctrl+D while that step is still being fetched),
      `Play` (`playThenEnter`, only while the program must stop for more
      input, and waiting inside the page until the buffer is over) or `Compile` (`enterThenCompile`), and Ctrl+C after
      `Step forward` (`stepThenInterrupt`) or `Compile`
      (`compileThenInterrupt`) (`bombadil/debugger/consoleActions.ts`,
      `consoleKeys.ts`). A half-typed line is now and then edited with
      ArrowLeft, ArrowRight, Delete, Backspace or a digit at the caret, and
      entered from there (B12). It never presses Home, End, ArrowUp or
      ArrowDown, which move the caret differently on macOS and Linux
      (`e2e/tests/input.spec.ts` compares those with the real caret), never
      moves the caret into the prompt, and never clicks Compile with a line
      half-typed at the prompt after the end: Compile resets the input only
      when it ends a running session.
    - Pure models: `stdinRun.ts` (how `sum_input.c` and
      `list_length_recursive.c` run on the input so far: they wait for more,
      or end with an exit code, with the output up to there in the pieces it
      arrives in, prompts included), `draftLine.ts` (the half-typed line and
      its caret, shared with 2c.2), `consoleWatch.ts` (the draft, the input
      that reached the program, the echoed lines, and the session closed by
      its end or Ctrl+C) and `consoleChecks.ts` (the console lines
      must be what the echoed lines and the program's own output, each in
      order, show: a typed line goes on after a prompt, a waiting program has
      shown its prompt, and text already shown stays first). The
      timeline model gains `waiting` (Step forward or a buffer found the
      program waiting for input; `mayWait` comes from the console), `stopped`
      (Ctrl+C) and the actions `input`, `interrupt`, `inputAndForward` and
      `playThenInput` (`inputWatch.ts`); the compile watch gains `cancelled`
      (Ctrl+C during a compile drops it and the page stays cleared).
      `consoleExtractor.ts` turns the last action into console events, and
      `stepExtractor.ts` runs, per state, the session change, the typing,
      the step model with `mayWait`, then the program's own end.
    - Properties: the console shows the typed lines and the program's output
      for that input, in order, with its end line exactly when it ended
      (`consoleShowsRun`); the console's input holds the prompt, the draft or
      both, and its mirror shows exactly that (`consoleInputKept`, B12); the
      cursor is drawn at the input's caret, which is where the keys typed put
      it, at most one state late (`consoleCaretDrawn`, B12);
      the input may lag one state, as the page resets it just after a session
      starts or ends.
      Every stepping, timeline, compile and editor property still applies:
      a step that finds the program waiting must show nothing new until
      input comes, Ctrl+C must end the session with the same steps,
      `sameProgramSameSteps` is keyed by source and the path the input so far
      leads to (how many numbers were read and the list's size, not the other
      numbers), and compares the step where it waits, and `endReported`
      covers waiting and stopped sessions.
    - `StackInspector` (the Inspect tab) is a placeholder with fixed text
      and reads no stack data, so only `noUncaughtExceptions` with the
      Inspect tab open applies to it until it does.
    - Run it as a fifth entry in the `bombadil-debugger` matrix.
- **2c. Files, console shell, `Configuration` annotations and `VisualizerMain` SVG.**
  ```
  2c.1 File manager & full storage ──► 2c.2 Console shell commands ──► 2c.3 Configure annotations ──► 2c.4 The drawing at every step ──► 2c.5 The drawing's view
  ```
  There is no rename in the client, so none is tested.
  - **2c.1. The file manager and full storage. (Done in #198.)**
    - A new spec (`bombadil/specs/debugger-files.ts`) skips the tour, writes
      its own small tree once (`root` > `work` with `hello.c` and
      `counter.c`, `lists` with `linked_list.c`, `empty`, and a second
      `hello.c` holding another program) and opens the root folder. Files
      sharing a name are opened one after the other often, as each must show
      its own text. Clicking a folder to expand or collapse it selects that
      folder for Create and Delete without closing the editor. Clicking a file
      selects it for Delete and its parent for Create (`bombadil/debugger/filesActions.ts`).
      Names are typed one or two pieces at a time: plain names, names used in
      other folders, duplicates (refused with an alert, which Bombadil
      closes), spaces inside and around, unicode, dots, upper case, `<b>x`,
      blanks (Create stays disabled) and Backspace (`filesNames.ts`). It tries
      `root` and object property names, including `constructor`. Names containing
      a slash and the exact name `__proto__` must leave Create open. Dialogs
      are closed by Cancel, Escape or a click outside, and Create is also
      double-clicked. It writes known programs into the open file and
      compiles them, reloads, toggles the theme, and fills `localStorage` to
      the last character and frees it with work in between, also reloading
      while full (`filesCustom.ts`). At most about 9 rows stay visible, so
      every row can be clicked.
    - A pure model (`bombadil/debugger/filesWatch.ts`) holds the tree, the
      expanded folders, the open file, the selected item and the dialog.
      Delete captures the selected item when the dialog opens. Checks
      (`filesChecks.ts`) read the stored `fileSystem` into a tree (every
      `name`, `path`, `parentPath`, `data` and `children` must agree) and
      name the first difference between the model and the stored tree, the
      rows shown or the dialog shown. `filesExtractor.ts` turns each action
      into events by where it clicked in the state before (two folders can
      hold the same name). Two more reducers follow what storage holds while
      full (`filesStorage.ts`) and the last Compile (`filesCompile.ts`): a save
      fits only when it is no longer than what is stored. Replacing a
      program saves once after both removal and insertion.
    - Properties (`bombadil/debugger/filesProperties.ts`): the rows shown are
      the model's, in order, with their depth, kind and highlighted open file
      (`treeShown`; the row under Bombadil's mouse is judged by its class's own
      background, as hovering colours rows the same way); the stored tree
      reads cleanly and is the model's, or while full exactly the last one
      stored (`treeStored`); Ace shows the open file's editable text or stays
      empty and read-only when typing with no file open (`openFileShown`).
      Delete names the target or reports nothing selected at root. Deleting
      an unrelated folder keeps the file open. Create shows the name
      typed and Create disabled exactly while it is blank, and a closed one
      is gone within 2s (`dialogShown`); a reload brings back the tree stored
      before it (`filesSurviveReload`); Compile on a file holding a valid
      program prints its `gcc` line, naming that file, within 30s unless another Compile, file
      click, deletion of that file or reload came first (`fileCompiles`).
      Deleting an unrelated folder keeps the compile check active. The compile and
      engine defaults still apply.
    - Phone checks tap the Files toolbar during startup and target timeline button centres after the B64 and B65 fixes.
      It skips digits-only names because of key ordering. `fileCompiles` expects
      nothing of a file named `.` or `..` (B21).
    - Run it as a sixth entry in the `bombadil-debugger` matrix.
  - **2c.2. Console shell commands. (Done in #200.)**
    - A new spec (`bombadil/specs/debugger-shell.ts`) skips the tour, writes
      the file manager spec's small tree once and opens the root folder, then
      mostly clicks the console, types a command and presses Enter
      (`bombadil/debugger/shellActions.ts`). Commands come from the model
      (`shellCommands.ts`): names to make (`NAME_PIECES`) and names already in
      the working folder, files and folders in it or below (also through a
      folder path, and the open file), folders for `rm`, files for `cd`,
      missing names, `cd ..` and `cd root`, `ls`, `pwd`, `clear`, unknown
      words (`foo`, `cat hello.c`, `CD work`) and blank lines. They also come
      oddly spaced or after a space (B23, B28), without an argument, as words
      that only start with a command (`lsfoo`), and with empty path parts
      (`cd work/`, B26); `ls` also takes a folder, a file, a missing item or
      options, and `mkdir` a name with `/` (B24). A command is
      typed whole, in two texts, or with a stray letter erased by Backspace,
      and Enter waits until it is whole. In between it clicks folder and file
      rows, creates and deletes in the pane (so items made in one place show
      in the other), writes a program into a file made with `touch`, compiles
      it and stops the session with Ctrl+C, reloads, opens another file over a
      half-typed line and toggles the theme. While compiling it only waits; in
      a session only Ctrl+C, a reload or a wait, and after Ctrl+C it waits for
      the prompt, as a reload would hide a lost one. Now and then it moves
      the caret with ArrowLeft and ArrowRight or erases a character with
      Delete, and presses Enter from the middle of the line (B12).
    - Pure models: `shellRun.ts` (what a line should do to the tree and the
      working folder, and what it prints) and `shellWatch.ts` (`prompt`,
      `compiling`, `running`, `stopping`: the working folder, the draft and
      the console's lines, a last line without a newline continued by the
      next text);
      `shellChecks.ts` compares the console's input, mirror and lines, and a
      session's gcc line. `filesWatch.ts` gains `shellRan` (the tree
      replaced; `rm` of the open file leaves it selected, as Delete does,
      B14). `shellExtractor.ts` keeps the shell watch, and
      `filesExtractor.ts` calls it after the pane's events, so commands and
      the pane change one model of the tree.
    - Properties (`bombadil/debugger/shellProperties.ts`): at the prompt and
      while compiling the console's input and mirror are the prompt and the
      draft, and its lines the model's, after a session its gcc line and
      `The program was stopped.` (`consoleShown`); a session at once shows its
      one prompt-led gcc line, naming the file compiled after the prompt of
      the working folder (`sessionLineShown`); the cursor is drawn at the
      input's caret, at the prompt where the keys typed put it
      (`consoleCaretShown`, B12); after Ctrl+C the prompt is
      back within 2s (`promptReturns`).
      Every file manager property applies; `treeShown` requires the pane to
      show what a command did at once (B25).
    - `touch` and `mkdir` exercise object property names and reject `__proto__`.
      The generator (`shellCommands.ts`) never makes an item with a
      digits-only name, because of key ordering. The model expects B27.
    - Run it as a seventh entry in the `bombadil-debugger` matrix.
  - **2c.3. `Configure` annotations. (Done in #202.)**
    - The client has only two roles, Linked List Node and Not Visualized:
      there is no Tree role (`BinaryTree` exists in its types and an unused
      `treeParser.ts` only), so none is tested.
    - A new spec (`bombadil/specs/debugger-configure.ts`) skips the tour,
      writes its own tree once (`root` with five programs,
      `annotatePrograms.ts`) and opens the root folder. It opens a program
      (`annotate.c` first and most often: a list of three `struct item`s with
      two next fields, a lone `struct node`, a `struct pair` that cannot be
      a list, and pointers and ints on the stack), compiles it and makes
      the first step with a normal click. Then it steps on, many steps in one
      go (`stepTo` in `configCustom.ts`) or one at a time, and mostly changes
      the settings (`bombadil/debugger/configActions.ts`): a role menu opened
      and a role chosen, a Node Data or Next Node select opened and a field
      chosen (also Escape, and the field it already shows), sections closed
      and opened, the Inspect tab visited (stepping there too), steps back
      and forward, the theme, now and then a recompile, another program or a
      reload. Settings change before line 37 too, with steps still to come.
      Rows out of view are scrolled to inside the panel. While a check is
      still open it only waits, so no fast action can hide a wrong panel or
      drawing. Kinds of change not yet made in the run are favoured, so no run
      leaves one out, and after a change at an earlier step it goes on to the
      latest, where the change shows (B32). `annotate.c` runs on for 15 lines
      after its lists are built, so settings change with steps still to come.
      Every third session leaves the types alone, as B30 otherwise keeps
      Types open and Configure selected. Until it has been done once in
      the run, every session after the second does so too, and first turns a
      label off and steps in Inspect, where the label must stay off.
    - A pure model (`bombadil/debugger/configWatch.ts`) holds the stage
      (`empty`, `listed`), the types of the program, each type's setting
      (`linkedList` with its data and next fields, `notVisualized`,
      `impossible`), the stack choices, the step of the last change and the
      view (tab, sections open). `configChecks.ts` names the first
      difference between the model and the panel shown, and `configDrawing.ts`
      what `annotate.c` must draw from line 37 on (chains of node values and
      the variables pointing at them, and the edges). `configExtractor.ts`
      turns each action into events by where it clicked in the state before
      (`configPage.ts`), and counts in the trace how often each time-limited
      check was met, settled or cancelled (`configProgress.ts`).
    - Properties (`bombadil/debugger/configProperties.ts`): the panel shows
      the model within 3s, once fades are over (`configShown`); the role
      buttons and the selected tab match it at once (`configRolesImmediate`);
      an open select offers exactly its type's fields (`fieldsOffered`);
      `annotate.c` from line 37 on is drawn as its settings say within 4s
      (`drawingShown`); no stack variable that is off is labelled within 3s
      (`noWrongLabels`); after a choice the menu or select is gone within 2s
      and the page takes the pointer again (`menusClose`). The compile and
      engine defaults still apply.
    - Gates: B29 (`configDrawing.ts`), B32 (`configExtractor.ts`), and B30
      and B31 in the generator (`configActions.ts`). B35 and B36 need programs
      the spec does not have; the model expects B38. B42 in `configPage.ts`
      (`seenGroups`, added in 2c.4).
    - Run it as an eighth entry in the `bombadil-debugger` matrix.
  - **2c.4. The drawing at every step. (Done in #204.)**
    - A new spec (`bombadil/specs/debugger-drawing.ts`) skips the tour, writes
      its own tree once (`root` with `drawing.c` and four known programs:
      `bst.c`, `delete.c`, `append.c`, `loop_prepend.c`) and opens the root
      folder. It writes a random straight-line C program into `drawing.c`
      (`drawingProgram.ts`: a seed from 0 to 9999; a list for an even seed, a
      tree for an odd one; 16 to 34 statements that allocate, set values,
      link, also in a circle, relink, copy, NULL and free nodes), compiles it and makes the
      first step with a normal click. For a tree it sets Next Node to `right`
      (always in the run's first tree, then about half of the time) while the
      latest step is step 0 (B32). Then it steps on in every way the page
      offers (`bombadil/debugger/drawingActions.ts`): single steps, runs of
      steps (`stepTo`), Play, the slider, steps back, hurries of quick steps
      0, 40 or 150 ms apart (`drawingCustom.ts`) and the theme. A session is
      left once its end was reached and about 8 comparisons ran, or about 12
      without (`drawingSession.ts`; a comparison with an empty drawing counts
      too); every fifth session or so runs an unedited known program instead,
      which needs 4. The first two programs written are a list and a tree, in
      either order. Ways of reaching a step not yet used in the run are
      favoured. While a step is on its way or a check is still open it only
      waits, at most 6s. Configure stays selected and its sections open (B30,
      B31).
    - Pure models: `drawingHeap.ts` (the heap just before a line, from the C
      text alone: a tiny interpreter of the generated statements),
      `drawingGraph.ts` (the heap and the drawing written as trees, one string
      per end node or circle, read only once the drawing is in the client's
      layout: edges 64 from one node and 80 before the next, 200 to its right,
      or for one edge of each circle back over the list, labels 90 below, all
      fully visible) and `drawingPrograms.ts` (the trees at a
      line, for a generated program from its heap, for a known one from a
      table written by hand). `drawingPage.ts` reads the svg and Next Node's
      field, and `drawingExtractor.ts` counts in the trace how often each
      comparison was met, settled or cancelled, and by what way each step was
      reached.
    - Properties (`bombadil/debugger/drawingProperties.ts`): the drawing is
      the heap at the line shown within 4s (`drawingMatches`); Next Node is
      shown within 4s once there is a step, as without it nothing could be
      compared (`nextNodeShown`); for any program it settles into the client's
      layout within 4s (`drawingHoldsTogether`); no two nodes are less than a
      circle apart within 4s (`nodesApart`); every value fits its circle as
      soon as its node is at full size (`valuesFit`). The three about the
      drawing's shape hold unless the session, the step shown or the field
      changes. The compile and engine defaults still apply.
    - Gates: B42 in `configPage.ts` (`seenGroups`: fully see-through parts are
      not read).
    - Run it as a ninth entry in the `bombadil-debugger` matrix.
  - **2c.5. The drawing's view: lock, zoom, panning and dragging. (Done in #206.)**
    - A new spec (`bombadil/specs/debugger-view.ts`) runs the drawing spec's
      sessions (`drawingActions.ts`, unchanged) and now and then a move of the
      view (`bombadil/debugger/viewActions.ts`), only while a session with a
      few steps is open, nothing is on its way and the view has been compared
      (about 45% of those times). Locked, it mostly unlocks, and sometimes
      sends one wheel event (`ScrollUp`, `ScrollDown`), three wheel notches
      (`zoomBy` in `viewCustom.ts`) or a drag. While locked, neither a wheel
      event nor a drag may change the view. The generator tries both before
      unlocking. Once unlocked, a horizontal wheel event (`scrollSideways`)
      must leave the view unchanged. The generator zooms by one vertical notch
      or by 3, 12 or 40 to reach 25% and 400%. It pans from the background,
      a node, an arrow or a label (first at 140% or more or 50% or less,
      where a pan that ignored the scale would show), and locks about one
      move in six, so steps are also shown while unlocked. Until the first
      lock after a pan, an unlocked view gets only view moves. B43 needs
      an unlock, a pan and a lock with no step between. Kinds of moves not yet
      made in the run are favoured. After a move it only waits until the view
      has been compared, after a pan until the view has kept still for 300ms
      (at most 6s).
    - A pure model (`bombadil/debugger/viewWatch.ts`) holds the view: absent,
      locked, unlocking (waiting for moving nodes to settle so their centre
      can be measured), unlocked (box, scale and whether it panned since the last step)
      or panning (the box before the drag, the scale and the drag). It says
      what the page must show: locked, 100% on the mean place of the drawn
      nodes, `2*max(pane,500)` on each side; unlocked, the box and
      `Math.round(scale)%`, each notch 1.045 about the view's centre (25% to
      400%); after a drag, the box moved against it so that the drawing
      stays under the pointer (B48), give or take 2px.
      `viewPage.ts` reads the viewBox, the lock button and the percent label,
      and `viewExtractor.ts` turns each action into events by the places of
      the state before, and counts in the trace each kind of move and how
      often the check was met, settled or cancelled.
    - Properties (`bombadil/debugger/viewProperties.ts`): the view shows what
      the model says within 4s, unless the step shown or the view changes
      (`viewMatches`); the lock icon, the button's label and the cursor agree
      within 4s (`viewControlsAgree`); and while the debugger is shown, the
      viewBox, the lock icon and a whole-number percent label can be read
      within 4s, as the other two judge nothing without them
      (`viewReadable`). With no tour and no select open, the lock button can
      be clicked and a drag can start on the drawing within 4s
      (`viewReachable`): the generator otherwise leaves out unlocking, or
      drags and single wheel events, and the run would still pass.
      The drawing must still be the heap at the line shown, hold together and
      keep its nodes apart (`drawingMatches`, `nextNodeShown`,
      `drawingHoldsTogether`, `nodesApart`); `valuesFit` is left out, as
      browsers measure text wrongly when zoomed far out. The compile and
      engine defaults still apply.
    - Drags must leave the drawing text unselected (`drawingTextUnselected`).
    - Locking after a pan must restore the full centred view. The generator
      can unlock during a glide. The expected centre comes from the settled
      nodes once their centre has held steady for 300ms, even if the
      previous step was still visible at unlock time. The original 4s
      deadline still applies.
      It changes the viewport while locked and
      unlocked, alternating between 1280×800 and 1900×1300 on desktop and
      between 390×844 and 390×720 on phones. When the pane changes size,
      the view must keep its centre and zoom and use the new dimensions.
      Playwright checks for passive listener errors in Chromium (B44).
      Locked, the view must show the whole drawing at 100% or less (B50):
      `wholeDrawingSeen` fails if a node, value or name is outside the svg
      once the drawing and the view are at rest, locked above 25%.
    - Run it as a tenth entry in the `bombadil-debugger` matrix.

**Done when** `/debugger` passes sustained Bombadil runs across valid C, syntax
errors, stdin, file operations, annotations, and timeline scrubbing with no
wedged workers, deadlocked controls, or broken SVGs.

---

### 3. Structs CRUMBS (`/crumbs`)

```
3a.1 Fixture API & loading ──► 3a.2 Swapping ──► 3a.3 Running & scoring ──► 3a.4 The end & sharing
  ──► 3a.5 Playback toolbar ──► 3a.6 Theme & About ──► 3a.7a Keys on the slots, Run & Skip
  ──► 3a.7b Keys on the toolbar, slider & Speed ──► 3a.7c Keys on a drawing ──► 3a.7d Keys on the header & Share
  ──► 3a.7e The mouse on a drawing ──► 3a.8a Playing on a phone
  ──► 3a.8b Swapping, the end & Share on a phone ──► 3a.8c The playback toolbar on a phone
  ──► 3a.8d The header on a phone ──► 3a.8e The drawings on a phone, and turning it
  ──► 3b. Array & tree templates (6) ──► 3c. Index-drift, persistence & failures
```

`/crumbs` fetches `/api/crumbs` on mount. Under plain `vite preview` that
request goes to Vite's `/api` proxy (`server.proxy`, `127.0.0.1:8080`), which
answers 502. No proxy in front of `vite preview` is needed: with
`VITE_CRUMBS_SERVER_URL` set, Vite's own `preview.proxy` sends `/api` there,
cookies and `Server-Timing` included.

- **3a. The fixture API and the core game, in sixteen steps.** 3a.1 never clicks
  Run, a slot, About or the theme, 3a.2 only the slots, 3a.3 only the
  slots, Run, Skip and the Speed menu, 3a.4 only the slots, Run, Skip and
  Share, 3a.5 only the slots, Run, Skip, the playback toolbar and the
  Speed menu, and 3a.6 those and the theme toggle, About and Go back; 3a.7a
  presses keys on the slots, Run, Skip and the help, and Tabs across the
  rest; 3a.7b plays a whole game by keys alone, on the slots, Run, Skip, the
  playback toolbar, the slider and the Speed menu; 3a.7c presses keys on a
  drawing, and its camera keys where they do nothing; 3a.7d presses Enter,
  Space, Escape and the arrows on the header and Share, and leaves by key.
  What was planned as one step around a running game (the toolbar, the
  theme, About, the keyboard and the phone) is split into 3a.5 to 3a.8, the
  keyboard in four (3a.7a to 3a.7d) and the mouse on a drawing in one more
  (3a.7e).
  - **3a.1. The crumbs fixture API and loading today's crumb.** (Done in #208.)
    - `bombadil/crumbs/crumbReplies.ts` (pure) names every reply the fixture
      API can give: each e2e fixture crumb (`e2e/support/crumbs-*-fixtures.ts`,
      one per template) with its own date, `undated`, the failed statuses
      404, 502, 503, 504, 400, 429 and 500 with the real server's
      `{"error": ...}` body, and 200s whose body is no crumb (an HTML page, an
      empty or cut-off body, `null`, `[]`, and crumbs with one fault each: an
      unknown template, no or empty or text values, a fixed index out of
      range, no goal, no target passes, a target tree that is no BST
      preorder or of other keys, values on an index drift crumb, a blank or
      number date). `slow-<name>` is any of them in two parts: the headers
      and the first half of the body after 1.5s, the rest 0.6s later. Each
      says what the page must show and whether the client logs an error. No
      reply holds `best`.
    - `bombadil/fixtureApi.mjs` serves `GET /api/crumbs` with the reply the
      `bombadil-crumbs` cookie names (quicksort without one), names it in
      `Server-Timing: reply;desc="<name>"`, and also sets the answer cookie
      `bombadil-crumbs-answer` with its per-browser counts (requests
      received, error-logging replies sent, less those left before the rest
      of their body, requests abandoned during a delay; browsers are told
      apart by a `bombadil-crumbs-client` cookie).
      The spec reads answers from that cookie, not from resource timing:
      Chrome leaves a `no-store` answer out of it until its body is read, and
      the client has no need to read a failed one's. `run.mjs --crumbs-api`
      starts it before the preview server (which gets its URL in
      `VITE_CRUMBS_SERVER_URL`) and closes it at the end, also after a
      failure or a signal; the preview server parts moved to
      `bombadil/previewServer.mjs`. Run alone,
      `node bombadil/fixtureApi.mjs --port 6409` serves until stopped.
    - A pure reducer (`bombadil/crumbs/loadWatch.ts`) holds what the page
      must show: away, asking (loading) or answered by a named reply, and
      `loadDifference` compares it with the page (`crumbsPage.ts`): the
      notice's exact text and a Try again button that can be clicked, or the
      crumb's eyebrow, title and rule (written out by hand, never imported
      from `client/`), goal, three tries left, every slot's value and lock,
      the index drift lists and the target tree's keys.
      `loadExtractor.ts` makes a document arriving on `/crumbs` (a load, a
      link, Back or Forward) and a click on Try again a request, counts in
      the trace each reply seen and each way of asking, and the server's
      count of interrupted requests is in every state.
    - The generator (`loadActions.ts`) chooses a reply (`chooseReply` in
      `crumbsCustom.ts`), favouring replies not seen yet, one in five slow,
      then asks by Reload, Try again while a notice is shown, or by leaving
      (Go back, the home link, browser Back) and coming back (a landing
      link, Back or Forward). A third of the slow requests is interrupted by
      a reload or by leaving, half of those between the headers and the rest
      of the body (`interruptTime` in `crumbsChoice.ts`). Otherwise it waits
      while a check is open (at most 6s). Browser Back is never taken from
      the first entry.
    - Properties (`bombadil/crumbs/loadProperties.ts`): the page shows what
      the reducer says within 4s of each request (`crumbLoads`), and says it
      is loading within 1s, before a 1.5s answer could hide that it did not
      (`loadingShown`); the server
      never gets more requests than the page was asked for, and each request
      is answered within 4s (`oneRequestPerAsk`); Go back and the home link
      lead to `/`, a landing link to `/crumbs`, within 2s
      (`headerLeadsHome`); the only console errors are the client's three
      for a body that is no crumb, never more than such replies sent
      (`consoleErrorsExpected`, instead of `noConsoleErrors`); a landing
      link, Go back and the home link can be clicked within 4s, and the
      generator waits while they cannot, rather than going another way
      (`crumbsReachable`). The other shared defaults apply.
    - Not covered: a fetch that fails without any answer (the page then
      shows the `unreachable` notice), as Vite answers 502 in its place.
    - Run it in a new `bombadil-crumbs` job (matrix entry `crumbs-loading`),
      with `--crumbs-api`.
  - **3a.2. Swapping the numbers of today's crumb.** (Done in #211.)
    - A pure reducer (`bombadil/crumbs/swapWatch.ts`) holds the game: away,
      loading, free (nothing picked) or picked, with the arrangement and what
      the live line says. A click on a free slot picks it, on the picked slot
      unpicks it, and on another free slot swaps the two values; a click on a
      locked slot does nothing. `swapChecks.ts` works out what the page must
      show for it, with ids, labels and the two formulas (out-of-order pairs,
      increasing run) written out by hand.
    - `swapExtractor.ts` tells which slot was clicked by where the click
      landed, and learns which crumb is played from the answer cookie.
    - The generator (`swapActions.ts`) plays all six array templates (and the
      undated crumb), 6 to 14 swaps each: near and far, either way. Now and
      then it unpicks, clicks a locked slot, or reloads or leaves with a slot
      picked. After about one swap in four it clicks on without waiting for
      the values to slide into place, but it waits (up to 3s) before it
      reloads or leaves: on a slow machine that would else look like a slide
      that never ends.
    - Properties (`swapProperties.ts`): the crumb is shown within 4s
      (`crumbShown`); within 1s of each click the slots (value, lock,
      `aria-pressed`) and the live line are right (`slotsMatch`), the numbers
      under the bars of the sorting drawings follow the arrangement, the tree
      drawings stay empty and the readouts follow (`stagesMatch`), and no try was used: three left, Run on,
      Skip off, no Share and no score (`triesUntouched`); within 1s of a swap
      every number sits in its slot (`valuesSettle`); every free slot, and Go
      back or the home link, can be clicked within 4s, and the generator waits
      while they cannot (`slotsReachable`). The shared defaults apply,
      `noConsoleErrors` included.
    - A reload, or leaving and coming back, must start again from the crumb's
      own arrangement, as no try was run.
    - Not covered: the bars' heights (3b).
    - Run it as a second `bombadil-crumbs` matrix entry (`crumbs-swapping`).
  - **3a.3. Running and scoring.** (Done in #213.)
    - `bombadil/crumbs/crumbScores.ts` (pure) works out what a try of an
      arrangement comes to: the readouts once a run ended, and whether it
      solved the crumb (its score, and whether that reaches the goal) or why
      it missed, in the page's words. It simulates quicksort (as the C code
      beside the animation counts), bubble, insertion and merge sort, the
      plain BST and the AVL tree from the rules in the e2e fixtures, never
      from `client/` or the wasm.
    - A pure reducer (`runWatch.ts`) holds the game: away, loading, ready
      (swapping is `swapWatch.ts`'s; the stages show the arrangement or the
      last run), running, or over after three tries. A try ends on Skip, or
      on the last step caption of a run seen to begin, so a caption left from
      the last run ends nothing. `runChecks.ts` works out what the page must
      show for it: the slots (lock icon, `disabled` and `aria-pressed` apart:
      free slots are frozen while running and once over), the drawings (the
      numbers in rising order once a run ended), the readouts (in range while
      running), the step caption, the chips (with the live one while
      running), Tries left, Run, Skip and Share, the Score, the Goal reached
      badge, the reason a try missed and the message. Once over, the score
      card's last words are 3a.4's.
    - `runExtractor.ts` (with `runEvents.ts` and `runPage.ts`) tells a click
      on a slot, Run or Skip by where it landed in the state before, and only
      when that control was enabled there; a click on a disabled one is only
      a word in the trace. `runGuards.ts` (pure) follows the Speed menu and
      whether the player asked to leave. The page reading, the clicked slot,
      the arrival words and the generators' choosing are shared with 3a.2
      (`crumbsClicks.ts`, `crumbsChoice.ts`, `swapPage.ts`'s `readGame`).
    - The generator (`runActions.ts`, `runPlan.ts`) starts over before each
      request (`startOver`: the reply cookie, and no saved tries), plays the
      three tries of all six array templates (and the undated crumb), and
      asks for the next by Reload or by leaving and coming back. Before a try
      it makes 0 to 4 swaps, steered toward the outcome seen least so far
      (solved at the goal, solved below it, missed), walking toward the e2e
      fixture's solved arrangement when it must. Now and then it runs with a
      slot picked or the same arrangement again, clicks a locked slot or the
      disabled Skip; during a run it waits 0 to 3 step captions and skips, or
      skips at once; it clicks a frozen slot or the disabled Run only far from
      the run's end at 1×, as a click just after the end would be a real one.
      About once a minute (`naturalRuns.ts`, pure) it lets a run end by itself
      at 5×, first one of quicksort, AVL or the forced order, whose runs take
      over 45s at 1×, then a quick one of bubble or insertion; never upset's,
      which takes about 40s or more.
      Once over it clicks a frozen slot and Run; now and then it leaves in the
      middle of a run or after one or two tries.
    - Properties (`runProperties.ts`): the crumb is shown within 4s
      (`crumbShown`); within 1s of each move (a slot click, Run, the end of a
      try, an arrival) the drawings, readouts and step caption are right
      (`stagesMatch`), and within 2s the slots and the live line
      (`editorMatches`) and the chips, Tries left, the buttons and the score
      card (`scoreMatches`): the first score may wait for the wasm, and the
      slots stay frozen until it comes; at most three chips hold a try, and
      Tries left is 0 to 3 and never goes up in a game (`triesNeverPast3`); a
      run's caption changes, or the run ends, within 10s (`runMovesOn`); a
      run at 5× ends within 30s, never upset's (`fastRunEnds`), so a 5× that
      really plays at 1× fails on quicksort, AVL and the forced order (bubble's
      shortest runs end in time at 1× too, and insertion's two stages keep a
      clock of their own); while ready
      every free slot, Run and the Speed menu, while running Skip, and Go
      back or the home link can be clicked within 4s (`controlsReachable`);
      the Speed menu opens and takes 5× (`speedMatches`); /crumbs is left
      only by a way out and loaded again only by Reload, so no button throws
      the player off the page (`staysOnPage`); no alert shows (`noAlerts`);
      and but during a run something happens within 15s (`gameGoesOn`), so a
      page that leaves the generator nothing to do fails. The generator only
      waits while a check is open or a control is blocked (at most 6s), and
      waits up to 12s for a run's next step before it skips, so a dead
      control or a run that stops fails rather than being moved on from. The
      shared defaults apply, `noConsoleErrors` included.
    - Not covered: the final score label, message, Share and reload at the
      end (3a.4); the rest of the playback toolbar (but for choosing 5×)
      (3a.5); the theme and About (3a.6), the keyboard (3a.7) and the phone
      (3a.8a); the drawing and the
      live counts step by step during a run (3b); tries kept over a reload
      (3c).
    - Run it as a third `bombadil-crumbs` matrix entry (`crumbs-running`).
  - **3a.4. The end and sharing.** (Done in #215.)
    - `runWatch.ts` takes a finished game that comes back: a dated crumb
      finished in this browser is over as soon as it is shown again, with its
      last arrangement and its three tries. `endDays.ts` (pure) keeps the days
      the spec saw finished, by reply, and works out the streak the page must
      show: the finished days in a row up to the crumb's date, or up to the
      day before while it is open, by the calendar and not by the order they
      were finished in; an undated crumb is never kept and has none.
    - The spec never uses the real clipboard, which might be the developer's
      own. The custom action `placeClipboard` (`endCustom.ts`) puts a stand-in
      at `navigator.clipboard` that copies (records the text and fulfils),
      refuses (records it and rejects) or is missing; it is gone after a
      reload. `shareWatch.ts` (pure) follows what the share note must say and
      how many texts the stand-in must hold. `forgetDays` starts the days
      over: the reply cookie, and neither the client's saved tries nor the
      spec's own days.
    - `endChecks.ts` (pure) works out what the page must show once over: the
      best try's score with its label (`Highest 11`), the Goal reached badge,
      the reason the last try missed and the last word (`endDifference`); the
      streak badge in a game (`streakDifference`); and the share note and the
      texts Share copied (`shareDifference`), each line written out by hand
      (`shareTextOf`, the template names from `loadWatch.ts`).
    - The run extractor's body moved to `runReader.ts` (`createRunReader`,
      its state in a closure, so it can be read by more than one cell), and
      3a.3's properties to `runRules.ts` (`runPropertiesOf`), so both specs
      share them; 3a.3 behaves as before. `endExtractor.ts` (with
      `endPage.ts`) adds the end: the spec's days live in `sessionStorage`
      under a key of ours, written when a game ends and never read from the
      client's `crumbs.history`, and the streak is checked against the days
      as the page last read them (when its crumb was shown, and when a game
      ended). A Share click counts by where Share was in the state before,
      and only when it was enabled there; a stand-in counts only once placed
      in this arrival and while `navigator.clipboard` is still it.
    - The generator (`endActions.ts`, `endPlan.ts`) mostly asks for the first
      day still to finish, so streaks grow over a run (most reach 3 days, many
      6), but first leaves a gap, which it then fills; now and then another
      unfinished day, a finished one (it must come back over), the undated
      crumb (mostly third or fourth), or forgetting the days (once three are
      finished, and always once all six are). It asks by Reload or by leaving
      and coming back (a landing link, Back or Forward, the way seen least
      weighing more). It plays a fresh game quickly, a stand-in for the
      clipboard placed first, so a page that copies by itself is seen: 0 to 2
      swaps steered toward the outcomes its plan wants for the three tries, so
      the best try is often not the last, a miss follows the goal, or all three
      miss (mostly the goal with the last try missed, or all missed, until a
      game went so); then Run and Skip at once or after a step. The third run
      is skipped only after a step or two and 3s, so a streak that changed at
      Run would be seen. Once over it shares at least once, then does 1 to 4
      extras: another stand-in and Share (away from the note, so Copied! turns
      to the failure and back), Share, Share twice in a row, Reload, leaving
      and coming back (on a dated crumb both weigh most until a finished game
      came back that way, and one whose last try missed), a click on a frozen
      slot or the disabled Run. Each way a Share can change the note comes
      before any extra until the run has seen it. After the first Copied! and
      the first failure of a run it does nothing for 5s, so a note or a last
      word that goes away by itself is seen. It clicks Share only while the
      model says a stand-in is in place, and never leaves a game before it is
      over.
    - Properties (`endProperties.ts`): every one of 3a.3 but `fastRunEnds` and
      `speedMatches` (this spec never touches the Speed menu); there
      `controlsReachable` also needs Share clickable while over, and
      `gameGoesOn` also counts Shares and stand-ins as something happening.
      Within 2s of each move the score card's last words are right once over
      (`endMatches`) and the streak badge in a game (`streakMatches`); within
      1s of each Share click, stand-in or arrival the share note is right and
      the stand-in holds exactly the texts Share was asked to copy
      (`shareWorks`). A finished dated crumb coming back over must show its
      last arrangement, frozen, with an empty live line, the same chips,
      score card and streak, the stages at the last run's end, and Share with
      an empty note; an undated one starts afresh. The shared defaults apply,
      `noConsoleErrors` included.
    - Not covered: the playback toolbar (3a.5), the theme and About (3a.6),
      the keyboard (3a.7) and the phone (3a.8b); the drawing and the counts
      step by step (3b); tries
      kept over a reload in the middle of a game or a run, spoiled or full
      storage, and other tabs (3c); the browser's own clipboard, which the
      spec never touches.
    - Run it as a fourth `bombadil-crumbs` matrix entry (`crumbs-ending`), for
      90s, as streaks and games coming back need several games in one run.
  - **3a.5. The playback toolbar.**
    - `playbackWatch.ts` (pure) follows the toolbar: idle (no run on the
      stages), paused (exact at the very start of a step), playing, complete,
      or landing: an action was taken and the toolbar must still get where it
      lands. From paused or complete a landing is tight (Next one step on,
      Previous one step back with one stage and 1 to 3 with two, Back to the
      start at 0, Skip to the end complete, a slider click or drag at its
      place); from playing or another landing it is open above, as the place
      may have moved on since it was seen, but Next while a Next step still
      lands goes exactly one step past where that one lands, or nowhere once
      that is the end (B53). Play from paused never lands
      earlier; Replay is first seen in the run's first 40%. Sliders are
      compared in tenths.
    - `placeMemory.ts` (pure) keeps the first view (step caption, drawings and
      readouts) of each place of one run and says how a new one differs: the
      same place looks different, or the step or a count but Margin goes down
      as the slider goes up. `placeSettle.ts` (pure) says when to give it a
      view: once the toolbar rests where Next, Previous, Back to the start,
      Skip to the end or a slider click or drag landed, and the stages show the
      same in states 300ms apart. A step's start is kept by its step and a
      slider place by its value, in memories of their own; where Pause landed
      is never kept. `speedRates.ts` (pure) measures each stretch of unbroken
      playing at one speed, by the real clock and by the browser's frame clock,
      which two stages play by and which may for a moment run at twice the real
      pace; what a sample shows may date from any moment since the page was
      looked at before, as a page may stall. `playTrail.ts` (pure) follows the
      place across Play, Pause, a new speed, Previous, and Next with one stage,
      which move it on only by playing (not Next while an action lands: during
      a Next step it first jumps to that step's end, which is no evidence of
      the pace), and from 0 across Run and Replay: it
      may have moved on only as far as the run's own pace allows.
      `speedChoice.ts` (pure) follows the Speed menu with all eleven speeds.
    - `playExtractor.ts` (with `playPage.ts` and `playEvents.ts`) reads the
      toolbar (by role, label and place, as class names are hashed) and tells a
      click or drag by where it was pressed and released in the state before: a
      button only when it was on, the open Speed list first as it lies over the
      game. It drives `runReader.ts` through new hooks (`ToolbarHooks`): a
      toolbar click is no click on the game, Skip to the end or any landing at
      the end ends a running try as the game's Skip does, and once a try ended
      the stages are checked against the toolbar (`runChecks.ts`,
      `stagesDifference`). Without the hooks the reader reads as before, so
      3a.3 and 3a.4 behave as before.
    - The generator (`playActions.ts`, `playPlan.ts`, pure) asks for the array
      crumbs, unseen ones first, one-stage and two-stage ones (insertion,
      upset) in turn, started over, and plays each game a segment at a time: 0
      or 1 swap and Run; while the try runs, it plays 0.9s, then makes 3 to 8
      moves (Pause, Next, Next twice, Previous, Next then Previous, Back to the
      start, a click on the rail, a drag by the thumb, a click back at a slider
      place seen before, playing 0.8s to 1.5s, and a new speed then playing),
      and ends the try the way seen least: the game's Skip, Skip to the end, a
      drag past the slider's end, or 97% then Next or Play until the end. In
      the replay it makes 3 to 6 moves, then swaps, runs at once or runs while
      the replay plays, or once over asks for the next crumb. Whatever the run
      has not done yet weighs most, by the trace's words (`playMoves.ts`,
      pure): it owes each move from playing, from paused (Previous also from
      the middle of a step) and from the end, with one stage and with two, and
      in a try, in a replay and once over; while one from playing or the end is
      owed, so is getting there. The five endings come in turn, and a new
      speed, then played for 1.5s, weighs more until all eleven were chosen.
      The run's first Pause is held 1.2s and its first replay rests 2s, so what
      moves by itself is seen. Where Previous seemed to stay in place, which is
      right just after a step's start, it is pressed again and must then go a
      step back. With one stage, Next twice clicks the second time while the
      first Next is still under way (`one:nextQuick` in the trace), and the two
      must move on two steps (B53). It touches no toolbar control while playing
      less than 1.5s from the end (from the measured pace), as the try may end
      between the state it chose from and its click, and Next with one stage is
      not used below 0.75×. It only waits while a check is open, a control is
      blocked or a place is settling (but for that second Next), and then a
      little longer than the property it waits on allows, so a toolbar that
      never lands fails rather than being moved on from.
    - Properties (`playProperties.ts`): every one of 3a.3 but `runMovesOn` (a
      paused try stands still) and `fastRunEnds`; there `controlsReachable`
      also needs the five buttons, the slider's rail and, with its list closed,
      the Speed menu while a run is loaded,
      `gameGoesOn` counts toolbar moves, and `speedMatches` checks the Speed
      menu with all eleven speeds. Within 1s of each action the toolbar has
      landed where it must, and no part is off while a run is loaded
      (`toolbarMatches`; Run 2s, for the wasm; Next with one stage, which plays
      to the next step, 2s plus 7s over the speed, at most 11s). Once landed
      paused or complete, nothing moves without an action: neither the toolbar
      nor, once settled, the stages (`pausedHolds`). While playing the slider
      moves within 3s (`playingMovesOn`). The same place of a run looks the
      same, and the step and the counts but Margin never go down as the slider
      goes up (`samePlaceSameView`). One rate per unit of speed fits every
      stretch of a run and what was passed across the actions that only play
      (`playTrail.ts`), give or take 0.1 of the slider and 100ms
      (`speedIsReal`; a speed that plays as the next one in the list may slip
      through). The try ends once, however playback reached the end. The shared
      defaults apply, `noConsoleErrors` included.
    - Not covered: the theme and About (3a.6), the keyboard (3a.7); a pause, a slider move or a new speed while Next with one
      stage is still playing to the next step; how far Next with two stages
      goes on while playing, as it really jumps; whether Previous from the
      middle of a step skips that step's start; what each step must draw and
      count (3b), such as a second stage that always lags behind the first;
      reloads in the middle of a game, other tabs and storage (3c); index drift
      (3c).
    - Run it as a fifth `bombadil-crumbs` matrix entry (`crumbs-playback`), for
      90s, as most controls from most places need several games in one run.
  - **3a.6. The theme and About.**
    - The spec builds on 3a.5's: it uses `playCell` and all of
      `playProperties.ts` as they are, so tries, scores, slots, the place on
      the toolbar, pace and stages are checked across every theme switch and
      use of About. New are one extractor for the header, its pure modules,
      four properties and the generator's asides.
    - `themeWatch.ts` (pure) follows the theme: unknown until the page shows
      one (with nothing saved it is the system's, so it is never assumed), then
      known, and chosen once a click saved it; a click turns it over.
      `themeDifference` checks the page's `data-theme`, the toggle's
      `aria-pressed` and icon (sun or moon), what is saved
      (`structs-color-scheme`), that the switch is over
      (`data-theme-switching`), the colours of the page, its heading, each
      stage and the About tooltip with its plain and bold text, written out by
      hand for both themes (the light background of `/` is its own), and that
      no shown shape keeps a fill or stroke only the other theme has
      (`staleColours`).
    - `recolour.ts` (pure): while the stages rest in one place (the toolbar
      paused or at the end, or the board before a run) for 300ms with nothing
      done, their shapes are kept; a theme click there is compared once the
      redraw has stood still 300ms and the page shows its theme: the same
      shapes in the same order and places (1px), the same opacities (0.02) and
      line widths, `none`, transparent and black unchanged, and each colour of
      the table turned into its pair of the other theme (3 per channel); a
      colour on its way between two in the middle of a step must change too.
      Until they are fixed, a number in the drawing before a run may move 2.5px
      down (B55), and a whole stage may zoom by 1% at the end of a run (B56).
      Two clicks at once compare the first look with the last, as back.
      Anything done before the compare gives it up.
    - `aboutWatch.ts` (pure) follows About: away, closed, hovering (the pointer
      came to rest on the button without a press there) or open, by a click or
      by the pointer. A press on the button opens it, keeps one opened by the
      pointer open, and closes one opened by a click; a press anywhere else
      closes it; nothing else does, not a run or its end. `aboutDifference`
      checks its two paragraphs, the bold letters that spell CRUMBS,
      `aria-describedby`, and that it is below the button inside the window.
    - `headerExtractor.ts` (with `headerPage.ts`) is a cell of its own, as a
      cell may not read another's. It tells a click on the toggle or About, and
      a drag from an empty place released on About, by where it landed in the
      state before. The theme watch lives in sessionStorage under a key of
      ours, so it outlasts a reload as the page's theme does; the client's key
      is only read to check it. It tells the moment of the game from the page
      the same way, so the trace's words say where each aside came.
    - The generator (`headerActions.ts`, `headerPlan.ts`, pure) plays the game
      as 3a.5 does: `playActions.ts` gives its body as `playStep`, which takes
      an aside asked each state before the game acts, also while the toolbar
      waits for a Next step with one stage; without one 3a.5 behaves as before.
      It turns aside about one state in four, at least 0.5s apart: a theme
      click, two in consecutive states, a click on About, or the pointer
      brought to rest on About. It owes each in every moment (before a run,
      with a slot picked, playing, during a Next step with one stage, where
      only the theme is used, paused, at the end, replaying and once over),
      theme clicks with one stage and with two, one single switch compared,
      with one stage and with two, in every moment where the stages rest and
      draw something (two clicks at once end in the same theme, so they hide a
      stage never redrawn), and a click back once a switch was compared; what
      is owed weighs most. A theme click where the stages may rest waits until
      they have rested 300ms, so it is compared. Just before and with a slot
      picked, moments of a state or two, it waits up to 3s while they owe an
      aside. While asking for the next crumb it now and then leaves by Go back
      and switches the theme on `/` before coming back. It never turns aside
      while the Speed list is open; an open About is left open, so the next
      press closes it. It only waits while a check is open, a switch is being
      compared or the header cannot be clicked.
    - The drag that brings the pointer to About selects the text it crosses.
      On Linux the next press on selected text starts a native drag, and the
      page gets no pointer events, so About did not open and CI failed; macOS
      only does so after a short hold. The generator now drops a selection in
      the next state (`dropSelection`), before anything else.
    - `swapPage.ts` now reads texts less than 1px apart across as one column,
      top to bottom (`inReadingOrder`): two numbers mid-step in one column
      could come in either order after a redraw, which failed
      `samePlaceSameView` once.
    - Found on the way: B55 (the first drawing is centred before the web font
      has come) and B56 (a switch at the end may zoom the drawing by a hair).
    - Properties (`headerProperties.ts`): all of 3a.5's; within 1s of each
      toggle click, arrival and leaving the page shows the theme its watch
      says, on `/crumbs` and on `/` (`themeMatches`); a switch at rest changes
      colours and nothing else (`themeOnlyRecolours`); within 1s of each change
      of its watch About shows what it must, and so whenever nothing happens
      (`aboutMatches`); within 4s the toggle and About can always be clicked on
      `/crumbs` (`headerReachable`).
    - Not covered: the keyboard, Escape and focus (3a.7); touch (3a.8; the
      phone layout is covered in 3a.8d); the theme while the Speed list is open; the stage's pan and zoom;
      colours in the middle of a step (only stale ones are seen); the colours
      of the cards, slots, chips and toolbar, and the Step card's swatches;
      saved tries that a switch removes (3c, with reloads); a bug at one
      crumb's second stage, before a run and in one direction only, may slip
      through a run; index drift and other tabs (3c).
    - Run it as a sixth `bombadil-crumbs` matrix entry (`crumbs-header`), for
      90s, as every moment of the game with both kinds of stages needs several
      games in one run.
  - **3a.7a. The slots, Run and Skip by keyboard, and where focus goes.**
    - The spec builds on 3a.3's: the same run reader (`runReader.ts`, which
      now takes each key's events by a third hook, before the page's own),
      watch and properties, with the game played by keys. Without the hook
      3a.3 to 3a.6 behave as before.
    - `swapWatch.ts` and `runWatch.ts` (pure) take two new events: Right or
      Left on the picked slot carries its number to the next free slot that
      way (locked ones skipped), says `Swapped <moved> and <other>` and keeps
      it picked there; Escape on a slot unpicks, the live line staying. While
      ready a swap by arrows puts the stages back to before, as a click's.
    - `focusWatch.ts` (pure) follows the focus. The page's Tab stops come in a
      fixed order (`stopsOf`): Go back, the home link, About, the theme, the
      free slots while ready, each drawing, the playback toolbar (one stop,
      also with no run), the slider with a run on the stages, Speed, Run or
      Skip, Share once over, and the "Keyboard controls" summary. The watch is
      away, nowhere (nothing focused: the next Tab goes to the first stop
      after where it was), wrapped (past the summary: nothing focused, or Go
      back already, as Chromium does either) or on a stop, with a ring when a
      key brought it there (`:focus-visible`: a solid 3px outline on the stop,
      on the thumb for the slider, or an inset 3px shadow in a drawing, whose
      frame clips the outline; `focusRing.ts`, pure). A click focuses a slot, Run or Skip; Run,
      by key or mouse, sends it to Skip; an arrow swap sends it with the
      number; a focused stop that goes away (Skip once its try ended) leaves
      nothing focused (B57). A Tab in the state a run ended by itself may have
      come before the end, after it, or in the moment between (Skip disabled,
      Run not enabled yet), so any of the three places is right. How many
      drawings there are follows from the crumb, not the page. While the Speed
      list is open it is not checked; choosing leaves it on Speed.
    - `keyEvents.ts` (pure) says what a key does from the watches and the
      stops of the state before alone: Tab, Enter or Space on a free slot, Run,
      Skip or the summary, Right or Left on the picked slot (`edge` past the
      last free one, `deadArrow` on another), Escape on a slot (`clear:same`,
      `clear:other`) or elsewhere (`deadEscape`). Each brings words for the
      trace.
    - `keyExtractor.ts` (with `keyPage.ts`) is one cell: the run model, the
      focus watch against `document.activeElement` (parts found by role,
      label and position), the help as the keys left it (closed on each
      arrival, with its text when open), the stops, and `waitFor` with the
      focus and the help. A mouse click focuses by where it landed in the
      state before (`pick:mouse`, `run:mouse`); `skipGone` says a focused
      Skip went away as a run ended by itself.
    - The generator (`keyActions.ts`, `keyPlan.ts`, pure) plays three tries a
      crumb, one-stage and two-stage crumbs in turn. It reaches every stop by
      Tab, one a state, so each stop on the way is checked. Before a try it
      makes 0 to 3 turns on the slots: arrows (over locked slots while owed),
      a swap by Tab and Enter or Space, a pick undone by the same key, Escape
      on another slot or off the slots, arrows past the last free slot, an
      arrow on a slot not picked, and a pick by mouse then arrows; it runs by
      Enter or Space, now and then by mouse or with a slot picked. While the
      run plays it opens or closes the help (Skip's next stop), Tabs round the
      page back to Skip and presses Enter or Space, or presses it at once, or
      lets a short run end by itself at 5× with Skip focused
      (`naturalRuns.ts`). Once over it Tabs to Share and past it, never
      pressing it: no key but Tab is pressed unless the page has the focus
      where the watch says. What is owed on crumbs with as many stages weighs most.
    - Properties (`keyProperties.ts`): all of 3a.3's; within 1s of each focus
      move the page focuses the stop the watch says, with its ring when a key
      brought it there (`focusMatches`); within 1s of each key on the help it
      is open or closed as the keys left it, with its text (`helpMatches`).
      `gameGoesOn` counts a Tab as something happening.
    - Found on the way: B57 (Skip by key leaves nothing focused).
    - Not covered: Shift+Tab (Bombadil's `PressKey` has no modifiers); keys on
      the toolbar, the slider and Speed (3a.7b); a drawing (3a.7c); the header and Share (3a.7d, `crumbs-header-keys`);
      the page scrolling on a key; the phone (3a.8); index drift (3c).
    - Run it as a seventh `bombadil-crumbs` matrix entry (`crumbs-keys`), for
      90s, as every way to use the slots on both kinds of stages and a run
      left to end by itself need several games in one run.
  - **3a.7b. The playback toolbar, the slider and the Speed menu by keyboard.**
    - The spec plays a whole game without a mouse: no Click and no MouseDrag,
      ever. It joins 3a.5's watches (playback, places, pace) with 3a.7a's
      (focus, help) in one cell, `toolKeyExtractor.ts`. 3a.5's reader moved
      to `playReader.ts` (`playExtractor.ts` keeps its cell) and takes a hook
      (`PlayKeyHooks`): a key's action on the toolbar or the slider stands for
      the click on it, so every check of 3a.5 holds for it (the slider's
      control is `slide`), the keys' run events go to the run reader, and
      Run, Skip and a swap by key bring the words a click would. 3a.7a's focus
      and help handling moved to `focusReader.ts`, which both extractors use;
      3a.5's properties to a factory, `playRules.ts`. Without the hook 3a.5
      and 3a.6 behave as before, and 3a.7a as well.
    - `toolFocus.ts` (pure) follows the toolbar's one Tab stop: `start` on
      arrival; Left and Right move round the ends, Home and End to the first
      and last; the button moved to stays the stop when the focus leaves. A
      button but Play shows its name in a tooltip when a key brings the focus
      to it; Escape hides it, and Enter and Space do on a button that is on
      (with no run on the stages they leave it shown) until the focus moves
      to another button or comes back.
    - `speedKeys.ts` (pure) follows the Speed menu by keys: Enter, Space, Up
      or Down open it with the chosen speed lit (focused, with its ring),
      Home with the first, End with the last; in the list Up and Down go
      round the ends, PageUp and PageDown ten back or on, stopping at the
      ends; Enter or Space chooses, Escape or Tab keep the speed. A digit
      chooses (closed) or lights (open) the next speed after it, round the
      end, whose label starts with it.
    - `toolKeys.ts` (pure) says what a key does on the toolbar, the slider and
      Speed from the watches of the state before: Enter or Space presses the
      button (nothing with no run), a slide key moves the slider from the
      value it showed (and, while it plays, from up to `drift` further on:
      the shortest run's pace at the speed shown, for the time since the
      state before, the age of the frame that showed it and 100ms more),
      never past 0 or 100, and pauses there; a
      key that moves nothing is dead. Each brings words for the trace. While
      the slider may lie between two tenths (after Next, Previous or Pause,
      not after a slider key, Back to the start, Previous to the very start
      or the end: `onTenth`) an arrow may move it a tenth less (B58), and
      at a shown 0 or 100 a key that way is not dead: it goes to that end.
      Seen where it was taken from, such an action may not have moved yet, so
      `playbackWatch.ts` lets it move once more, within its range (`late`).
    - The page (`toolKeyPage.ts`): which buttons have tabindex 0, which is
      focused, the toolbar's tooltips really shown (they are always in the
      page, `hidden`: visibility, opacity and size are read), and in the
      open list the option focused, its ring and the ones marked selected.
    - The generator (`toolKeyActions.ts`, `toolKeyPlan.ts` and
      `toolKeyVisits.ts`) plays the array crumbs, one-stage and two-stage
      ones in turn, three tries each. Before the first Run, once or twice a
      run, it visits the idle toolbar and Speed; now and then it swaps by
      keys (Enter, Right, Escape); it runs by Enter or Space. While a try
      runs, in a replay and once over it laps round the page by Tab,
      stopping at the toolbar for 1 to 4 moves (more in a replay), the slider
      for 1 to 4 keys and Speed for at most one visit (opened, moved through,
      a digit typed, closed); it ends each try by Skip, Skip to the end, the
      slider's End, or PageUp near the end then Next or Play until the end.
      The rules 3a.5 learnt hold, and after a digit it waits 1.5s, as the
      menu is still typing. What is owed weighs most: each button and the
      slider from playing, paused and the end on both kinds of stages, every
      key on Speed, each dead key and each digit by name, PageUp and PageDown
      from the middle of the slider (PageUp on the way to the end passes it,
      so PageDown is pressed there once paused and once playing, at 2× at
      most, counted only when it must be seen to move back, and so is Right
      while playing), the wraps,
      and coming back to a toolbar whose stop is not `start`. In the open list
      a digit is only a visit's last key, and a list open for over 2s that
      shows what it must is closed by Escape: it covers the controls, which
      `controlsReachable` allows for 2s.
    - Properties (`toolKeyProperties.ts`): all of 3a.5's but its
      `speedMatches`, and 3a.7a's `focusMatches` and `helpMatches`; within 1s
      of each move of the toolbar's watch exactly its stop has tabindex 0, has
      the focus while the watch says so, and shows only its own tooltip when
      it should (`toolbarFocusMatches`); within 1s of each key on Speed and
      each arrival the menu says the speed chosen and, when open, lists the
      eleven speeds with the lit one focused and ringed and only the chosen
      one selected (`speedMatches`).
    - Found on the way: B58 (a slider key after Next, Previous or Pause can do
      nothing).
    - Not covered: Shift+Tab and any key with a modifier (Bombadil's
      `PressKey` has none); two digits in quick succession in the Speed menu;
      keys on a drawing (3a.7c); the header and Share (3a.7d, `crumbs-header-keys`); the phone (3a.8);
      index drift (3c).
    - Run it as an eighth `bombadil-crumbs` matrix entry
      (`crumbs-toolbar-keys`), for 90s, as every button from every place on
      both kinds of stages and every key on Speed need several games in one
      run.
  - **3a.7c. Keys on a drawing.**
    - The spec plays the array crumbs by keys as 3a.7a's does, with one camera
      watch per drawing beside 3a.7a's readers: the run reader and the focus
      and help moved to `keyReader.ts` (`keyExtractor.ts` keeps its cell), and
      3a.7a's properties to a factory, `keyRules.ts`. 3a.7a behaves as before.
    - `cameraWatch.ts` (pure) follows a drawing's camera, the inline style of
      its svg (`translate(Xpx, Ypx) scale(S)`). On arrival, after Run, a swap
      or `0` the client places it (following); once a zoom or pan key moved
      it, it must show exactly where the keys left it (moved), through every
      step of a run and its end by Skip. `=` and `-`
      zoom by 1.2 about the stage's centre, held to at most 3 and at least the
      smaller of 0.3 and the scale it had; w, a, s and d pan by 40px. A key
      pressed from following while a run plays may start from a place a step
      later than the state before showed (guessed); the next views seen say
      which, a later place only when the caption says within two states that
      the run did go a step on. A key so judged by the page earns no word.
    - `cameraFit.ts` (pure) says whether a following drawing at rest is fitted:
      the box round its visible shapes centred in the stage within 2px, at
      scale 1.25 or as large as leaves 5% of the width (at most 56px) free at
      the left and right or 8% of the height (at most 56px) at the top and
      bottom; after a run 1% of the stage more (B56).
      While a run plays it asks only that a following drawing is inside its
      stage.
    - `cameraKeys.ts` (pure) says what a key does: on a drawing a camera key
      moves it, Tab goes on, any other key does nothing (`deadDrawing`);
      elsewhere a camera key does nothing (`deadCamera`) but on Speed, where a
      digit chooses a speed (3a.7b's).
    - The page (`cameraPage.ts`): each drawing's view from its style, its
      stage's box, the box round its visible shapes (chosen as the client's
      `stageBounds.ts` does) and whether the picture is where the style says
      (the computed transform within 0.5px and 0.002; a key's glide takes
      420ms). A tree draws nothing before a run, so the client leaves it
      unplaced, with no view; that is right then.
    - The extractor (`cameraExtractor.ts`) acts each state with the key first
      (with the focus and the views of the state before), then Run, a swap or
      an arrival puts both drawings back to following, then each watch sees
      the view shown. A drawing the keys moved must leave that place at a refit
      (`viewToLeave`), also while the run plays, unless it is fitted right there
      (a tree that grew may be).
      Its words (`cameraWords.ts`): each camera key on one and
      two stages and before a run, while it plays and once over; `second`,
      `limit:in`, `limit:out`, `refit:run`, `refit:swap`,
      `refit:second` (a Run with the second drawing moved), `refit:key`,
      `held:step`, `held:end`, `other`; each dead key on a moved drawing; each
      camera key where it does nothing, and where (a slot, the header, the
      toolbar, Run, Skip, the help), only when a wrong move would show: with a
      drawing moved, or for all but `0` with one fitted at rest.
    - The generator (`cameraActions.ts`, `cameraPlan.ts`) plays the array
      crumbs, one-stage and two-stage ones in turn, by keys alone. Before a
      Run it visits a drawing (on two stages often both) for 2 to 6 keys,
      presses camera keys on the way where they do nothing, now and then
      swaps by keys after a move (once or twice) and runs by Enter or Space;
      while the try runs it Tabs round to a drawing for 1 to 5 keys, lets the
      run play 1.5s to 3.5s with the drawing moved, presses camera keys on the
      way to Skip, now and then `0` on the drawing, and Skip; until a Run found
      the second drawing moved, a key moves it right before Run; after a try and once over it visits a drawing
      too. A zoom is now and then pressed until its limit and once more. No
      camera key comes within 300ms of a refit, and no key but Tab unless the
      page has the focus where the watch says. Share and the header are
      Tabbed across, never pressed by Enter or Space. What is owed weighs most.
    - Properties (`cameraProperties.ts`): all of 3a.7a's; within 1s of each
      key on a drawing, dead camera key, Run, swap or arrival every drawing
      shows the view its watch says (`cameraMatches`) and its picture is
      where its style says (`cameraGlides`); within 1s of each move of the
      cameras or the run a following drawing at rest is fitted, and one while
      a run plays inside its stage (`cameraFits`); a camera seen right since the last such move never goes
      wrong without one (`cameraHolds`). `gameGoesOn` counts a camera key as
      something happening.
    - Not covered: `+` and the number pad's + and - (Bombadil's `PressKey`
      has no modifiers and does not know those keys; `=` and `-` are
      pressed); Shift+Tab; the header and Share (3a.7d, `crumbs-header-keys`); the mouse on a
      drawing (3a.7e); a moved drawing with the playback toolbar's buttons and
      in a replay; a run that ends by itself with a drawing moved (at 1x one
      takes over a minute; 3a.7e's);
      the phone (3a.8); index drift (3c).
    - Run it as a ninth `bombadil-crumbs` matrix entry
      (`crumbs-drawing-keys`), for 90s, as every camera key on both kinds of
      stages, before, during and after a run, needs several games in one run.
  - **3a.7d. The header and Share by keyboard.** (Done in #234.)
    - The spec plays the array crumbs by keys as 3a.7c's does and turns to
      the header and Share. Its cell (`headerKeyReader.ts`) joins the readers
      of 3a.7c, 3a.6 and 3a.4, each moved out of its extractor so it is
      shared, not copied: `cameraReader.ts` (`cameraExtractor.ts` keeps its
      cell) and its properties `cameraRules.ts`; `headerReader.ts`
      (`headerExtractor.ts` keeps its cell) and `headerRules.ts`; Share and the
      stand-in, `shareReader.ts` (out of `endExtractor.ts`) and
      `shareRules.ts`. The header reader takes a hook for a key's toggle and
      About event; the keys reader passes on `finishedOf` and says when a key
      asked to leave (`runReader.ts`, `KeyHooks.leaves`), so `staysOnPage`
      counts it as a way out and a key that leaves unasked still fails. The
      generator's camera steps moved to `cameraSteps.ts`, shared with
      `cameraActions.ts`. 3a.2 to 3a.7c behave as before.
    - `headerKeys.ts` (pure) says what a key does by the focus, the stops and
      About's watch of the state before: a Tab onto About opens its tooltip
      and a Tab off closes it; Enter or Space on Go back leaves, Enter on the
      home link leaves (Space there does nothing), Enter or Space on About
      opens or closes it, on the theme toggle switches the theme and on Share
      shares; Escape closes an open About and does nothing elsewhere; Left and
      Right do nothing on any of the five. `aboutWatch.ts` learns the four
      key events, open by key.
    - `leaveWatch.ts` (pure) says where a way out by key must lead: `/`, with
      React Router's `history.state.idx` one less (Go back with an index
      above 0) or one more (Go back with 0, the home link always).
    - The cell acts each state with the key first, by the watches of the state
      before; a toggle by key counts as a click everywhere (the theme check,
      the recolour compare, `theme:<moment>:<stages>`). The days finished live
      in its closure (kept when a game ends, forgotten on `startOver`): the
      generator never reloads, so the page stays one document. Its words: each
      key's (`key:<stop>:<key>`, `dead:<stop>:<key>`, `about:tabOn`,
      `about:tabOff`, `about:opens`, `about:closes`, `about:escape`),
      `themeMoved:<idle|run|over>` (a switch with a drawing moved away from its
      place and shown right), `left:goBack:back`, `left:goBack:push`,
      `left:home`, `leaveAt:<goBack|home>:<ready|run|over>`, `came:fresh`,
      `came:over`, and Share's (`share:<mode>`, `turn:<note>><mode>`,
      `note:<from>><to>`); every one of them (`headerKeyWords.ts`, `ALL_WORDS`)
      is owed.
    - The generator (`headerKeyActions.ts`, `headerKeyPlan.ts`) presses keys
      only on /crumbs, no Click and no MouseDrag there. It asks for a crumb by
      a way out by key, `startOver` on /, and comes back by Back, Forward or a
      landing link, so Go back is pressed with index 0 and above. Before a try
      it presses dead keys on Go back and the home link, uses About (a Tab on,
      one to three of Enter, Space, Escape and an arrow, a Tab off now and then
      while open), the theme by Enter or Space (now and then twice, now and
      then a dead key there), moves a drawing by one or two camera keys and
      goes round to the theme with it moved, and before the first Run now and
      then leaves and comes back to the same fresh game; then Run. While the
      try runs it does the same, lets the run play a little after a switch,
      then Skip, or in the first try now and then leaves (and starts over).
      Once over it does the same, then Share by Enter or Space one to five
      times with the stand-in the turn of the note owes, dead keys on Share
      (with a stand-in in place on which a Share would show, the only place a
      key on Share earns its word), and now and then leaves and comes back to
      the same game (a dated one over, up to three times while a word of a
      finished game is owed, as the note is gone then; an undated one fresh).
      While such a word is owed it turns to nothing "now and then", only to
      what is owed, so a slow machine finishes enough games. While Go back from
      history index 0 is owed, that is the way out taken there. The first
      action of each arrival places a stand-in for the clipboard
      (`placeClipboard`); Share is pressed only while one is in place and the
      page has the focus on it. A theme key at rest waits for the stages to
      rest (at most 1.5s).
    - Properties (`headerKeyProperties.ts`): all of 3a.7c's, the header
      spec's four (`themeMatches`, `themeOnlyRecolours`, `aboutMatches`,
      `headerReachable`), `shareWorks`, and within 1s of each way out by key
      the page is on / with the index it must have (`leavesMatch`). A theme
      switched with a moved drawing must leave it where it is
      (`cameraHolds`). `gameGoesOn` counts every press on the header or Share
      and every stand-in as something happening.
    - Found on the way: B59 (a finished tree crumb comes back drawn a little
      too small), taken by the allowance of B56, which now leaves the arrow
      heads in the defs out of a drawing's outer box.
    - Not covered: Shift+Tab; the keyboard on /; the phone (3a.8); index
      drift, and coming back to a dated game with 1 or 2 tries (3c), which
      the run watch does not know, so a way out during a try starts over
      before it comes back; About opened by the pointer and then used by
      keys; the mouse on a drawing (3a.7e).
    - Run it as a tenth `bombadil-crumbs` matrix entry
      (`crumbs-header-keys`), for 90s, as the theme in every moment on both
      kinds of stages, every way out and back and every turn of the share
      note need several games in one run.
  - **3a.7e. The mouse on a drawing.**
    - The spec plays the array crumbs by mouse alone (no `PressKey`, only
      `Click`, `MouseDrag`, `ScrollUp`, `ScrollDown`, `startOver`,
      `dropSelection`, `Reload`, `Back` and `Wait`) with one camera watch per
      drawing beside 3a.3's `createRunReader`.
    - `cameraWatch.ts` (pure) adds `WHEEL_RATE = 0.0015`, `pannedBy`,
      `zoomedAround`, and `dragged` / `wheeled` events to `cameraTransition`
      (3a.7c and 3a.7d behave as before). A drag pans by exact `(dx, dy)` in
      screen pixels; a zero-delta drag or plain click leaves a following
      drawing following (`returnTo: 'auto'`). A wheel turn zooms by
      `exp(-deltaY * 0.0015)` around `(point.x, point.y)` in stage coordinates,
      held to `[min(0.3, scale), 3]`, and stops following even at a limit. From
      following while a run plays, a drag or wheel starts as `guessed` and
      settles to `moved` on the next seen view.
    - `mouseEvents.ts` (pure) classifies each `MouseDrag`, `ScrollUp`,
      `ScrollDown` and `Click` against the stages and any open Speed listbox of
      the state before: a drag starting inside a drawing (flagging `outsideEnd`
      when released past the stage edge and `ontoOther` when released over the
      other drawing, exercising `setPointerCapture`), a wheel over a drawing
      (with stage-local `point`), a plain click on a drawing, or a dead
      drag/wheel starting outside every drawing (which must move nothing).
      Actions inside an open Speed listbox are ignored as camera moves.
    - `mouseExtractor.ts` wraps `createRunReader()` with per-drawing
      `CameraWatch` tracking, `readCameras`, `fitDifference` /
      `outsideDifference`, `data-dragging` release checks, a check that no
      mouse action on or beside a drawing leaves the page, and
      `held:natural:one` / `held:natural:two` tracking when a 5× run finishes
      by itself with a drawing moved. The page has no room to scroll at
      1280×800, so `wheelNote.ts` reads whether the client kept each wheel turn
      on a drawing from the page (`preventDefault`). A click on a following
      drawing earns `click:stillFollows` only when it came during a run and the
      drawing, left alone, is fitted anew at the run's end; one before the
      first run, where the drawing must not move, earns `click:standsStill`.
      Its 34 words live in `mouseWords.ts` (`ALL_WORDS`):
      `drag:{one,two,idle,run,over,outside,across}`,
      `wheel:{in,out}:{one,two,idle,run,over}`, `wheel:offCentre` (at least
      60px from the stage centre), `second`, `other`, `limit:{in,out}`,
      `refit:{run,swap,second}`, `held:{step,skip,natural:one,natural:two}`,
      `click:stillFollows`, `click:standsStill`, `deadDrag`, `deadWheel` (only a
      turn that would have zoomed a drawing) and `wheel:kept`.
    - The generator (`mouseActions.ts`, `mousePlan.ts`, pure) plays one-stage
      and two-stage array crumbs in turn, prioritising non-`'long'` templates
      while natural 5× runs are still owed. It clamps all coordinates inside
      the viewport, performs drags (inside, outside the stage edge, and across
      onto the other drawing), wheels (in, out, off-centre, and to the 0.3 / 3
      limits plus one past), plain clicks on a following drawing before the
      first run and during a run (not moved again until it ends), dead drags
      from outside onto a drawing, dead wheels outside drawings, mouse swaps
      after moves, and 5× runs left to end by themselves with a drawing moved
      on both one and two stages. A run is skipped only when its step has not
      changed for 12s, so a false 5× fails `fastRunEnds`. A drag may select
      text, which Linux would drag on the next press (3a.6), so a selection is
      dropped first. What is owed weighs most.
    - Properties (`mouseProperties.ts`): all 12 of `runPropertiesOf` plus
      `cameraMatches`, `cameraGlides`, `cameraHolds`, `cameraFits`,
      `dragReleases` (`data-dragging` never stays set after release) and
      `wheelStaysPut` (a wheel turn on a drawing is kept from the page).
    - Found on the way: B60 (panning a drawing highlights its labels).
    - Not covered: touch/pinch gestures (phone layout is covered in 3a.8e);
      middle- or right-button drags (Bombadil `MouseDrag` uses the primary
      button); wheel zooms while actively dragging; `linked-list-index-drift`
      and saved tries across reloads (3c).
    - Run it as an eleventh `bombadil-crumbs` matrix entry
      (`crumbs-drawing-mouse`), for 90s.
  - **3a.8. The phone, in five steps.** At 390x844 the page is one column,
    about 945 to 1410px tall, so the slots, Run and the score are never all on
    screen. The specs of 3a.1 to 3a.7e are run again at that size, with all
    their properties, once their generators can scroll to a control; what
    only a phone shows gets properties of its own. Touch and pinch are not
    covered (Bombadil has no such action), nor are the keyboard specs, as
    a phone has no keyboard.
  - **3a.8a. Playing on a phone.** The running spec at 390x844: a control off
    screen is scrolled to before it is clicked, the score strip only a phone
    shows is right, and Run scrolls the drawing into view.
    - `scrollWatch.ts` (pure) follows where the page rests, whether a wheel
      turn on the 16px gutter with room to go was sent and the page has not
      moved that way yet, and whether it moves (still again after 100ms at one
      place). `reach.ts` (pure) keeps a click wanted off screen with its place
      in the page and scrolls toward it, aiming for the middle of the window,
      until it can be clicked; `runnerDifference` tells whether the drawings
      and the playback toolbar are in view. `stripChecks.ts` (pure) checks the
      strip: the big readout's value, `/ goal`, the star or cross, for
      quicksort the Step card's comparison (true to itself), and `n left`.
    - `reachPage.ts` gives `reachTarget` (clickTarget on screen; above or below
      the window, up to 860px wide, the off-screen centre when scrolling can
      reach it; in a wider one a control off screen is a fault), used for
      the slots, Run, Skip, the Speed trigger, Go back, the home link and, when
      none is on screen, the landing page's links to /crumbs above the window
      (that page may come back scrolled down: B61), and the runner's box;
      `stripPage.ts` reads the strip and the Step card. `phoneReader.ts` adds
      them to `createRunReader`: `scroll`, `scrollAsk`, `scrollStuck`,
      `runScroll`, `runnerDifference`, `stripDifference`, `stripUnlike`, and
      `waitFor: 'scroll'` while the page moves or the runner is not yet in view
      after Run, so no click is sent while it moves. `runScroll.ts`
      (pure) keeps what became of a run's own scroll. At 1280x800 the pages
      fit, or overflow by at most 12px with the keyboard help open, no wheel
      is turned beside a drawing, and there is no strip, so the desktop specs read as
      before.
    - The generator (`reachActions.ts`) scrolls to a click off screen with
      wheel turns on the left gutter, never a drawing, then clicks it. It aims
      for what is rare on a phone: the Speed menu off screen (upset, at the
      top), a way out off screen, a frozen slot off screen while two drawings
      play, and a quicksort run let go to its comparison.
    - Properties: all 12 of `runPropertiesOf` plus `pageScrolls` (the page
      moves within 1s of each gutter wheel turn), `runShown` (within 2s of Run
      the runner is in view), `stripMatches` (within 2s of each move) and
      `stripAgrees` (in every state the strip says what the cards say; a
      comparison is gone with the next step, so a check that waits misses it).
      Words: `scroll:{up,down,running}`, `reached:{slot,run,skip,speed,leave}`,
      `runShown:scrolled`, `strip:{goal,missed,none}`, `strip:comparison`.
    - Run it as a twelfth `bombadil-crumbs` matrix entry
      (`crumbs-running-phone`, `--viewport phone`), for 90s.
  - **3a.8b. Swapping, the end and Share on a phone.** The swapping and ending
    specs at 390x844, each with all its properties.
    - The swapping spec runs unchanged: the slots are at the top of the page,
      so all of them are on screen, in one row or, for upset's 14 numbers, two.
    - In the ending spec Share is read with `reachTarget` (`endPage.ts`), and
      the generator (`endActions.ts`) scrolls to any click off screen first
      (`reachActions.ts`, 3a.8a). With one drawing Share is on screen from the
      top of the page; with two it is below the window until scrolled to.
      `Copied!` stands beside it; the longer `Couldn’t copy — try again.` takes
      the line below.
      A game just ended is still scrolled to Share, so the first with two
      drawings is likely reloaded, which brings it back at the top.
    - Properties: the ending spec gains 3a.8a's `pageScrolls`, `runShown`,
      `stripMatches` and `stripAgrees`, so the strip is also checked once the
      game is over: `0 left`, the big readout's value (the last run's, not the
      best try's) and the star or cross. At 1280x800 they hold as in the
      running spec. Words: 3a.8a's, `reached:share` and
      `strip:over`.
    - Not covered: the playback toolbar (3a.8c), the header (3a.8d), and the
      strip while swapping, which the running and ending specs check.
    - Run them as a thirteenth and a fourteenth `bombadil-crumbs` matrix entry
      (`crumbs-swapping-phone`, `crumbs-ending-phone`), for 90s each.
  - **3a.8c. The playback toolbar on a phone.** The playback spec at 390x844,
    with all its properties: the buttons, the slider and the Speed menu, each
    scrolled to when it is off screen.
    - With the page at its top only upset's toolbar lies below the window (its
      buttons at 831 to 871px, its slider at 895px); the open Speed list fits
      in all. Run scrolls the toolbar into view, so the generator scrolls away
      again: before a move in upset it goes to the top of the page, always
      until the move's control was scrolled to once, then now and then. On a
      phone upset is the first crumb played.
    - The thumb moves while a run plays, so a click on the toolbar is not kept
      while the page scrolls, as one on a slot is (`reach.ts`): `playReach.ts`
      (pure) says where the part lies that the next act uses, the page is
      scrolled there, and the act then chooses its place. `playPage.ts` reads
      the buttons, the slider and the Speed menu's trigger with `reachTarget`
      and `scrollsTo` (`reachPage.ts`), so off screen on a phone they count as
      reachable, and in a wider window as a fault. The Speed menu's trigger must
      now be reachable while a run is loaded too, on the desktop as well.
    - Properties: all of 3a.5's plus 3a.8a's `pageScrolls`, `runShown`,
      `stripMatches` and `stripAgrees`, so the strip is also checked while a
      run is paused and in the replay after it. Words: 3a.8a's,
      `reached:toolbar` (its buttons), `reached:slider`, `reached:speed`.
    - Not covered: the header (3a.8d); drags by touch.
    - Run it as a fifteenth `bombadil-crumbs` matrix entry
      (`crumbs-playback-phone`), for 120s: a try takes longer on a phone, as
      upset is always played and scrolling takes time.
  - **3a.8d. The header on a phone.** The header and loading specs at 390x844,
    with all their properties: the theme, About and the ways out, from a page
    scrolled down too.
    - In the header spec (`headerPage.ts`), `spotOf` reads the toggle, About
      and Go back with `reachTarget` (`reachPage.ts`), so off screen above the
      window on a phone they count as reachable, and in a wider window as a
      fault. `readAbout` passes `window.scrollY`, and `aboutWatch.ts` checks an
      open About tooltip against document top when its button has scrolled
      above the window (still enforcing horizontal bounds, placement below its
      button, and window bottom).
    - `headerReach.ts` (pure, unit tested) keeps a pending header action while
      scrolling the header back onto screen on a phone (`headerReachTransition`,
      `headerScrollDocY`), picks a safe gutter origin off every drawing for the
      About hover drag (`hoverOrigin`), and decides when to scroll down on a
      tall crumb before leaving (`shouldScrollDownBeforeLeave`).
      `headerActions.ts` scrolls the header back onto screen before clicking
      the toggle, About, Go back or the landing toggle, or hovering About;
      `headerReader.ts` records `scrolled:{theme,about,hover,goBack}` and
      `about:scrolled`.
    - In the loading spec (`loadExtractor.ts`, `loadActions.ts`), phone scroll
      tracking uses `scrollWatch.ts` and `reachPage.ts` with `reaching`
      (`reachActions.ts`) so off-screen Go back, home and landing links (B61)
      are scrolled into view before clicking. On a tall crumb it scrolls down
      first (always while `reached:goBack` or `reached:home` is owed, then
      35% of the time) before leaving through a header link.
    - Properties: `crumbs-header` adds 3a.8a's `pageScrolls`, `runShown`,
      `stripMatches` and `stripAgrees` alongside its four header properties;
      `crumbs-loading` adds `pageScrolls`. At 1280x800 both behave as before
      with zero wheel turns.
    - Not covered: touch gestures; the drawings on a phone and turning it
      (3a.8e).
    - Run them as a sixteenth and a seventeenth `bombadil-crumbs` matrix entry
      (`crumbs-loading-phone` for 60s, `crumbs-header-phone` for 120s).
  - **3a.8e. The drawings on a phone, and turning it.** The mouse spec at
    390x844, with all its properties, where a wheel turn beside a drawing
    scrolls the page and one on it does not; and a window turned to 844x390
    and back, or narrowed to 320x844, where every following drawing is fitted
    again and every moved drawing holds its place.
    - `mousePhone.ts` (pure, unit tested in `mousePhone.test.mjs`) holds the
      three phone sizes (`390x844` portrait, `844x390` landscape, `320x844`
      narrow), chooses turns (`nextPhoneSize`, `shouldResize`: always returning
      to portrait after landscape or narrow, never resizing on desktop),
      scrolls off-screen drawings into view (`drawingScrollDocY`), watches two
      states after a drawing wheel turn so `window.scrollY` stays put
      (`wheelScrollTransition`, emitting `wheel:noPageScroll` when the page had
      room to scroll), and picks dead-wheel directions beside a drawing that
      both scroll the page and would zoom a drawing (`deadWheelDelta`).
    - `mouseExtractor.ts` handles `SetViewport` (bumping `cameraMove`, leaving
      moved cameras untouched, and recording `resize:{landscape,portrait,narrow,
      moved,two}` once `cameraMatches`, `cameraFits`, and `cameraGlides` all
      hold at the new size) and combines `wheelNote.ts` with
      `wheelScrollTransition` under `wheelStaysPut`.
    - `mouseActions.ts` and `mousePlan.ts` wrap phone clicks with `reaching`,
      scroll off-screen drawings into view before dragging, wheeling or
      clicking them, start dead drags/wheels in the safe left gutter
      (`wheelFrom`), and schedule `SetViewport` turns at rest before and after
      moves.
    - Properties: all 18 of `3a.7e` plus 3a.8a's `pageScrolls`, `runShown`,
      `stripMatches` and `stripAgrees`. At 1280x800 desktop `crumbs-drawing-mouse`
      behaves as before with zero `SetViewport` actions and zero gutter scrolls.
    - Found on the way: B63 (on a landscape phone at `844x390`, the 373.5px
      Speed menu overflows the 390px-tall window with no scroll container,
      leaving `1.5×`–`5×` off screen; temporary generator gate turns back to
      portrait before opening the Speed menu).
    - Not covered: touch/pinch gestures (Bombadil has no touch action);
      `linked-list-index-drift` and saved tries across reloads (3c).
    - Run it as an eighteenth `bombadil-crumbs` matrix entry
      (`crumbs-drawing-mouse-phone`, `--viewport phone`), for 120s.
- **3b. Array and tree templates (six templates, single and dual stages).**
  - Guided `CrumbArray` click-swap and keyboard-swap actions (`templatePlan.ts`,
    `templateActions.ts`) covering all six templates:
    `quicksort-most-comparisons`, `bubble-exact-passes`,
    `insertion-beats-merge`, `avl-most-rotations`, `bst-forced-order`
    (including `TargetTree`), and `upset-bst-beats-avl`, purposefully driving
    both solved/goal and missed/tie tries (including high-scoring missed tries
    so `ScoreCard` `Highest` never counts an unsolved try).
  - Pure drawing, readout and dual-sync checks (`templateDrawChecks.ts`,
    `templateReadoutChecks.ts`, `templatePage.ts`, `templateExtractor.ts`,
    `templateProperties.ts`, reusing `shared/svgGeometry.ts`,
    `visualiser/sortingChecks.ts`, `treeChecks.ts`, `avlChecks.ts`, and
    `crumbScores.ts`'s `bstPreorder`/`avlPreorder`):
    - `drawingsValid`: bar heights follow their numbers (strictly monotonic and
      `sqrt(|value|)` ratio), valid pointers, baseline/spacing/sortedness at
      rest, mid-run multiset preservation, and exact settled BST/AVL structure
      and preorder match.
    - `targetTreeMatches`: `<figure aria-label="Target tree">` caption and
      reconstructed pill-and-edge SVG match `crumb.targetTree` on
      `bst-forced-order`, and is absent on the other five templates.
    - `readoutsValid` & `readoutsMonotonic`: live readouts stay finite, follow
      template rules (`Margin === AVL - BST`, bubble `passes <= n - 1` and
      `swaps > 0 => passes >= 1`), match dual-stage `<section>` header counts
      within 1s of each move, and never decrease during uninterrupted forward
      play.
    - `dualStagesSynced`: both stages of `insertion-beats-merge` and
      `upset-bst-beats-avl` rewind to 0 together and advance together mid-run.
    - `endScoreMatches` (plus all playback, running, phone, and shared default
      properties including `noInvalidSvgGeometry` and `noHorizontalOverflow`):
      `ScoreCard` `Highest`, badge, miss reason, and chips stay consistent
      across all three tries.
  - Run as the nineteenth and twentieth `bombadil-crumbs` matrix entries
    (`crumbs-templates` on desktop and `crumbs-templates-phone` at `390x844`),
    for 120s each.
- **3c. `linked-list-index-drift`, `localStorage` persistence and failures.**
  - **3c.1. `linked-list-index-drift` and `OperationBuilder`.**
    - Guided `OperationBuilder` actions (`driftPlan.ts`, `driftActions.ts`,
      `driftCustom.ts`) exercising insert & delete operations, boundary indices,
      invalid draft hints (`Delete takes an index from 0 to 3.`), mid-queue
      out-of-range delete invalidation after removal (`data-invalid="true"` and
      disabled `Run`/`Add operation`), empty-list delete hints, single-op
      removal, `Clear operations`, Enter-to-add, and all three try outcomes
      (`unsolved` cost 1 miss, `costly` cost 14 solved above goal, `cheap` cost
      5 solved `<=` goal 6 ⭐) in alternating orders to verify lower-wins
      `Lowest` scoring.
    - Pure checks (`driftChecks.ts` + `.test.mjs`, `driftPage.ts`,
      `driftExtractor.ts`, `driftProperties.ts`, `crumbs-index-drift.ts`):
      `editorMatches`, `readoutsValid` (`Cost === Operations + Nodes walked`,
      finite bounds), `readoutsMonotonic` (forward play), `drawingValid`
      (reusing `linkedListChecks.ts` markers, settled chain geometry, exact
      start/final values, and bounded fade deadline), `scoreMatches` (lower-wins
      `Lowest`, chips, goal nudge, end message, `Share`, phone strip), plus
      `triesNeverPast3`, `controlsReachable`, `staysOnPage`, `noAlerts`,
      `gameGoesOn`, `pageScrolls`, `runShown`, and all shared defaults.
    - Run as the twenty-first and twenty-second `bombadil-crumbs` matrix entries
      (`crumbs-index-drift` on desktop and `crumbs-index-drift-phone` at
      `390x844`), for 90s each.
  - **3c.2. `localStorage` persistence, cross-tab sync, and storage failures.**
    - Pure persistence checks, scenario plans, driver, and discriminated-union
      reducer (`persistChecks.ts` + `.test.mjs`, `persistPlan.ts` + `.test.mjs`,
      `persistWatch.ts` + `.test.mjs`, `persistDriver.ts` + `.test.mjs`,
      `persistCustom.ts`, `persistPage.ts`, `persistExtractor.ts`,
      `persistActions.ts`, `persistProperties.ts`, `crumbs-persistence.ts`)
      driven against an independent `sessionStorage` ledger across five
      curated scenarios:
      1. **Mid-game & mid-run reloads (`mid-reload`):** seeds yesterday
         (`2026-10-02`) for a 1-day streak, completes try 1 and reloads
         mid-game, swaps to the goal arrangement (`34 ⭐`), clicks `Run`,
         verifies `storageMatches` persists exact arrangements/scores/summary
         into `localStorage` while the run is active, reloads **mid-run** to
         verify no extra try is granted, and completes try 3 to confirm streak
         progression (`1 day 🔥` → `2 days 🔥`).
      2. **Cross-tab `StorageEvent` sync (`storage-sync`):** swaps locally
         first, dispatches a mid-game `StorageEvent` verifying `Updated from
         another tab.` preserves the in-progress local edit, then dispatches a
         completed 3-try `StorageEvent` verifying frozen slots and restored
         final arrangement.
      3. **Cross-tab `BroadcastChannel` live sync (`channel-sync`):** posts
         real `BroadcastChannel('crumbs')` `run`, `playback: finish`, and
         `result` messages without writing `localStorage`, verifying direct
         result delivery within 1.5s (`broadcastResultDelivered`, below the 3s
         storage fallback) and zero client writes (`noFollowerSave`).
      4. **Corrupted & full `localStorage` (`storage-failures`):** alternates
         unparseable JSON and malformed-schema JSON on reload (zero uncaught
         errors), then injects `QuotaExceededError` on `crumbs.history` writes
         to verify the save-failure alert (`Couldn’t save progress to this
         browser.`) appears alongside the scored try and clears on clean reload.
      5. **`/api/crumbs` `404`/`503` recovery (`api-recovery`):** verifies the
         `unavailable` and `unreachable` notices and recovers to a playable
         crumb via clicking `Try again` with zero uncaught errors.
    - A restored page must really show its slots, its comparisons must be the
      last try's until the next swap (but see B66), and the generator does not
      go on while a check is open or a needed control is blocked. No scenario
      leaves `/crumbs`, so any other page fails `staysOnPage`.
    - Properties: `crumbShown`, `stateMatches`, `storageMatches`,
      `broadcastResultDelivered`, `noFollowerSave`, `triesNeverPast3`,
      `runMovesOn`, `runCompletes`, `skipCompletes`, `controlsReachable`,
      `staysOnPage`, `gameGoesOn`, `pageScrolls`, `runShown`, plus all six
      shared defaults.
    - Run as the twenty-third and twenty-fourth `bombadil-crumbs` matrix
      entries (`crumbs-persistence` on desktop and `crumbs-persistence-phone`
      at `390x844`), for 120s each.

**Done when** all seven Crumbs templates plus reload and error states pass
Bombadil runs on desktop and phone, and `.github/workflows/bombadil.yml` covers
visualiser, debugger, and crumbs end-to-end.

---

## Bugs discovered by Bombadil

Deferred client bugs found during coverage work (with repros, root causes and
any temporary action-generator gates to remove when fixing them) are tracked in
[`docs/bombadil-findings.md`](./bombadil-findings.md).
