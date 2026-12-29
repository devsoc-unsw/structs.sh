// A speed is real (3a.5), as a pure reducer for playExtractor.ts. While a run
// plays, samples of the slider come in. A stretch of unbroken playing at one
// speed gives its rate: slider per second divided by the speed. The slider is
// shown in tenths, and what a sample shows may date from any moment since the
// page was looked at before (a page that stalls shows an old place), so a
// stretch only says between which two rates it moved. Two stages play by the
// browser's frame clock and one by the real one; a browser may for a moment
// run its frame clock at twice the real pace, so a stretch's time is anything
// between the two. Some one rate must fit every stretch of a run, so a speed
// that the menu shows but playback does not follow is caught, and so is a
// jump. What was passed across the actions that only play (playTrail.ts) must
// fit as well: it says how fast playback must have been, not how slow. A pause
// or a jump of ours (`broken`, sent by the caller), another speed or another
// run ends a stretch; another run also forgets the rates. Unit tested in Node.

/** `at` is the real time and `frame` the page's frame time (document.timeline), both in ms. */
export type Clocks = { at: number; frame: number };
/** `before`: when the page was looked at before this. */
export type Sample = Clocks & { speed: number; slider: number; before: Clocks };
/** The run measured, the stretch under way by its first and last sample, the rates of the long stretches ended, and between which rates all stretches fit. */
export type Rates = { run: string; stretch: { from: Sample; last: Sample } | null; perUnit: number[]; low: number; high: number };
export type RatesEvent =
  /** A sample while playing, the slider 0 to 100. */
  | ({ type: 'playing'; run: string } & Sample)
  /** Playback went from one place to another in `run`, at no more than `speed`. */
  | { type: 'passed'; run: string; from: Sample; to: Sample; speed: number }
  /** Playback paused, jumped or left: the stretch under way ends. */
  | { type: 'broken' };

export const NO_RATES: Rates = { run: '', stretch: null, perUnit: [], low: 0, high: Infinity };
/** The shortest stretch whose rate is kept to show, in ms; a shorter one still says how fast playback must have been, so a jump in it counts. */
const SHORTEST_MS = 700;
/** Between which places a run may be when the slider shows `slider`: tenths, but 0 and 100 only at the very ends (B58). */
function placesOf(slider: number): { min: number; max: number } {
  return { min: slider === 0.1 ? 0 : slider - 0.05, max: slider === 99.9 ? 100 : slider + 0.05 };
}
/** How far off a stretch's time may be besides, in ms: healthy runs fit with 100, also on a slow computer. A speed that plays as the next one in the list may just fit too. */
const TIME_SLACK_MS = 100;

/** Between which rates playback moved from one sample to another at `speed`, and how long it took by the real clock. */
function between(from: Sample, to: Sample, speed: number): { ms: number; moved: number; low: number; high: number } {
  const ms = to.at - from.at;
  const longest = Math.max(to.at - from.before.at, to.frame - from.before.frame);
  const shortest = Math.min(to.before.at - from.at, to.before.frame - from.frame);
  const [start, end] = [placesOf(from.slider), placesOf(to.slider)];
  const rate = (move: number, time: number): number => move / (time / 1000) / speed;
  return {
    ms,
    moved: to.slider - from.slider,
    low: rate(end.min - start.max, longest + TIME_SLACK_MS),
    high: rate(end.max - start.min, Math.max(1, shortest - TIME_SLACK_MS)),
  };
}

/** The rates with the stretch under way ended: its rate kept when it was long enough. */
function ended(state: Rates): Rates {
  if (state.stretch === null) return state;
  const { from, last } = state.stretch;
  const { ms, moved, low, high } = between(from, last, from.speed);
  return {
    ...state,
    stretch: null,
    perUnit: ms < SHORTEST_MS ? state.perUnit : [...state.perUnit, moved / (ms / 1000) / from.speed],
    low: Math.max(state.low, low),
    high: Math.min(state.high, high),
  };
}

export function ratesTransition(state: Rates, event: RatesEvent): Rates {
  switch (event.type) {
    case 'broken':
      return ended(state);
    case 'passed': {
      const { low } = between(event.from, event.to, event.speed);
      if (event.run !== state.run) return { ...NO_RATES, run: event.run, low: Math.max(0, low) };
      return low > state.low ? { ...state, low } : state;
    }
    case 'playing': {
      const { type: _type, run: _run, ...sample } = event;
      if (event.run !== state.run) return { ...NO_RATES, run: event.run, stretch: { from: sample, last: sample } };
      const open = state.stretch !== null && state.stretch.from.speed !== event.speed ? ended(state) : state;
      return { ...open, stretch: { from: open.stretch?.from ?? sample, last: sample } };
    }
    default:
      return event satisfies never;
  }
}

/** A pace near the end is told only from a stretch this long and this far: over a tenth or two it is wild (as at 0.25x from 99.8). */
const PACE_MS = 200;
const PACE_MOVE = 0.3;

/** About how many seconds are left to the end at the pace of the stretch under way; null with none, or one too short to tell. */
export function secondsToEnd(rates: Rates): number | null {
  if (rates.stretch === null) return null;
  const { from, last } = rates.stretch;
  const ms = last.at - from.at;
  const moved = last.slider - from.slider;
  // 1e-9: 99.8 - 99.5 comes out just under 0.3.
  if (ms < PACE_MS || moved < PACE_MOVE - 1e-9) return null;
  return (100 - last.slider) / (moved / (ms / 1000));
}

/** Null when one rate fits every stretch of the run, else the difference in words. */
export function ratesDifference(state: Rates): string | null {
  if (state.low <= state.high) return null;
  const shown = state.perUnit.map((rate) => rate.toFixed(2)).join(', ');
  return `playback moved at ${shown} per second and unit of speed in one run, and no one rate fits all it did: at least ${state.low.toFixed(2)}, at most ${state.high.toFixed(2)}`;
}
