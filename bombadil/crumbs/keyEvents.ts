// What a key does on /crumbs (3a.7a), for the keys spec: the run watch's
// event (runWatch.ts), the focus watch's (focusWatch.ts), whether the help
// opens or closes, and words for the trace, from the watches and the stops
// of the state before alone, never from what the page shows after. Tab goes
// to the next stop; Enter or Space on a free slot, Run, Skip or the help
// does what a click does; Right or Left on the picked slot carries its number
// to the next free slot that way; Escape on a slot unpicks. Any other key, or
// one pressed elsewhere, does nothing. Unit tested in Node.
import type { FocusEvent, FocusWatch, Stop } from './focusWatch.ts';
import type { RunEvent, RunWatch } from './runWatch.ts';
import { lockedSlots, nextFreeSlot } from './swapWatch.ts';

export const KEYS = { tab: 9, enter: 13, escape: 27, space: 32, left: 37, right: 39 } as const;

export type KeyEffect = { run: RunEvent | null; focus: FocusEvent | null; help: boolean /* it opens or closes */; words: string[] };

const NOTHING: KeyEffect = { run: null, focus: null, help: false, words: [] };
const only = (...words: string[]): KeyEffect => ({ ...NOTHING, words });

type InGame = Extract<RunWatch, { status: 'ready' | 'running' | 'over' }>;

/** The slot index of a stop, or null when it is no slot. */
export function slotOf(stop: Stop | null): number | null {
  const match = stop === null ? null : /^slot:(\d+)$/.exec(stop);
  return match === null ? null : Number(match[1]);
}

/** Enter or Space (`key`) on the focused stop. */
function pressed(watch: InGame, stop: Stop | null, key: 'enter' | 'space'): KeyEffect {
  const slot = slotOf(stop);
  if (slot !== null) {
    if (watch.status !== 'ready' || lockedSlots(watch.board.reply).includes(slot)) return NOTHING;
    const { board } = watch;
    const value = board.values.at(slot);
    if (value === undefined) return NOTHING;
    const word = board.status === 'free' ? 'pick' : board.slot === slot ? 'unpick' : 'swap';
    return { ...NOTHING, run: { type: 'clicked', value }, words: [`${word}:${key}`] };
  }
  if (stop === 'run' && watch.status === 'ready') {
    const words = [`run:${key}`, ...(watch.board.status === 'picked' ? ['runPicked'] : [])];
    return { run: { type: 'ran' }, focus: { type: 'sent', stop: 'skip', byKey: true }, help: false, words };
  }
  if (stop === 'skip' && watch.status === 'running') return { ...NOTHING, run: { type: 'skipped' }, words: [`skip:${key}`] };
  if (stop === 'help') return { ...NOTHING, help: true, words: ['help'] };
  return NOTHING;
}

/** Right (1) or Left (-1) on the focused stop. */
function arrow(watch: InGame, stop: Stop | null, direction: 1 | -1): KeyEffect {
  const slot = slotOf(stop);
  if (slot === null || watch.status !== 'ready') return NOTHING;
  const { board } = watch;
  if (board.status !== 'picked' || board.slot !== slot) return only('deadArrow');
  const way = direction === 1 ? 'right' : 'left';
  const to = nextFreeSlot(board.reply, board.values.length, slot, direction);
  if (to === null) return only(`edge:${way}`);
  const words = [`move:${way}`, ...(Math.abs(to - slot) > 1 ? ['moveOver'] : [])];
  return { run: { type: 'moved', direction }, focus: { type: 'sent', stop: `slot:${to}`, byKey: true }, help: false, words };
}

/** Escape on the focused stop: it unpicks from any slot. */
function escaped(watch: InGame, stop: Stop | null): KeyEffect {
  const slot = slotOf(stop);
  if (slot === null || watch.status !== 'ready' || watch.board.status !== 'picked') return only('deadEscape');
  return { ...NOTHING, run: { type: 'cleared' }, words: [watch.board.slot === slot ? 'clear:same' : 'clear:other'] };
}

/** What pressing `code` does with the focus where `focus` says; no effect while away, loading, or for a key this step does not press. */
export function keyEffectOf(code: number, watch: RunWatch, focus: FocusWatch, stops: readonly Stop[]): KeyEffect {
  if (watch.status === 'away' || watch.status === 'loading' || focus.status === 'away') return NOTHING;
  const stop = focus.status === 'on' ? focus.stop : null;
  switch (code) {
    case KEYS.tab:
      return { ...NOTHING, focus: { type: 'tabbed', stops }, words: [`tab:${watch.status}`] };
    case KEYS.enter:
      return pressed(watch, stop, 'enter');
    case KEYS.space:
      return pressed(watch, stop, 'space');
    case KEYS.left:
      return arrow(watch, stop, -1);
    case KEYS.right:
      return arrow(watch, stop, 1);
    case KEYS.escape:
      return escaped(watch, stop);
    default:
      return NOTHING;
  }
}
