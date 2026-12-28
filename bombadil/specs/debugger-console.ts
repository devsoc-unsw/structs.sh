// Checkpoint 2b.3 spec for console input and recompiling while a program
// waits (/debugger): skips the tour, seeds the file system and opens every
// folder, then mostly compiles the two programs that read stdin (sum_input.c
// and list_length_recursive.c), sometimes one that reads nothing, types lines
// into the console and follows the program with Step forward, Play and the
// slider, ends the input with Ctrl+D or stops the program with Ctrl+C, presses
// Enter together with Step forward, Play or Compile, and recompiles or opens
// another file while a program waits. The console must show the typed lines
// and the program's output for that input, in order, and its input must hold
// what was typed. The stepping, timeline, compile and editor properties still
// apply. StackInspector (the Inspect tab) reads no stack data yet, so only
// noUncaughtExceptions covers it.
//
//   node bombadil/run.mjs --spec bombadil/specs/debugger-console.ts \
//     --path /debugger --allow-path "/debugger*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { consoleActions } from '../debugger/consoleActions.ts';

export {
  debuggerLoads,
  compilerFinishesLoading,
  debuggerControlsConsistent,
  compilingPageReset,
  compileOutcomeExpected,
  sessionCommandMatchesProgram,
  sessionCommandPrinted,
  compileSettles,
  noEngineFailure,
  tourDismissed,
} from '../debugger/debuggerProperties.ts';

export {
  editorTextSaved,
  filesKept,
  editorShowsOwnCode,
  inspectorTabSelected,
  viewSettingsKept,
} from '../debugger/editorProperties.ts';

export {
  steppingConsistent,
  highlightInOwnFile,
  stepSettles,
  bufferSettles,
  stepControlsRecover,
  endReported,
  sameProgramSameSteps,
} from '../debugger/stepProperties.ts';

export { consoleShowsRun, consoleInputKept, consoleCaretDrawn } from '../debugger/consoleProperties.ts';
