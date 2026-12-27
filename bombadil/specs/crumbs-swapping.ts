// Checkpoint 3a.2 spec for swapping the numbers of today's crumb (/crumbs),
// against the crumbs fixture API (bombadil/fixtureApi.mjs). The generator
// chooses one of the array crumbs (every template but index drift), plays it
// for 6 to 14 swaps (picks, unpicks, locked slots, reloads and leaving with a
// slot picked), then asks for another. After every click the slots, the live
// line, the drawings, the readouts and the tries must show what the swap watch
// says; every value must slide back into its slot; every free slot must stay
// clickable; and no swap may use a try. Running and scoring are 3a.3's. It also
// runs at 390x844 (--viewport phone, 3a.8b), where fourteen slots take two rows.
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-swapping.ts \
//     --path /crumbs --allow-path /crumbs --allow-path / [--viewport phone]
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { swapActions } from '../crumbs/swapActions.ts';

export {
  crumbShown,
  slotsMatch,
  stagesMatch,
  triesUntouched,
  valuesSettle,
  slotsReachable,
} from '../crumbs/swapProperties.ts';
