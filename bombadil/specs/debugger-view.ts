// Checkpoint 2c.5 spec for the drawing's view (/debugger): the drawing
// spec's sessions (debugger-drawing.ts: its own tree, generated and known
// programs, every way of stepping), and now and then a move of the view:
// unlocking and locking, one wheel event or many over the drawing, and
// drags from anywhere on the drawing. Locked, the view shows the whole
// drawing (every node, its value and its names) at 100% or less, no less than
// 25%, as near the nodes' mean as it can, and wheel events and drags do
// nothing; unlocking keeps that view; unlocked, it zooms by 1.045 per
// vertical notch (25% to 400%), ignores sideways scrolls,
// pans against each drag and stays put while steps are shown. Resizing
// the pane must preserve the centre and zoom in either mode. The drawing
// must still be the heap at the line shown, hold together and keep its nodes
// apart. Value fit is not checked because browsers mismeasure text at low zoom.
//
//   node bombadil/run.mjs --spec bombadil/specs/debugger-view.ts \
//     --path /debugger --allow-path "/debugger*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { viewActions } from '../debugger/viewActions.ts';

export {
  debuggerLoads,
  compilerFinishesLoading,
  debuggerControlsConsistent,
  compileOutcomeExpected,
  noEngineFailure,
  tourDismissed,
} from '../debugger/debuggerProperties.ts';

export { inspectorTabSelected, viewSettingsKept } from '../debugger/editorProperties.ts';

export { drawingMatches, nextNodeShown, drawingHoldsTogether, nodesApart } from '../debugger/drawingProperties.ts';

export {
  viewReadable,
  viewReachable,
  viewMatches,
  viewControlsAgree,
  drawingTextUnselected,
  wholeDrawingSeen,
} from '../debugger/viewProperties.ts';
