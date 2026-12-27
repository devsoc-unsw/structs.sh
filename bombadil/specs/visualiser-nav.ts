// Checkpoint 1a.4 cross-topic spec: every visualiser-shell property, driven by
// actions that also switch topics through StructureNav and its More menu
// mid-run, so one run covers several topics' workspaces.
//
//   node bombadil/run.mjs --spec bombadil/specs/visualiser-nav.ts \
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

export { visualiserNavActions } from '../visualiser/navActions.ts';
