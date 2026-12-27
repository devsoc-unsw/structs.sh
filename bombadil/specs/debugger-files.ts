// Checkpoint 2c.1 spec for the debugger's file manager (/debugger): skips the
// tour, writes its own small tree once and opens the root folder, then
// clicks folders and files, creates files and folders under many names
// (also refused duplicates and blank names), deletes the open file or a
// folder, writes programs into files and compiles them, reloads, and fills
// localStorage to the last character with work in between. The rows shown,
// the stored tree, the open file's text and the dialogs must follow the model
// (filesWatch.ts), reloads must bring back the stored tree, and a valid
// program must compile. There is no rename in the client, so none is tested.
//
//   node bombadil/run.mjs --spec bombadil/specs/debugger-files.ts \
//     --path /debugger --allow-path "/debugger*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { filesActions } from '../debugger/filesActions.ts';

export {
  debuggerLoads,
  compilerFinishesLoading,
  debuggerControlsConsistent,
  noEngineFailure,
  tourDismissed,
} from '../debugger/debuggerProperties.ts';

export {
  treeShown,
  treeStored,
  openFileShown,
  dialogShown,
  saveWarningShown,
  filesSurviveReload,
  fileCompiles,
} from '../debugger/filesProperties.ts';
