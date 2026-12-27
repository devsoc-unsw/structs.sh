// Checkpoint 3a.3 properties for running and scoring today's crumb: those of
// runRules.ts, of the running extractor's model (runExtractor.ts). What each
// checks is told there.
import { runCell } from './runExtractor.ts';
import { runPropertiesOf } from './runRules.ts';

const rules = runPropertiesOf(() => runCell.current);

export const crumbShown = rules.crumbShown;
export const editorMatches = rules.editorMatches;
export const stagesMatch = rules.stagesMatch;
export const scoreMatches = rules.scoreMatches;
export const triesNeverPast3 = rules.triesNeverPast3;
export const runMovesOn = rules.runMovesOn;
export const fastRunEnds = rules.fastRunEnds;
export const controlsReachable = rules.controlsReachable;
export const speedMatches = rules.speedMatches;
export const staysOnPage = rules.staysOnPage;
export const noAlerts = rules.noAlerts;
export const gameGoesOn = rules.gameGoesOn;
export const pageScrolls = rules.pageScrolls;
export const runShown = rules.runShown;
export const stripMatches = rules.stripMatches;
export const stripAgrees = rules.stripAgrees;
