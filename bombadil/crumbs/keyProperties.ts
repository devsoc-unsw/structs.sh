// Checkpoint 3a.7a properties for the slots, Run and Skip by keyboard and
// where the focus goes on /crumbs: those of keyRules.ts (runRules.ts' of 3a.3,
// focusMatches and helpMatches) over the keys extractor's model
// (keyExtractor.ts). The generator waits while a check is open
// (keyExtractor.ts, waitFor), so a page that never matches fails rather than
// being moved on from.
import { keyCell } from './keyExtractor.ts';
import { keyPropertiesOf } from './keyRules.ts';

const rules = keyPropertiesOf(() => keyCell.current);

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
/** The page focuses the stop the focus watch says, with its ring when a key brought it there, within 1s of each focus move. */
export const focusMatches = rules.focusMatches;
/** The help is open or closed as the keys left it, with its text when open, within 1s of each key on it. */
export const helpMatches = rules.helpMatches;
