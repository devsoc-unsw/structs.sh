// Choosing at random for the crumbs generators, shared by the swapping (3a.2),
// running (3a.3), ending (3a.4) and playback (3a.5) specs: one of a list, one
// by whole-number weight, a tally of the trace's words, which array reply to
// ask for next, and when to interrupt a slow request (3a.1). It registers no
// extractor.
import { BODY_MS, REPLIES, SLOW_MS } from './crumbReplies.ts';
import { arrayCrumbOf } from './swapWatch.ts';

/** The earliest time to interrupt a slow request before its headers. */
const INTERRUPT_FROM_MS = 150;

/**
 * How long after a slow request to interrupt it, in whole ms: half the time
 * before its headers (INTERRUPT_FROM_MS to SLOW_MS), half between its
 * headers and the rest of its body (SLOW_MS to SLOW_MS + BODY_MS).
 */
export function interruptTime(random: () => number = Math.random): number {
  const [from, to] = random() < 0.5 ? [INTERRUPT_FROM_MS, SLOW_MS] : [SLOW_MS, SLOW_MS + BODY_MS];
  return Math.round(from + random() * (to - from));
}

/** The replies whose crumb is played by swapping numbers. */
export const ARRAY_REPLIES = Object.keys(REPLIES).filter((name) => {
  const { view } = REPLIES[name];
  return view.kind === 'crumb' && view.crumb.template !== 'linked-list-index-drift';
});

/** One of `options` at random, by whole-number weight; null when all weigh 0. */
export function pickWeighted<T>(options: readonly [number, T][]): T | null {
  const total = options.reduce((sum, [weight]) => sum + weight, 0);
  let roll = Math.random() * total;
  return options.find(([weight]) => (roll -= weight) < 0)?.[1] ?? null;
}

export const pickOne = <T>(list: readonly T[]): T | null => (list.length === 0 ? null : list[Math.floor(Math.random() * list.length)]);

/** How often each word of the trace came up. Keep one in a generator's module: its closures survive reloads, unlike extractor state. */
export function tally() {
  const counts = new Map<string, number>();
  return {
    add: (words: readonly string[]): void => words.forEach((word) => counts.set(word, (counts.get(word) ?? 0) + 1)),
    times: (word: string): number => counts.get(word) ?? 0,
  };
}

/** A reply's weight: high while its template is unseen in the run, then while the reply itself is. `timesSeen` counts a reply's crumbs shown. */
export function replyWeight(name: string, timesSeen: (reply: string) => number): number {
  const template = arrayCrumbOf(name).template;
  const templateSeen = ARRAY_REPLIES.filter((other) => arrayCrumbOf(other).template === template).some((other) => timesSeen(other) > 0);
  return !templateSeen ? 12 : timesSeen(name) === 0 ? 3 : 1;
}

/** The next array reply to ask for, of `among` (at least one), unseen templates first. */
export const chooseArrayReply = (timesSeen: (reply: string) => number, among: readonly string[] = ARRAY_REPLIES): string =>
  pickWeighted(among.map((reply): [number, string] => [replyWeight(reply, timesSeen), reply])) ?? among[0];
