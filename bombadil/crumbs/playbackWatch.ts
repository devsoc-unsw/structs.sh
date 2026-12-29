// The playback toolbar of /crumbs as the player uses it (3a.5), as a pure
// reducer for playExtractor.ts. The watch is idle (no run on the stages),
// paused (exact when at the very start of its step), playing (the last place
// seen), complete (at the end) or landing: an action was taken and the toolbar
// does not show yet where it must land. From paused or complete an action's
// landing is tight; from playing, or from a landing, the place may have moved
// on since it was seen, so it is open above, but for Next step after Next step.
// playbackDifference compares the watch with the toolbar. Unit tested in Node.
import { stepOf } from './runChecks.ts';

/** The toolbar's buttons, in order. */
export const BUTTONS = ['start', 'back', 'play', 'next', 'end'] as const;
export type ButtonName = (typeof BUTTONS)[number];

/** What the toolbar shows: whether each part is on, the caption, the slider (0 to 100), Play's label and the speed. */
export type SeenPlayback = {
  on: { start: boolean; back: boolean; play: boolean; next: boolean; end: boolean; slider: boolean };
  label: string;
  caption: string;
  slider: number | null;
  speed: string;
};
export type Place = { step: number; of: number; slider: number };
/** Two stages jump on Next step; one plays to it. */
export type Stages = 'one' | 'two';
export type Range = { min: number; max: number };
/**
 * Where an action must land. `orEnd`: reaching the end (Replay at the last
 * step) lands it too, as playback may get there before the toolbar is seen.
 * `startOf`: the place it was taken from, when the start of that step is not
 * past it. `mayStay`: the place it was taken from, when it may land there too:
 * seen there, it may have landed or not have moved yet. `of`: the run's steps, when known.
 * `quick`: Next step pressed before the one before it landed, which jumps to that one's end.
 */
export type Landing = { as: 'paused' | 'playing' | 'complete'; step: Range; slider: Range; exact: boolean; action: string; orEnd?: boolean; startOf?: { step: number; slider: number }; mayStay?: Place; of?: number; quick?: boolean };
export type PlaybackWatch =
  | { status: 'idle' }
  /** exact: at the very start of its step (reached by Next, Previous or Back to the start). */
  /** late: seen where a slider action was taken from (Landing, mayStay), it may still move once, to within this. */
  | { status: 'paused'; place: Place; exact: boolean; late?: Range }
  /** The last place seen; null before the first. */
  | { status: 'playing'; place: Place | null }
  | { status: 'complete'; place: Place }
  /** An action was taken; the toolbar does not show yet where it must land. */
  | { status: 'landing'; landing: Landing };
export type PlaybackAction = { type: 'toggle' } | { type: 'next' } | { type: 'back' } | { type: 'start' } | { type: 'end' } | { type: 'slide'; to: Range };
export type PlaybackEvent =
  /** Arrived, left or swapped: idle. */
  | { type: 'cleared' }
  /** Run: playing, place null. */
  | { type: 'loaded' }
  | { type: 'acted'; action: PlaybackAction; stages: Stages }
  | { type: 'seen'; seen: SeenPlayback };

export const IDLE: PlaybackWatch = { status: 'idle' };
/** No run has this many steps: the top of a range that is open above. */
const NO_TOP = 1_000_000;
/** How many steps Previous may jump back at most, by stages (two stages jump over steps less than 25ms apart together). */
const BACK_MOST: Readonly<Record<Stages, number>> = { one: 1, two: 3 };
export const NAMES = {
  start: 'Back to the start', back: 'Previous step', play: 'Play', next: 'Next step', end: 'Skip to the end', slider: 'the slider',
} as const;

/** Sliders are compared in whole tenths, as the slider moves in tenths. */
const tenths = (value: number): number => Math.round(value * 10);
const within = (value: number, range: Range): boolean => tenths(value) >= tenths(range.min) && tenths(value) <= tenths(range.max);
const range = (min: number, max: number): Range => ({ min, max });
const samePlace = (a: Place, b: Place): boolean => a.step === b.step && a.of === b.of && tenths(a.slider) === tenths(b.slider);
/** Whether the toolbar shows the end: Replay at the last step, the slider at 100. */
const atEnd = (seen: SeenPlayback, place: Place): boolean => seen.label === 'Replay' && place.step === place.of && tenths(place.slider) === 1000;

