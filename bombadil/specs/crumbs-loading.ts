// Checkpoint 3a.1 spec for loading today's crumb (/crumbs), against the
// crumbs fixture API (bombadil/fixtureApi.mjs), which answers each request
// with the reply a cookie names: every e2e fixture crumb, an undated one,
// failed statuses and 200s whose body is no crumb, each also slow. The
// generator chooses a reply, then asks by Reload, Try again, or leaving and
// coming back, and now and then interrupts a slow request. The page must say
// it is loading, then show the reply's notice or crumb (introOf, the goal,
// three tries, the slots or lists, the target tree); the server must get one
// request per ask; the header must lead home; console errors must be the
// client's own for a broken body. Playing the crumb is 3a.2's.
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-loading.ts \
//     --path /crumbs --allow-path /crumbs --allow-path /
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { loadActions } from '../crumbs/loadActions.ts';

export {
  crumbLoads,
  loadingShown,
  oneRequestPerAsk,
  headerLeadsHome,
  consoleErrorsExpected,
  crumbsReachable,
  pageScrolls,
} from '../crumbs/loadProperties.ts';
