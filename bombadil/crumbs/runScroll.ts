// What becomes of one run's scroll on a phone (3a.8a), as a pure reducer for
// the phone reader (phoneReader.ts). On Run the client scrolls the drawings
// and the playback toolbar into view (begun, until the page rests with them
// there, away from where it was: scrolled). A wheel turn ends what can be
// asked of it (wheeled), until the next run. Unit tested in Node.

export type RunScroll =
  /** No run runs. */
  | { status: 'none' }
  /** The run began with the page at `from`. */
  | { status: 'begun'; run: string; from: number }
  /** The page was scrolled to show the runner, and rested there. */
  | { status: 'scrolled'; run: string }
  /** The wheel was turned during the run. */
  | { status: 'wheeled'; run: string };

export type RunScrollEvent =
  /** The run now, null for none, and where the page was before this state. */
  | { type: 'running'; run: string | null; from: number }
  /** A wheel turn on the page with room to go. */
  | { type: 'wheeled' }
  /** The page is at y; shown: it rests there with the runner in view. */
  | { type: 'seen'; y: number; shown: boolean };

export const NO_RUN: RunScroll = { status: 'none' };

/** Places closer than this, in px, are the same. */
const SAME_PX = 0.5;

export function runScrollTransition(state: RunScroll, event: RunScrollEvent): RunScroll {
  switch (event.type) {
    case 'running':
      if (event.run === null) return state.status === 'none' ? state : NO_RUN;
      return state.status !== 'none' && state.run === event.run ? state : { status: 'begun', run: event.run, from: event.from };
    case 'wheeled':
      return state.status === 'begun' || state.status === 'scrolled' ? { status: 'wheeled', run: state.run } : state;
    case 'seen':
      return state.status === 'begun' && event.shown && Math.abs(event.y - state.from) > SAME_PX ? { status: 'scrolled', run: state.run } : state;
    default:
      return event satisfies never;
  }
}

/** The run whose drawings the client must have in view: one with no wheel turn since it began; else null. */
export function runToShow(state: RunScroll): string | null {
  switch (state.status) {
    case 'begun':
    case 'scrolled':
      return state.run;
    case 'none':
    case 'wheeled':
      return null;
    default:
      return state satisfies never;
  }
}
