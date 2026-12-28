// Checkpoint 2c.2 spec for the console's shell commands (/debugger): skips
// the tour, writes the file manager spec's small tree once and opens the
// root folder, then mostly types commands at the console's prompt (ls,
// mkdir, touch, rm, cd, pwd, clear, unknown words and blank lines, built
// from the model) and presses Enter, with pane clicks, Create and Delete,
// programs written into new files, Compile then Ctrl+C, reloads and the
// theme in between. The console must show the model's lines and prompt,
// and commands must change the stored tree and the pane as the model does.
//
//   node bombadil/run.mjs --spec bombadil/specs/debugger-shell.ts \
//     --path /debugger --allow-path "/debugger*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { shellActions } from '../debugger/shellActions.ts';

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

export { consoleShown, consoleCaretShown, sessionLineShown, promptReturns } from '../debugger/shellProperties.ts';
