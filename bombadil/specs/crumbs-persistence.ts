// Checkpoint 3c.2 spec for Crumbs localStorage persistence, mid-game & mid-run
// reloads, cross-tab sync (StorageEvent & BroadcastChannel), corrupted/full
// localStorage (QuotaExceededError save-failure alert), and /api/crumbs
// 404/503 recovery UI on desktop and phone.
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-persistence.ts \
//     --path /crumbs --allow-path /crumbs --allow-path /
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { persistActions } from '../crumbs/persistActions.ts';

export {
  crumbShown,
  stateMatches,
  storageMatches,
  broadcastResultDelivered,
  noFollowerSave,
  triesNeverPast3,
  runMovesOn,
  runCompletes,
  skipCompletes,
  controlsReachable,
  staysOnPage,
  gameGoesOn,
  pageScrolls,
  runShown,
} from '../crumbs/persistProperties.ts';
