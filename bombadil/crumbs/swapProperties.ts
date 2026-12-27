// Checkpoint 3a.2 properties for swapping the numbers of today's crumb. Once
// on /crumbs the crumb is shown within 4s; after every click the slots, the
// live line, the drawings, the readouts and the tries show what the swap
// watch says (swapWatch.ts, swapChecks.ts) within 1s; within 1s of a swap
// every value sits in its slot; every free slot, and Go back or the home
// link, can be clicked. Each time-limited check is tied to its subject (an
// arrival, a click, a swap), so a new one restarts it. The generator waits
// while a check is open (swapExtractor.ts, waitFor; swapActions.ts for the
// slide), so a page that never matches fails rather than being moved on from.
import { always, eventually } from '@antithesishq/bombadil';
import { swapCell, type SwapModel } from './swapExtractor.ts';

const model = () => swapCell.current;

/** Whenever `differs` holds, it stops within `seconds`, unless the subject `of` changes first. */
const settlesWithin = (seconds: number, of: (m: SwapModel) => string | null, differs: (m: SwapModel) => boolean) =>
  always(() => {
    const current = model();
    if (!differs(current)) return true;
    const subject = of(current);
    return eventually(() => of(model()) !== subject || !differs(model())).within(seconds, 'seconds');
  });

/** Once a document is on /crumbs, it shows the crumb within 4s: slots, and an answer received since it started. */
export const crumbShown = settlesWithin(4, (m) => m.arrival, (m) => m.watch.status === 'loading');

/** The slots (value, lock, aria-pressed) and the live line match the watch within 1s of each click or arrival. */
export const slotsMatch = settlesWithin(1, (m) => m.click, (m) => m.slotsDifference !== null);

/** The drawings and the readouts that follow the arrangement match it within 1s of each click or arrival. */
export const stagesMatch = settlesWithin(1, (m) => m.click, (m) => m.stagesDifference !== null);

/** Swapping uses no try: three tries left, three empty chips, Run on, Skip off, no Share and no score, within 1s. */
export const triesUntouched = settlesWithin(1, (m) => m.click, (m) => m.triesDifference !== null);

/** Within 1s of a swap every value sits in its slot again (the span's box, centred in the button's). */
export const valuesSettle = settlesWithin(1, (m) => m.swap, (m) => !m.settled);

/**
 * Every free slot, and Go back or the home link, can be clicked within 4s;
 * on /, a landing link. While they cannot, the generator waits
 * (swapExtractor.ts, blocked) rather than going another way, so a dead slot
 * fails here.
 */
export const slotsReachable = always(() => !model().blocked || eventually(() => !model().blocked).within(4, 'seconds'));
