// Whether the file pane is a command behind the tree (B25), as a pure
// reducer. The page redraws the pane when the console gets text, which is
// just before a command runs, so a command that changes the tree and prints
// nothing shows only at the next redraw.
import type { FolderNode } from './filesWatch.ts';

export type TreeLag = { status: 'current' } | { status: 'behind'; tree: FolderNode };

export type LagEvent =
  /** `printed`: the command's own output redraws the pane after it ran. */
  | { type: 'shellRan'; before: FolderNode; after: FolderNode; printed: boolean }
  | { type: 'redrawn' };

const CURRENT: TreeLag = { status: 'current' };

const current = (lag: TreeLag): TreeLag => (lag.status === 'current' ? lag : CURRENT);

/** The lag after one event. Never mutates; returns the same object when nothing changes. */
export function transition(lag: TreeLag, event: LagEvent): TreeLag {
  switch (event.type) {
    case 'redrawn':
      return current(lag);
    case 'shellRan':
      if (event.before === event.after || event.printed) return current(lag);
      return lag.status === 'behind' && lag.tree === event.before ? lag : { status: 'behind', tree: event.before };
    default:
      return event satisfies never;
  }
}
