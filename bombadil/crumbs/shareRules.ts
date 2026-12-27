// Checkpoint 3a.4's property for Share, as a property of a model
// (sharePropertiesOf), so the ending spec and the header keys spec (3a.7d)
// share it; it registers nothing. Within 1s of each Share (by click or key),
// stand-in or arrival, the share note and the texts the stand-in was given
// are right (shareReader.ts). The generator waits while the check is open, so
// a page that never matches fails rather than being moved on from.
import { settlesWithinOf } from './runRules.ts';
import type { SharePart } from './shareReader.ts';

/** Share's property of a model; registers nothing until a spec exports it. */
export function sharePropertiesOf(model: () => SharePart) {
  const settlesWithin = settlesWithinOf(model);
  return {
    /** Within 1s of each Share, stand-in or arrival, the share note is right, and the stand-in holds exactly the texts Share was asked to copy. */
    shareWorks: settlesWithin(1, (m) => m.shareMove, (m) => m.shareDifference !== null),
  };
}
