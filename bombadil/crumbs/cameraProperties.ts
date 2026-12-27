// Checkpoint 3a.7c properties for keys on a drawing on /crumbs: all of the
// keys spec's (3a.7a, keyRules.ts) and four of its own (cameraRules.ts), over
// the drawing keys extractor's model (cameraExtractor.ts). Within 1s of each
// cameraMove (a key on a drawing, a dead camera key, Run, a swap, an arrival)
// every drawing shows the view its camera watch says (cameraWatch.ts), and
// its picture is where its style says; within 1s of each move of the cameras
// or the run a following drawing at rest is fitted, and one while a run
// plays is inside its stage (cameraFit.ts); and a camera seen right since the
// last cameraMove never goes wrong without one, so a moved drawing that a
// run's step or Skip moves fails. The generator waits while a check is open
// (cameraReader.ts, waitFor), so it cannot cancel one, and a page that never
// matches fails rather than being moved on from.
import { cameraCell } from './cameraExtractor.ts';
import { cameraPropertiesOf } from './cameraRules.ts';

const rules = cameraPropertiesOf(() => cameraCell.current);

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
