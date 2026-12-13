import { test, expect } from '../support/visualiser-test';
import { SHELL_RUNS } from '../support/shell-topics';

/** A refused run on each topic's data, and today's message for it. */
const refusals: Record<string, { command: string; label: string; args: (number | string)[]; error: string }> = {
  'linked-lists': { command: 'insert', label: 'insert at index with Value 5 and Index 9', args: [5, 9], error: 'Index needs to be between 0 and 3.' },
  'binary-search-trees': { command: 'insert', label: 'insert with Value 100', args: [100], error: 'Values need to be between 0 and 99.' },
  'avl-trees': { command: 'insert', label: 'insert with Value 100', args: [100], error: 'Values need to be between 0 and 99.' },
  'sorting-algorithms': { command: 'append', label: 'add values with Values abc', args: ['abc'], error: 'Use whole numbers only.' },
};

test.describe('bringing the drawing into view', () => {
  for (const op of SHELL_RUNS) {
    const where = `/visualiser/${op.topic} [${op.data.join(', ')}]`;
    const refused = refusals[op.topic];

    test.describe(op.topic, () => {
      test.beforeEach(async ({ visualiser }) => {
        await visualiser.open(op.topic, op.data);
      });

      test.describe('on a phone', () => {
        test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

        test('running an operation scrolls the drawing into view', async ({ visualiser }) => {
          await visualiser.prepareRun(op.command, ...op.args);
          const before = await visualiser.drawingInView();
          expect(
            before,
            `Setup: ${where} at 390x844 with the Run ${op.command} button scrolled to the middle of the screen, most of the drawing should be off screen, but ${Math.round(before * 100)}% of its height is visible, so this test can't tell whether Run scrolls`,
          ).toBeLessThan(0.9);

          await visualiser.pressRun();
          await expect
            .poll(() => visualiser.drawingInView(), {
              message: `${where} at 390x844, after scrolling down to the Run ${op.command} button (drawing ${Math.round(before * 100)}% on screen) and pressing it, the page should scroll so the drawing is in view. Expected at least 0.9 of the drawing's height on screen; received the fraction on screen`,
            })
            .toBeGreaterThanOrEqual(0.9);
        });

        test('a refused operation does not scroll, so its error stays in view', async ({ visualiser }) => {
          await visualiser.prepareRun(refused.command, ...refused.args);
          const before = await visualiser.scrollY();
          await visualiser.pressRun();
          await expect
            .poll(() => visualiser.operationError(refused.command), { message: `${where} at 390x844, Run ${refused.label}: should be refused with this message` })
            .toBe(refused.error);

          expect(
            await visualiser.scrollAwayFrom(before),
            `${where} at 390x844, pressing Run ${refused.label} is refused, so the page should not scroll. Expected window.scrollY to stay at ${before}; received the scroll position furthest from it in the second after pressing Run`,
          ).toBe(before);
          expect(
            await visualiser.errorInView(),
            `${where} at 390x844, after a refused ${refused.label}, the error "${refused.error}" should be fully on screen. Expected 1 (all of its height); received the fraction on screen`,
          ).toBe(1);
        });
      });

      test.describe('on a desktop', () => {
        test('running an operation does not scroll the page', async ({ visualiser }) => {
          await visualiser.prepareRun(op.command, ...op.args);
          const before = await visualiser.scrollY();
          await visualiser.pressRun();

          expect(
            await visualiser.scrollAwayFrom(before),
            `${where} at the desktop size, pressing Run ${op.command} should not scroll the page. Expected window.scrollY to stay at ${before}; received the scroll position furthest from it in the second after pressing Run`,
          ).toBe(before);
        });
      });
    });
  }
});
