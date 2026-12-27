// Checkpoint 3a.7b properties for the playback toolbar, the slider and the
// Speed menu by keyboard on /crumbs: those of the playback spec (3a.5,
// playRules.ts) but its speedMatches, of the toolbar keys extractor's model
// (toolKeyExtractor.ts), where every toolbar action is a key; the keys spec's
// focusMatches and helpMatches (3a.7a); and two of its own. Within 1s of each
// move of the toolbar's watch (a Tab onto it or off it, an arrow, Home, End,
// Enter, Space or Escape on it, an arrival) exactly its stop has tabindex 0,
// it has the focus while the watch says so, and only its tooltip shows, when
// its name should (toolFocus.ts). Within 1s of each key on Speed, and each
// arrival, the menu says the speed chosen, is open or closed, and when open
// lists the eleven speeds with the lit one focused and ringed and only the
// chosen one selected (speedKeys.ts). The generator waits while a check is
// open (toolKeyExtractor.ts, waitFor), so a page that never matches fails
// rather than being moved on from.
import { playPropertiesOf } from './playRules.ts';
import { settlesWithinOf } from './runRules.ts';
import { toolKeyCell } from './toolKeyExtractor.ts';

const model = () => toolKeyCell.current;
const rules = playPropertiesOf(model);
const settlesWithin = settlesWithinOf(model);

export const crumbShown = rules.crumbShown;
export const editorMatches = rules.editorMatches;
export const stagesMatch = rules.stagesMatch;
export const scoreMatches = rules.scoreMatches;
export const triesNeverPast3 = rules.triesNeverPast3;
export const controlsReachable = rules.controlsReachable;
export const staysOnPage = rules.staysOnPage;
export const noAlerts = rules.noAlerts;
export const gameGoesOn = rules.gameGoesOn;
export const toolbarMatches = rules.toolbarMatches;
export const pausedHolds = rules.pausedHolds;
export const playingMovesOn = rules.playingMovesOn;
export const samePlaceSameView = rules.samePlaceSameView;
export const speedIsReal = rules.speedIsReal;

/** The page focuses the stop the focus watch says, with its ring when a key brought it there, within 1s of each focus move. */
export const focusMatches = settlesWithin(1, (m) => m.focusMove, (m) => m.focusDifference !== null);

/** The help is open or closed as the keys left it, with its text when open, within 1s of each key on it. */
export const helpMatches = settlesWithin(1, (m) => m.helpMove, (m) => m.helpDifference !== null);

/** The toolbar's one Tab stop, its focus and its tooltip are as its watch says within 1s of each move of the watch. */
export const toolbarFocusMatches = settlesWithin(1, (m) => m.toolsMove, (m) => m.toolsDifference !== null);

/** The Speed menu is as its watch says within 1s of each key on it, and of each arrival. */
export const speedMatches = settlesWithin(1, (m) => m.speedMove, (m) => m.speedDifference !== null);
