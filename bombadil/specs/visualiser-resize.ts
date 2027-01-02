// Visualiser at every window size: every visualiser-shell property, plus a
// layout that fits desktop, a 390x844 phone, the phone turned to 844x390 and
// a 320x568 narrow phone, popups that stay on screen at each, and SetViewport
// resizes (also mid-run) that settle with the drawing refitted, each popup
// opening on its click. Its actions visit every size, open the Speed menu at
// each, the More menu on the phone and the Shortcuts dialog turned, and
// switch between linked lists, BSTs, sorting and hash tables.
//
//   node bombadil/run.mjs --viewport phone --spec bombadil/specs/visualiser-resize.ts \
//     --path /visualiser/linked-lists --allow-path "/visualiser/*"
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

export {
  visualiserLayoutValid,
  popupInsideViewport,
  resizeRefitsCleanly,
  popupOpensOnTrigger,
  operationStartsPlayback,
  goalControlReachable,
} from '../visualiser/resizeProperties.ts';

export { visualiserResizeActions } from '../visualiser/resizeActions.ts';
