// Checkpoint 1e.1 spec for the heap visualiser: every visualiser-shell
// property, plus the heap's own drawing properties (a consistent Heap order
// picker, at most fifteen keys drawn, a settled heap whose tree, bars and
// index labels agree and keep the picked order, and share links that
// round-trip), driven by shell actions that also flip the order, insert keys
// that stress sift-up and the full heap, and visit heap share links.
//
//   node bombadil/run.mjs --spec bombadil/specs/visualiser-heaps.ts \
//     --path /visualiser/heaps --allow-path "/visualiser/heaps*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
  transportConsistent,
  codePanelConsistent,
  completedPlaybackAtEnd,
  playingMakesProgress,
  operationsConsistent,
  dataActionsConsistent,
  copyFeedbackResets,
  workspaceLoadsOnVisualiserRoute,
  themeConsistent,
  themeSynced,
  zoomControlsConsistent,
  shortcutsDialogConsistent,
  structureNavConsistent,
  noInvalidStageTransform,
} from './visualiser-shell.ts';

export { heapActions } from '../visualiser/heapActions.ts';

export {
  heapOrderPickerConsistent,
  heapCountBounded,
  heapSettledValid,
  heapOperationOutcomeValid,
  heapShareLinkRoundTrips,
} from '../visualiser/heapProperties.ts';
