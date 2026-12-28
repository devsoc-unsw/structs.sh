// Checkpoint 1c.1 spec for the binary search tree visualiser: every
// visualiser-shell property, plus the tree's own drawing properties (finite
// shapes, a settled strict BST, and traversals and rotations that keep every
// value), driven by shell actions that also aim the value input at nodes
// already in the tree, and run operations on a new tree still fading in.
//
//   node bombadil/run.mjs --spec bombadil/specs/visualiser-bst.ts \
//     --path /visualiser/binary-search-trees --allow-path "/visualiser/binary-search-trees*"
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

export { treeActions } from '../visualiser/treeActions.ts';

export {
  treeVisibleShapesValid,
  bstSettledTreeValid,
  treePreservesValuesOnReadOnlyOps,
} from '../visualiser/treeProperties.ts';
