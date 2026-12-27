// When the view of a place is remembered (3a.5), as a pure reducer for
// playExtractor.ts. Once the toolbar rests where an action landed (paused or
// complete), the stages must settle: the same view in states at least 300ms
// apart. Then a place reached exactly is remembered (placeMemory.ts): the
// start of a step (by Next, Previous or Back to the start) or the end, keyed
// by its step, and a place the slider was clicked or dragged to, by its
// slider value, each in a memory of its own, as a step's start and a slider
// value of the same tenth are not the same time. A place Pause landed on is
// never remembered (it depends on when the click came). Once settled the
// stages must not move until the next action (`moved`).
import { NO_MEMORY, remember, type Memory, type View } from './placeMemory.ts';
import type { Landing, PlaybackWatch } from './playbackWatch.ts';

/** Which memory a place goes to: a step's start or the end, a slider place, or none. */
export type Kept = 'steps' | 'slides' | null;
export type Settling = (
  | { status: 'moving' }
  /** Resting at `place`; the same view since `since`. */
  | { status: 'settling'; kept: Kept; place: string; view: string; since: number }
  /** Settled: this view must stay until the next action. */
  | { status: 'settled'; place: string; view: string }
) & { steps: Memory; slides: Memory };

/** `landing`: the landing the toolbar came to rest from (null when it played to the end). */
export type SettleInput = { watch: PlaybackWatch; landing: Landing | null; run: string; view: View | null; now: number; acted: boolean };
export type Settled = { settling: Settling; difference: string | null; moved: string | null; words: string[] };

export const NOT_SETTLING: Settling = { status: 'moving', steps: NO_MEMORY, slides: NO_MEMORY };
/** How long the stages must stay the same before a place counts as settled. */
const SETTLE_MS = 300;

/** Where a resting place is remembered: the end and a step's start with the steps, a slider place with the slides, a paused place Pause landed on nowhere. */
function keptOf(watch: Extract<PlaybackWatch, { status: 'paused' | 'complete' }>, landing: Landing | null): Kept {
  if (watch.status === 'complete' || watch.exact) return 'steps';
  return landing?.action === 'a slider click' ? 'slides' : null;
}

/** The memory key of a resting place: its step in the steps memory, its slider in the slides one. */
const keyOf = (watch: Extract<PlaybackWatch, { status: 'paused' | 'complete' }>, kept: Kept): number =>
  kept === 'slides' ? watch.place.slider : watch.place.step;

export function settleTransition(state: Settling, input: SettleInput): Settled {
  const { watch, now } = input;
  const memories = { steps: state.steps, slides: state.slides };
  const none = { difference: null, moved: null, words: [] };
  if (watch.status !== 'paused' && watch.status !== 'complete') {
    return { settling: state.status === 'moving' ? state : { status: 'moving', ...memories }, ...none };
  }
  const place = JSON.stringify(watch);
  const view = JSON.stringify(input.view);
  if (state.status === 'moving' || state.place !== place || input.acted) {
    return { settling: { status: 'settling', kept: keptOf(watch, input.landing), place, view, since: now, ...memories }, ...none };
  }
  if (state.status === 'settled') {
    const moved = view === state.view ? null : `the stages changed while ${watch.status} at step ${watch.place.step}: ${view}, not ${state.view}`;
    return { settling: state, difference: null, moved, words: [] };
  }
  if (view !== state.view) return { settling: { ...state, view, since: now }, ...none };
  if (now - state.since < SETTLE_MS || input.view === null) return { settling: state, ...none };
  const settled: Settling = { status: 'settled', place, view, ...memories };
  if (state.kept === null) return { settling: settled, difference: null, moved: null, words: ['settled'] };
  const memory = memories[state.kept];
  const key = keyOf(watch, state.kept);
  const again = memory.run === input.run && Object.hasOwn(memory.views, String(Math.round(key * 10)));
  const stored = remember(memory, input.run, key, input.view);
  return {
    settling: state.kept === 'steps' ? { ...settled, steps: stored.memory } : { ...settled, slides: stored.memory },
    difference: stored.difference,
    moved: null,
    words: [again ? `seenAgain:${state.kept}` : `kept:${state.kept}`],
  };
}
