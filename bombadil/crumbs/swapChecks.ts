// What /crumbs must show while the player swaps numbers (3a.2), as pure
// checks of a swap watch (swapWatch.ts) against the page (swapPage.ts):
// slotsDifference the editor (slots and the live line), stagesDifference the
// drawings and readouts that follow the arrangement, triesDifference that a
// swap uses no try. Each is null when the page is right, else the first
// difference in words. Labels, ids and the two formulas are written out here
// by hand, never imported from client/, so a change there is caught. Unit
// tested in Node.
import { arrayCrumbOf, lockedSlots, type SwapWatch } from './swapWatch.ts';

/** A slot as the page shows it; `pressed` is its aria-pressed attribute. */
export type SeenSlot = { value: string; locked: boolean; pressed: string | null };
export type Shown = 'on' | 'off' | 'missing';
export type Drawing = { id: string; labels: string[] };
export type Readout = { label: string; value: string };

/** The game as the page shows it. */
export type SeenPlay = {
  slots: SeenSlot[];
  announced: string;
  /** The drawings in document order, by svg id, with the texts they show, left to right: the number under each bar. */
  drawings: Drawing[];
  /** The primary readout and the others; not Goal, Tries left or Score. */
  readouts: Readout[];
  triesLeft: string;
  chips: string[];
  run: Shown;
  skip: Shown;
  share: Shown;
  /** The Score output, null when not shown. */
  score: string | null;
};

/** Texts less than this far apart across stand in one column: a redraw may move them by less than a hundredth of a px. */
const COLUMN_PX = 1;

/** Texts by where they stand (their middles, px): the columns left to right, each column top to bottom. */
export function inReadingOrder<T extends { x: number; y: number }>(texts: readonly T[]): T[] {
  const columns: T[][] = [];
  for (const text of [...texts].sort((a, b) => a.x - b.x)) {
    const last = columns.at(-1);
    const before = last?.at(-1);
    if (last !== undefined && before !== undefined && text.x - before.x < COLUMN_PX) last.push(text);
    else columns.push([text]);
  }
  return columns.flatMap((column) => column.sort((a, b) => a.y - b.y));
}

/** Pairs i < j with the larger value first. */
export const outOfOrderPairs = (values: readonly number[]): number =>
  values.reduce((pairs, value, i) => pairs + values.slice(i + 1).filter((later) => later < value).length, 0);

