import { test, expect } from '../support/test';
import { CRUMBS_12 } from '../support/crumbs-fixtures';
import type { CrumbsPage } from '../support/crumbs-page';
import { DrawingSelection, type DrawnNumber, type DragResult } from '../support/drawing-selection';
import type { DetailedVisualiserPage } from '../support/visualiser-details';

/**
 * Panning a drawing must not highlight its numbers (B60). The stage handles a press on the drawing itself to
 * pan it, but the browser used to select the drawn numbers too: pressing on some numbers and panning left them
 * highlighted, and so did a drag that started beside the drawing and went onto it. Nothing in a stage's drawing
 * can be selected now, on /crumbs and in every visualiser; text outside the drawing still can.
 *
 * "Selected" is what the player sees highlighted: in Chromium a selection over `user-select: none` text still
 * intersects it but paints nothing there and leaves it out of `getSelection().toString()`, which is what
 * `DrawingSelection.selected` goes by.
 */

type Opened = { crumbsPage: CrumbsPage; visualiser: DetailedVisualiserPage };
const BST = [50, 30, 70, 20, 40, 60, 80];
const PAGES: { name: string; open: (fixtures: Opened) => Promise<void> }[] = [
  {
    name: `/crumbs ${CRUMBS_12.name} (quicksort bars)`,
    open: async ({ crumbsPage }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
    },
  },
  {
    name: `/visualiser/binary-search-trees [${BST.join(', ')}]`,
    open: ({ visualiser }) => visualiser.open('binary-search-trees', BST),
  },
];

/** How far a pan must move the drawing to count as one, in CSS pixels. */
const PANNED = 20;
const show = (result: DragResult) =>
  `drawn numbers highlighted: [${result.selected.join(', ')}]; page selection ${JSON.stringify(result.text.slice(0, 80))}; the drawing moved ${Number.isFinite(result.panned) ? `${Math.round(result.panned)}px` : 'so that a number is no longer drawn'}`;

for (const { name, open } of PAGES) {
  test.describe(`panning a drawing selects none of it: ${name}`, () => {
    test('a pan that starts on each drawn number in turn leaves none highlighted', async ({ page, crumbsPage, visualiser }) => {
      await open({ crumbsPage, visualiser });
      const drawing = new DrawingSelection(page);
      const values = (await drawing.numbers(name)).map((n) => n.value);
      for (const value of values) {
        const ctx = `${name}, pressed on the drawn ${value} and dragged 70px right and 40px up`;
        await drawing.refit(ctx);
        const from = await drawing.number(value, ctx);
        const result = await drawing.drag(from, { x: from.x + 70, y: from.y - 40 }, ctx);
        expect(result.panned, `${ctx}: the press was on the drawing, so it should pan it (${show(result)})`).toBeGreaterThan(PANNED);
        expect(result.selected, `${ctx}: no drawn number may be left highlighted (${show(result)}) (B60)`).toEqual([]);
      }
    });

    test('a pan that starts on the background and sweeps across the numbers leaves none highlighted', async ({ page, crumbsPage, visualiser }) => {
      await open({ crumbsPage, visualiser });
      const drawing = new DrawingSelection(page);
      // From left of the leftmost number's row to the stage's right edge, and from right of the rightmost's to its left edge.
      const sweeps = [
        { start: 'left', end: 'right', row: (numbers: DrawnNumber[]) => numbers[0] },
        { start: 'right', end: 'left', row: (numbers: DrawnNumber[]) => numbers[numbers.length - 1] },
      ] as const;
      for (const { start, end, row: rowOf } of sweeps) {
        const ctx = `${name}, pressed on the background ${start} of a row of drawn numbers and dragged to the stage's ${end} edge over that row`;
        await drawing.refit(ctx);
        const row = rowOf(await drawing.numbers(ctx));
        const from = await drawing.backgroundBeside(row, start, ctx);
        const to = await drawing.stageEdge(end, row.y);
        const result = await drawing.drag(from, to, ctx);
        expect(result.panned, `${ctx}: the press was on the drawing's background, so it should pan it (${show(result)})`).toBeGreaterThan(PANNED);
        expect(result.selected, `${ctx}: no drawn number may be left highlighted (${show(result)}) (B60)`).toEqual([]);
      }
    });

    test('a drag that starts beside the drawing and goes onto it leaves no drawn number highlighted', async ({ page, crumbsPage, visualiser }) => {
      await open({ crumbsPage, visualiser });
      const drawing = new DrawingSelection(page);
      const ctx = `${name}, pressed just left of the stage and dragged onto its fourth drawn number`;
      await drawing.refit(ctx);
      const numbers = await drawing.numbers(ctx);
      const onto: DrawnNumber = numbers[Math.min(3, numbers.length - 1)];
      const result = await drawing.drag(await drawing.besideStage(numbers[0], ctx), onto, ctx);
      expect(result.selected, `${ctx}: text beside the drawing may be selected, but no drawn number may be highlighted (${show(result)}) (B60)`).toEqual([]);
    });

    test('a double-click on a drawn number does not highlight it', async ({ page, crumbsPage, visualiser }) => {
      await open({ crumbsPage, visualiser });
      const drawing = new DrawingSelection(page);
      const ctx = `${name}, a double-click on a drawn number`;
      await drawing.refit(ctx);
      const numbers = await drawing.numbers(ctx);
      const target = numbers[Math.min(2, numbers.length - 1)];
      const result = await drawing.doubleClick(target);
      expect(
        result.selected,
        `${ctx} (${target.value}): no drawn number may be highlighted; highlighted [${result.selected.join(', ')}], page selection ${JSON.stringify(result.text.slice(0, 80))} (B60)`,
      ).toEqual([]);
    });

    test('text outside the drawing can still be selected after a pan', async ({ page, crumbsPage, visualiser }) => {
      await open({ crumbsPage, visualiser });
      const drawing = new DrawingSelection(page);
      const ctx = `${name}, a pan on the drawing, then a triple-click on the page's first heading`;
      await drawing.refit(ctx);
      const [first] = await drawing.numbers(ctx);
      await drawing.drag(first, { x: first.x + 40, y: first.y + 20 }, ctx);
      const { heading, selected } = await drawing.selectHeading(ctx);
      // Compared without case: a heading may be shown in capitals (text-transform), as the selection gives it.
      const flat = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
      expect(
        flat(selected),
        `${ctx}: the heading "${heading}" is outside the drawing, so a triple-click should select it; selected ${JSON.stringify(selected)}`,
      ).toContain(flat(heading));
    });
  });
}