/** The place the toolbar shows; null for `No steps yet`, any other text, or no slider. */
export function placeOf(seen: SeenPlayback): Place | null {
  const step = stepOf(seen.caption);
  return step === null || seen.slider === null ? null : { ...step, slider: seen.slider };
}

/** Where an action is taken from: a place known exactly (paused, complete), or only the lowest it can be now (playing, landing). */
type From =
  | { kind: 'still'; place: Place; exact: boolean; end: boolean }
  | { kind: 'moving'; step: number; slider: number; of: number | null; toggle: 'play' | 'pause' | 'replay' };

function fromOf(state: PlaybackWatch): From | null {
  switch (state.status) {
    case 'idle':
      return null;
    case 'paused':
      return { kind: 'still', place: state.place, exact: state.exact, end: false };
    case 'complete':
      return { kind: 'still', place: state.place, exact: true, end: true };
    case 'playing': {
      const { place } = state;
      return { kind: 'moving', step: place?.step ?? 0, slider: place?.slider ?? 0, of: place?.of ?? null, toggle: 'pause' };
    }
    case 'landing': {
      const { landing } = state;
      const toggle = landing.as === 'paused' ? 'play' : landing.as === 'playing' ? 'pause' : 'replay';
      return { kind: 'moving', step: landing.step.min, slider: landing.slider.min, of: null, toggle };
    }
    default:
      return state satisfies never;
  }
}

/** How far playback may be when Replay is first seen to play: at 5× the shortest run moves about 30 a second. */
const REPLAY_TOP = 40;
const REPLAY: Landing = { as: 'playing', step: range(0, NO_TOP), slider: range(0, REPLAY_TOP), exact: false, action: 'Replay' };

/** Play, Pause or Replay. Play goes on from the place, and may reach the end before it is seen. */
function toggled(from: From): Landing {
  const at = from.kind === 'still' ? { step: from.place.step, slider: from.place.slider } : from;
  const play: Landing = { as: 'playing', step: range(at.step, NO_TOP), slider: range(at.slider, 100), exact: false, action: 'Play', orEnd: true };
  if (from.kind === 'still') return from.end ? REPLAY : play;
  switch (from.toggle) {
    case 'play':
      return play;
    case 'pause':
      return { as: 'paused', step: range(from.step, NO_TOP), slider: range(from.slider, 100), exact: false, action: 'Pause' };
    case 'replay':
      return REPLAY;
    default:
      return from.toggle satisfies never;
  }
}

/** Next step: exactly one step on from a still place (the end when that is the last); at least one while moving. Nothing at the end. */
function nextOf(from: From): Landing | null {
  const action = NAMES.next;
  if (from.kind === 'moving') return { as: 'paused', step: range(from.step + 1, NO_TOP), slider: range(from.slider, 100), exact: true, action, orEnd: true, ...(from.of === null ? {} : { of: from.of }) };
  if (from.end) return null;
  const { step, of, slider } = from.place;
  if (step + 1 >= of) return { as: 'complete', step: range(of, of), slider: range(100, 100), exact: false, action };
  return { as: 'paused', step: range(step + 1, step + 1), slider: range(slider, 100), exact: true, action, of };
}

/** Next step again before the last one landed: one step past where that one lands (the end, if reached first); once that is the end, still there, but at once. */
function nextAgain(landing: Landing): Landing | null {
  const { as, step: { min, max }, of } = landing;
  if (as === 'complete') return landing.quick === true ? null : { ...landing, quick: true };
  if (of !== undefined && min + 1 >= of) return { as: 'complete', step: range(of, of), slider: range(100, 100), exact: false, action: NAMES.next, quick: true };
  return { ...landing, step: range(min + 1, max >= NO_TOP ? NO_TOP : max + 1), quick: true };
}

/**
 * Previous step, always to a step's start: from the start of step s (or the
 * end) to s-1, from its middle to s or s-1, and with two stages up to three
 * steps back; never below 0, and the slider not past its own (0 at step 0): in
 * a long run two steps may share a tenth of it.
 */
