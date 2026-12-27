// What happened on /crumbs since the state before, for the running spec
// (3a.3): the run watch's events (runWatch.ts) in the contract's order, with
// words for the trace. A click counts by where it landed among the controls
// of the state before (slots do not move when values slide), and only when
// that control was enabled there; a click on a disabled one is only a word.
// Pure but for the state it reads; it registers no extractor.
import type { Action } from '@antithesishq/bombadil/browser';
import { arrivalWord, clickedBox } from './crumbsClicks.ts';
import { stepOf } from './runChecks.ts';
import type { ExitAction, SpeedEvent } from './runGuards.ts';
import type { RunEvent, RunWatch } from './runWatch.ts';
import type { Box } from './swapChecks.ts';
import { lockedSlots } from './swapWatch.ts';

/** Where the game's controls were in a state, and whether each was enabled. */
export type Controls = {
  slots: { box: Box; enabled: boolean }[];
  run: { box: Box; enabled: boolean } | null;
  skip: { box: Box; enabled: boolean } | null;
  share: Box | null;
  /** The Speed menu, and 5× in its open list. */
  speed: Box | null;
  fastest: Box | null;
};
export const NO_CONTROLS: Controls = { slots: [], run: null, skip: null, share: null, speed: null, fastest: null };

/** What this state shows that tells events apart. */
export type Sight = {
  onCrumbs: boolean;
  action: Action | null;
  /** The reply whose crumb the page shows, answered since this document started; null when none is shown. */
  shownReply: string | null;
  caption: string | null;
};

/** Whether the last action was a click in this box of the state before. */
const hit = (action: Action | null, box: Box | null | undefined): boolean => box != null && clickedBox(action, [box]) !== null;

/** The click of this state on the Speed menu of the state before; its open list lies over the rest, so it comes first. */
export function speedClickOf(action: Action | null, before: Controls): SpeedEvent | null {
  if (hit(action, before.fastest)) return { type: 'clickedFastest' };
  return hit(action, before.speed) ? { type: 'clickedMenu' } : null;
}

/** What the last action was as far as leaving /crumbs goes: a click on a control of the game, another click, Back or Forward, or neither. */
export function exitActionOf(action: Action | null, before: Controls): ExitAction {
  if (action === 'Back' || action === 'Forward') return { type: 'wayOut' };
  if (action === null || typeof action !== 'object' || !('Click' in action)) return { type: 'other' };
  if (speedClickOf(action, before) !== null) return { type: 'game', control: 'the Speed menu' };
  const slot = clickedBox(action, before.slots.map((spot) => spot.box));
  if (slot !== null) return { type: 'game', control: `slot ${slot}` };
  if (hit(action, before.run?.box)) return { type: 'game', control: 'Run' };
  if (hit(action, before.skip?.box)) return { type: 'game', control: 'Skip' };
  return hit(action, before.share) ? { type: 'game', control: 'Share' } : { type: 'wayOut' };
}

/** Whether a document that just started may have: at first, or by Reload, Back or Forward; the app's own links load none. */
export const mayLoad = (action: Action | null): boolean => action === null || action === 'Reload' || action === 'Back' || action === 'Forward';

/** The click on a slot of the board, as an event and a word; null when the slot was disabled (only a word). */
function slotClick(watch: RunWatch, slot: number, enabled: boolean, did: string[]): RunEvent | null {
  if (watch.status !== 'ready' && watch.status !== 'running' && watch.status !== 'over') return null;
  const { board } = watch;
  const value = board.values.at(slot);
  if (value === undefined) return null;
  const locked = lockedSlots(board.reply).includes(slot);
  if (!enabled) {
    did.push(locked ? 'locked' : watch.status === 'over' ? 'overSlot' : 'frozenSlot');
    return null;
  }
  did.push(board.status === 'free' ? 'pick' : board.slot === slot ? 'unpick' : 'swap');
  return { type: 'clicked', value };
}

/** The click of this state on a control of the state before, as an event (or null) with its word. */
function clickOf(watch: RunWatch, action: Action | null, before: Controls, did: string[]): RunEvent | null {
  if (speedClickOf(action, before) !== null) return null;
  const slot = clickedBox(action, before.slots.map((spot) => spot.box));
  if (slot !== null) return slotClick(watch, slot, before.slots[slot].enabled, did);
  if (before.run !== null && hit(action, before.run.box)) {
    if (!before.run.enabled) {
      did.push(watch.status === 'over' ? 'overRun' : 'frozenRun');
      return null;
    }
    if (watch.status === 'ready') {
      did.push('run');
      if (watch.board.status === 'picked') did.push('runPicked');
      if (watch.stages === 'after') did.push('runSame');
    }
    return { type: 'ran' };
  }
  if (before.skip !== null && hit(action, before.skip.box)) {
    did.push(before.skip.enabled ? 'skip' : 'deadSkip');
    return before.skip.enabled ? { type: 'skipped' } : null;
  }
  return null;
}

/** The events of this state, in order: arriving, leaving or shown; else a click; then the step caption. */
export function eventsOf(watch: RunWatch, sight: Sight, before: Controls, did: string[]): RunEvent[] {
  if (!sight.onCrumbs) {
    if (watch.status === 'away') return [];
    did.push(watch.status === 'running' ? 'leftRunning' : 'left');
    return [{ type: 'left' }];
  }
  const events: RunEvent[] = [];
  if (watch.status === 'away') {
    did.push(arrivalWord(sight.action, false));
    events.push({ type: 'arrived' });
  }
  if (sight.shownReply !== null && (watch.status === 'loading' || events.length > 0)) {
    did.push(`reply:${sight.shownReply}`);
    events.push({ type: 'shown', reply: sight.shownReply });
  }
  if (events.length === 0) {
    const click = clickOf(watch, sight.action, before, did);
    if (click !== null) events.push(click);
  }
  const step = sight.caption === null ? null : stepOf(sight.caption);
  if (step !== null) events.push({ type: 'stepped', ...step });
  return events;
}

/** Words for what a step did to the watch: how a try ended and what it came to, and the end of a game. */
export function outcomeWords(was: RunWatch, now: RunWatch, event: RunEvent): string[] {
  if (was.status !== 'running' || now === was || (now.status !== 'ready' && now.status !== 'over')) return [];
  const tried = now.tries.at(-1);
  const outcome = tried === undefined ? 'none' : tried.kind === 'missed' ? 'missed' : tried.goal ? 'goal' : 'below';
  return [event.type === 'skipped' ? 'endedBySkip' : 'endedBySelf', `tried:${outcome}`, ...(now.status === 'over' ? ['over'] : [])];
}
