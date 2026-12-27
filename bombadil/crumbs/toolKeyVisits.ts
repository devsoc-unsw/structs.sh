// What the toolbar keys spec's generator (toolKeyActions.ts) reads off the
// model to choose a key (3a.7b): where a toolbar or slider key is used from,
// whether playback is about to end, the stop each act is done on, the next
// key of a visit to Speed, and the keys of a swap. Pure but for the model it
// is given; it registers no extractor.
import type { Stop } from './focusWatch.ts';
import type { RunWatch } from './runWatch.ts';
import type { SpeedKeys } from './speedKeys.ts';
import { lockedSlots, nextFreeSlot, arrayCrumbOf } from './swapWatch.ts';
import type { ToolKeyModel } from './toolKeyExtractor.ts';
import { closeOptions, closedOptions, litPath, openOptions, opensSpeed, targetOptions, type Act, type Key, type KeyAt, type Options, type SpeedVisit, type Times } from './toolKeyPlan.ts';
import { driftOf } from './toolKeys.ts';

/** No toolbar or slider key is pressed while playback is this close to the end, in seconds. */
const NEAR_END_S = 1.5;
/** How long the menu may still be typing after a digit. */
export const DIGIT_MS = 1500;

type Weigh = <T>(options: Options<T>) => T | null;
type Pick = <T>(list: readonly T[]) => T | null;

export const speedOf = (view: ToolKeyModel): number => parseFloat(view.toolbar?.speed ?? '1×');
/** Whether playback is playing and about to reach the end: by its pace of late, or right after a key, when that is not known, as the shortest run would. */
export const nearEnd = (view: ToolKeyModel): boolean =>
  view.playback.status === 'playing'
  && (view.secondsToEnd === null ? (view.toolbar?.slider ?? 0) + driftOf(speedOf(view), NEAR_END_S * 1000) > 100 : view.secondsToEnd < NEAR_END_S);

/** Bubble's last step takes 25ms, so Previous at its end skips it (B52). */
const bubble = (watch: ToolKeyModel['watch']): boolean =>
  watch.status !== 'away' && watch.status !== 'loading' && arrayCrumbOf(watch.board.reply).template === 'bubble-exact-passes';

/** Where a toolbar or slider key is used from; null while landing or idle. */
export function keyAtOf(view: ToolKeyModel): KeyAt | null {
  const { playback, watch } = view;
  if (playback.status === 'idle' || playback.status === 'landing') return null;
  const stages = view.stages ?? 'one';
  return {
    from: playback.status,
    stages,
    phase: watch.status === 'running' ? 'try' : watch.status === 'over' ? 'over' : 'replay',
    exact: playback.status !== 'paused' || playback.exact,
    slider: view.toolbar?.slider ?? 0,
    slowNext: stages === 'one' && speedOf(view) < 0.75,
    backAtEnd: !bubble(watch),
  };
}

/** The stop an act is done on, or null when it needs none. */
export function stopOf(act: Act): Stop | null {
  switch (act.type) {
    case 'key':
      return act.stop;
    case 'tools':
    case 'idleTools':
    case 'press':
    case 'untilEnd':
    case 'setPlaying':
      return 'toolbar';
    case 'slider':
    case 'nearEnd':
      return 'slider';
    case 'speed':
    case 'raise':
      return 'speed';
    case 'hold':
    case 'end':
    case 'then':
    case 'swap':
    case 'nextCrumb':
      return null;
    default:
      return act satisfies never;
  }
}

/** A key to press and the acts that take the place of the one under way ([] when it is done). */
export type Turn = { key: Key; acts: Act[] };

/** The next key of a visit to Speed; null when the visit is over with no key. */
export function speedTurn(menu: SpeedKeys, visit: SpeedVisit, times: Times, weigh: Weigh): Turn | null {
  const digit = (key: Key) => key.startsWith('digit:');
  const turn = (key: Key, next: SpeedVisit): Turn => ({ key, acts: [{ type: 'speed', visit: next }] });
  if (menu.status === 'closed') {
    if (visit.status !== 'opening') return null;
    const key = weigh(closedOptions(times, menu.speed)) ?? 'enter';
    // A digit chooses at once and the menu may still be typing; the other keys do nothing.
    if (digit(key)) return { key, acts: [{ type: 'hold', ms: DIGIT_MS }] };
    return turn(key, opensSpeed(key) ? { status: 'looking', left: visit.left } : visit);
  }
  /** One key on the way to `target`, or `by` on it. */
  const choose = (by: 'enter' | 'space', target: string): Turn => {
    const way = litPath(menu.lit, target).at(0);
    return way === undefined ? { key: by, acts: [] } : turn(way, { status: 'choosing', by, target });
  };
  switch (visit.status) {
    case 'opening':
    case 'looking': {
      if (visit.left > 0) {
        const key = weigh(openOptions(times, menu.lit, visit.left === 1)) ?? 'down';
        const rest = turn(key, { status: 'looking', left: visit.left - 1 });
        return digit(key) ? { key, acts: [{ type: 'hold', ms: DIGIT_MS }, ...rest.acts] } : rest;
      }
      const close = weigh(closeOptions(times)) ?? 'escape';
      if (close === 'escape' || close === 'tab') return { key: close, acts: [] };
      return choose(close, weigh(targetOptions(times, menu.speed)) ?? menu.lit);
    }
    case 'choosing':
      return choose(visit.by, visit.target);
    default:
      return visit satisfies never;
  }
}

/** A swap by keys: Enter or Space on a free slot, Right to the next free one, Escape there; a pick left over is cleared first. */
export function swapActs(watch: RunWatch, pickKey: 'enter' | 'space', pick: Pick): Act[] {
  if (watch.status !== 'ready') return [];
  const { board } = watch;
  if (board.status === 'picked') return [{ type: 'key', stop: `slot:${board.slot}`, key: 'escape' }, { type: 'swap' }];
  const next = (i: number) => nextFreeSlot(board.reply, board.values.length, i, 1);
  const a = pick(board.values.map((_, i) => i).filter((i) => !lockedSlots(board.reply).includes(i) && next(i) !== null));
  const b = a === null ? null : next(a);
  if (a === null || b === null) return [];
  return [{ type: 'key', stop: `slot:${a}`, key: pickKey }, { type: 'key', stop: `slot:${a}`, key: 'right' }, { type: 'key', stop: `slot:${b}`, key: 'escape' }];
}