function backOf(from: From, stages: Stages): Landing {
  const action = NAMES.back;
  const most = BACK_MOST[stages];
  if (from.kind === 'moving') {
    const back: Landing = { as: 'paused', step: range(Math.max(0, from.step - most), NO_TOP), slider: range(0, 100), exact: true, action };
    // With a place seen (`of`), landing on its step means the start of it: 0 at step 0.
    return from.of === null ? back : { ...back, startOf: { step: from.step, slider: from.step === 0 ? 0 : from.slider } };
  }
  const { step, slider } = from.place;
  const top = step === 0 ? 0 : from.exact ? step - 1 : step;
  const bottom = Math.max(0, step - most);
  return { as: 'paused', step: range(Math.min(bottom, top), top), slider: top === 0 ? range(0, 0) : range(0, slider), exact: true, action, ...(from.exact ? {} : { startOf: { step, slider } }) };
}

/** Where an action lands from the watch; null when it changes nothing. */
function landingOf(from: From, action: PlaybackAction, stages: Stages): Landing | null {
  switch (action.type) {
    case 'toggle':
      return toggled(from);
    case 'next':
      return nextOf(from);
    case 'back':
      return backOf(from, stages);
    case 'start':
      return { as: 'paused', step: range(0, 0), slider: range(0, 0), exact: true, action: NAMES.start };
    case 'end':
      return { as: 'complete', step: range(0, NO_TOP), slider: range(100, 100), exact: false, action: NAMES.end };
    case 'slide': {
      const of = from.kind === 'still' ? from.place.of : from.of ?? NO_TOP;
      const mayStay = from.kind === 'still' && !from.end && within(from.place.slider, action.to) ? { mayStay: from.place } : {};
      // Only the very end can be meant (End on the slider, say): the run is over there.
      if (tenths(action.to.min) >= 1000) return { as: 'complete', step: range(0, of), slider: range(100, 100), exact: false, action: 'a slider click' };
      // Likewise only the very start: that is step 0, wherever the slider showed 0 before.
      if (tenths(action.to.max) <= 0) return { as: 'paused', step: range(0, 0), slider: range(0, 0), exact: false, action: 'a slider click' };
      return { as: 'paused', step: range(0, of), slider: action.to, exact: false, action: 'a slider click', orEnd: action.to.max >= 99.9, ...mayStay };
    }
    default:
      return action satisfies never;
  }
}

/**
 * Whether Previous step landed where it was taken from, as far as the slider
 * shows: at the start of the step already, or it did nothing. Used once more
 * it must go to an earlier step, as the place counts as a step's start.
 */
export const leftInPlace = (landing: Landing, place: Place): boolean =>
  landing.startOf?.step === place.step && tenths(place.slider) === tenths(landing.startOf.slider) && place.step > 0;

/** What a landing becomes once the toolbar shows a place within it with the right label; null until then. */
function landed(landing: Landing, seen: SeenPlayback): PlaybackWatch | null {
  const place = placeOf(seen);
  if (place === null || !within(place.slider, landing.slider)) return null;
  if (landing.orEnd === true && atEnd(seen, place)) return { status: 'complete', place };
  if (!within(place.step, landing.step) || (landing.startOf?.step === place.step && tenths(place.slider) > tenths(landing.startOf.slider))) return null;
  switch (landing.as) {
    case 'paused':
      if (seen.label !== 'Play') return null;
      return { status: 'paused', place, exact: landing.exact, ...(landing.mayStay !== undefined && samePlace(landing.mayStay, place) ? { late: landing.slider } : {}) };
    case 'playing':
      return seen.label === 'Pause' ? { status: 'playing', place } : null;
    case 'complete':
      return atEnd(seen, place) ? { status: 'complete', place } : null;
    default:
      return landing.as satisfies never;
  }
}

/** The toolbar seen while playing: the new place, or the end once Replay shows the last step. A place behind the last one is no new place. */
function seenPlaying(state: Extract<PlaybackWatch, { status: 'playing' }>, seen: SeenPlayback): PlaybackWatch {
  const place = placeOf(seen);
  if (place === null) return state;
  if (atEnd(seen, place)) return { status: 'complete', place };
  const was = state.place;
  if (was !== null && (samePlace(was, place) || place.step < was.step || tenths(place.slider) < tenths(was.slider))) return state;
  return { status: 'playing', place };
}

