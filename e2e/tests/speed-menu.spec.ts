import { test, expect } from '../support/visualiser-test';
import { CRUMBS_12 } from '../support/crumbs-fixtures';
import { showBox } from '../support/page-fit';
import type { SpeedMenuLayout } from '../support/transport-controls';

/**
 * Bombadil finding B63: on a landscape phone (844x390) the Speed menu opened above the Speed picker and ran
 * off the top of the window, so the faster speeds could not be tapped. Wherever the Speed picker sits, the
 * open menu should fit inside the window and every speed in it should be tappable where it is drawn.
 */

const SPEEDS = ['0.25×', '0.5×', '0.75×', '1×', '1.25×', '1.5×', '1.75×', '2×', '3×', '4×', '5×'];
const LANDSCAPE_PHONE = { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true };
const PORTRAIT_PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const CRUMBS = `/crumbs ${CRUMBS_12.name}`;

/** Where the open menu is, for failure messages. */
const where = (layout: SpeedMenuLayout) =>
  `${layout.viewport.width}x${layout.viewport.height} window, Speed listbox at ${showBox(layout.menuBox)} opened from the Speed picker at ${showBox(layout.trigger)}`;

/** One sentence per edge of the open Speed menu outside the window (1px allowed for rounding); [] when it fits. */
function edgesOutside(layout: SpeedMenuLayout): string[] {
  const { width, height } = layout.viewport;
  const { left, top, right, bottom } = layout.menuBox;
  return [
    top < -1 ? `its top edge (y ${Math.round(top)}) is above the window` : '',
    bottom > height + 1 ? `its bottom edge (y ${Math.round(bottom)}) is below the window's ${height}px height` : '',
    left < -1 ? `its left edge (x ${Math.round(left)}) is left of the window` : '',
    right > width + 1 ? `its right edge (x ${Math.round(right)}) is past the window's ${width}px width` : '',
  ].filter(Boolean);
}

/** Each speed a tap at its centre misses where it is drawn, and why; [] when every speed can be tapped. */
const missedSpeeds = (layout: SpeedMenuLayout): string[] =>
  layout.options.filter((o) => !o.clickable).map((o) => `"${o.label}" at ${showBox(o.box)}: ${o.hit}`);

/** Each speed not in one column below the one before it; [] when all 11 are in one column, top to bottom. */
function outOfColumn(layout: SpeedMenuLayout): string[] {
  const [first] = layout.options;
  return layout.options.slice(1).flatMap((o, i) => {
    const above = layout.options[i];
    const problems: string[] = [];
    if (Math.abs(o.box.left - first.box.left) > 1) problems.push(`"${o.label}" starts at x ${Math.round(o.box.left)}, not x ${Math.round(first.box.left)} as "${first.label}" does`);
    if (o.box.top <= above.box.top) problems.push(`"${o.label}" (top y ${Math.round(o.box.top)}) is not below "${above.label}" (top y ${Math.round(above.box.top)})`);
    return problems;
  });
}

