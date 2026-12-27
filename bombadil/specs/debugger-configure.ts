// Checkpoint 2c.3 spec for the Configure tab's annotations (/debugger):
// skips the tour, writes its own small tree once (root with annotate.c and
// four e2e programs) and opens the root folder, then compiles programs,
// annotate.c most often, steps on (many steps in one go) and mostly changes
// the type and stack roles, Node Data and Next Node, toggles sections,
// visits Inspect (stepping there too), steps back and forward, toggles the
// theme, and now and then recompiles, opens another program or reloads. The
// panel must show the model, annotate.c's heap must be drawn as its settings
// say, no variable that is off may be labelled, and menus must close. The
// shared defaults and the compile and view properties still apply.
//
//   node bombadil/run.mjs --spec bombadil/specs/debugger-configure.ts \
//     --path /debugger --allow-path "/debugger*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { configActions } from '../debugger/configActions.ts';

export {
  debuggerLoads,
  compilerFinishesLoading,
  debuggerControlsConsistent,
  compileOutcomeExpected,
  noEngineFailure,
  tourDismissed,
} from '../debugger/debuggerProperties.ts';

export { inspectorTabSelected, viewSettingsKept } from '../debugger/editorProperties.ts';

export {
  configShown,
  configRolesImmediate,
  fieldsOffered,
  drawingShown,
  noWrongLabels,
  menusClose,
} from '../debugger/configProperties.ts';
