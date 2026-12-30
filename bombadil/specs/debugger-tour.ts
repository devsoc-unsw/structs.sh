// Checkpoint 2a.2 spec for the debugger's onboarding tour (/debugger): walks
// the tour instead of skipping it (mostly Next, the beacon and each task
// step, now and then Back, the X and Skip), explores a little while it is
// closed and restarts it. The tour must never dead-end, must move on when
// clicked, must end, but only when the user ends it, and must leave the page clickable. The shared defaults
// and the compile and editor properties still apply.
//
//   node bombadil/run.mjs --spec bombadil/specs/debugger-tour.ts \
//     --path /debugger --allow-path "/debugger*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { tourActions } from '../debugger/tourActions.ts';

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
  tourNeverDeadEnds,
  tourAdvances,
  tourEnds,
  tourClosesOnlyWhenEnded,
  tourStaysClosedWhenEnded,
  tourLeavesPageUsable,
} from '../debugger/tourProperties.ts';
