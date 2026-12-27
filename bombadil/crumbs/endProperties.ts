// Checkpoint 3a.4 properties for the end of today's crumb: every property of
// 3a.3 (runRules.ts) but fastRunEnds and speedMatches, as this spec never
// touches the Speed menu, of the ending extractor's model (endExtractor.ts),
// and three more. There controlsReachable also needs Share clickable while
// over, and gameGoesOn also counts Shares and stand-ins as something
// happening. Within 2s of each move (a slot click, Run, the end of a try, an
// arrival) the score card's last words are right once over (endMatches), and
// the streak badge in a game (streakMatches); within 1s of each Share click,
// stand-in or arrival, the share note and the texts the stand-in was given
// are (shareWorks, shareRules.ts). The generator waits while a check is
// open, so a page that never matches fails rather than being moved on from.
import { endCell } from './endExtractor.ts';
import { runPropertiesOf, settlesWithinOf } from './runRules.ts';
import { sharePropertiesOf } from './shareRules.ts';

const model = () => endCell.current;
const rules = runPropertiesOf(model);
const settlesWithin = settlesWithinOf(model);

export const crumbShown = rules.crumbShown;
export const editorMatches = rules.editorMatches;
export const stagesMatch = rules.stagesMatch;
export const scoreMatches = rules.scoreMatches;
export const triesNeverPast3 = rules.triesNeverPast3;
export const runMovesOn = rules.runMovesOn;
export const controlsReachable = rules.controlsReachable;
export const staysOnPage = rules.staysOnPage;
export const noAlerts = rules.noAlerts;
export const gameGoesOn = rules.gameGoesOn;
export const pageScrolls = rules.pageScrolls;
export const runShown = rules.runShown;
export const stripMatches = rules.stripMatches;
export const stripAgrees = rules.stripAgrees;

/** Once over, the Score with its label (the best try's), the Goal reached badge, the reason the last try missed and the last word are right within 2s of each move. */
export const endMatches = settlesWithin(2, (m) => m.move, (m) => m.endDifference !== null);

/**
 * In a game the streak badge counts the days finished in a row up to this
 * crumb's (up to the day before while it is open) within 2s of each move: it
 * changes when the third run ends, not when Run is pressed.
 */
export const streakMatches = settlesWithin(2, (m) => m.move, (m) => m.streakDifference !== null);

export const shareWorks = sharePropertiesOf(model).shareWorks;
