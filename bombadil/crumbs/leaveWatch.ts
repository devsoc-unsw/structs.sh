// Where a way out of /crumbs by key must lead (3a.7d), as a pure reducer for
// headerKeyReader.ts. Go back (a button) and the home link both lead to /.
// React Router keeps the entry's index in history.state.idx: Go back with an
// index above 0 goes one entry back (idx - 1), with 0 (a fresh tab) it adds
// an entry (idx + 1); the home link always adds one. The watch is staying,
// or leaving for a place until the page is seen there; anything else that
// happens (another action than Wait, a new document) gives it up, and a new
// press counts from where the page is. Unit tested in Node.

export type Way = 'goBack' | 'home';
/** idx: history.state.idx, null when it is not there. */
export type Place = { path: string; idx: number | null };
export type LeaveWatch = { status: 'staying' } | { status: 'leaving'; by: Way; to: Place; how: 'back' | 'push' };
export type LeaveEvent =
  /** Enter (or Space, on Go back) was pressed on a way out, with the page at `from`. */
  | { type: 'pressed'; by: Way; from: Place }
  /** Where the page is now. */
  | { type: 'seen'; at: Place }
  /** Something else happened: another action than Wait, or a new document. */
  | { type: 'moved' };

export const STAYING: LeaveWatch = { status: 'staying' };
/** Where both ways out lead. */
const HOME = '/';

/** Whether the page at `at` is where the watch leads: the same path, and the same idx unless the one wanted is not known. */
const arrived = (to: Place, at: Place): boolean => at.path === to.path && (to.idx === null || at.idx === to.idx);

/** Where a press on `by` with the page at `from` leads, and how. */
function leaveFor(by: Way, from: Place): Extract<LeaveWatch, { status: 'leaving' }> {
  const pushed = { path: HOME, idx: from.idx === null ? null : from.idx + 1 };
  if (by === 'goBack' && from.idx !== null && from.idx > 0) return { status: 'leaving', by, to: { path: HOME, idx: from.idx - 1 }, how: 'back' };
  return { status: 'leaving', by, to: pushed, how: 'push' };
}

export function leaveTransition(state: LeaveWatch, event: LeaveEvent): LeaveWatch {
  switch (event.type) {
    case 'pressed':
      return leaveFor(event.by, event.from);
    case 'seen':
      return state.status === 'leaving' && arrived(state.to, event.at) ? STAYING : state;
    case 'moved':
      return state.status === 'staying' ? state : STAYING;
    default:
      return event satisfies never;
  }
}

const placeWords = (place: Place): string => `${place.path} (idx ${place.idx === null ? 'unknown' : place.idx})`;

/** Null while staying or once the page is where the watch leads; else the way, the place wanted and the place seen, in words. */
export function leaveDifference(watch: LeaveWatch, at: Place): string | null {
  switch (watch.status) {
    case 'staying':
      return null;
    case 'leaving':
      return arrived(watch.to, at) ? null : `${watch.by} by key should lead to ${placeWords(watch.to)}, but the page is at ${placeWords(at)}`;
    default:
      return watch satisfies never;
  }
}

/** `left:goBack:back`, `left:goBack:push` or `left:home`. */
export function leaveWord(watch: Extract<LeaveWatch, { status: 'leaving' }>): string {
  return watch.by === 'home' ? 'left:home' : `left:goBack:${watch.how}`;
}
