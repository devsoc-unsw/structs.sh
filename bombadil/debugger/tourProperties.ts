// Checkpoint 2a.2 properties for the debugger's onboarding tour. The view is
// read by tourChecks.ts, unit tested in Node.
import { always, eventually, next } from '@antithesishq/bombadil';
import { sessionCell } from './debuggerExtractor.ts';
import { compileReachableCell, tourCell } from './tourExtractor.ts';

const isClosed = (): boolean => tourCell.current.view.status === 'closed';
const isAwaitingStep = (): boolean => tourCell.current.advance.status === 'awaiting';

/** Seeding and reloads load the page again, which may not show its tour yet. */
const isPageReloaded = (): boolean => ['seed', 'reload'].includes(sessionCell.current.action);

/** The tour never shows a step the user cannot leave (no buttons and no task). */
export const tourNeverDeadEnds = always(() => tourCell.current.view.status !== 'invalid');

/**
 * After a click on a tour button, the beacon or a task's target, the tour
 * settles on another step within 6s. tourActions only waits until then, so no
 * later click can hide a step that is stuck.
 */
export const tourAdvances = always(() => {
  if (!isAwaitingStep()) return true;
  return eventually(() => !isAwaitingStep()).within(6, 'seconds');
});

/** An open tour closes within 30s. */
export const tourEnds = always(() => {
  if (isClosed()) return true;
  return eventually(isClosed).within(30, 'seconds');
});

/** An open tour must come back after a task unless a failed compile revealed diagnostics. */
export const tourClosesOnlyWhenEnded = always(() => {
  if (isClosed()) return true;
  return next(() => !isClosed() || tourCell.current.endedByUser || tourCell.current.diagnostics || isPageReloaded());
});

/** Once the user ends the tour (Skip, Close, or Last), it stays closed until restarted or reloaded. */
export const tourStaysClosedWhenEnded = always(() => {
  if (!tourCell.current.endedByUser || !isClosed()) return true;
  return next(() => isClosed() || !tourCell.current.endedByUser || isPageReloaded());
});

/** Within 2s of the tour closing, a click on Compile reaches Compile. */
export const tourLeavesPageUsable = always(() => {
  if (isClosed()) return true;
  return next(
    () =>
      !isClosed() ||
      isPageReloaded() ||
      eventually(() => compileReachableCell.current).within(2, 'seconds'),
  );
});
