// Checkpoint 3a.7a spec for the slots, Run and Skip by keyboard on today's
// crumb (/crumbs), against the crumbs fixture API (bombadil/fixtureApi.mjs).
// The generator plays the array crumbs as the running spec does (3a.3), but
// by keys: it reaches each stop by Tab, picks, unpicks and swaps numbers with
// Enter and Space, carries a picked number with Left and Right (over locked
// slots, and past the last free one), clears a pick with Escape (on the
// picked slot, on another, and off the slots, where it does nothing), runs
// with Enter or Space (now and then by mouse, or with a slot picked), Tabs
// round the page while a run plays and skips it by key, or lets a short one
// end by itself with Skip focused; once over it Tabs past Share, never
// pressing it. It opens and closes the "Keyboard controls" help. Every check
// of 3a.3 still holds, and within 1s of each focus move the page focuses the
// stop the focus watch says, with its ring when a key brought it there; the
// help is as the keys left it. Keys inside the playback toolbar, the slider
// and Speed are 3a.7b's (crumbs-toolbar-keys.ts), keys on a drawing 3a.7c's
// (crumbs-drawing-keys.ts), and Enter or Space on the header and Share
// 3a.7d's (crumbs-header-keys.ts); Shift+Tab is not
// covered (Bombadil's PressKey has no modifiers), nor the phone (3a.8).
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-keys.ts \
//     --path /crumbs --allow-path /crumbs --allow-path /
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { keyActions } from '../crumbs/keyActions.ts';

export {
  crumbShown,
  editorMatches,
  stagesMatch,
  scoreMatches,
  triesNeverPast3,
  runMovesOn,
  fastRunEnds,
  controlsReachable,
  speedMatches,
  staysOnPage,
  noAlerts,
  gameGoesOn,
  focusMatches,
  helpMatches,
} from '../crumbs/keyProperties.ts';
