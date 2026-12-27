// Checkpoint 3a.6 properties for the theme and About on /crumbs, of the
// header extractor's model (headerExtractor.ts), by headerRules.ts: within 1s
// of each toggle click, arrival and leaving the page shows the theme its
// watch says (themeWatch.ts), on /crumbs and on /; a switch at rest changes
// colours and nothing else (recolour.ts); within 1s of each change of its
// watch About shows what it must (aboutWatch.ts); and the toggle and About can
// be clicked. All of 3a.5's properties (playProperties.ts) hold as well,
// across every switch and use of About. The generator only waits while a
// check is open (headerActions.ts), so a page that never matches fails rather
// than being moved on from.
import { headerCell } from './headerExtractor.ts';
import { headerPropertiesOf } from './headerRules.ts';

const rules = headerPropertiesOf(() => headerCell.current);

export const themeMatches = rules.themeMatches;
export const themeOnlyRecolours = rules.themeOnlyRecolours;
export const aboutMatches = rules.aboutMatches;
export const headerReachable = rules.headerReachable;
