// Checkpoint 3b properties for all six array and tree Crumbs templates:
// playback/running/phone properties from playRules.ts plus drawing geometry
// (bar heights, pointers, BST/AVL exact preorder), TargetTree SVG + caption,
// live readout rules (Margin === AVL - BST, bubble passes/swaps, dual-stage
// header counts), forward monotonicity, dual-stage synchronization, and
// ScoreCard end totals across tries.
import { always } from '@antithesishq/bombadil';
import { playPropertiesOf } from './playRules.ts';
import { settlesWithinOf } from './runRules.ts';
import { templateCell } from './templateExtractor.ts';

const model = () => templateCell.current;
const play = playPropertiesOf(model);
const settlesWithin = settlesWithinOf(model);

export const crumbShown = play.crumbShown;
export const editorMatches = play.editorMatches;
export const stagesMatch = play.stagesMatch;
export const scoreMatches = play.scoreMatches;
export const triesNeverPast3 = play.triesNeverPast3;
export const controlsReachable = play.controlsReachable;
export const speedMatches = play.speedMatches;
export const staysOnPage = play.staysOnPage;
export const noAlerts = play.noAlerts;
export const gameGoesOn = play.gameGoesOn;
export const toolbarMatches = play.toolbarMatches;
export const pausedHolds = play.pausedHolds;
export const playingMovesOn = play.playingMovesOn;
export const samePlaceSameView = play.samePlaceSameView;
export const speedIsReal = play.speedIsReal;
export const pageScrolls = play.pageScrolls;
export const runShown = play.runShown;
export const stripMatches = play.stripMatches;
export const stripAgrees = play.stripAgrees;

/** Sorting bar heights/geometry and BST/AVL tree structure/preorder match within 1s of each move. */
export const drawingsValid = settlesWithin(1, (m) => m.toolbarMove ?? m.move, (m) => m.drawingDifference !== null);

/** TargetTree SVG and caption match the crumb's targetTree on bst-forced-order, and are absent elsewhere. */
export const targetTreeMatches = settlesWithin(1, (m) => m.arrival, (m) => m.targetTreeDifference !== null);

/** Live readouts stay finite, obey template rules (Margin === AVL - BST, bubble passes/swaps), and match dual-stage headers. */
export const readoutsValid = settlesWithin(1, (m) => m.toolbarMove ?? m.move, (m) => m.templateReadoutDifference !== null);

/** Non-Margin live counters never decrease during uninterrupted forward playback. */
export const readoutsMonotonic = always(() => model().readoutRegressed === null);

/** Both stages of dual-stage templates rewind to 0 together and advance together mid-run. */
export const dualStagesSynced = settlesWithin(1, (m) => m.toolbarMove ?? m.move, (m) => m.dualSyncDifference !== null);

/** ScoreCard final Highest score, Goal reached badge, miss reason, and end message match across all 3 tries. */
export const endScoreMatches = settlesWithin(2, (m) => m.move, (m) => m.endDifference !== null);
