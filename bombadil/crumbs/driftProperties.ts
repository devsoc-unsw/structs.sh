// Checkpoint 3c.1 properties for `linked-list-index-drift`:
// OperationBuilder editor/hints/frozen state, live Cost === Operations + Nodes
// walked readouts, forward monotonicity, linked-list SVG geometry & exact
// settled chain, lower-wins ScoreCard & phone strip, and phone scroll/runner.
import { always, eventually } from '@antithesishq/bombadil';
import { driftCell } from './driftExtractor.ts';
import { settlesWithinOf } from './runRules.ts';

const model = () => driftCell.current;
const settlesWithin = settlesWithinOf(model);

/** Once on /crumbs, the index-drift crumb loads within 4s. */
export const crumbShown = settlesWithin(4, (m) => m.arrival, (m) => m.loading);

/** OperationBuilder start/target lists, queue items, invalid flags, hints and disabled flags match within 1s. */
export const editorMatches = settlesWithin(1, (m) => m.move, (m) => m.editorDifference !== null);

/** Cost, Operations, and Nodes walked stay finite, non-negative, bounded, and satisfy Cost === Operations + Nodes walked within 1s. */
export const readoutsValid = settlesWithin(1, (m) => m.move, (m) => m.readoutDifference !== null);

/** Cost, Operations, and Nodes walked never decrease during uninterrupted forward play. */
export const readoutsMonotonic = always(() => model().readoutRegressed === null);

/** Linked list markers stay valid, fades finish within limit, and settled chains match start/final values within 1s. */
export const drawingValid = settlesWithin(1, (m) => m.move, (m) => m.drawingDifference !== null);

/** Lower-wins ScoreCard totals (Lowest, chips, Goal reached ⭐, miss reason, end message, Share) and phone strip match within 2s. */
export const scoreMatches = settlesWithin(2, (m) => m.move, (m) => m.scoreDifference !== null);

/** At most 3 chips hold a try, Tries left stays in 0..3 and never increases within a game. */
export const triesNeverPast3 = always(() => model().triesWrong === null);

/** Header navigation stays reachable. */
export const controlsReachable = always(() => !model().blocked || eventually(() => !model().blocked).within(4, 'seconds'));

/** Never unexpectedly leaves /crumbs. */
export const staysOnPage = always(() => model().thrownOff === null);

/** No error alert shown on a healthy index-drift game. */
export const noAlerts = always(() => model().alerts.length === 0);

/** Progress continues without stalling outside runs. */
export const gameGoesOn = settlesWithin(15, (m) => m.activity, (m) => m.activity !== null);

/** While a run animates, its step caption advances or the run ends within 10s. */
export const runMovesOn = settlesWithin(10, (m) => m.progress, (m) => m.progress !== null);

/** Every started run finishes animating and scoring within 30s. */
export const runCompletes = settlesWithin(30, (m) => m.activeRun, (m) => m.activeRun !== null);

/** Clicking Skip ends the active animation within 3s. */
export const skipCompletes = settlesWithin(3, (m) => m.skipPending, (m) => m.skipPending !== null);

/** Every observed run exposes a reachable Skip button (even if the run finishes naturally under 4s). */
export const skipReachable = always(() => model().skipUnreachable === null);

/** Scoring resolves promptly (within 4s) after animation completes. */
export const scoringCompletes = settlesWithin(4, (m) => m.scoringRun, (m) => m.scoringRun !== null);

/** Gutter wheel turns scroll the page within 1s on a phone. */
export const pageScrolls = settlesWithin(1, (m) => m.scrollAsk, (m) => m.scrollStuck);

/** Within 2s of Run on a phone (scoped to the active run via runScroll), the drawing and playback toolbar are in view. */
export const runShown = settlesWithin(2, (m) => m.runScroll, (m) => m.runScroll !== null && m.runnerDifference !== null);
