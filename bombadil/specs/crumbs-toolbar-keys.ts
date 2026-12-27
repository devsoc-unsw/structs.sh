// Checkpoint 3a.7b spec for the playback toolbar, the slider and the Speed
// menu by keyboard on today's crumb (/crumbs), against the crumbs fixture API
// (bombadil/fixtureApi.mjs). The generator plays a whole game without a mouse
// (toolKeyActions.ts): it Tabs to the idle toolbar and Speed before the first
// Run, runs by Enter or Space, and while a try runs, in the replay after it
// and once over laps round the page by Tab, stopping at the toolbar (arrows
// round the ends, Home, End, Enter, Space, Escape), the slider (arrows,
// PageUp, PageDown, Home, End) and Speed (opened, moved through and closed by
// keys, digits typed); it ends each try by Skip, Skip to the end, the
// slider's End, or near the end then Next or Play. Every check of the
// playback spec (3a.5) holds for each key as for a click, those of the keys
// spec (3a.7a) for the focus and the help, and within 1s the toolbar shows
// its one Tab stop, focus and tooltip, and the Speed menu its speed, list,
// lit speed and choice. Keys on a drawing are 3a.7c's, Enter or Space on Go
// back, the home link, About, the theme and Share 3a.7d's
// (crumbs-header-keys.ts); Shift+Tab and keys with
// modifiers are not covered (Bombadil's PressKey has none), nor two digits in
// quick succession in the Speed menu, the phone (3a.8) or index drift (3c).
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-toolbar-keys.ts \
//     --path /crumbs --allow-path /crumbs --allow-path /
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { toolKeyActions } from '../crumbs/toolKeyActions.ts';

export {
  crumbShown,
  editorMatches,
  stagesMatch,
  scoreMatches,
  triesNeverPast3,
  controlsReachable,
  staysOnPage,
  noAlerts,
  gameGoesOn,
  toolbarMatches,
  pausedHolds,
  playingMovesOn,
  samePlaceSameView,
  speedIsReal,
  focusMatches,
  helpMatches,
  toolbarFocusMatches,
  speedMatches,
} from '../crumbs/toolKeyProperties.ts';
