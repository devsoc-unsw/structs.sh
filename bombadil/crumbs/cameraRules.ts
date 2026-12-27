// Checkpoint 3a.7c properties for keys on a drawing on /crumbs, as properties
// of a model (cameraPropertiesOf), so the drawing keys spec and the header
// keys spec (3a.7d) share them; it registers nothing. All of the keys spec's
// (3a.7a, keyRules.ts), and four of its own. Within 1s of each cameraMove (a
// key on a drawing, a dead camera key, Run, a swap, an arrival) every drawing
// shows the view its camera watch says (cameraWatch.ts), and its picture is
// where its style says; within 1s of each move of the cameras or the run a
// following drawing at rest is fitted, and one while a run plays is inside
// its stage (cameraFit.ts); and a camera seen right since the last cameraMove
// never goes wrong without one, so a moved drawing that a run's step, Skip or
// a theme switch moves fails. The generator waits while a check is open
// (cameraReader.ts, waitFor), so it cannot cancel one, and a page that never
// matches fails rather than being moved on from.
import { always } from '@antithesishq/bombadil';
import type { CameraModel } from './cameraReader.ts';
import { keyPropertiesOf } from './keyRules.ts';
import { settlesWithinOf } from './runRules.ts';

/** The drawing keys spec's properties of a model; registers nothing until a spec exports them. */
export function cameraPropertiesOf(model: () => Omit<CameraModel, 'waitFor'>) {
  const settlesWithin = settlesWithinOf(model);
  return {
    ...keyPropertiesOf(model),
    /** Every drawing shows the view its camera watch says within 1s of each cameraMove. */
    cameraMatches: settlesWithin(1, (m) => m.cameraMove, (m) => m.cameraDifference !== null),
    /** Every picture is where its style says (a following one during a run aside) within 1s of each cameraMove. */
    cameraGlides: settlesWithin(1, (m) => m.cameraMove, (m) => m.glideDifference !== null),
    /** A camera seen right since the last cameraMove stays right until the next. */
    cameraHolds: always(() => model().heldMoved === null),
    /** A following drawing at rest is fitted, and one while a run plays inside its stage, within 1s of each move of the cameras or the run. */
    cameraFits: settlesWithin(1, (m) => (m.cameraMove === null ? null : `${m.cameraMove}:${m.move}`), (m) => m.fitDifference !== null),
  };
}