test.describe('Speed menu (B63)', () => {
  test.describe('on a landscape phone (844x390)', () => {
    test.use(LANDSCAPE_PHONE);

    for (const place of ['visible', 'center'] as const) {
      const placed = place === 'center' ? 'scrolled to the middle of the window' : 'scrolled into view';

      test(`/crumbs, Speed picker ${placed}: the open menu fits and every speed can be picked`, async ({ crumbsPage }) => {
        const { transport } = crumbsPage;
        await crumbsPage.serve(CRUMBS_12.crumb);
        await crumbsPage.open();

        for (const [step, speed] of [['opening the Speed menu', 5], ['reopening the Speed menu at 5×', 0.25]] as const) {
          const ctx = `${CRUMBS} on an 844x390 landscape phone, Speed picker ${placed}, ${step}`;
          await transport.positionSpeedPicker(place);
          const layout = await transport.openSpeedMenuLayout(ctx);
          expect(edgesOutside(layout), `${ctx} (${where(layout)}): the open Speed listbox should fit inside the window; received the edges outside it`).toEqual([]);
          expect(layout.options.map((o) => o.label), `${ctx} (${where(layout)}): the Speed listbox should list all 11 speeds in order`).toEqual(SPEEDS);
          expect(missedSpeeds(layout), `${ctx} (${where(layout)}): a tap at the centre of every speed should land on it where it is drawn; received the speeds a tap misses, and why`).toEqual([]);
          await transport.pickOpenSpeed(speed, `${ctx}, picking ${speed}×`);
        }
      });
    }

    test('/visualiser/linked-lists: the open menu fits and every speed can be picked', async ({ visualiser }) => {
      const ctx = '/visualiser/linked-lists [10, 20, 30] on an 844x390 landscape phone, opening the Speed menu';
      await visualiser.open('linked-lists', [10, 20, 30]);
      await visualiser.transport.positionSpeedPicker('visible');
      const layout = await visualiser.transport.openSpeedMenuLayout(ctx);
      expect(edgesOutside(layout), `${ctx} (${where(layout)}): the open Speed listbox should fit inside the window; received the edges outside it`).toEqual([]);
      expect(layout.options.map((o) => o.label), `${ctx} (${where(layout)}): the Speed listbox should list all 11 speeds in order`).toEqual(SPEEDS);
      expect(missedSpeeds(layout), `${ctx} (${where(layout)}): a tap at the centre of every speed should land on it where it is drawn; received the speeds a tap misses, and why`).toEqual([]);
      await visualiser.transport.pickOpenSpeed(5, `${ctx}, picking 5×`);
    });
  });

  test.describe('in a very short window (844x220)', () => {
    test.use({ viewport: { width: 844, height: 220 } });

    test('/crumbs: the open menu stays inside the window and scrolls to 5×', async ({ crumbsPage }) => {
      const ctx = `${CRUMBS} in an 844x220 window with the Speed picker centred, opening the Speed menu`;
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      await crumbsPage.transport.positionSpeedPicker('center');
      const layout = await crumbsPage.transport.openSpeedMenuLayout(ctx);
      expect(edgesOutside(layout), `${ctx} (${where(layout)}): the open Speed listbox should stay inside the window rather than run off it; received the edges outside it`).toEqual([]);
      expect(layout.scrolls, `${ctx} (${where(layout)}): with less room than the 3-row grid needs, the Speed listbox should become scrollable`).toBe(true);
      await crumbsPage.transport.pickOpenSpeed(5, `${ctx}, scrolling to 5×`, { scroll: true });
    });
  });

  for (const [name, device] of [
    ['a desktop (1280x800)', { viewport: { width: 1280, height: 800 } }],
    ['a portrait phone (390x844)', PORTRAIT_PHONE],
  ] as const) {
    test.describe(`on ${name}`, () => {
      test.use(device);

      test('/crumbs: the open menu lists every speed in one column, and 5× can be picked', async ({ crumbsPage }) => {
        const ctx = `${CRUMBS} on ${name}, opening the Speed menu`;
        await crumbsPage.serve(CRUMBS_12.crumb);
        await crumbsPage.open();
        await crumbsPage.transport.positionSpeedPicker('visible');
        const layout = await crumbsPage.transport.openSpeedMenuLayout(ctx);
        expect(edgesOutside(layout), `${ctx} (${where(layout)}): the open Speed listbox should fit inside the window; received the edges outside it`).toEqual([]);
        expect(layout.options.map((o) => o.label), `${ctx} (${where(layout)}): the Speed listbox should list all 11 speeds in order`).toEqual(SPEEDS);
        expect(outOfColumn(layout), `${ctx} (${where(layout)}): every speed should sit in one column, each below the one before; received the speeds out of place`).toEqual([]);
        expect(missedSpeeds(layout), `${ctx} (${where(layout)}): a tap at the centre of every speed should land on it where it is drawn; received the speeds a tap misses, and why`).toEqual([]);
        await crumbsPage.transport.pickOpenSpeed(5, `${ctx}, picking 5×`);
      });
    });
  }
});
