# Bugs discovered by Bombadil

Deferred client bugs found while building Bombadil coverage across `structs.sh`.
Fix these in a dedicated follow-up phase after Bombadil coverage finishes. Each
fix must include before/after verification videos proving reproduction and fix,
and remove any temporary action-generator workaround recorded below.

- **B1. In-flight `createTree`/`load` fade-in resurrects hidden edges/nodes.** (Fixed in #309.)
  - **Found by:** `bstSettledTreeValid` (`1c.1`, 2/3 live runs on `/visualiser/binary-search-trees` and `/-1-2-3`).
  - **Repro:** Click `New binary search tree` (or load a tree), then within 400ms run `Rotate right`/`Rotate left`/`Delete` on a node with a child and skip/finish playback before the 400ms fade ends. A permanent `opacity: 1` stub edge (`DEFAULT_STUB_X = 32`, `lineDiffY = 75`) reappears pointing at empty space. The same `load()` 400ms fade-in race also occurs on `/visualiser/linked-lists` (reloading and running `Delete at index 6` → `Skip to end` before `GraphicalLinkedList.load()`'s fade finishes resurrects the deleted node at `opacity: 1` on top of its successor, observed in PR #267 CI).
  - **Root cause:** `VisualiserController.doOperation` calls `this.finish()` on `currentTimeline` only, not element-owned `svg.js` timelines from `BSTCreateAnimationProducer.createTree` / `load` / `addBlock` (unlike `session.retheme`, which calls `finishDrawing(this.target)` first). Also affects linked lists, AVL, and sorting (`Add values` → immediate sort, which shows once the slider is dragged back).
  - **Fix:** `VisualiserController.doOperation` ends every shape's own fade (`finishDrawing`) before the operation draws anything. An operation that is refused leaves the fade alone. The gate in `treeActions.ts` is gone, and the BST, AVL and linked list specs now also run an operation partway through the fade (`newThenRun`).

- **B2. Merge sort row-2 drops and Quick sort end pointers clip outside the stage mid-step.** (Fixed.)
  - **Found by:** `sortingActiveBarsInView` pre-PR audit (`1d.2`).
  - **Repro:**
    - *Merge sort:* Open `/visualiser/sorting-algorithms` on a `390x844` phone (7 bars, tallest near 99) or desktop (10 bars), run Merge sort, and observe or pause during a `moveDown` step before the step ends. The highlighted bar drops by `maxBarHeight + 42` below the `354px` phone stage (~448px) before `Stage` refits on the next step change (and stays clipped indefinitely if paused mid-step).
    - *Quick sort:* On a `390x844` phone (7 bars), run Quick sort when the pivot lands at index `0` or `len - 1`; `initialisePointers` places `j` at index `-1` (left edge ~`-11px`) or `i` at index `len` before the step finishes and `Stage` refits.
  - **Root cause:** Neither `SortsMergeAnimationProducer` nor `SortsQuickAnimationProducer` overrides `stepBounds` (unlike linked list, BST, and hash table), so `Stage.tsx` only refits on step changes from already-visible geometry instead of zooming out ahead of the drop row and `-1`/`len` pointer positions.
  - **Fix:** `SortsAnimationProducer` now exposes `setTargetBounds` / `stepBounds`, and Merge sort (`mergeSortBounds`) and Quick sort (`quickSortBounds`) stamp a run-level envelope covering the drop row and `-1`/`len` pointers before producing steps so `Stage.tsx` zooms out once at step 0 and fits back on completion. The temporary `isAffectedByMissingSortStepBounds` gate in `bombadil/visualiser/sortingProperties.ts` and `sortingViewportChecks.ts` is gone, so `sortingActiveBarsInView` now checks all five sorts strictly while playing and paused.

- **B3. The debugger console prints a `gcc` line for a file that was never compiled.** (Fixed in #290.)
  - **Found by:** `2a.1` probe runs on `/debugger`.
  - **Repro:**
    - *Mid-compile:* open one file, click `Compile`, and select another file before the session starts. The console prints `gcc -g <second file> -o a`, although the first file was compiled and is the one being debugged.
    - *During a session:* start a session, then select another file. The console prints a second `gcc -g <second file> -o a` line, although nothing was compiled.
    - *Onboarding restart (fixed in #248):* restarting the tour now preserves the file during compilation. The test still requires the session command to appear.
    - *Half-typed line (`2b.3`):* type into the console during a session (or at the prompt after it), then select another file. The half-typed line is cleared from the input.
  - **Root cause:** the effect in `Console.tsx` that prints the `gcc` line depends on `currFocusFilePath` as well as `isSessionActive`, and reads the selected file rather than the file the session was started with. The same effect resets the console's input, so selecting a file also loses a half-typed line.
  - **Fix:** the page remembers which file was compiled, and prints its `gcc` line once, when the session starts. Selecting a file no longer touches the console. `sessionCommandMatchesProgram`, `fileCompiles` and the typed-line checks now hold after a file switch.

- **B4. Undo in the editor brings back the previous file's code and saves it into the open file.** (Fixed in #257.)
  - **Found by:** `2a.2` probes on `/debugger`. `editorShowsOwnCode` caught the previous file's source.
  - **Repro:** Open file A, then file B, then press `Ctrl/Cmd+Z` in the editor. The editor shows A's code, and A's code is saved over B in `localStorage` (B's code is lost). Pressing undo right after opening the first file empties that file. Ace may also merge a file load with an edit made straight after it, so one undo removes both.
  - **Root cause:** `CodeEditor.tsx` passes the file's text to react-ace as `value`; react-ace loads it with `editor.setValue` (`react-ace/lib/ace.js`, `componentDidUpdate`), which Ace records in the same undo history as typing. Undoing it fires a normal change, which `handleSetCode` saves into the file now open.
  - **Fix:** #257 resets Ace's undo history when the open file changes. Bombadil now tries Undo even before the first edit and leaves grouping to Ace. Until an edit or typing, `filesKept` requires Undo to leave every stored file unchanged, including when switching back to a previously edited file.

- **B5. A compile error leaves no inspector tab selected.** (Fixed in #248.)
  - **Found by:** `2a.2` probes on `/debugger`; `inspectorTabSelected` and `viewSettingsKept` fail when the gate is removed.
  - **Repro:** Open `compile_error.c` (or any file with a syntax error) and click `Compile`. Neither `Configure` nor `Inspect` is selected (`aria-selected="false"` on both) and the inspector pane is blank until a tab is clicked.
  - **Root cause:** the `compileError` handler in `client/src/Services/debugger/buildDebuggerEvents.ts` calls `updateCurrFocusedTab('2')`, but the inspector in `DevelopmentMode.tsx` only has tabs `0` (Configure) and `1` (Inspect).
  - **Fix:** #248 stopped the handler from choosing a tab, so the one selected stays. Its gate in `editorChecks.ts` and `debuggerExtractor.ts` stayed until #304: now some tab must always be selected, also after a rejected compile.

- **B6. The onboarding tour's X button does not end the tour, except on the last step.** (Fixed.)
  - **Found by:** `2a.2` probes on `/debugger`.
  - **Repro:** Start the tour and click a tooltip's X (or press Escape, or click the overlay). The tooltip is replaced by a beacon for the *next* step; clicking it shows that step. The only ways out are `Skip` or going on from the last step (`Last` or its X).
  - **Root cause:** `handleJoyrideCallback` (`onboardingStore.ts`) treats every `STEP_AFTER` that is not `prev` as moving on, including a close, and never stops the tour on it.
  - **Fix:** `handleJoyrideCallback` now ends the tour on a `STEP_AFTER` with `ACTIONS.CLOSE`, which covers the X, Escape and an overlay click. Other events still carrying joyride's last `close` do not end it, so the tour restarts as before. `tourChecks.ts` counts `Close` as ending the tour and, after any click that ends it, waits for the tour to close rather than for another step. Vitest, Bombadil's unit and live tests and Playwright cover it.

- **B7. Two onboarding task steps go the wrong way.** (Fixed in #248.)
  - **Found by:** `2a.2` probes on `/debugger`.
  - **Repro:**
    - *Same file:* reach "The Code Editor" (a file is open), click `Back` to "Opening a file", then click the file that is already open. The tour stays on "Opening a file"; only another file moves it on.
    - *After Back:* from "The Code Editor", click `Back` to "Opening a file" and open another file. The tour goes back to "Root Directory Content" instead of forward.
  - **Root cause:** the "Opening a file" step advances from an effect on `onboardingCurrFile` (`DevelopmentMode.tsx`), which does not change when the same file is chosen again. After a task, `handleJoyrideCallback` computes the next index from joyride's last `action`, which is still `prev` from the `Back` click.
  - **Resolution:** #248 advances on the file click itself, including after Back. The tour check now counts every file click, including a click on the same file.

- **B8. The highlighted line ignores which file is open.** (Fixed in #290.)
  - **Found by:** `2b.1` probes on `/debugger`; a temporary, ungated `highlightInOwnFile` property (no highlighted line while a file other than the compiled one is open) failed within 2s of a live `debugger-stepping` run.
  - **Repro:** Compile `linked_list.c` and step to line 10, then select `hello.c` (7 lines). Line 10 stays highlighted in `hello.c`.
  - **Root cause:** `CodeEditor.tsx` builds its `current-line-marker` from the current step's `location.lineNumber` only, whatever file `currFocusFilePath` shows.
  - **Fix:** the line is highlighted only while the compiled file is open. `highlightInOwnFile` checks this in the stepping, timeline and console specs.

- **B9. The Configure tab's Stack Variable list always shows the latest step's variables.** (Fixed in #304.)
  - **Found by:** `2b.1` probes on `/debugger`; `steppingConsistent` fails within seconds when the gate is removed.
  - **Repro:** Compile `linked_list.c`, step forward to index 7 (inside `prepend`), then step back to index 1. The list still shows `head`, `value` and `n`; at index 1 it had shown `list` and `done`.
  - **Root cause:** `Configuration.tsx` lists `latestProgramState.variables` rather than the current step's.
  - **Fix:** the list shows the variables of the step shown, and none while no step is shown (after Compile). `stepWatch.ts` compares every step's list with the one first seen there.

- **B10. A step that arrives after the slider moved lands on the wrong step.** (Fixed in #303.)
  - **Found by:** `2b.1` probes on `/debugger`; in `2b.2` a temporary `stepThenSlide` action (`Step forward`, then `Home` on the slider in the same tick) made `steppingConsistent` fail within 42s of a live `debugger-timeline` run (`expected step 30 of 30, shown step 1 of 30`).
  - **Repro:** Click `Step forward` at the latest step and move the timeline slider to step 1 before the new step arrives (it takes 4-20ms). The page ends on step 2: neither the step chosen nor the new one.
  - **Root cause:** `fetchNextStep` in `Controls.tsx` calls `stepForward()` once the step arrives, which moves on from wherever the index is by then instead of jumping to the new step.
  - **Fix:** the page moves on to the new step only if it still shows the step the fetch started from; otherwise it stays on the step chosen, with the new one loaded. The `stepThenSlide` action in `timelineActions.ts` clicks `Step forward` and moves the slider in the same tick, and `fetchWatch.ts` checks where the page ends. While a step is fetched the spec still only waits: a real slider move could come before or after the step, and land elsewhere.

- **B11. After `Play` on a fresh session the slider says step 0 while no step is shown.** (Fixed.)
  - **Found by:** `2b.2` probes on `/debugger`.
  - **Repro:** Compile a program and click `Play` before any step. The timeline has 30 steps but the index stays -1: the slider's `aria-valuenow` (and thumb) say 0, no line is highlighted and `Step back` is disabled. Pressing `ArrowRight` on the slider then goes to step 1, so step 0 is never shown.
  - **Root cause:** `Controls.tsx` passes `currentIndex` (-1) to the MUI slider as its value, which MUI clamps to its minimum, 0, for display and as the base for key presses.
  - **Fix:** the store shows the first step as it arrives: `pushOrReplaceLatestStep` moves the index from -1 to 0 in the same update that adds the step. `stepWatch.ts` now expects the slider to match the step shown exactly, and `bufferWatch.ts` expects a buffer on a fresh session to show step 0.

- **B12. The console's caret offset is not reset by Enter.** (Fixed in #297.)
  - **Found by:** `2b.3` probes on `/debugger`; `consoleInputKept` fails within 10s of a live `debugger-console` run when the gate is removed (the mirror showed `24 24 8` for the input `24 8`).
  - **Repro:** In a session, type `1234` into the console, press Home (or ArrowLeft/ArrowUp), press Enter, then type `567`. The console's visible line shows `6` after two characters and `56567` after three; the value sent to the program is right. The offset also survives the session ending and a new one starting.
  - **Root cause:** `useCursor.ts` keeps `cursorOffsetFromEnd` after `clearInput`, and `CustomCaret.tsx` slices the input at `input.length - shifts`, which turns negative once the input is shorter than the offset.
  - **Fix:** the page now draws the cursor where the input's own caret is, instead of working it out from the keys. Bombadil presses ArrowLeft, ArrowRight and Delete in the console again, and `consoleCaretDrawn` and `consoleCaretShown` check the cursor. It still leaves out Home, End, ArrowUp and ArrowDown, which move the caret differently on macOS and Linux.

- **B13. A prompt printed without a newline is not shown while the program waits for its input.** (Fixed in #293.)
  - **Found by:** `2b.3` probes on `/debugger`.
  - **Repro:** Compile `list_length_recursive.c` and step until it waits for the list size (step 3). The console shows only the `gcc` line, not `Enter list size: `. The prompt appears only with the next newline or at the end, after the lines typed in the meantime; a real terminal shows it first.
  - **Root cause:** the program's stdout is line-buffered, and the runner does not show the pending text when the program stops to read stdin.
  - **Fix:** a read that has to fetch more input now sends line-buffered stdout first, as C11 7.21.3p3 says it should. A small helper linked into each program does it (`clang.ts`). `stdinRun.ts` now returns a waiting run's output so far, and `consoleChecks.ts` requires it.

- **B14. [Fixed in #245] A deleted file or folder stays selected, so the next Delete, Create or edit hits its nearest folder.** (The most serious found so far: work is lost.)
  - **Found by:** `2c.1` probes on `/debugger`; with the gate removed, `treeShown` and `treeStored` fail within seconds of a live `debugger-files` run (a second Delete after deleting `root/lists/linked_list.c` removed `lists`; a double-click on Delete with `root/empty/hello.c` open removed `empty`), and `noEngineFailure` fails for Compile.
  - **Fix:** #245 made `LocalStorageFS.findNodeByPath` match exact paths only, reset selection to `root` on Delete and `rm` of the open file, guarded double-clicks on Delete, and returned errors in a deleted console working folder. Temporary gates and `fileDeleted`/`folderDeleted` model states were removed in `filesWatch.ts`, `filesActions.ts`, `filesExtractor.ts`, `shellCommands.ts`, `shellActions.ts`, and `shellRun.ts`.

- **B15. A folder cannot be deleted while a file is open.** (Fixed in #262.)
  - **Found by:** `2c.1` probes on `/debugger`.
  - **Repro:** open a file, click another folder, click Delete and confirm. The open file is deleted, although the folder was picked last and the dialog (`Are you sure you want to delete this file?`) does not say what it deletes. Nothing shows which folder is selected.
  - **Root cause:** `FileManager.tsx` deletes `currFocusFilePath || currFocusDirPath`, so an open file always wins.
  - **Fix:** Delete follows the last file or folder clicked, including a folder collapsed while a file stays open. The model checks the title against the target captured when the dialog opened. Deleting a folder clears the editor only if it contained the open file. Delete at root closes the dialog without saving.

- **B16. [Fixed in #245] Create before anything is selected stores the item with a broken path.**
  - **Found by:** `2c.1` probes on `/debugger`; with the gate removed, `treeStored` fails in a live `debugger-files` run (`root/Data: expected path "root/Data", got "/Data"`).
  - **Fix:** #245 initialised `currFocusDirPath` to `'root'`. Temporary gate removed in `filesWatch.ts`, `filesActions.ts`, and `shellActions.ts`.

- **B17. Some names break the tree.** (Fixed in #245 and #262.)
  - **Found by:** `2c.1` probes on `/debugger`; with `a/b` allowed, `treeStored` fails in a live `debugger-files` run (`root/work/a/b: expected a name, not empty and without "/", got "a/b"`).
  - **Repro:**
    - A name with `/` (`a/b`) means its folder everywhere but in the list. Inside a folder, work is lost as in B14: with `work` holding `hello.c` and `keep.c`, create `a/b` in it, open it, type (the text goes into `work`'s own `data`) and click Delete: all of `work` is removed. Directly in `root` the text goes into the root folder's `data` and Delete does nothing.
    - A file called `root` in `root`: every later Create there throws `Cannot read properties of undefined` and the dialog stays open. A folder called `root` in `root` breaks it too.
    - Names every object has (`constructor`, `toString`, `__proto__`): `File already exists.`
    - *Console (2c.2):* `touch root` at the prompt in `root` stores a file called `root`; `ls` there then lists nothing, and the next `touch`, `mkdir` or `rm` blanks the whole page (uncaught TypeError, empty body), again after every reload, as the file stays stored and the pane cannot delete it either. `mkdir root` in `root` sends everything made at the prompt in `root` into it.
  - **Root cause:** names are used as keys of plain objects and as path segments without checks; `findNodeByPath` splits on `/` and skips a segment called `root`.
  - **Fix:** The pane and shell now exercise `root`, `constructor`, `toString` and `hasOwnProperty`. The pane must reject `/` and `__proto__` without closing Create. `touch` and `mkdir` reject `__proto__` with an error. Other operands of `touch` still work. The generator skips digits-only names because JavaScript orders integer keys before other keys. `mkdir a/b` is typed too since B24 was fixed.

- **B18. Text typed with no file open is saved as the root folder's `data`.** (Fixed in #262.)
  - **Found by:** `2c.1` probes on `/debugger`; with the gate removed, `treeStored` (`root: expected a folder without data`) and `openFileShown` fail at once in a live `debugger-files` run.
  - **Repro:** load `/debugger`, type into the empty editor, and reload: the text comes back in the empty editor. Compile only says `No file being selected`.
  - **Root cause:** `CodeEditor.tsx` looks up `currFocusFilePath` `''`, which `getFileFromPath` resolves to the root folder, and saves edits into it.
  - **Fix:** `openFileShown` checks that Ace is empty and read-only with no file open, and editable when a file is open. `typeWithoutFile` tries typing through Ace's input handler. `treeStored` rejects any folder with a `data` field.

- **B19. The bundled `linked_list_delete.c` has a wrong `parentPath`.** (Fixed in #262.)
  - **Found by:** `2c.1` probes on `/debugger`.
  - **Repro:** on a fresh profile, open `2521_Tut02/linked_list_delete.c` and create a file: its path lacks `root/` (`2521_Tut02/new.c`). `readTree` (`filesChecks.ts`) rejects the bundled tree for the same reason.
  - **Root cause:** `INITIAL_LOCAL_STORAGE_FS` in `IFileSystem.ts` gives it parentPath `2521_Tut02` instead of `root/2521_Tut02`.
  - **Fix:** The bundled file now names `root/2521_Tut02` as its parent. A Node test runs `readTree` on the bundled tree before any path repair.

- **B20. [Fixed in #246] When storage is full, work is lost without a word.**
  - **Found by:** `2c.1` probes on `/debugger`.
  - **Fix:** #246 added a warning alert in `FileManager` while the last `localStorage` save failed, and deferred `CodeEditor` saves in a microtask so oversized pastes keep the previous saved copy. `filesStorage.ts` no longer allows an emptied intermediate save, and `saveWarningShown` in `filesProperties.ts` checks the alert appears on failed saves and clears once a save succeeds.

- **B21. A file named `.` or `..` can be created but never compiles.** (Fixed.)
  - **Found by:** the `2c.1` review, in a live run that only creates `..`, writes a valid program into it and clicks Compile.
  - **Repro:** create a file called `..`, open it, type a valid program and click Compile. The console shows `error reading '..': Is a directory` and no session starts.
  - **Root cause:** The file pane and console accepted `.` and `..` as ordinary names. Clang reads them as directories.
  - **Fix:** The Create dialog, `touch` and `mkdir` reject both names. The dialog stays open for corrections, and `touch` still creates valid files in the same command. Bombadil tries both names and checks the refusal. The compile checks no longer exempt them.

- **B22. [Fixed in #245] `rm` deletes a file that was not named.** (Work is lost, as serious as B14.)
  - **Found by:** `2c.2` probes on `/debugger`; with the gate removed, `treeStored` and `consoleShown` fail at once in a live `debugger-shell` run (`rm nope/main` removed `root/main` and printed nothing; `rm ../counter.c` removed `counter.c` from the working folder).
  - **Fix:** #245 made `LocalStorageFS.findNodeByPath` exact (no skipped segments) and fixed `rm` on missing paths to print `rm: <name>: No such file exists`. Removed the `throughFolders` and `misnamedByCd` gates in `shellCommands.ts`.

- **B23. Commands are recognised by their first letters, and a missing or oddly spaced name is taken literally.** (Fixed in #301.)
  - **Found by:** `2c.2` probes on `/debugger`; with the gate removed, a live `debugger-shell` run fails at once: `mkdir` alone (`consoleShown`: expected `mkdir: missing operand`, and `treeStored`: a folder called `mkdir`), `touch  a` (`treeStored`: a file with an empty name) and `rmdir x` (`consoleShown`: `rm: rmdir x: is not a file` shown).
  - **Repro:** at the prompt, `mkdir` and `touch` alone create an item called `mkdir` or `touch` (so `mkdir: missing operand` can never show); `touchy` creates `touchy`; `lsfoo` lists; `rmdir work` answers `rm: rmdir work: is not a file`; `rm` and `cd` alone answer about `rm` and `cd`; `touch  a.c` (two spaces) also creates a file with an empty name; `mkdir  d` creates ` d`; `ls work` lists the working folder, not `work`.
  - **Root cause:** `Console.tsx` tests `command.startsWith('ls')` (and `mkdir`, `cd`, `touch`, `rm`) and takes the argument as `command.replace('mkdir ', '')`, so the verb need not be a whole word and a line without the space keeps the verb as its argument; `listFiles` takes no argument.
  - **Fix:** a command is the whole first word of the line, and its argument what follows it, without the spaces around it. `mkdir`, `touch` and `rm` alone say `missing operand`, `cd` alone goes to `root`, and `ls PATH` lists a folder or names a file. `shellCommands.ts` types such lines: oddly spaced, without an argument, words that only start with a command, `ls` with a path or options.

- **B24. `mkdir` error messages lack a trailing newline (folder creation on `mkdir a/b` fixed in #245).** (Fixed in #301.)
  - **Found by:** `2c.2` probes on `/debugger`.
  - **Repro:** neither `mkdir` error message (`mkdir: cannot create directory ...`, `failed to create a new directory, directory exists`) ends its line, so the next prompt runs on in the same line (`...directory existsstructs.sh/root % pwd`). (#245 added the missing `return`, so `mkdir a/b` no longer creates `a/b`.)
  - **Root cause:** `consolePathStore.createNewDir` omits `\n` on both error messages.
  - **Fix:** every message ends its line. `shellRun.ts` expects it, and `shellCommands.ts` types `mkdir a/b`.

- **B25. The file pane is one command behind the console.** (Fixed in #301.)
  - **Found by:** `2c.2` probes on `/debugger`.
  - **Repro:** at the prompt, `touch a.c`: the pane lacks `a.c` until it redraws; after `rm a.c` it still shows `a.c`. It redraws when the console gets more text (any further line entered, even an empty one, or the output of the same command), when a file row is clicked, a folder expanded, a dialog opened or closed, the theme toggled, or Compile clicked; collapsing a folder may not redraw the rest. Only the last command that changed the tree and printed nothing can be missing. Clicking the row of a file just removed opens nothing, and typing then is saved as its folder's `data` (as B18 does to `root`).
  - **Root cause:** `Console.tsx` runs the command in an effect after the render that shows its echo, and `consolePathStore` changes `LocalStorageFS` in place without updating any store, so nothing redraws the pane after the command.
  - **Fix:** the pane follows every item added or deleted through `LocalStorageFS`. `treeLag.ts` is gone: `treeShown` requires the pane to match the tree right after each command.

- **B26. `cd` keeps slashes as typed.** (Fixed in #301.)
  - **Found by:** `2c.2` probes on `/debugger`; with the gate removed, `consoleShown` fails at once in a live `debugger-shell` run (`cd <b>x/` in `root/work`: expected the prompt `structs.sh/root/work/<b>x % `, shown `structs.sh/root/work/<b>x/ % `).
  - **Repro:** `cd work/`, `cd //work`, `cd /` and `cd work//sub` give prompts like `structs.sh/root///work/ % `; items made there are stored with paths like `root///work//t`, and `cd ..` only drops a slash.
  - **Root cause:** `consolePathStore.changeDir` checks the path with `findNodeByPath` and `doesDirExists`, which drop empty segments, but keeps `${currWorkingDir}/${dirPath}` as typed.
  - **Fix:** `cd`, `ls` and `rm` drop the empty parts of a path, and `cd /` goes to `root`. `shellCommands.ts` types such paths.

- **B27. The console's messages and argument handling are inconsistent.** (Fixed.)
  - **Found by:** `2c.2` probes on `/debugger`.
  - **Repro:** an unknown command (`foo`, `cat hello.c`) says nothing at all, not `command not found`; `touch a b` makes two files, `mkdir a b` one folder called `a b`. (#245 fixed `rm` of a missing file to print `No such file exists`.)
  - **Root cause:** `Console.tsx` ignores unknown commands; `createNewFile` splits its argument at spaces and `createNewDir` does not.
  - **Fix:** an unknown command prints `<command>: command not found`, and `pwd` or `clear` with an argument prints `<command>: too many arguments`. `mkdir` splits its argument at spaces as `touch` does, makes or refuses each name on its own, and answers `mkdir: <name>: File exists` for a name already taken. `shellRun.ts` expects these messages, and `shellCommands.ts` types `mkdir` with two names.

- **B28. A command after a leading space does nothing.** (Fixed in #301.)
  - **Found by:** `2c.2` implementation, by a probe on the production build; with the gate removed, `consoleShown` fails in a live `debugger-shell` run (` pwd`: expected `/root`, shown nothing).
  - **Repro:** at the prompt type ` ls`, `  pwd` or ` mkdir sp` and Enter: the line is echoed and nothing else happens; without the space each works.
  - **Root cause:** `Console.tsx` trims the whole console chunk (prompt and line) and then removes the prompt with its trailing space, so the line keeps its leading spaces and no `startsWith` matches.
  - **Fix:** the line is trimmed before its command is read. `shellCommands.ts` types commands after a space.

- **B29. A type set to Not Visualized is still drawn.** (Fixed.)
  - **Found by:** `2c.3` probes on `/debugger`; with the gate removed, `drawingShown` fails in a live `debugger-configure` run (`struct item` Not Visualized: expected only `0x0<-solo`, drawn also `10<-list`, `20`, `30<-last`).
  - **Repro:** compile `annotate.c` and step to line 37 with Configure open. Set `struct item` to Not Visualized: its list stays drawn, also at every later step.
  - **Root cause:** `TypeAnnotation.tsx` only calls its own `setSelectedRole`; nothing removes the type's annotation from the store, so the parser still draws it.
  - **Fix:** `TypeAnnotation.tsx` now updates `typeSettings` in `globalStateStore` via `setTypeRole`, which removes the type's entry from `userAnnotation.typeAnnotation` when set to `Not Visualized` and restores defaults when switched back to `Linked List Node`. The B29 gate in `bombadil/debugger/configDrawing.ts` is gone, so `expectedDrawing` compares drawings with types turned off.

- **B30. Type settings are lost when Types closes or Inspect is visited.** (Fixed.)
  - **Found by:** `2c.3` probes on `/debugger`; with the gate removed, `configRolesImmediate` fails in a live `debugger-configure` run (after Inspect and back, `struct pair` shows Not Visualized, its default role).
  - **Repro:** compile `annotate.c`, step once, set `struct item`'s Node Data to `weight` or a type to Not Visualized. Close Types for longer than its fade, or open Inspect and come back: every type is back to its default (Linked List Node, the first Node Data and Next Node) and the drawing changes with it. Stack settings are kept. A closed section also opened again after a visit to Inspect.
  - **Root cause:** `TypeAnnotation.tsx` and `ConfigurationSelect` keep the choice in `useState`, and `LinkedListNodeAnnotation.tsx` registers the defaults again when it mounts. `CollapsibleSection.tsx` started with `useState(true)`; since #304 the sections are kept in `configSectionsStore.ts`. Radix Tabs unmount the hidden tab, and a closed section unmounts its rows.
  - **Fix:** `TypeAnnotation`, `LinkedListNodeAnnotation`, and `ConfigurationSelect` are now controlled from `globalStateStore.visualizer.typeSettings` (`typeSettings.ts`), so custom roles, `Not Visualized`, impossible-role errors, and selected fields persist across collapsing `Types` and visiting `Inspect` until a new Compile clears them. The `canCloseTypes` and `canLeaveConfigure` gates in `bombadil/debugger/configActions.ts` are gone.

- **B31. Nothing is drawn for steps that arrive while the type rows are not on the page.** (Fixed.)
  - **Found by:** `2c.3` probes on `/debugger`; with the gate removed, `drawingShown` fails in a live `debugger-configure` run (first step made in Inspect after a recompile, then stepped to line 37: expected `10<-list`, `20`, `30<-last` and `4<-solo`, drawn nothing).
  - **Repro:** compile `annotate.c`, open Inspect (or close Types) and step to line 37: the drawing stays empty, and the steps passed stay empty. Opening Configure with Types open draws the latest step only.
  - **Root cause:** a type's annotation is registered only when `LinkedListNodeAnnotation.tsx` mounts, which needs the Configure tab and an open Types section. Until then the parser has no annotation to draw with.
  - **Fix:** `addTypeDeclaration` in `globalStateStore` now registers each type's default `TypeSetting` and `userAnnotation.typeAnnotation` immediately when the declaration arrives, so steps draw even while `Inspect` is selected or `Types` is closed. The `firstStepActions` gate in `bombadil/debugger/configActions.ts` is gone.

- **B32. A changed setting only redraws the latest step.** (Fixed.)
  - **Found by:** `2c.3` probes on `/debugger`; with the gate removed, `drawingShown` fails in a live `debugger-configure` run (back at a step made before the change: the old Next Node's chains are drawn).
  - **Repro:** compile `annotate.c`, step past line 37, change Next Node to `prev` and step back: the earlier step shows the old nodes and labels.
  - **Root cause:** `Controls.tsx` parses only `latestProgramState`, and `pushOrReplaceLatestStep` (`frontendStateStore.ts`) replaces only the last entry; earlier steps keep the drawing they were parsed with.
  - **Fix:** `VisualizerMain.tsx` now derives the shown step's graph from the displayed step's `programState` and current `userAnnotation` via `useMemo` (instead of `Controls.tsx` reparsing only `latestProgramState`), so any displayed step, including earlier steps stepped back to or edited in place, immediately reflects current settings. The `fresh` gate in `bombadil/debugger/configExtractor.ts` is gone, so every step is compared.

- **B33. The Configure section headers cannot be used with the keyboard.** (Minor.) (Fixed in #304.)
  - **Found by:** `2c.3` probes on `/debugger`.
  - **Repro:** focus the Types or Stack Variable header and press Enter or Space: nothing happens.
  - **Root cause:** `CollapsibleSection.tsx` toggles in its `onKeyDown`, and the button's own click on Enter or Space toggles it back.
  - **Fix:** the header is left to the button's own click, and says whether its section is open (`aria-expanded`). `configActions.ts` presses Enter and Space on a focused header.

- **B34. A value of 0 is drawn as `??`.** (Fixed in #299.)
  - **Found by:** `2c.3` probes on `/debugger`.
  - **Repro:** draw a list whose node holds 0 in its Node Data field: the node shows `??`. A `char` shows its number (97 for `a`).
  - **Root cause:** `linkedListEntities.ts:31` writes `node.data ? node.data.toString() : '??'`, so 0 counts as missing.
  - **Fix:** #299 writes 0 as `0`, and `??` only for a value that could not be read. A node in fresh memory now shows `0` until its value is set, as that memory holds 0 and nothing tells the two apart. In memory used again after a `free` it shows what was left there, as before. Generated programs now also set values to 0, and the drawing is compared with 0 as `0`. A `char` still shows its number.

- **B35. A list whose next field uses a typedef cannot be drawn.**
  - **Found by:** `2c.3` probes on `/debugger`.
  - **Repro:** `typedef struct node Node; struct node { int value; Node *next; };`: the type says Not Visualized, and choosing Linked List Node gives the error.
  - **Root cause:** `isStructTypeName` (`programState.ts`) requires the name to start with `struct `, so `Node *` is not a pointer to a struct.
  - **Temporary gate:** none: no program of the spec uses such a typedef. Add one when fixing B35.

- **B36. `Next Node` offers pointers to other types with a longer name.**
  - **Found by:** `2c.3` probes on `/debugger`.
  - **Repro:** `struct node { int value; struct node_box *box; }` starts as a list through `box`. With `box` pointing at something, the console logs `This list has no node with a NULL next, so it has no end`, and the drawing stays at the step before.
  - **Root cause:** `LinkedListNodeAnnotation.tsx` picks next fields with `field.typeName.includes(typeDecl.typeName)`, and `struct node_box *` includes `struct node`.
  - **Temporary gate:** none: no program of the spec has such a field. Add one when fixing B36.

- **B37. A circular list freezes the drawing.** (Fixed in #314.)
  - **Found by:** `2c.3` probes on `/debugger`.
  - **Repro:** make a list whose last node points back to the first: the console logs `This list has no node with a NULL next, so it has no end`, and the drawing stays at the step before.
  - **Root cause:** `linkedListLayout.ts:13` throws when no node has a NULL next.
  - **Fix:** a circle is laid out as a row like any other list, cut at the link where its nodes' addresses turn round (`linkedListCircles.ts`), and that link is drawn as an arrow going back over the row (`edgeRoute.ts`). The cut does not depend on the variables, so the list stays put while they walk along it. The spec's programs now make circles.

- **B38. A stack variable's setting goes by its name only.** (Minor.)
  - **Found by:** `2c.3` probes on `/debugger`.
  - **Repro:** turn off `head` while in one function: a `head` in every other function is off too.
  - **Root cause:** `isStackVariableLabelled` (`annotationType.ts`) looks the setting up by name, not by frame.
  - **Temporary gate:** none. `configWatch.ts` expects it. When fixing B38, key stack settings by frame there too.

- **B39. One node pointing at freed memory freezes the whole drawing.** (Fixed in #283.)
  - **Found by:** `2c.4` probes on `/debugger`; with the gate removed (a node freed while another still points at it), `noConsoleErrors` fails in a live `debugger-drawing` run (`This list has no node with a NULL next, so it has no end`), and with that property left out `drawingMatches` fails (expected `161`, `?`, `?<-d`, drawn `?`, `?<-d(161)`).
  - **Repro:** `free(b)` while `a->next` still is `b`, or `malloc` handing out freed memory before its next field is set: the console logs `This list has no node with a NULL next, so it has no end`, and no node, edge or label of any list changes until the pointer is set again.
  - **Root cause:** `linkedListLayout.ts` `buildRootedTree` throws for a group with no NULL next, and `parseState` then returns nothing for the whole step. Same message as B37, but this needs no circle and is common in delete and queue code.
  - **Fix:** #283 ends a list at a node whose next is no drawn node, whether it points at a freed node or is what malloc left there. Generated programs now free nodes that others still point at, and use malloc after a free. While a live node points at a freed one they allocate nothing, as the new node may take its address, and they set every field of a malloc after a free at once, as nobody can foretell its leftovers: the drawing is not compared until they are set, though it must still raise no error.

- **B40. Nodes are drawn on top of each other when several point at the same one.** (Fixed in #286.)
  - **Found by:** `2c.4` probes on `/debugger`; with only the `overlaps` check removed, `nodesApart` fails in one of two 60s `debugger-drawing` runs (`9 and 284 are 75 apart`, with `436` and `9` both pointing at `731` and `284` alone below).
  - **Repro:** two lists sharing a tail with another list of two or more nodes below: circles overlap by 25. Three nodes sharing a next: the third lies exactly on the next list. From five on they also overlap each other (90 apart, and closer with more).
  - **Root cause:** each group of nodes gets a band 300 below the last, but nodes sharing a next are spread up to 450 below their band's top (`layOutLinkedLists` and `assignPositionsRecursion` in `linkedListLayout.ts`).
  - **Fix:** #286 gives every node nothing points at a row of its own, 300 below the last (room for three names under a node), and puts any other node level with the middle of the nodes pointing at it. Drawings where no two nodes share a next are as they were. Generated programs now put any number of nodes on one, and `nodesApart` looks at every drawing.

- **B41. A value of four or more digits is cut off.** (Fixed in #288.)
  - **Found by:** `2c.4` probes on `/debugger`; with the gate removed (values up to 999999), `valuesFit` fails at once in a live `debugger-drawing` run (`929968` and `430759` wider than their circles).
  - **Repro:** draw a node holding 999999: it shows as 9999 in the light theme. The text is white and wider than the black circle, so its ends vanish.
  - **Root cause:** `drawableNode.tsx` draws text of 38px in a circle of r 50 whatever its length (`1000` is 102 wide, the circle 100).
  - **Fix:** #288 writes a longer value in smaller text, so that it fits its circle. An int is always written in full, a decimal of more than 8 characters is rounded, and other long text ends in `…`. Hovering a node whose text is smaller than usual shows its full value. Generated programs now use ints of any length, and `valuesFit` also checks what malloc left in a node.

- **B42. Parts of the drawing that left can stay in the page for good, fully see-through.**
  - **Found by:** `2c.4`, one 60s `debugger-drawing` run (`bst.c`: a hurry of quick steps near the end, then the slider dragged to step 0).
  - **Repro:** it depends on timing, and can happen at any step, not only step 0. A program with more nodes shows it best: write `drawingSource(7521)` (`bombadil/debugger/drawingProgram.ts` as of #276: #283 changed the programs) into a file, compile it, step to the end, press the left arrow on the slider and at once drag it from about 40% to step 0. Generated programs did it in 7 of 80 tries. With `bst.c` (its last steps, left arrow, then a drag to step 0 in three moves 10ms apart) one script did it in 13 of 78 tries and another in none of 173. The nodes, arrows and labels are then still in the page seconds later, all at opacity 0 (nodes at scale 0.7). Nothing shows on screen.
  - **Root cause:** not traced further than `AnimatePresence` in `linkedListVisualizer.tsx`: it keeps every leaving part until all have finished leaving, and one whose animation was cut short seems never to finish.
  - **Temporary gate:** `bombadil/debugger/configPage.ts` (`seenGroups`): the drawing is read without its fully see-through parts, as a user sees it. Count them again when fixing B42.

- **B43. Locking after a pan does not go back to the drawing's centre.** (Fixed.)
  - **Found by:** `2c.5` probes on `/debugger`; with the check of a lock after a pan made as strict as any other lock, `viewMatches` fails in 3 of 3 60s `debugger-view` runs (expected the view `-233.3 -337.5 1000 1000`, seen it settle at `-258.2 -380.1 1000 1000`).
  - **Repro:** unlock the view, drag the drawing, and lock it again with no new step shown since unlocking: the view glides back to a place off the drawing's centre by the drag's first move. Each more round of unlock, drag and lock adds to it (three rounds of a drag of 80px in 2 moves: x -166.7, -236.7, -306.7, -376.7), until another step is shown. With a step shown between unlocking and dragging, locking goes back to the centre.
  - **Root cause:** `handleDrag` in `svgComponent.tsx` changes `centerCoord` in place (`centerCoord.x -= ...`). Right after unlocking that is the same object as the `centerCoord` prop, which locking goes back to.
  - **Fix:** Panning updates only the unlocked view. Locking discards the pan and zoom, then centres the drawing at 100%. Bombadil checks both position and size after every lock.

- **B44. Every wheel event over the drawing logs a console error.** (Fixed.)
  - **Found by:** `2c.5` probes on `/debugger`, also while locked: `Unable to preventDefault inside passive event listener invocation.`. Chrome logs it through its Log domain, not through `console.error`, and Bombadil 0.8 reads only `console` calls, so no run sees it: `debugger-view` runs pass with wheel actions in every one, and no state holds a console error.
  - **Repro:** turn the mouse wheel over the drawing, or dispatch a `wheel` event on its svg, with the browser's console open.
  - **Root cause:** `handleWheel` in `svgComponent.tsx` calls `event.preventDefault()`, but React's `onWheel` listener is passive.
  - **Fix:** The passive wheel handler no longer tries to cancel the browser event. Playwright checks Chromium's Log domain for listener errors while the diagram is locked and unlocked.

- **B45. Arrows and labels can be dragged off their nodes, also while locked.** (Fixed.)
  - **Found by:** `2c.5` probes on `/debugger`; with drags allowed to start anywhere on the drawing, a 60s `debugger-view` run fails (`drawingHoldsTogether`: `edge 0x10290-0x102b0 does not run from one node to another`, after a drag from an arrow while locked; `drawingMatches` and `viewMatches` too).
  - **Repro:** drag an arrow or a pointer label: it leaves its node and stays there until a step moves it. It moves 1 viewBox unit per px, so it lags behind the pointer. Unlocked, the view does not pan with it.
  - **Root cause:** `drag` on the `motion.g` in `drawableEdge.tsx` and `drawablePointer.tsx`.
  - **Fix:** Only the diagram handles drags. Locked arrows and labels stay in place. When unlocked, dragging either pans the diagram. Bombadil now accepts drag and wheel targets anywhere on the drawing.

- **B46. Zooming or panning just after unlocking can be undone by the glide.** (Fixed.)
  - **Found by:** `2c.5`; the first 60s `debugger-view` run, which unlocked as soon as the view matched, failed `viewMatches` (a drag of -98,30px just after unlocking did not move the view). With the gate removed, 1 of 2 runs fails the same way.
  - **Repro:** while locked, show a new step (or lock, or load the page) and within 1.25s unlock and zoom or pan: the glide wins, so the label says 105% and the view stays at 100%, or a pan does nothing, until the next zoom or pan. A step starts a glide of 1.25s also when the view does not move, so nothing on screen tells it is running.
  - **Root cause:** `handlePosSimulation` in `svgComponent.tsx` calls `controls.set` while the `controls.start` of the glide still runs, and the glide's later frames overwrite it.
  - **Fix:** Once unlocked, the first pan or zoom interrupts any remaining centring animation. Bombadil no longer waits an extra 1.5 seconds before unlocking.

- **B47. Scrolling sideways over the unlocked drawing zooms in.** (Fixed.)
  - **Found by:** `2c.5`, reading `svgComponent.tsx`, and a probe: a wheel event of `deltaX` 100 and `deltaY` 0 takes the view from 100% to 105%.
  - **Repro:** unlock the view and scroll sideways over the drawing (a trackpad's two-finger swipe).
  - **Root cause:** `handleWheel` counts `deltaY <= 0` as up, so 0 zooms in.
  - **Fix:** Only a nonzero vertical wheel delta changes the zoom. Playwright checks scrolling right at 100% and left at 105%. Bombadil also generates sideways scrolls and checks that the view stays put.

- **B48. While panning, the drawing does not follow the pointer.** (Fixed.)
  - **Found by:** `2c.5` probes on `/debugger`: at 1280x800 the drawing moves 0.61px per px of the drag.
  - **Repro:** unlock the view and drag the drawing: it slides less far than the pointer.
  - **Root cause:** `handleDrag` in `svgComponent.tsx` moves the view by 175/scale units per px, which does not depend on the pane's size (the viewBox is `2*max(pane,500)*100/scale` wide).
  - **Also:** moves made while the pointer was outside the pane were ignored, so after coming back in the drawing was no longer under the pointer. A last move in the same frame as the release was lost too, as framer-motion only passes it to `onDragEnd`.
  - **Fix:** a pan moves the view by the larger of the viewBox's width over the svg's width and its height over the svg's height, wherever the pointer is, and the drag's end counts too.
  - **Missed by Bombadil:** the model expected 175/scale and accepted 60% of a drag, and the bug moved the drawing 61% of the way at 1280x800. It now expects the whole drag.

- **B49. The view's size is measured only once, when the page loads.** (Fixed.)
  - **Found by:** `2c.5` probes on `/debugger`: going from 1280x800 to 1900x1300 keeps a viewBox of 1000x1000, but a reload then gives 1598x1200.
  - **Repro:** load `/debugger`, make the window bigger or smaller, and show a step: the drawing stays scaled for the old pane until a reload.
  - **Also at page load:** in one 60s phone-sized `debugger-view` run while checking #288, the pane went from 638 to 618 high while the page loaded, and the view kept the first size (`viewMatches`: expected the view `-500 -618 1000 1236`, seen `-500 -638 1000 1276`). The next 27 page loads passed. The same 638 to 618 change recurred while checking B44 and B47, before any wheel input.
  - **Root cause:** the `useEffect` in `svgComponent.tsx` that reads the svg's size has no dependencies and no resize listener.
  - **Fix:** A resize observer tracks the drawing pane, including changes during page load. Resizing keeps the view's centre and zoom. Bombadil changes the viewport while locked and unlocked and checks the view against the measured pane.
  - **Lost observer callback:** on a phone the compiler's progress row makes the pane go 638, 618, 638 while loading. In a page that a debugger pauses and captures, as Bombadil does, the last change sometimes never reached the observer and the view stayed at 618. It was not seen in Chromium without that. The pane is therefore measured again when the view's animation ends.

- **B50. The locked view cuts off long lists.** (Fixed.)
  - **Found by:** `2c.5` probes on `/debugger`.
  - **Repro:** draw a list of 9 nodes at 1280x800 (pane 489x350, about 1400 units across): the locked view shows only 7 of them, and the first and last are out of sight with nothing to say so. With 8, about half of each outer node is cut off. Unlocking and zooming out shows them all. Tall drawings are cut off too: that pane is 1000 units high, so from about four rows of nodes on, such as three nodes sharing a next above another list. Since #286 spread such nodes out (B40), this takes fewer of them.
  - **Root cause:** locking always goes to 100% (a viewBox of `2*max(pane,500)`), whatever the drawing's size.
  - **Fix:** locked, the view zooms out just far enough to show every node, its value, its names and room for its arrows, never past 100% and never below 25%, the limit of manual zoom. A drawing that fits stays centred on its nodes' mean, moved only as far as needed. The percent label shows the scale, and unlocking keeps the view. A drawing too big even for 25% is still cut off. Bombadil computes the same view and checks it (`viewMatches`), and `wholeDrawingSeen` checks on the page that no node, value or name lies outside the svg while locked above 25%. Playwright checks 9 and 3 nodes at 1280x800, 9 on a phone, and unlocking (`debugger-fit.spec.ts`).

- **B51. Leaving `/crumbs` while the answer's body arrives logs an error.** (Fixed.)
  - **Found by:** the review of `3a.1`, on `/crumbs`, and confirmed by a probe.
  - **Repro:** have `/api/crumbs` send its headers at once and its body 1s later, open `/crumbs` and click Go back after 0.4s: the console says `AbortError: signal is aborted without reason`. Leaving after the crumb has loaded logs nothing.
  - **Root cause:** in `useCrumb.ts`, the `catch` around `parseCrumb(await response.json())` logs every error, without checking `controller.signal.aborted` as the handler for the request itself does.
  - **Fix:** `useCrumb.ts` logs nothing and sets no state when reading the body fails because the page was left. The fixture API sends a slow reply's headers and the first half of its body first and the rest 0.6s later, and `loadActions.ts` interrupts half of its interrupted slow requests between the two (`leftBody` in the trace), at any time.

- **B52. Previous step from the end of bubble sort's run skips its last step.** (Minor.)
  - **Found by:** `3a.5`; a 60s `crumbs-playback` run failed `toolbarMatches` (bubble at the end, 69 of 69: Previous step showed step 67 of 69 at 99.7% instead of 68). A probe on all seven replies shows it every time on `bubble-exact-passes`, and on no other crumb.
  - **Repro:** on `/crumbs` with the bubble crumb, run a try, let it end (or Skip to the end), then click Previous step. The step caption goes back two steps, not one.
  - **Root cause:** `previousStepTime` (`client/src/visualiser-src/controller/stepTimes.ts`) takes the latest step time more than 25ms before now. Bubble's last step lasts no more than 25ms, so at the end the start of the last step is too close to count, and the one before it is taken.
  - **Temporary gate:** `skipsLastStep` (`bombadil/crumbs/playActions.ts`): the generator never presses Previous step from the end on the bubble crumb. `playbackWatch.ts` stays strict (one step back). Remove that gate when fixing B52.

- **B53. Next step twice in quick succession with one stage moves on only one step.** (Fixed.)
  - **Found by:** `3a.5` probes on `/crumbs` (quicksort, bubble, AVL and the forced order). With two stages (insertion, upset), the same two clicks move on two steps.
  - **Repro:** pause a run, then click Next step twice within the step's time (at 1×, 120ms to about 1s). The run plays to the end of the step under way and stops there, one step on.
  - **Root cause:** `stepForwards` (`client/src/visualiser-src/controller/VisualiserController.ts`) only sets the mode to `stepping` and plays; the pause comes from the callback at the end of the step under way, so a second click while stepping changes nothing. `dualSession.ts` instead jumps to the next step time at once.
  - **Fix:** Next step while a step from Next step is under way ends that step at once, at its time in `stepTimes` (`nextStepTime`), without its pause there, then plays the next step and pauses at its end; at the last step it goes to the end. So n quick clicks move on n steps, as with two stages. Tabs showing the same run step from where the step now under way was played from, or go to the end when that press ended the run, so they stop at the same step. In Bombadil, the second click of Next twice with one stage comes while the first is under way (`one:nextQuick` in the trace), `playbackWatch.ts` wants it one step past where the first lands (nothing more once that is the end), and the jump is no evidence of the run's pace (`playTrail.ts`).

- **B54. Dragging the slider's thumb past the right end stops short of the end.** (Fixed.)
  - **Found by:** `3a.5`; in a 60s `crumbs-playback` run, the way to end a try by a drag past the slider's right end left the try running (paused at 99.5%; bubble at step 66 of 69).
  - **Repro:** on `/crumbs`, pause a run, press the thumb and drag it 30px past the right end of the rail. The slider stops at about 99.5% and the try does not end. Pressing the rail itself, away from the thumb, and dragging past the end does reach 100%.
  - **Root cause:** the slider library (`@ui-sdk/core`) stops the pointer at the rail's end first and then takes off how far from the thumb's middle it was grabbed, so a thumb held by its right half stopped short of 100, and one held by its left half short of 0.
  - **Fix:** `StepScrubber.tsx` works out a drag itself (`draggedTo`, `client/src/visualiser/scrubber.ts`): the thumb keeps the distance to the pointer it was grabbed at, also past the rail's ends, and only the thumb stops there. So it reaches an end once its middle does, and one grabbed by the part beyond the rail does not jump. The `dragEnd` way to end a try now starts from the thumb, and a drag past an end must land on it exactly (`playEvents.ts`).

- **B55. On a fresh visit the numbers under the bars stand a little too high.** (Minor.)
  - **Found by:** `3a.6`; `themeOnlyRecolours` failed at the first theme switch after loading (the text "8" moved 1.7px down). Probes show it on the insertion and bubble crumbs, also with the web font served at once; the array drawings share the code. The tree crumbs draw nothing before a run.
  - **Repro:** open `/crumbs` in a fresh profile on the insertion or bubble crumb and look at the numbers under the bars, then switch the theme (a swap or Run does it as well). The numbers move down by 1.1px to 1.8px, and stay there.
  - **Root cause:** `placeBlock` (`client/src/visualiser-src/sorting-visualiser/animation-producer/sortsRunners.ts`) centres each number with svg.js's `cy`, which measures the text as drawn at that moment. The browser asks for the web font (`Fredoka Variable`) only once the first drawing uses it, so that drawing is centred for the fallback font, and nothing centres it again once the font has come.
  - **Temporary gate:** the `late font` allowance (`bombadil/crumbs/recolour.ts`): in the drawing before a run, a theme switch may move a number down by up to 2.5px. Drop it when fixing B55.

- **B56. A theme switch at the end of a run may zoom the drawing by a hair.** (Minor; rare; cause not found.)
  - **Found by:** `3a.6`; `themeOnlyRecolours` failed in 2 of about 60 90s `crumbs-header` runs, both on the AVL crumb, on a planted copy of the client whose plant had no part in it. Not seen in about 35 runs on the client itself.
  - **Repro:** none that works every time. In both runs a Next step ended the run, the theme had been switched during that step, and another switch about 0.5s after the end zoomed the whole stage by 0.6% (a node 32.8px wide became 33px, the outermost ones moved 1px). 75 endings by a probe with the same clicks, slowed frames and 16 runs on the AVL crumb alone did not show it.
  - **Root cause:** not known. The look after the switch is the one every probe ends with, so the fit at the end of the run (`dispatchFit` when `complete`, `client/src/visualiser/Stage.tsx`) must have measured a slightly larger drawing, and the switch, which fits it again, put it right. B59 looked the same but had another cause: a fit two frames after a new layout, and a theme switch makes no new layout.
  - **Temporary gate:** the `refit` allowance (`refitted`, `bombadil/crumbs/recolour.ts`): at the end of a run, a theme switch may zoom a whole stage by up to 1%, if its corner moves no more than that zoom explains and every shape follows within 0.3px. Remove it when fixing B56.

- **B57. Skip by key leaves nothing focused.** (Fixed.)
  - **Found by:** `3a.7a`; measured while writing the contract of the keys spec, in Chromium at 1280x800 on the quicksort, AVL and upset crumbs.
  - **Repro:** on `/crumbs`, Tab to Run and press Enter: the focus moves to Skip. Press Enter again. The try ends and Skip is disabled, and nothing is focused any more (`document.activeElement` is the body); the next Tab goes to the "Keyboard controls" summary, or to Share once the game is over. The same happens when Skip is focused and the run ends by itself. A keyboard player has to Tab round the page to reach the slots or Run again.
  - **Root cause:** `Play.tsx` (`client/src/crumbs/Play.tsx`) moves the focus to Skip when Run was focused, but nothing moves it on when Skip becomes `disabled` at the end of the try, so the browser drops it.
  - **Fix:** a try that ends with Skip focused gives the focus to Run, or to Share once the game is over (`returnFocus`, `client/src/crumbs/playMachine.ts`). A held Enter does not press Run again, so it cannot use up the tries. The focus watch (`bombadil/crumbs/focusWatch.ts`, the `stops` event) expects the same.

- **B58. A slider key after Next, Previous or Pause can do nothing.** (Fixed.)
  - **Found by:** `3a.7b`; a 90s run of `crumbs-toolbar-keys` (toolbarMatches: `a slider click has not landed: it shows Play, "Step 1 of 69", the slider at 2.5`), then measured in Chromium at 1280x800 on the quicksort crumb.
  - **Repro:** on `/crumbs`, Run, Tab to the playback toolbar, press Back to the start, then Next step: the slider shows 1.1 (`Step 1 of 96`). Tab to the slider and press Up or Right: it still shows 1.1. A second Up goes to 1.2. Down or Left from a place like it can likewise go a tenth less than shown. PageUp and PageDown are right: they add ten, then round. At the ends the page is right too, but shows 0 or 100 while it is not quite there: pause upset seven frames into a replay and the slider shows 0 with the first node just fading in; Down, Left, PageDown or Home then goes to the start itself, and the node is gone.
  - **Root cause:** the slider's value is the playback's progress (`StepScrubber.tsx`), which at the start of a step, or where Pause stopped, lies between two tenths (1.0526 for step 1 of 96). The input shows it rounded to the 0.1 grid, but for an arrow `stepValue` (`@ui-sdk/core`, `foundation/number/steps.js`) steps a value off the grid from the grid point below it going up (above it going down), so from 1.0526 Up lands on 1.1, which was shown already.
  - **Fix:** the slider gets the value it shows (`shownProgress`, `client/src/visualiser/scrubber.ts`), so an arrow steps from there, and it shows 0 or 100 only at the very ends. The wider range for arrows (`offGridRange`) and the `edge:<key>` words of the slider are gone from the toolbar keys spec.

- **B59. A finished crumb comes back drawn too small or too high.** (Fixed.)
  - **Found by:** `3a.7d`; a 90s run of `crumbs-header-keys` (themeOnlyRecolours: a line of the AVL crumb moved 1.1px at a theme switch), then measured in Chromium at 1280x800 on all six array crumbs.
  - **Repro:** on `/crumbs`, finish the three tries of the AVL, forced-order or upset crumb, press Go back, then the browser's Back. The game comes back over with its drawing 0.2% to 0.7% smaller than it was. Switch the theme: it jumps to the size it had. It happens every time; the quicksort, bubble and insertion crumbs do not do it.
  - **Root cause:** `Stage.tsx` (`client/src/visualiser/Stage.tsx`) fits a new layout with `aheadRef.current`, the room the next step will need, also when the run is complete and there is no next step; the fit two frames after a new layout comes last and keeps it. The fit at a run's end passes no room (`complete ? null : ...`), so the next redraw fits the drawing right. With no room ahead while complete, tried on a copy, the drawing comes back right.
  - **Since #322:** merge sort has step bounds too, so it came back about 40px too high at 1280x800, more than the `refit` allowance takes: `crumbs-header-keys` failed on it.
  - **Fix:** `Stage.tsx` keeps whether the run is running or finished in one value, and a finished run has no room ahead, whichever fit reads it. `structs-compiler` has the same.
  - **Gate:** none of its own. The `refit` allowance (`refitted`, `bombadil/crumbs/recolour.ts`) stays for B56.

- **B60. Panning a drawing highlights its labels.** (Fixed.)
  - **Found by:** `3a.7e`; 90s runs of `crumbs-drawing-mouse` on macOS and Linux, then seen on screen in the recorded trace of one, in Chromium at 1280x800 on the quicksort crumb.
  - **Repro:** on `/crumbs`, press the mouse on a drawing and pan it. In about half of the pans the numbers under the bars near the press are left selected, with the browser's highlight on them, until the next click elsewhere. Starting beside the drawing and dragging onto it does the same.
  - **Root cause:** the stage handles the press itself (`Stage.tsx`, `client/src/visualiser/Stage.tsx`) but neither stops the browser's own text selection nor sets `user-select: none`, so the browser selects the labels while the drawing is panned.
  - **Fix:** nothing in a stage can be selected (`Stage.module.css`), on `/crumbs` and in every visualiser. `panSelectsNothing` (`bombadil/crumbs/mouseProperties.ts`) checks that a pan leaves no text selected. The generator still drops a selection before it goes on, since a drag beside a drawing may select other text of the page.

- **B61. After reloading a crumb scrolled down, going Back opens the landing page part-way down.** (Minor.)
  - **Found by:** `3a.8a`; a 90s run of `crumbs-running` at phone size on Linux (controlsReachable: the landing page came back scrolled down 531px, with "Play today's crumb" above the window), then measured in Chromium at 390x844 with a script of its own.
  - **Repro:** on a phone-sized window, open a long crumb (upset) and scroll to its end (503px). Reload: the page usually opens at its top. Press the structs.sh link, then "Play today's crumb", then the browser's Back. The landing page, which was left at its top, slides down to 503px. It happened every time the reload opened at the top (17 of 20 tries; in the other 3 the reload kept its place and Back was right). Without the reload, or without scrolling first, it never happened (0 of 20).
  - **Root cause:** not known. The crumb loads after the page, so the reloaded page is at first too short to be put back at 503px. The browser seems to keep that place and use it for a later history entry.
  - **Temporary gate:** none in the properties. The running generator scrolls up to the link like a visitor (`crumbsTargets`, `bombadil/crumbs/crumbsPage.ts`, gives the landing links above the window when none is on screen). That can stay when fixing B61.

- **B62. A label left selected can stop the debugger's drawing from being panned.** (Fixed.)
  - **Found by:** the `debugger-view` check of #241 (`viewMatches`: a drag of 128,323px did not move the view), then its trace: the labels `b,` and `d` had been left selected by an earlier drag.
  - **Repro:** on `/debugger`, compile, step until variables are drawn, unlock the view and pan the drawing so that some variable labels are left selected. Press on the background, nearer to a selected label than to any other text, and drag: the view stays put, as the browser drags the selected text instead. Chromium does it at once on Linux, and on macOS only when the press is held briefly (400ms) before moving. A press nearest to text that is not selected pans. Press beside a label, not on it: before the fix, dragging a label moved it independently (B45).
  - **Root cause:** the variable labels (`drawablePointer.tsx`) can be selected, unlike the nodes' values (`userSelect: 'none'` in `drawableNode.tsx`), and the pan does not stop the browser's own text selection. B60 is the same on `/crumbs`.
  - **Fix:** The diagram prevents text selection. Bombadil checks that no text in the drawing is selected and leaves the next pan to the browser.

- **B63. On a landscape phone (844×390), the Speed menu overflows the window so faster speeds cannot be clicked.** (Fixed.)
  - **Found by:** `3a.8e`; the first 120s run of `crumbs-drawing-mouse` at phone size turned to `844×390` and opened the Speed menu (`speedMatches`: `5× cannot be clicked in the Speed list`).
  - **Repro:** on `/crumbs`, set the viewport to `844×390` (landscape phone), scroll to the playback toolbar and click the `1×` Speed trigger. The 11-item `[role="listbox"]` opens 373.5px tall (extending to `y = 597` in a `390px`-tall window) with no scroll container, leaving `1.5×` through `5×` off the bottom of the screen.
  - **Root cause:** `.speedMenu` (`client/src/visualiser/Transport.module.css`) has no `max-height` (e.g. `var(--available-height)`) or `overflow-y: auto`, and at 373.5px tall plus the 42px trigger and 8px offset it cannot fit inside a 390px-tall viewport on either side.
  - **Fix:** in windows up to 520px tall the Speed menu lays the speeds out 4 across (3 rows, about 116px), and it is never taller or wider than the room beside the trigger (`--available-height`, `--available-width`), scrolling if it has to. The generator no longer turns to portrait first, so Bombadil opens the Speed menu in landscape. A Playwright regression checks that every speed can be clicked at landscape phone size.

- **B64. The session notification intercepts taps on the phone Files toolbar.** (Fixed in #271.)
  - **Found by:** [the phone debugger-files check of #260](https://github.com/gyoumi/structs.sh/actions/runs/52046027812/job/160926240800). The session started on the same step as Create folder. `dialogShown` expected a folder dialog and found none.
  - **Repro:** at 390×844 on `/debugger`, compile a valid program, immediately switch to Files and tap Create folder as "Debug session started." appears. In Chromium the tap at (304, 145) hits the alert. The same tap after it clears opens Create New Folder.
  - **Root cause:** the alert spans y=116–164 over the toolbar. It can appear after a button passes the hit test and before the tap lands.
  - **Fix:** The notification lets taps through and has no close button. The phone regression checks that all three toolbar controls are reachable while the notification is visible, then taps Create folder and verifies its dialog opens. Bombadil can create files and folders and delete entries during startup.

- **B65. The moving timeline label can intercept a click on the debugger controls above it.** (Fixed in #273.)
  - **Found by:** [the phone debugger-timeline job on #269](https://github.com/gyoumi/structs.sh/actions/runs/52108121181/job/161125288043). After dragging to the end of the first 30 steps of `append.c`, clicking Play jumped from index 29 to 18 without loading another step.
  - **Repro:** at 390×844, compile `append.c` and click Play. Focus the slider, press Home then End and click the centre of Play while the number crosses it. In Chromium, pausing the thumb's left transition at 56 ms put the label over (191, 778). That click jumped to 18. Clicking (191, 767) in the same position kept index 29 and loaded more steps.
  - **Root cause:** the slider sits below the buttons. Its value label accepts pointer events and extends up to y=774 over the button row. The label can reach the click point after hit testing and move away before the next observation.
  - **Fix:** the label no longer takes pointer events, so a click there presses the button. Bombadil clicks the centre of the buttons again.

- **B66. A game another tab finished can show a score of 0.** (Fixed.)
  - **Found by:** the `3c.2` trace, looked at in the inspector: after `syncOtherTabStorage` with three tries, the score card shows `0 / goal 34` beside `Goal reached ⭐` and `Highest 36`.
  - **Repro:** on `/crumbs`, let a tab learn of the finished game from `localStorage` alone (its `storage` event, with no `BroadcastChannel` message). The big score, and the phone's strip, say 0; after a reload they show the last try's score. Two ordinary tabs did not show it in Chromium: the second followed each run over the channel and kept its score.
  - **Root cause:** `showStored` (`client/src/crumbs/useSavedTries.ts`, formerly `applySynced`) only drew the last try's values, which dropped any run, and the big score is the count of the run on the stages. Coming back to a finished game restores that run (`restored`, `client/src/crumbs/Play.tsx`).
  - **Fix:** `useSavedTries` shows the finished game's last try ended with `useStageRun`'s `showEnded`, as a reload does, so the stage, score card, phone strip and Replay controls match. Bombadil's `persistWatch.ts` no longer allows 0. Unit tests and desktop and phone Playwright tests cover it.

- **B67. Four or more variable names on one node run into the node below.** (Minor.)
  - **Found by:** Astra's review of #286, from the generated program of seed 30.
  - **Repro:** point four variables at a node with another node right below it in the same column, in the same list or a separate one: the fourth name is hidden behind that node's circle. Above a circular list, the arrow going back runs through the fourth name instead (seed 73, line 31, along `left`; found by Astra's review of B37's fix).
  - **Root cause:** rows are 300 apart (`ROW_GAP` in `linkedListLayout.ts`), which is room for three names; each more needs 40 (`drawablePointer.tsx`).
  - **Temporary gate:** none: nothing checks that names are clear of nodes. Add a check when fixing B67.

- **B69. A struct or an empty array as Node Data is not drawn as its value.** (Minor.)
  - **Found by:** Astra's review of the fix of B34, by reading the code.
  - **Repro:** give a node a struct field, such as `struct point at;`, and choose it as Node Data: the node shows `[object Object]`. An empty array shows no text at all. A struct with a field called `toString` makes the drawing throw.
  - **Root cause:** `linkedListEntities.ts` writes any value with `toString()`.
  - **Temporary gate:** none: no program of the spec has such a field. Add one when fixing B69.

- **B68. An answer is typed on the line below its prompt until Enter.** (Fixed in #295.)
  - **Found by:** screenshots of the B13 fix (#293).
  - **Repro:** compile `list_length_recursive.c`, step until it waits for the list size, then type. The cursor and the digits are on the line below `Enter list size: ` and jump up to it on Enter.
  - **Root cause:** `Console.tsx` drew the input in a block of its own below the output, whether or not the last line had ended.
  - **Fix:** the input is laid out inline after an unfinished last line. Covered by `e2e/tests/input.spec.ts`; no Bombadil rule checks where the cursor is.

- **B70. Lists swap rows when a variable changes.** (Minor.)
  - **Found by:** the before/after videos for B37.
  - **Repro:** build `1 -> 2 -> 3` with `list` on 1 and a lone node 8, then run `struct node *curr = list->next;`: the list moves from the second row to the first and 8 the other way, though the heap did not change. They swap back once `curr` points at 1.
  - **Root cause:** `linkedListLayout.ts` gives lists their rows in the order the heap lists their nodes, which is the order the recording reaches them in from the variables, innermost and newest first.
  - **Temporary gate:** none: `drawingGraph.ts` does not check which list is in which row.

- **B71. A finished run can leave the slider at 99.9%.** (Fixed, minor.)
  - **Found by:** the nightly run of 29 December 2026 on `crumbs-toolbar-keys` (toolbarMatches: `Next step has not landed: it shows Replay, "Step 115 of 115", the slider at 99.9`).
  - **Repro:** it depends on timing: a run on one stage has to stop within 1 ms of its end. The toolbar then says Replay and the last step, but the slider stays just short of its end.
  - **Root cause:** the controller counts a run as complete from 1 ms before its end, while the slider's progress was worked out from the time alone. Since B58's fix it shows 100 only at exactly 100%. Two stages already showed 100 once complete (`dualSessionState.ts`).
  - **Fix:** a complete run's progress is 100 (`sampleOf`, `client/src/visualiser/sessionSnapshot.ts`).

- **B72. The Speed menu clips its last speeds on a 320x568 phone when the toolbar is near the middle of the screen.**
  - **Found by** `popupInsideViewport` in `visualiser-resize.ts` on `/visualiser/hash-tables`. With the Speed button centred at y=208, the last option extended below the window.
  - **Reproduce it** by opening a visualiser at 320x568, scrolling the Speed button to y=208 and opening Speed. The menu opens below the button at a height of 325px. Its 361px of content scrolls inside a 321px area, leaving the last speed at y=561 to 592. At y=284 the menu opens above the button at a height of 249px and shows about seven of the eleven speeds.
  - **Cause** The eleven speeds need about 365px in a single column, plus an 8px offset. The four-column layout in `Transport.module.css` applies only up to 520px high. In taller windows with too little space on either side of the button, Base UI limits the menu height and enables scrolling.
  - **Temporary exception** In `bombadil/visualiser/resizePopupChecks.ts`, `isB72SpeedClip` allows vertical clipping only above 520px in height with less than 373px on both sides of the button. The menu must sit entirely on screen, lie wholly on a side with the maximum available space without overlapping the trigger, contain eleven options that fit horizontally, allow vertical scrolling with `auto` or `scroll`, and use the larger available space with at most 24px left for positioning. These observations earn no Speed menu coverage. Remove the exception once the menu adapts to the available space.
