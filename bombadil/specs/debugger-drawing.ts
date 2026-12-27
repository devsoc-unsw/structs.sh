// Checkpoint 2c.4 spec for the drawing beside the Configure panel
// (/debugger): skips the tour, writes its own small tree once (root with
// drawing.c and four known programs) and opens the root folder, then writes
// random straight-line C programs that build, relink and free lists and
// trees into drawing.c, compiles them and steps through them in every way
// the page offers: single steps, runs of steps, Play, the slider, steps
// back and quick hurries, and for a tree Next Node set to `right`. Every
// fifth session or so runs a known program instead. At every step the
// drawing must be the heap at the line shown, worked out from the C text
// alone, settle into the client's layout, keep its nodes apart and fit its
// values. The shared defaults and the compile properties still apply.
//
//   node bombadil/run.mjs --spec bombadil/specs/debugger-drawing.ts \
//     --path /debugger --allow-path "/debugger*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { drawingActions } from '../debugger/drawingActions.ts';

export {
  debuggerLoads,
  compilerFinishesLoading,
  debuggerControlsConsistent,
  compileOutcomeExpected,
  noEngineFailure,
  tourDismissed,
} from '../debugger/debuggerProperties.ts';

export { inspectorTabSelected, viewSettingsKept } from '../debugger/editorProperties.ts';

export { drawingMatches, nextNodeShown, drawingHoldsTogether, nodesApart, valuesFit } from '../debugger/drawingProperties.ts';
