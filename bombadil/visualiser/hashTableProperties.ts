// Checkpoint 1d.1 properties for the hash table visualiser. The predicates
// live in hashTableChecks.ts, which is unit tested in Node.
import { always, eventually, next } from '@antithesishq/bombadil';
import { codePanelCell, playbackCell, routeCell } from './extractors.ts';
import {
  areHashTableBucketsValid,
  canTrackHashStepFrom,
  decodeValidHashShareSlots,
  isSettledHashTableValid,
  isValidHashOperationStep,
  parseHashOperationTitle,
  sameHashSlots,
} from './hashTableChecks.ts';
import { hashTableCell } from './hashTableExtractor.ts';

/** Eleven buckets where the canvas puts them, readable, with one wrap arrow and one pointer. */
export const hashTableStructureValid = always(() =>
  areHashTableBucketsValid(hashTableCell.current),
);

/** Once playback settles the table is fully shown and a valid linear-probing table. */
export const hashTableSettledProbingValid = always(() =>
  isSettledHashTableValid(hashTableCell.current, playbackCell.current, codePanelCell.current),
);

/**
 * Each step of a narrated Insert, Search or Delete changes at most the one
 * bucket that operation may change (Search none), forwards or backwards.
 */
export const hashTableOperationStepsValid = always(() => {
  const before = hashTableCell.current;
  if (before.kind !== 'drawn') return true;
  const beforeSlots = before.buckets.map((bucket) => bucket.slot);
  const beforePlayback = playbackCell.current;
  const beforeCode = codePanelCell.current;
  return next(() => {
    const afterCode = codePanelCell.current;
    if (!canTrackHashStepFrom(beforePlayback, beforeCode, afterCode)) return true;
    const after = hashTableCell.current;
    if (after.kind !== 'drawn') return true;
    const op = parseHashOperationTitle(
      afterCode.kind === 'present' ? afterCode.narrationTitle : '',
    );
    return isValidHashOperationStep(
      beforeSlots,
      after.buckets.map((bucket) => bucket.slot),
      op,
    );
  });
});

/**
 * Opening a new valid hash table share link draws exactly the table it
 * encodes within 8s, unless the route moves on or an operation starts first.
 */
export const hashTableShareLinkRoundTrips = always(() => {
  const beforeRoute = routeCell.current;
  const beforeSegment = beforeRoute.kind === 'visualiser' ? beforeRoute.dataSegment : null;
  return next(() => {
    const afterRoute = routeCell.current;
    if (afterRoute.kind !== 'visualiser' || afterRoute.topic !== 'hash-tables') return true;
    if (afterRoute.dataSegment === beforeSegment) return true;
    const expected = decodeValidHashShareSlots(afterRoute.dataSegment);
    if (expected === null) return true;
    const targetSegment = afterRoute.dataSegment;
    return eventually(() => {
      const r = routeCell.current;
      if (r.kind !== 'visualiser' || r.topic !== 'hash-tables' || r.dataSegment !== targetSegment) {
        return true;
      }
      const cp = codePanelCell.current;
      if (cp.kind === 'present' && cp.narrationState !== 'idle') return true;
      const ht = hashTableCell.current;
      if (ht.kind !== 'drawn') return false;
      return sameHashSlots(
        ht.buckets.map((b) => b.slot),
        expected,
      );
    }).within(8, 'seconds');
  });
});
