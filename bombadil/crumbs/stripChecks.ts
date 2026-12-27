// What the phone's score strip above the slots must show on /crumbs (3a.8a),
// as a pure check of a run watch (runWatch.ts) against the page (stripPage.ts,
// readStrip). Up to STRIP_WIDTH the strip repeats the score for sight only:
// the big readout's value, `/ goal`, a mark, for quicksort the step's
// comparison, and the tries left; wider, it is not displayed. The mark is a
// star when the shown score reaches the goal (once over the best solved try's,
// before that the latest try's if it solved the crumb, kept through the next
// run), else a cross when the latest try missed and no run is under way. A
// higher score is better on every array crumb. Texts are written out here by
// hand, never imported from client/. Unit tested in Node.
import type { SeenRun } from './runChecks.ts';
import { MOST_TRIES, type RunWatch } from './runWatch.ts';
import { firstDifference, show } from './swapChecks.ts';
import { arrayCrumbOf } from './swapWatch.ts';

/** The strip as the page shows it: each text as seen, '' for no mark; comparison null when none. */
export type SeenStrip = { value: string; goal: string; mark: string; comparison: string | null; left: string };

/** The widest window that shows the strip. */
export const STRIP_WIDTH = 860;

const STAR = '⭐';
const CROSS = '✗';
const QUICKSORT = 'quicksort-most-comparisons';

type Playing = Exclude<RunWatch, { status: 'away' | 'loading' }>;

/** The mark the strip must show for the game. */
function markOf(game: Playing): string {
  const solved = game.tries.flatMap((tried) => (tried.kind === 'solved' ? [tried] : []));
  const last = game.tries.at(-1);
  const shown = game.status === 'over' ? solved : last?.kind === 'solved' ? [last] : [];
  if (shown.some((tried) => tried.goal)) return STAR;
  return game.status !== 'running' && last?.kind === 'missed' ? CROSS : '';
}

/** Whether `a op b` holds. */
function holds(a: number, op: string, b: number): boolean {
  switch (op) {
    case '<':
      return a < b;
    case '≤':
      return a <= b;
    case '>':
      return a > b;
    case '≥':
      return a >= b;
    default:
      return false;
  }
}

/** Why a comparison's text is not true to itself, or null: `<a> <op> <b> <✓ or ✗>`, the mark right for the numbers. */
function comparisonWrong(text: string): string | null {
  const found = /^(-?\d+) (<|≤|>|≥) (-?\d+) (✓|✗)$/.exec(text);
  if (found === null) return `the strip's comparison is ${show(text)}, not a comparison of two numbers with its mark`;
  const right = holds(Number(found[1]), found[2], Number(found[3])) ? '✓' : '✗';
  return found[4] === right ? null : `the strip's comparison ${show(text)} is marked ${found[4]}, not ${right}`;
}

/** Why the strip's comparison is wrong, or null: as the Step card says, only for quicksort, and true to itself. */
function comparisonDifference(reply: string, strip: string | null, stepCard: string | null): string | null {
  const differs = firstDifference([["the strip's comparison", strip, stepCard]]);
  if (differs !== null) return differs;
  if (strip === null) return null;
  const { template } = arrayCrumbOf(reply);
  if (template !== QUICKSORT) return `the strip shows the comparison ${show(strip)} on ${template}, which has no Step card`;
  return comparisonWrong(strip);
}

/**
 * Why the strip and the cards it repeats say different things in one state, or
 * null: its value the big readout's, its comparison the Step card's and true to
 * itself. The page draws them together, so this holds in every state, where a
 * check that waits would miss a comparison that is gone with the next step.
 * Null too with no strip or no game.
 */
export function stripUnlike(watch: RunWatch, seen: SeenRun | null, strip: SeenStrip | null, stepCard: string | null): string | null {
  if (watch.status === 'away' || watch.status === 'loading' || seen === null || strip === null) return null;
  return firstDifference([["the strip's value", strip.value, seen.readouts.at(0)?.value ?? '(no readout)']])
    ?? comparisonDifference(watch.board.reply, strip.comparison, stepCard);
}

/**
 * Null when the strip is right, else the first difference in words. Null too
 * while away or loading, or when the page shows no game (editorDifference
 * says so).
 */
export function stripDifference(watch: RunWatch, seen: SeenRun | null, strip: SeenStrip | null, width: number, stepCard: string | null): string | null {
  if (watch.status === 'away' || watch.status === 'loading' || seen === null) return null;
  if (width > STRIP_WIDTH) return strip === null ? null : `the strip is shown in a window ${width}px wide, wider than ${STRIP_WIDTH}px`;
  if (strip === null) return `the strip is missing in a window ${width}px wide`;
  const { reply } = watch.board;
  const parts = firstDifference([
    ["the strip's value", strip.value, seen.readouts.at(0)?.value ?? '(no readout)'],
    ["the strip's goal", strip.goal, `/ ${arrayCrumbOf(reply).goal}`],
    ["the strip's mark", strip.mark, markOf(watch)],
    ["the strip's tries left", strip.left, `${MOST_TRIES - watch.tries.length} left`],
  ]);
  return parts ?? comparisonDifference(reply, strip.comparison, stepCard);
}
