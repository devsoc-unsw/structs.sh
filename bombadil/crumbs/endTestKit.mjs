// Helpers shared by the unit tests of the end of today's crumb (3a.4): tries,
// watches, the crumbs' dates and share headers, and the right page for a game,
// all written out by hand from the contract and the e2e fixtures, never from
// bombadil/crumbs or client/.
import { START_OF } from './crumbsTestKit.mjs';
import { chipOf } from './crumbsScoreKit.mjs';

export const solved = (score, goal) => ({ kind: 'solved', score, goal });
export const missed = (reason) => ({ kind: 'missed', reason });
export const free = (reply, values, announced = '') => ({ status: 'free', reply, values, announced });
export const over = (reply, tries, values = START_OF[plain(reply)], announced = '') => ({ status: 'over', board: free(reply, values, announced), tries });
export const ready = (reply, tries, stages = 'before') => ({ status: 'ready', board: free(reply, START_OF[plain(reply)]), tries, stages });
export const running = (reply, tries, begun = true) => ({ status: 'running', board: free(reply, START_OF[plain(reply)]), tries, begun });
export const AWAY = { status: 'away' };
export const LOADING = { status: 'loading' };

export const plain = (reply) => reply.replace(/^slow-/, '');

/** Each dated array reply's day in October 2026, by hand from crumbReplies.ts's contract. */
export const DAY_OF = { quicksort: 3, bubble: 4, insertion: 5, avl: 6, 'forced-order': 7, upset: 8 };
export const DATED_ARRAY = Object.keys(DAY_OF);

/** The first line Share copies for each array reply: number, title and goal, by hand from the e2e fixtures. */
export const HEADER_OF = {
  quicksort: 'Structs CRUMBS #12 · Quicksort · Goal 34',
  undated: 'Structs CRUMBS #12 · Quicksort · Goal 34',
  bubble: 'Structs CRUMBS #21 · Bubble sort · Goal 11',
  insertion: 'Structs CRUMBS #22 · Insertion beats merge · Goal 10',
  avl: 'Structs CRUMBS #23 · AVL tree · Goal 6',
  'forced-order': 'Structs CRUMBS #24 · Forced order · Goal 5',
  upset: 'Structs CRUMBS #25 · Upset · Goal 4',
};

/** Three tries of each crumb, as the evaluator counts them; some best tries are not the last, and some misses follow a solved try. */
export const GAMES = {
  quicksort: [solved(30, false), solved(36, true), solved(34, true)],
  undated: [solved(34, true), solved(30, false), solved(31, false)],
  bubble: [solved(9, false), solved(11, true), missed('Took 5 passes — needed 4')],
  insertion: [missed('Insertion made 20 comparisons — merge made 17'), solved(8, false), solved(9, false)],
  avl: [solved(5, false), solved(7, true), solved(6, true)],
  'forced-order': [missed('That order builds a different tree from the target.'), solved(6, true), solved(4, false)],
  upset: [missed('BST passed 42 nodes — AVL passed 38'), solved(4, true), solved(1, false)],
};
/** Every try missed: nothing solved. */
export const ALL_MISSED = [missed('Took 5 passes — needed 4'), missed('Took 1 pass — needed 4'), missed('Took 3 passes — needed 4')];

/** A finished game as it comes back. */
export const finished = (reply, tries = GAMES[plain(reply)]) => ({ values: START_OF[plain(reply)], tries });
/** Days with these replies finished, each with its own game. */
export const daysWith = (...replies) => Object.fromEntries(replies.map((reply) => [reply, finished(reply)]));

/** The streak by hand: finished days in a row up to this reply's day, or up to the day before while it is not finished; null when undated. */
export function streakByHand(days, reply) {
  const day = DAY_OF[plain(reply)];
  if (day === undefined) return null;
  const done = new Set(Object.keys(days).map((name) => DAY_OF[plain(name)]));
  let at = done.has(day) ? day : day - 1;
  let count = 0;
  while (done.has(at)) [count, at] = [count + 1, at - 1];
  return count;
}

/** The streak badge's text, null when it is not shown. */
export const streakBadge = (streak) => (streak === null || streak === 0 ? null : `${streak} ${streak === 1 ? 'day' : 'days'} 🔥`);

/** What Share copies, by hand. */
export function shareByHand(reply, tries, streak) {
  const line = streak === null || streak === 0 ? [] : [`Streak: ${streak} ${streak === 1 ? 'day' : 'days'} 🔥`];
  return [HEADER_OF[plain(reply)], ...tries.map(chipOf), ...line, 'structs.sh/crumbs'].join('\n');
}

export const NOTE_OF = { quiet: '', copied: 'Copied!', failed: 'Couldn’t copy — try again.' };
export const BADGE = 'Goal reached ⭐';

/** The best solved try, null when none solved. */
const bestOf = (tries) => tries.reduce((top, tried) => (tried.kind === 'solved' && (top === null || tried.score > top.score) ? tried : top), null);

/** The last word once over, by hand. */
export function lastWordOf(tries) {
  const best = bestOf(tries);
  if (best === null) return 'Out of tries.';
  return `${best.goal ? 'You reached the goal!' : 'Out of tries.'} Your highest score was ${best.score}.`;
}

/**
 * The right page for a watch that is over: score, badge, reason, the two messages, the streak and the stand-in.
 * `mode` is the stand-in placed last, or null for none (then `share.asked` must be 0).
 */
export function rightEnd(watch, days, share, mode = 'copies') {
  const { reply } = watch.board;
  const best = bestOf(watch.tries);
  const last = watch.tries.at(-1);
  const streak = streakByHand(days, reply);
  const text = shareByHand(reply, watch.tries, streak);
  return {
    score: best === null ? null : `Highest ${best.score}`,
    badge: best !== null && best.goal ? BADGE : null,
    miss: last.kind === 'missed' ? last.reason : null,
    messages: [NOTE_OF[share.status], lastWordOf(watch.tries)],
    streak: streakBadge(streak),
    clipboard: mode === null ? null : { mode, texts: Array.from({ length: share.asked }, () => text) },
  };
}