/** The toolbar seen while paused: the same, but for one late move of a slider action that might have stayed. */
function seenPaused(state: Extract<PlaybackWatch, { status: 'paused' }>, seen: SeenPlayback): PlaybackWatch {
  const place = placeOf(seen);
  if (state.late === undefined || place === null || samePlace(state.place, place)) return state;
  return seen.label === 'Play' && place.of === state.place.of && within(place.slider, state.late) ? { status: 'paused', place, exact: false } : state;
}

export function playbackTransition(state: PlaybackWatch, event: PlaybackEvent): PlaybackWatch {
  switch (event.type) {
    case 'cleared':
      return state.status === 'idle' ? state : IDLE;
    case 'loaded':
      return state.status === 'playing' && state.place === null ? state : { status: 'playing', place: null };
    case 'acted': {
      if (event.action.type === 'next' && state.status === 'landing' && state.landing.action === NAMES.next) {
        const again = nextAgain(state.landing);
        return again === null ? state : { status: 'landing', landing: again };
      }
      const from = fromOf(state);
      const landing = from === null ? null : landingOf(from, event.action, event.stages);
      return landing === null ? state : { status: 'landing', landing };
    }
    case 'seen':
      if (state.status === 'playing') return seenPlaying(state, event.seen);
      if (state.status === 'paused') return seenPaused(state, event.seen);
      return state.status === 'landing' ? landed(state.landing, event.seen) ?? state : state;
    default:
      return event satisfies never;
  }
}

const PARTS = ['start', 'back', 'play', 'next', 'end', 'slider'] as const;
const shown = (seen: SeenPlayback): string => `${seen.label}, ${JSON.stringify(seen.caption)}, the slider at ${seen.slider}`;

/** Null when an idle toolbar is right: all off, no steps, the slider at 0, Play. */
function idleDifference(seen: SeenPlayback): string | null {
  const on = PARTS.find((part) => seen.on[part]);
  if (on !== undefined) return `${NAMES[on]} is on with no run on the stages`;
  if (seen.caption !== 'No steps yet') return `the caption is ${JSON.stringify(seen.caption)} with no run, not "No steps yet"`;
  if (seen.slider === null || tenths(seen.slider) !== 0) return `the slider is at ${seen.slider} with no run, not 0`;
  return seen.label === 'Play' ? null : `Play is labelled ${JSON.stringify(seen.label)} with no run`;
}

/** Null when the toolbar shows what the watch says, else the first difference in words. */
export function playbackDifference(watch: PlaybackWatch, seen: SeenPlayback | null): string | null {
  if (watch.status === 'landing') return `${watch.landing.action} has not landed: ${seen === null ? 'there is no playback toolbar' : `it shows ${shown(seen)}`}`;
  if (seen === null) return 'there is no playback toolbar';
  if (watch.status === 'idle') return idleDifference(seen);
  const off = PARTS.find((part) => !seen.on[part]);
  if (off !== undefined) return `${NAMES[off]} is off with a run on the stages`;
  const place = placeOf(seen);
  if (place === null || place.of < 1 || place.step > place.of) return `the toolbar shows ${shown(seen)}, not a step of the run`;
  switch (watch.status) {
    case 'paused': {
      const want = watch.place;
      const moved = place.step !== want.step || place.of !== want.of || Math.abs(tenths(place.slider) - tenths(want.slider)) > 1;
      if (seen.label !== 'Play') return `paused at step ${want.step} of ${want.of}, it shows ${shown(seen)}`;
      return moved ? `paused at step ${want.step} of ${want.of} (slider ${want.slider}), it moved to ${shown(seen)}` : null;
    }
    case 'playing': {
      const want = watch.place;
      if (atEnd(seen, place) && (want === null || want.of === place.of)) return null;
      if (seen.label !== 'Pause') return `playing, it shows ${shown(seen)}`;
      if (want === null) return null;
      return place.of === want.of && place.step >= want.step && tenths(place.slider) >= tenths(want.slider)
        ? null : `playing from step ${want.step} of ${want.of} (slider ${want.slider}), it went back to ${shown(seen)}`;
    }
    case 'complete':
      return atEnd(seen, place) && place.of === watch.place.of ? null : `at the end of ${watch.place.of} steps, it shows ${shown(seen)}`;
    default:
      return watch satisfies never;
  }
}
