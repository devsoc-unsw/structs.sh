// Which runs the running spec (3a.3) lets end by themselves at 5×, and when:
// a pure policy for its generator (runActions.ts). A run at 5× that really
// plays at 1× only shows if the run is long, so the first must be a telling
// one (fastRunEnds); a quick one may follow. It registers no extractor.
import { arrayCrumbOf } from './swapWatch.ts';

/**
 * What a run of a crumb's template tells when left to end by itself at 5×:
 * - telling: it takes 8 to 23s, but over 45s at 1×, so a false 5× shows.
 * - quick: a false 5× may not show. Bubble's shortest runs end within 30s at
 *   1× too, and insertion's two stages keep a clock of their own.
 * - long: about 40s or more even at 5×, so it is never left to end by itself.
 */
export type RunLength = 'telling' | 'quick' | 'long';
const LENGTHS: Record<ReturnType<typeof arrayCrumbOf>['template'], RunLength> = {
  'quicksort-most-comparisons': 'telling',
  'avl-most-rotations': 'telling',
  'bst-forced-order': 'telling',
  'bubble-exact-passes': 'quick',
  'insertion-beats-merge': 'quick',
  'upset-bst-beats-avl': 'long',
};
export const runLengthOf = (reply: string): RunLength => LENGTHS[arrayCrumbOf(reply).template];

/** Times in ms since the spec started: now, and the last run of each kind left to end by itself. */
export type NaturalTimes = { now: number; telling: number | null; quick: number | null };

/** A run of each kind is left at most this often. */
const EVERY_MS = 50000;
/** The first telling run comes not before FIRST_MS and, once at SURE_MS, on the next try that can: fastRunEnds needs 30s of a 60s run. */
const FIRST_MS = 5000;
const SURE_MS = 15000;

/** Whether the generator should ask for a telling crumb next, and play it out: none was left to end by itself yet. */
export const wantsTelling = ({ now, telling }: NaturalTimes): boolean => telling === null && now >= FIRST_MS;

/** Whether a try of the reply is left to end by itself: never, perhaps, or surely. */
export function naturalRun(reply: string, times: NaturalTimes): 'never' | 'perhaps' | 'surely' {
  const { now, telling, quick } = times;
  const length = runLengthOf(reply);
  switch (length) {
    case 'long':
      return 'never';
    case 'quick':
      return telling !== null && (quick === null || now - quick >= EVERY_MS) ? 'surely' : 'never';
    case 'telling':
      if (telling !== null) return now - telling >= EVERY_MS ? 'surely' : 'never';
      return now >= SURE_MS ? 'surely' : now >= FIRST_MS ? 'perhaps' : 'never';
    default:
      return length satisfies never;
  }
}
