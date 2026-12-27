// Where /crumbs is scrolled to on a phone (3a.8a), as a pure reducer for the
// phone reader (phoneReader.ts). The page rests (still), was sent a wheel turn
// on its gutter and has not moved that way yet (asked), or moves (moving): it
// is still again once it stayed at one place for SETTLED_MS. A turn with no
// room to go that way changes nothing; a move the other way while asked (the
// client scrolling the runner into view, say) keeps the ask. Two places at
// most half a pixel apart are the same. Unit tested in Node.

export type Way = 'up' | 'down';

export type ScrollWatch =
  /** It rests at y. */
  | { status: 'still'; y: number }
  /** A wheel turn was sent and it has not moved that way yet. */
  | { status: 'asked'; y: number; way: Way }
  /** It moves; it came to y at `since` (ms). */
  | { status: 'moving'; y: number; since: number };

export type ScrollEvent =
  /** A document or a path arrived, scrolled to y. */
  | { type: 'arrived'; y: number }
  /** A wheel turn on the page's gutter. room: the page could scroll that way. */
  | { type: 'wheeled'; way: Way; room: boolean }
  | { type: 'seen'; y: number; now: number };

/** How long a place must stay the same before the page counts as still, in ms. */
export const SETTLED_MS = 100;
export const STILL: ScrollWatch = { status: 'still', y: 0 };

/** Places closer than this, in px, are the same. */
const SAME_PX = 0.5;
const same = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_PX;

/** Whether going from `from` to `to` is a move `way`: down is a larger y. */
const movedWay = (from: number, to: number, way: Way): boolean => (way === 'down' ? to > from : to < from);

function seen(state: ScrollWatch, y: number, now: number): ScrollWatch {
  switch (state.status) {
    case 'still':
      return same(state.y, y) ? state : { status: 'moving', y, since: now };
    case 'asked':
      if (same(state.y, y)) return state;
      return movedWay(state.y, y, state.way) ? { status: 'moving', y, since: now } : { status: 'asked', y, way: state.way };
    case 'moving':
      if (!same(state.y, y)) return { status: 'moving', y, since: now };
      return now - state.since >= SETTLED_MS ? { status: 'still', y: state.y } : state;
    default:
      return state satisfies never;
  }
}

export function scrollTransition(state: ScrollWatch, event: ScrollEvent): ScrollWatch {
  switch (event.type) {
    case 'arrived':
      return state.status === 'still' && state.y === event.y ? state : { status: 'still', y: event.y };
    case 'wheeled':
      if (!event.room) return state;
      return state.status === 'asked' && state.way === event.way ? state : { status: 'asked', y: state.y, way: event.way };
    case 'seen':
      return seen(state, event.y, event.now);
    default:
      return event satisfies never;
  }
}
