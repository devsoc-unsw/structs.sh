// Checkpoint 3a.7e properties for mouse pan and wheel zoom on a drawing on
// /crumbs: all twelve running properties (3a.3, runRules.ts, including 5×
// speedMatches and fastRunEnds) plus six mouse-camera properties and
// panSelectsNothing over mouseCell (mouseExtractor.ts).
import { always } from '@antithesishq/bombadil';
import { mouseCell } from './mouseExtractor.ts';
import { runPropertiesOf, settlesWithinOf } from './runRules.ts';

const model = () => mouseCell.current;
const run = runPropertiesOf(model);
const settlesWithin = settlesWithinOf(model);

export const crumbShown = run.crumbShown;
export const editorMatches = run.editorMatches;
export const stagesMatch = run.stagesMatch;
export const scoreMatches = run.scoreMatches;
export const triesNeverPast3 = run.triesNeverPast3;
export const runMovesOn = run.runMovesOn;
export const fastRunEnds = run.fastRunEnds;
export const controlsReachable = run.controlsReachable;
export const speedMatches = run.speedMatches;
export const staysOnPage = run.staysOnPage;
export const noAlerts = run.noAlerts;
export const gameGoesOn = run.gameGoesOn;
export const pageScrolls = run.pageScrolls;
export const runShown = run.runShown;
export const stripMatches = run.stripMatches;
export const stripAgrees = run.stripAgrees;

/** Every drawing shows the view its camera watch says within 1s of each cameraMove. */
export const cameraMatches = settlesWithin(1, (m) => m.cameraMove, (m) => m.cameraDifference !== null);
/** Every picture's computed transform matches its inline style within 1s of each cameraMove. */
export const cameraGlides = settlesWithin(1, (m) => m.cameraMove, (m) => m.glideDifference !== null);
/** A camera seen right since the last cameraMove stays right through steps, Skip and natural 5× ends. */
export const cameraHolds = always(() => model().heldMoved === null);
/** A following drawing is fitted at rest and inside its stage while playing, within 1s of each camera or run move. */
export const cameraFits = settlesWithin(
  1,
  (m) => (m.cameraMove === null ? null : `${m.cameraMove}:${m.move}`),
  (m) => m.fitDifference !== null,
);
/** Pointer release always clears `data-dragging` on every drawing. */
export const dragReleases = always(() => model().stuckDragging === null);
/** A wheel turn on a drawing is kept from the page, which would scroll where it has room. */
export const wheelStaysPut = always(() => model().wheelLeaked === null);
/** A drag that starts on a drawing, with no text selected before it, leaves no text of the page selected (B60). */
export const panSelectsNothing = always(() => !model().panSelected);
