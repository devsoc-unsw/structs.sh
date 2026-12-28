// Checkpoint 1c.2 spec for the AVL tree visualiser: every visualiser-shell
// property, plus the tree's own drawing properties (finite shapes, a settled
// strict BST that is height balanced, and traversals and rotations that keep
// every value), driven by shell actions that also aim the value input at nodes
// already in the tree, and run operations on a new tree still fading in.
//
//   node bombadil/run.mjs --spec bombadil/specs/visualiser-avl.ts \
//     --path /visualiser/avl-trees --allow-path "/visualiser/avl-trees*"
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
  avlSettledTreeValid,
  treePreservesValuesOnReadOnlyOps,
} from '../visualiser/treeProperties.ts';
