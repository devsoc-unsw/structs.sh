// Checkpoint 2b.1 spec for stepping through debugger sessions (/debugger):
// skips the tour, seeds the file system, opens and compiles programs, then
// mostly steps forward to each program's end, steps back and forward again
// (also after the end), and now and then opens another file, edits, toggles
// theme and tabs, recompiles, or compiles while a step is being fetched.
// The timeline must never contradict itself, fetches and buttons must
// recover, the console must report each end once, and the same source must
// step through the same lines. The shared defaults and the compile and editor
// properties still apply. Play, the slider and stdin are 2b.2 and 2b.3.
//
//   node bombadil/run.mjs --spec bombadil/specs/debugger-stepping.ts \
//     --path /debugger --allow-path "/debugger*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { steppingActions } from '../debugger/stepActions.ts';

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
  stepControlsRecover,
  endReported,
  sameProgramSameSteps,
} from '../debugger/stepProperties.ts';