/** The longest run of neighbours that increase. */
export function longestIncreasingRun(values: readonly number[]): number {
  let longest = 0;
  let run = 0;
  values.forEach((value, i) => {
    run = i > 0 && values[i - 1] < value ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  return longest;
}

const zero = (label: string): Readout => ({ label, value: '0' });

/** The readouts a reply's crumb must show for `values` before any run, in order. */
export function readoutsBefore(reply: string, values: readonly number[]): Readout[] {
  const crumb = arrayCrumbOf(reply);
  switch (crumb.template) {
    case 'quicksort-most-comparisons':
      return [zero('Comparisons')];
    case 'bubble-exact-passes':
      return [zero('Swaps'), zero('Passes'), { label: 'Target passes', value: String(crumb.targetPasses) }];
    case 'insertion-beats-merge':
      return [{ label: 'Out-of-order pairs', value: String(outOfOrderPairs(values)) }, zero('Insertion comparisons'), zero('Merge comparisons')];
    case 'avl-most-rotations':
      return [zero('Rotations')];
    case 'bst-forced-order':
      return [{ label: 'Increasing run', value: String(longestIncreasingRun(values)) }];
    case 'upset-bst-beats-avl':
      return [zero('Margin'), zero('BST nodes passed'), zero('AVL nodes passed')];
    default:
      return crumb satisfies never;
  }
}

/** The drawings a reply's crumb must show for `values` before any run, in order: sorts draw bars, trees nothing. */
export function drawingsBefore(reply: string, values: readonly number[]): Drawing[] {
  const bars = (id: string): Drawing => ({ id, labels: values.map(String) });
  const empty = (id: string): Drawing => ({ id, labels: [] });
  const crumb = arrayCrumbOf(reply);
  switch (crumb.template) {
    case 'quicksort-most-comparisons':
    case 'bubble-exact-passes':
      return [bars('visualiser-canvas')];
    case 'insertion-beats-merge':
      return [bars('crumbs-insertion-canvas'), bars('crumbs-merge-canvas')];
    case 'avl-most-rotations':
    case 'bst-forced-order':
      return [empty('visualiser-canvas')];
    case 'upset-bst-beats-avl':
      return [empty('crumbs-bst-canvas'), empty('crumbs-avl-canvas')];
    default:
      return crumb satisfies never;
  }
}

export const show = (value: unknown): string => JSON.stringify(value);
type Playing = Extract<SwapWatch, { status: 'free' | 'picked' }>;

/** The watch when a game is being played and the page shows one; null when there is nothing to compare; else the difference. */
function playing(watch: SwapWatch, seen: SeenPlay | null): [Playing, SeenPlay] | string | null {
  switch (watch.status) {
    case 'away':
    case 'loading':
      return null;
    case 'free':
    case 'picked':
      return seen === null ? `${watch.reply}'s crumb is being played, yet the page shows no game` : [watch, seen];
    default:
      return watch satisfies never;
  }
}

/** The first of `parts` whose seen and wanted values differ, in words, or null. */
export function firstDifference(parts: [string, unknown, unknown][]): string | null {
  const found = parts.find(([, got, want]) => show(got) !== show(want));
  return found ? `${found[0]} is ${show(found[1])}, not ${show(found[2])}` : null;
}

/** Null when the editor shows what the watch says, else the first difference in words. Null too while away or loading. */
export function slotsDifference(watch: SwapWatch, seen: SeenPlay | null): string | null {
  const both = playing(watch, seen);
  if (both === null || typeof both === 'string') return both;
  const [game, page] = both;
  const locked = lockedSlots(game.reply);
  const want = game.values.map((value, i): SeenSlot => {
    const isLocked = locked.includes(i);
    return { value: String(value), locked: isLocked, pressed: isLocked ? null : String(game.status === 'picked' && game.slot === i) };
  });
  const count = firstDifference([['the number of slots', page.slots.length, want.length]]);
  if (count !== null) return count;
  return firstDifference([...want.map((slot, i): [string, unknown, unknown] => [`slot ${i}`, page.slots[i], slot]), ['the live line', page.announced, game.announced]]);
}

/** Null when the drawings and readouts follow the arrangement, else the first difference. Null too while away or loading. */
export function stagesDifference(watch: SwapWatch, seen: SeenPlay | null): string | null {
  const both = playing(watch, seen);
  if (both === null || typeof both === 'string') return both;
  const [game, page] = both;
  return firstDifference([
    ['the drawings', page.drawings, drawingsBefore(game.reply, game.values)],
    ['the readouts', page.readouts, readoutsBefore(game.reply, game.values)],
  ]);
}

/** Swapping uses no try: three left, three empty chips, Run on, Skip off, no Share, no score. Null too while away or loading. */
export function triesDifference(watch: SwapWatch, seen: SeenPlay | null): string | null {
  const both = playing(watch, seen);
  if (both === null || typeof both === 'string') return both;
  const [, page] = both;
  return firstDifference([
    ['Tries left', page.triesLeft, '3'],
    ['the try chips', page.chips, ['–', '–', '–']],
    ['Run', page.run, 'on'],
    ['Skip', page.skip, 'off'],
    ['Share', page.share, 'missing'],
    ['the score', page.score, null],
  ]);
}

/** A box on screen, in px. */
export type Box = { left: number; top: number; right: number; bottom: number };

const centre = (box: Box): [number, number] => [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
const isRealBox = (box: Box): boolean =>
  [box.left, box.top, box.right, box.bottom].every(Number.isFinite) && box.right > box.left && box.bottom > box.top;

/** Whether each value's box is centred in its slot within `tolerance` px on both axes. An empty list is not in place. */
export function valuesInPlace(slots: readonly { slot: Box; value: Box }[], tolerance: number): boolean {
  return slots.length > 0 && slots.every(({ slot, value }) => {
    if (!isRealBox(slot) || !isRealBox(value)) return false;
    const [sx, sy] = centre(slot);
    const [vx, vy] = centre(value);
    return Math.abs(sx - vx) <= tolerance && Math.abs(sy - vy) <= tolerance;
  });
}
