// Checkpoint 3a.1 properties for loading today's crumb. /crumbs shows what
// the load watch says (loadWatch.ts) within 4s of each request, and says it
// is loading within 1s, before a slow answer could hide that; the page
// never asks the server more often than it was asked to; the header's links
// and a landing link can be clicked, and lead where they say; the only
// console errors are the client's three about a body that is not a crumb,
// never more of them than such replies sent. Time-limited checks are tied to their subject (a
// request, a click), so a new one restarts them. The run-wide counts live
// here: property closures survive reloads, unlike extractor state, and each
// state is counted once by its stamp.
import { always, eventually } from '@antithesishq/bombadil';
import { loadCell, type LoadModel } from './loadExtractor.ts';

const model = () => loadCell.current;

/** Requests asked for and console errors logged in the run, and the last state counted. */
const tally = { stamp: '', asks: 0, errors: 0 };
/** Adds this state's asks and errors to the run's, once per state. */
function counted(current: LoadModel): typeof tally {
  if (current.stamp !== tally.stamp) {
    tally.stamp = current.stamp;
    tally.asks += current.asks;
    tally.errors += current.errors.length;
  }
  return tally;
}

/** The errors the client logs for a 200 whose body is no crumb (useCrumb.ts), by their first line. */
const isExpectedError = (text: string): boolean =>
  text.startsWith('SyntaxError: ') ||
  text === 'Error: The crumb from the server is not in the expected format.' ||
  text === 'Error: The crumb date is not in the expected format.';

/**
 * Whenever /crumbs differs from what the watch says (loading while asking,
 * then the reply's notice or crumb), it matches within 4s, unless the
 * subject (the document and request) changes. A page that shows nothing,
 * more than one thing, or a notice whose Try again cannot be clicked differs.
 */
export const crumbLoads = always(() => {
  const { difference, subject } = model();
  if (difference === null) return true;
  return eventually(() => model().subject !== subject || model().difference === null).within(4, 'seconds');
});

/**
 * While a request has no answer the page says it is loading within 1s. A
 * slow answer's headers take 1.5s (SLOW_MS), so crumbLoads' 4s would let a
 * page that never says so match in time.
 */
export const loadingShown = always(() => {
  const { difference, subject, watch } = model();
  if (watch.status !== 'asking' || difference === null) return true;
  return eventually(() => model().subject !== subject || model().difference === null).within(1, 'seconds');
});

/**
 * The server never received more requests than the page was asked for (a
 * load, a link, Back or Forward onto /crumbs, or Try again), and a request
 * gets its answer within 4s: Try again really asks.
 */
export const oneRequestPerAsk = always(() => {
  const current = model();
  const { asks } = counted(current);
  if ((current.answer?.seq ?? 0) > asks) return false;
  if (current.watch.status !== 'asking') return true;
  const { subject } = current;
  return eventually(() => model().subject !== subject || model().watch.status !== 'asking').within(4, 'seconds');
});

/** After a click on Go back or the home link the path is / within 2s; after a landing link to /crumbs, /crumbs. */
export const headerLeadsHome = always(() => {
  const { heading, headingSubject } = model();
  if (heading === null) return true;
  return eventually(() => model().heading === null || model().headingSubject !== headingSubject).within(2, 'seconds');
});

/**
 * Instead of the shared noConsoleErrors: each console error is one of the
 * client's three texts for a body that is no crumb, and the run never logs
 * more of them than the server sent such replies.
 */
export const consoleErrorsExpected = always(() => {
  const current = model();
  const { errors } = counted(current);
  return current.errors.every(isExpectedError) && errors <= (current.answer?.logged ?? 0);
});

/**
 * A landing link to /crumbs, Go back and the home link can be clicked within 4s.
 * While they cannot, the generator waits (loadExtractor.ts, blocked) rather
 * than going another way, which would end the check unmet.
 */
export const crumbsReachable = always(() => !model().blocked || eventually(() => !model().blocked).within(4, 'seconds'));

/** On a phone, the page moves within 1s of each wheel turn on the gutter that had room to scroll (3a.8d). */
export const pageScrolls = always(() => {
  const { scrollStuck, scrollAsk } = model();
  if (!scrollStuck) return true;
  return eventually(() => !model().scrollStuck || model().scrollAsk !== scrollAsk).within(1, 'seconds');
});
