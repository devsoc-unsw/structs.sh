// Checkpoint 2a.1 and 2a.2 spec for the debugger (/debugger): the shared
// defaults and geometry checks, the compiler download, every compile settling
// the way its program should (a session, or clang's error for broken code), a
// superseded compile never showing its result, edits saved and kept across
// reloads and file switches, and the theme and inspector tabs changing only
// when clicked. Guided actions open files, edit and type into them (with
// syntax errors), compile, interrupt compiles and toggle theme and tabs.
//
//   node bombadil/run.mjs --spec bombadil/specs/debugger.ts \
//     --path /debugger --allow-path "/debugger*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { debuggerActions } from '../debugger/debuggerActions.ts';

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
