// Checkpoint 3a.7a properties for the slots, Run and Skip by keyboard and
// where the focus goes on /crumbs, as properties of a model (keyPropertiesOf),
// so the keys spec and the drawing keys spec (3a.7c) share them; it registers
// nothing. Those of runRules.ts (3a.3), and two of its own. Within 1s of each
// focus move (a Tab, a click, Run, an arrow swap, a stop going away, an
// arrival) the page focuses the stop the focus watch says, with its ring when
// a key brought it there (focusWatch.ts); as the subject only changes with a
// move, a focus that wanders by itself fails too. Within 1s of each key on the
// help it is open or closed as the keys left it, with its text. The generator
// waits while a check is open (keyReader.ts, waitFor), so a page that never
// matches fails rather than being moved on from.
import type { FocusPart } from './focusReader.ts';
import type { RunModel } from './runReader.ts';
import { runPropertiesOf, settlesWithinOf } from './runRules.ts';

/** The keys spec's properties of a model; registers nothing until a spec exports them. */
export function keyPropertiesOf(model: () => Omit<RunModel, 'waitFor'> & FocusPart) {
  const settlesWithin = settlesWithinOf(model);
  return {
    ...runPropertiesOf(model),
    /** The page focuses the stop the focus watch says, with its ring when a key brought it there, within 1s of each focus move. */
    focusMatches: settlesWithin(1, (m) => m.focusMove, (m) => m.focusDifference !== null),
    /** The help is open or closed as the keys left it, with its text when open, within 1s of each key on it. */
    helpMatches: settlesWithin(1, (m) => m.helpMove, (m) => m.helpDifference !== null),
  };
}
