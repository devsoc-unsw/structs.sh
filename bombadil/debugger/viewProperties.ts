// Checkpoint 2c.5 properties for the drawing's view: it shows what the
// view's reducer says (viewWatch.ts) within 4s of each change, the lock
// icon, the button's label and the cursor agree, and the locked view shows
// the whole drawing (B50). The first holds for one
// subject (the drawing's subject and the view's version): a new one
// restarts it. viewActions.ts waits while it is open. Neither can judge a
// view that cannot be read, or moves that cannot be made, so viewReadable
// and viewReachable fail when the view stays that way.
import { always, eventually } from '@antithesishq/bombadil';
import { configTargets } from './configTargets.ts';
import { debuggerCell, tourOpenCell } from './debuggerExtractor.ts';
import { viewCell } from './viewExtractor.ts';

const model = () => viewCell.current;

/** The debugger is shown, but its viewBox, lock icon or whole-number percent label cannot be read (viewPage.ts, readView). */
const viewUnreadable = (): boolean => debuggerCell.current.kind === 'present' && model().seen === null;

/** While the debugger is shown, a view that cannot be read can be read within 4s. */
export const viewReadable = always(() => !viewUnreadable() || eventually(() => !viewUnreadable()).within(4, 'seconds'));

/** The view can be read, but its lock button cannot be clicked, or no drag can start on the drawing. The tour and an open select may cover them. */
const viewUnreachable = (): boolean => {
  const { seen, lock, dragStarts } = model();
  if (seen === null || tourOpenCell.current || configTargets.current.openField !== null) return false;
  return lock === null || dragStarts.length === 0;
};

/** With no tour and no select open, the lock button can be clicked and a drag can start on the drawing within 4s. */
export const viewReachable = always(() => !viewUnreachable() || eventually(() => !viewUnreachable()).within(4, 'seconds'));

/** Whenever the view differs from what the reducer says, it matches within 4s, unless the subject changes. */
export const viewMatches = always(() => {
  const { difference, subject } = model();
  if (difference === null) return true;
  return eventually(() => model().subject !== subject || model().difference === null).within(4, 'seconds');
});

/** A drag must not leave selected text that could capture the next pan. */
export const drawingTextUnselected = always(() => !model().selected);

/** The lock icon, the button's label and the svg's cursor say the same within 4s. */
export const viewControlsAgree = always(() => model().controls === null || eventually(() => model().controls === null).within(4, 'seconds'));

/**
 * No part of the locked drawing is outside the svg. cutOff is only filled once
 * the drawing and the view are at rest, so there is nothing to wait for, and
 * waiting would let the next step or unlock hide a drawing that is cut off.
 */
export const wholeDrawingSeen = always(() => model().cutOff.length === 0);
