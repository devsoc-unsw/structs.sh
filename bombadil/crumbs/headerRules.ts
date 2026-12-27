// Checkpoint 3a.6 properties for the theme and About on /crumbs, as
// properties of a model (headerPropertiesOf), so the header spec and the
// header keys spec (3a.7d) share them; it registers nothing. Within 1s of
// each toggle click or key, arrival and leaving the page shows the theme its
// watch says (themeWatch.ts), on /crumbs and on /; a switch at rest changes
// colours and nothing else (recolour.ts); within 1s of each change of its
// watch About shows what it must (aboutWatch.ts); and the toggle and About
// can be clicked. The generator only waits while a check is open, so a page
// that never matches fails rather than being moved on from.
import { always, eventually } from '@antithesishq/bombadil';
import type { HeaderModel } from './headerReader.ts';
import { settlesWithinOf } from './runRules.ts';

/** The header spec's own properties of a model; registers nothing until a spec exports them. */
export function headerPropertiesOf(model: () => HeaderModel) {
  const settlesWithin = settlesWithinOf(model);
  return {
    /**
     * The page shows the theme its watch says within 1s of each toggle click,
     * arrival and leaving: data-theme, the toggle, what is saved, the colours of
     * the page, its heading, each stage and the About tooltip, and no shape left
     * in the other theme's colours.
     */
    themeMatches: settlesWithin(1, (m) => m.themeMove, (m) => m.themeDifference !== null),
    /** A theme switch while the stages rest redraws the same shapes in the same places, each colour turned into its pair of the other theme. */
    themeOnlyRecolours: always(() => model().recolourDifference === null),
    /** About shows what its watch says within 1s of each change (and so whenever nothing happens): closed, or open below its button with its two paragraphs. */
    aboutMatches: settlesWithin(1, (m) => m.aboutMove, (m) => m.aboutDifference !== null),
    /** Within 4s, always, the toggle (on /crumbs and /) and About (on /crumbs) can be clicked. */
    headerReachable: always(() => !model().blocked || eventually(() => !model().blocked).within(4, 'seconds')),
  };
}
