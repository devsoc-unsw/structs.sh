// Checkpoint 3a.7d properties for the header and Share by keyboard on
// /crumbs, of the header keys extractor's model (headerKeyReader.ts): all of
// the drawing keys spec's (3a.7c, cameraRules.ts, with the keys spec's and
// the running spec's under them), the header spec's own four (3a.6,
// headerRules.ts: the theme, the recolour, About and the header within
// reach), Share's (3a.4, shareRules.ts), and one of its own: within 1s of
// each way out pressed by key the page is where it must lead (leaveWatch.ts).
// A theme switched with a moved drawing must leave it where it is
// (cameraHolds). The generator waits while any check is open
// (headerKeyReader.ts, waitFor), so it cannot cancel one, and a page that
// never matches fails rather than being moved on from.
import { cameraPropertiesOf } from './cameraRules.ts';
import { headerKeyCell } from './headerKeyReader.ts';
import { headerPropertiesOf } from './headerRules.ts';
import { settlesWithinOf } from './runRules.ts';
import { sharePropertiesOf } from './shareRules.ts';

const model = () => headerKeyCell.current;
const rules = cameraPropertiesOf(model);
const header = headerPropertiesOf(() => model().header);
const settlesWithin = settlesWithinOf(model);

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
export const focusMatches = rules.focusMatches;
export const helpMatches = rules.helpMatches;
export const cameraMatches = rules.cameraMatches;
export const cameraGlides = rules.cameraGlides;
export const cameraHolds = rules.cameraHolds;
export const cameraFits = rules.cameraFits;
export const themeMatches = header.themeMatches;
export const themeOnlyRecolours = header.themeOnlyRecolours;
export const aboutMatches = header.aboutMatches;
export const headerReachable = header.headerReachable;
export const shareWorks = sharePropertiesOf(model).shareWorks;

/** Within 1s of each way out pressed by key (and each arrival) the page is where it must lead: / with the history index React Router gives it. */
export const leavesMatch = settlesWithin(1, (m) => m.leaveMove, (m) => m.leaveDifference !== null);
