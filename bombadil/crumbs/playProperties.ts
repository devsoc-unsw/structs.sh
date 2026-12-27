// Checkpoint 3a.5 properties for playing back a run of today's crumb: those
// of 3a.3 (runRules.ts) but runMovesOn (a paused try stands still) and
// fastRunEnds, of the playback extractor's model (playExtractor.ts); there
// controlsReachable also needs all five buttons, the slider's rail and the Speed menu while a
// run is loaded, gameGoesOn counts toolbar moves, and speedMatches checks the
// Speed menu with all eleven speeds (speedChoice.ts). And five more about the
// toolbar (playRules.ts). The generator only waits while a check is open (playActions.ts), so
// a toolbar that never lands fails rather than being moved on from.
import { playCell } from './playExtractor.ts';
import { playPropertiesOf } from './playRules.ts';

const rules = playPropertiesOf(() => playCell.current);

export const crumbShown = rules.crumbShown;
export const editorMatches = rules.editorMatches;
export const stagesMatch = rules.stagesMatch;
export const scoreMatches = rules.scoreMatches;
export const triesNeverPast3 = rules.triesNeverPast3;
export const controlsReachable = rules.controlsReachable;
export const staysOnPage = rules.staysOnPage;
export const noAlerts = rules.noAlerts;
export const gameGoesOn = rules.gameGoesOn;
/** The Speed menu opens when clicked, lists the eleven speeds in order, and says the one chosen (1× after an arrival), within 2s. */
export const speedMatches = rules.speedMatches;
export const toolbarMatches = rules.toolbarMatches;
export const pausedHolds = rules.pausedHolds;
export const playingMovesOn = rules.playingMovesOn;
export const samePlaceSameView = rules.samePlaceSameView;
export const speedIsReal = rules.speedIsReal;
export const pageScrolls = rules.pageScrolls;
export const runShown = rules.runShown;
export const stripMatches = rules.stripMatches;
export const stripAgrees = rules.stripAgrees;
