// Checkpoint 2b.2 spec for Play, the 30-step buffer and the timeline slider
// (/debugger): skips the tour, seeds the file system, opens short and long
// programs and compiles them, then mostly clicks Play (also on a fresh
// session, during a buffer and with 30 or more steps ahead), Step forward and
// Play or the slider in one go, the slider (clicks, drags and keys) and the
// step buttons, also after the end, and now and then Play and Compile in one
// go. A step that arrives after the slider moved leaves the step chosen. Every
// buffer must load 30 steps unless the program ends or waits for input, never
// move the index, and be over within 15s; jumps land where the pointer or key
// says; steps a buffer loaded show the same lines whenever they are shown.
// The stepping, compile and editor properties still apply.
//
//   node bombadil/run.mjs --spec bombadil/specs/debugger-timeline.ts \
//     --path /debugger --allow-path "/debugger*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { timelineActions } from '../debugger/timelineActions.ts';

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
