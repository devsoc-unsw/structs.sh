// Properties for the visualiser at every window size (resizeExtractor.ts):
// the layout fits the window, an open popup sits wholly on screen, each
// SetViewport settles at the size asked for with the drawing still shown and
// fitted, each click on a popup's trigger opens it, and each goal's control
// can be clicked. Each check is tied to a subject, so a new resize or topic
// restarts it; the generator waits while one is open (resizeActions.ts), so a
// page that never settles fails rather than being moved on from.
import { always, eventually } from '@antithesishq/bombadil';
import { resizeCell, type ResizeModel } from './resizeExtractor.ts';

const model = (): ResizeModel => resizeCell.current;

/** Whenever `differs` holds, it stops within `ms`, unless the subject `of` changes first. */
const settlesWithin = (ms: number, of: (m: ResizeModel) => string, differs: (m: ResizeModel) => boolean) =>
  always(() => {
    const current = model();
    if (!differs(current)) return true;
    const subject = of(current);
    return eventually(() => of(model()) !== subject || !differs(model())).within(ms, 'milliseconds');
  });

/**
 * Within 2s the layout fits the window: no sideways scroll, the header
 * collapsed exactly at 560px and below, a stage of at least 200x200 with a
 * valid camera holding the drawing (centred and fitted, less the stage's
 * insets, at rest or resizing while paused), and every control on screen sideways.
 */
export const visualiserLayoutValid = settlesWithin(2000, (m) => m.layoutSubject, (m) => m.layoutDiff !== null);

/** Within 1s an open Speed menu (all 11 speeds), More menu or Shortcuts dialog sits wholly on screen. */
export const popupInsideViewport = settlesWithin(1000, (m) => m.popupSubject, (m) => m.popupDiff !== null);

/** Within 2s of each SetViewport the page is that size, still shows its drawing, and lays out cleanly. */
export const resizeRefitsCleanly = settlesWithin(2000, (m) => m.resizeSubject, (m) => m.resizeDiff !== null);

/** Within 1.5s of a click on the Speed trigger, More button or Keyboard shortcuts button, its popup is open. */
export const popupOpensOnTrigger = settlesWithin(1500, (m) => m.popupOpenSubject, (m) => m.popupOpenDiff !== null);

/** The guided Run click starts playback within 2s, even when the operation reports an error. */
export const operationStartsPlayback = settlesWithin(2000, (m) => m.operationSubject, (m) => m.operationDiff !== null);

/** Within 2.5s, scrolling included, the control the current goal must click is on screen and uncovered. */
export const goalControlReachable = settlesWithin(2500, (m) => m.goalSubject, (m) => m.goalDiff !== null);
