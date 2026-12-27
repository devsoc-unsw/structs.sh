// Checkpoint 1e.1 properties for the heap visualiser. The predicates live in
// heapChecks.ts and heapShareChecks.ts, which are unit tested in Node.
import { always, eventually, next, type Formula } from '@antithesishq/bombadil';
import { isDrawingFading } from './drawingHelpers.ts';
import { codePanelCell, operationsCell, playbackCell, routeCell } from './extractors.ts';
import { alwaysOnceFadedIn } from './fadeProperties.ts';
import {
  isHeapCountBounded,
  isHeapOrderPickerConsistent,
  isSettledHeapValid,
  readDrawnHeapKeys,
  type HeapOrder,
} from './heapChecks.ts';
import {
  heapCell,
  heapExplicitSubmitCell,
  heapOrderCell,
  heapSubmitActionCell,
} from './heapExtractor.ts';
import {
  decodeHeapShareTarget,
  matchesCompletedHeapOutcome,
  matchesHeapShareTarget,
  startedHeapOperation,
} from './heapShareChecks.ts';
import { isSettledPlayback } from './playbackChecks.ts';

const checkedOrderOf = (): HeapOrder | null => {
  const picker = heapOrderCell.current;
  return picker.kind === 'present' && picker.checkedOrders.length === 1
    ? picker.checkedOrders[0]
    : null;
};

/** The Heap order picker offers Max-heap and Min-heap, both enabled, with one checked. */
export const heapOrderPickerConsistent = always(() =>
  isHeapOrderPickerConsistent(heapOrderCell.current, operationsCell.current),
);

/** The drawing never shows more than fifteen nodes, bars or index labels, nor fourteen edges. */
export const heapCountBounded = always(() => isHeapCountBounded(heapCell.current));

/**
 * Once playback settles, the tree, edges, bars and index labels agree, form a
 * complete heap in the picked order, and a finished operation had its effect.
 * A drawing still fading in must finish within 1s first.
 */
export const heapSettledValid = alwaysOnceFadedIn(() =>
  isSettledHeapValid(
    heapCell.current,
    heapOrderCell.current,
    playbackCell.current,
    codePanelCell.current,
  ),
);

/**
 * When a new Insert, Pop or Min/Max switch starts from a settled heap with
 * keys `beforeKeys`, if it finishes uninterrupted it must leave the exact
 * expected multiset (`K + key`, `K - root`, or `K` for a switch or full insert).
 */
export const heapOperationOutcomeValid = always(() => {
  const beforePlayback = playbackCell.current;
  if (isDrawingFading() || !isSettledPlayback(beforePlayback)) return true;
  const beforeCode = codePanelCell.current;
  const beforeKeys = readDrawnHeapKeys(heapCell.current);
  const beforeOrder = checkedOrderOf();
  if (beforeKeys === null || beforeOrder === null) return true;
  const beforeRoute = routeCell.current;
  const beforeSegment = beforeRoute.kind === 'visualiser' ? beforeRoute.dataSegment : null;

  return next(() => {
    const afterRoute = routeCell.current;
    if (
      afterRoute.kind !== 'visualiser' ||
      afterRoute.topic !== 'heaps' ||
      afterRoute.dataSegment !== beforeSegment
    ) {
      return true;
    }
    const afterPlayback = playbackCell.current;
    const afterCode = codePanelCell.current;
    const afterOrder = checkedOrderOf();
    const op = startedHeapOperation({
      beforePlayback,
      beforeCode,
      beforeOrder,
      afterPlayback,
      afterCode,
      afterOrder,
      explicitSubmit: heapExplicitSubmitCell.current,
    });
    if (op === null) return true;
    const runTitle = afterCode.kind === 'present' ? afterCode.narrationTitle : '';

    const checkFinished = (): boolean | null => {
      const r = routeCell.current;
      if (r.kind !== 'visualiser' || r.topic !== 'heaps' || r.dataSegment !== beforeSegment) {
        return true;
      }
      const pb = playbackCell.current;
      const cp = codePanelCell.current;
      if (pb.kind !== 'present' || pb.status === 'idle') return true;
      if (cp.kind !== 'present' || cp.narrationTitle !== runTitle) return true;
      if (pb.status !== 'complete' || cp.narrationState !== 'done') return null;
      if (isDrawingFading()) return null;
      const afterKeys = readDrawnHeapKeys(heapCell.current);
      const finalOrder = checkedOrderOf();
      if (afterKeys === null || finalOrder === null) return false;
      return matchesCompletedHeapOutcome(beforeKeys, op, afterKeys, finalOrder);
    };

    const immediate = checkFinished();
    if (immediate !== null) return immediate;

    const watch = (): boolean | Formula => {
      if (heapSubmitActionCell.current) return true;
      const verdict = checkFinished();
      return verdict === null ? next(watch) : verdict;
    };
    return next(watch);
  });
});

/**
 * Opening a new valid heap share link draws the heap it encodes, in its
 * order, within 8s, unless the route moves on or an operation starts first.
 */
export const heapShareLinkRoundTrips = always(() => {
  const beforeRoute = routeCell.current;
  const beforeSegment = beforeRoute.kind === 'visualiser' ? beforeRoute.dataSegment : null;
  return next(() => {
    const afterRoute = routeCell.current;
    if (afterRoute.kind !== 'visualiser' || afterRoute.topic !== 'heaps') return true;
    if (afterRoute.dataSegment === beforeSegment) return true;
    const target = decodeHeapShareTarget(afterRoute.dataSegment);
    if (target === null) return true;
    const targetSegment = afterRoute.dataSegment;
    return eventually(() => {
      const r = routeCell.current;
      if (r.kind !== 'visualiser' || r.topic !== 'heaps' || r.dataSegment !== targetSegment) {
        return true;
      }
      const cp = codePanelCell.current;
      if (cp.kind === 'present' && cp.narrationState !== 'idle') return true;
      return matchesHeapShareTarget(heapCell.current, heapOrderCell.current, target);
    }).within(8, 'seconds');
  });
});
