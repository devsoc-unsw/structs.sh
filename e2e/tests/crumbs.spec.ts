import { test, expect } from '../support/test';
import { CRUMBS_7, CRUMBS_12 } from '../support/crumbs-fixtures';
import { HISTORY_STORAGE_KEY, type DatedCrumb } from '../support/crumbs-history';

// Rules, swapping, keyboard and layout checks. Running a try (playback,
// stepping, scoring, tries and the share text) is in crumbs-run.spec.ts.

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;
const CRUMB_12_HEADING = 'Keep quicksort comparing';

test.describe('crumbs game', () => {
  test('/crumbs is titled Structs CRUMBS and its eyebrow names the crumb', async ({ crumbsPage, crumbsHistory, page }) => {
    const dated: DatedCrumb = { ...CRUMBS_12.crumb, date: '2026-12-21' };
    await crumbsHistory.serveOnly(dated);
    await crumbsPage.open();
    const ctx = `/crumbs serving ${CRUMBS_12.name} (quicksort-most-comparisons) dated ${dated.date}`;
    await expect(page, `${ctx}: document title`).toHaveTitle('Structs CRUMBS | structs.sh');
    expect(await crumbsPage.eyebrowText(ctx), `${ctx}: the eyebrow line above Crumb rules`).toBe('Crumb #12 · 2026-12-21 · Quicksort');
  });

  test('the eyebrow leaves out the date when the crumb has none', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_7.crumb);
    await crumbsPage.open();
    const ctx = `/crumbs serving ${CRUMBS_7.crumb.template} #7 with no date field`;
    expect(await crumbsPage.eyebrowText(ctx), `${ctx}: the eyebrow line above Crumb rules`).toBe('Crumb #7 · Quicksort');
  });

  test('the crumb shows its rules, goal and fixed values', async ({ crumbsPage }) => {
    const servedCrumb = { ...CRUMBS_7.crumb, goal: 35 };
    await crumbsPage.serve(servedCrumb);
    await crumbsPage.open();

    const startCtx = `CRUMBS_7 (#7, served goal ${servedCrumb.goal}, formula goal ${CRUMBS_7.crumb.goal}, no best field) ${fmt(CRUMBS_7.start.values)}`;
    await crumbsPage.expectNoTagline('Make quicksort sweat', startCtx);
    await crumbsPage.expectGoalAsHeading(CRUMB_12_HEADING, startCtx);
    await crumbsPage.expectRulesToContain('Make as many comparisons as you can.', startCtx);
    await crumbsPage.expectRulesToExplainPivot(startCtx);
    await crumbsPage.expectRulesWithoutHandHolding(startCtx);
    await crumbsPage.expectKeyboardControlsCollapsed(startCtx);
    await crumbsPage.expectKeyboardControlsBesideActions(startCtx);
    await crumbsPage.expectNoStaticPivotLabel(startCtx);
    expect(
      await crumbsPage.goal(startCtx),
      `${startCtx}: Goal status must show the served goal ${servedCrumb.goal} rather than work out the formula goal ${CRUMBS_7.crumb.goal}`,
    ).toBe(servedCrumb.goal);
    expect(await crumbsPage.values(), `${startCtx}: Crumb array should show starting values ${fmt(CRUMBS_7.crumb.values)}`).toEqual([...CRUMBS_7.crumb.values]);
    expect(await crumbsPage.fixedIndices(), `${startCtx}: fixed slots ${fmt(CRUMBS_7.crumb.fixed)} should be disabled and all others enabled`).toEqual([...CRUMBS_7.crumb.fixed]);
    await crumbsPage.expectNoBestShown(`${startCtx} before any try`);
  });

  test('tapping two free values swaps them, and fixed values cannot be selected', { tag: '@cross-browser' }, async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();

    const startCtx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)}`;
    const goalCtx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.goal.values)}`;

    await crumbsPage.select(2);
    expect(await crumbsPage.selectedIndices(), `${startCtx}: selecting free slot 2 (value 6) should set aria-pressed="true" only on slot 2`).toEqual([2]);

    await crumbsPage.select(7);
    expect(await crumbsPage.values(), `${startCtx}: tapping free slots 2 and 7 should swap 6 and 5 to ${fmt(CRUMBS_12.goal.values)}`).toEqual([...CRUMBS_12.goal.values]);
    expect(await crumbsPage.selectedIndices(), `${goalCtx}: selection should clear after swapping slots 2 and 7`).toEqual([]);
    expect(await crumbsPage.fixedIndices(), `${CRUMBS_12.name}: fixed slots ${fmt(CRUMBS_12.crumb.fixed)} should be disabled`).toEqual([...CRUMBS_12.crumb.fixed]);

    await crumbsPage.trySelectFixed(1);
    expect(await crumbsPage.selectedIndices(), `${goalCtx}: clicking fixed slot 1 (value 1) must not select it`).toEqual([]);

    await crumbsPage.select(0);
    expect(await crumbsPage.values(), `${goalCtx}: clicking fixed slot 1 then free slot 0 must not swap them`).toEqual([...CRUMBS_12.goal.values]);
    expect(await crumbsPage.selectedIndices(), `${goalCtx}: clicking free slot 0 after fixed slot 1 should select slot 0`).toEqual([0]);

    await crumbsPage.trySelectFixed(1);
    expect(
      await crumbsPage.values(),
      `${goalCtx}: with free slot 0 (value 8) selected, clicking fixed slot 1 (value 1) must not move either value; expected ${fmt(CRUMBS_12.goal.values)}`,
    ).toEqual([...CRUMBS_12.goal.values]);
    expect(
      await crumbsPage.selectedIndices(),
      `${goalCtx}: targeting fixed slot 1 (value 1) while free slot 0 is selected must not select slot 1`,
    ).not.toContain(1);
  });

  test('free values can be swapped with the keyboard', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();

    const startCtx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)}`;
    for (const clearKey of ['Escape', 'Space', 'Enter'] as const) {
      await crumbsPage.keyboardSelectByTab(0, startCtx, 'Space');
      expect(await crumbsPage.selectedIndices(), `${startCtx}: pressing Space on focused free slot 0 should select slot 0 (before clearing with ${clearKey})`).toEqual([0]);
      await crumbsPage.pressKey(clearKey);
      await crumbsPage.expectNoSelection(`${startCtx}: pressing ${clearKey} while slot 0 is selected`);
      expect(
        await crumbsPage.values(),
        `${startCtx}: clearing slot 0 selection with ${clearKey} must leave values unchanged at ${fmt(CRUMBS_12.start.values)}`,
      ).toEqual([...CRUMBS_12.start.values]);
    }

    await crumbsPage.keyboardSelectByTab(0, startCtx);
    expect(await crumbsPage.selectedIndices(), `${startCtx}: pressing Tab to free slot 0 and pressing Enter should select slot 0`).toEqual([0]);

    // Slot 1 is fixed (value 1), so ArrowRight skips slot 1 and swaps slot 0 (8) with slot 2 (6).
    const afterFirstRight = [6, 1, 8, 3, 2, 7, 4, 5];
    const firstRightCtx = `${CRUMBS_12.name} ${fmt(afterFirstRight)}`;
    await crumbsPage.pressKey('ArrowRight');
    expect(await crumbsPage.values(), `${startCtx}: ArrowRight from slot 0 should skip fixed slot 1 and swap with slot 2 to ${fmt(afterFirstRight)}`).toEqual(afterFirstRight);
    expect(await crumbsPage.selectedIndices(), `${firstRightCtx}: selection should follow the moved value to slot 2`).toEqual([2]);
    expect(await crumbsPage.focusedSlotIndex(), `${firstRightCtx}: focus should follow the moved value to slot 2`).toBe(2);

    const afterSecondRight = [6, 1, 3, 8, 2, 7, 4, 5];
    const secondRightCtx = `${CRUMBS_12.name} ${fmt(afterSecondRight)}`;
    await crumbsPage.pressKey('ArrowRight');
    expect(await crumbsPage.values(), `${firstRightCtx}: ArrowRight from slot 2 should swap with adjacent free slot 3 to ${fmt(afterSecondRight)}`).toEqual(afterSecondRight);
    expect(await crumbsPage.selectedIndices(), `${secondRightCtx}: selection should follow the moved value to slot 3`).toEqual([3]);
    expect(await crumbsPage.focusedSlotIndex(), `${secondRightCtx}: focus should follow the moved value to slot 3`).toBe(3);

    await crumbsPage.pressKey('ArrowLeft');
    expect(await crumbsPage.values(), `${secondRightCtx}: ArrowLeft from slot 3 should swap back with slot 2 to ${fmt(afterFirstRight)}`).toEqual(afterFirstRight);
    expect(await crumbsPage.selectedIndices(), `${firstRightCtx}: selection should follow the moved value back to slot 2`).toEqual([2]);
    expect(await crumbsPage.focusedSlotIndex(), `${firstRightCtx}: focus should follow the moved value back to slot 2`).toBe(2);

    // Slot 1 is fixed (value 1), so ArrowLeft from slot 2 skips slot 1 and swaps slot 2 (8) back with slot 0 (6).
    await crumbsPage.pressKey('ArrowLeft');
    expect(
      await crumbsPage.values(),
      `${firstRightCtx}: ArrowLeft from slot 2 should skip fixed slot 1 and swap with slot 0 to ${fmt(CRUMBS_12.start.values)}`,
    ).toEqual([...CRUMBS_12.start.values]);
    expect(await crumbsPage.selectedIndices(), `${startCtx}: selection should follow the moved value back to slot 0`).toEqual([0]);
    expect(await crumbsPage.focusedSlotIndex(), `${startCtx}: focus should follow the moved value back to slot 0`).toBe(0);

    // Clear selection, select slot 0 with Enter, Tab past fixed slot 1 to slot 2, and press Enter to swap.
    await crumbsPage.pressKey('Escape');
    await crumbsPage.keyboardSelectByTab(0, startCtx, 'Enter');
    await crumbsPage.pressKey('Tab');
    expect(
      await crumbsPage.focusedSlotIndex(),
      `${startCtx}: pressing Enter on slot 0 then Tab should move focus past fixed slot 1 to free slot 2`,
    ).toBe(2);
    await crumbsPage.pressKey('Enter');
    expect(
      await crumbsPage.values(),
      `${startCtx}: pressing Enter on slot 0, Tab, then Enter on slot 2 should swap 8 and 6 to ${fmt(afterFirstRight)}`,
    ).toEqual(afterFirstRight);
    await crumbsPage.expectNoSelection(`${startCtx}: pressing Enter on slot 0, Tab, then Enter on slot 2 (expected ${fmt(afterFirstRight)})`);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('Run scrolls the drawing and its playback controls into view on a phone', async ({ crumbsPage }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();

      const ctx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)} at 390x844 touch`;
      await crumbsPage.run();
      await crumbsPage.expectVisualiserInViewport(`${ctx} after tapping Run`);
      await expect
        .poll(() => crumbsPage.counter(ctx), {
          intervals: [50],
          message: `${ctx}: after tapping Run, the sort should animate and raise Comparisons counter above 0`,
        })
        .toBeGreaterThan(0);

      // Even on mobile where the Step card is visually hidden, assistive tech can still read the live comparison.
      await crumbsPage.transport.pause();
      await crumbsPage.transport.rewind();
      await crumbsPage.expectAccessibleStepComparison(ctx);
    });

    test('swapping works on a phone-sized screen', async ({ crumbsPage }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();

      const phoneStartCtx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)} at 390x844 touch`;
      await crumbsPage.expectAllSlotsInViewport(phoneStartCtx, CRUMBS_12.crumb.values.length);

      await crumbsPage.tapSwap(2, 7);
      expect(await crumbsPage.values(), `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)} at 390x844 touch: tapping free slots 2 and 7 should swap 6 and 5 to ${fmt(CRUMBS_12.goal.values)}`).toEqual([...CRUMBS_12.goal.values]);
      expect(await crumbsPage.fixedIndices(), `${CRUMBS_12.name} at 390x844 touch: fixed slots ${fmt(CRUMBS_12.crumb.fixed)} should remain disabled`).toEqual([...CRUMBS_12.crumb.fixed]);

      const goalCtx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.goal.values)} at 390x844 touch`;
      await crumbsPage.tryTapFixed(1);
      expect(
        await crumbsPage.selectedIndices(),
        `${goalCtx}: tapping fixed slot 1 (value 1) must not select it`,
      ).toEqual([]);

      await crumbsPage.tapSlot(0);
      expect(
        await crumbsPage.selectedIndices(),
        `${goalCtx}: tapping free slot 0 (value 8) should select slot 0`,
      ).toEqual([0]);

      await crumbsPage.tryTapFixed(1);
      expect(
        await crumbsPage.values(),
        `${goalCtx}: with free slot 0 (value 8) selected, tapping fixed slot 1 (value 1) must not move either value; expected ${fmt(CRUMBS_12.goal.values)}`,
      ).toEqual([...CRUMBS_12.goal.values]);
      expect(
        await crumbsPage.selectedIndices(),
        `${goalCtx}: targeting fixed slot 1 (value 1) while free slot 0 is selected must not select slot 1`,
      ).not.toContain(1);
    });

    test('Keyboard controls sit collapsed below Crumb array on a phone and open without horizontal overflow', async ({ crumbsPage }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();

      const ctx = `${CRUMBS_12.name} at 390x844 touch`;
      await crumbsPage.expectKeyboardControlsCollapsed(ctx);
      await crumbsPage.expectHeadingSingleLine(ctx);
      await crumbsPage.expectGoalAsHeading(CRUMB_12_HEADING, ctx);
      await crumbsPage.expectNoTagline('Make quicksort sweat', ctx);
      expect(await crumbsPage.eyebrowText(ctx), `${ctx}: the eyebrow line above Crumb rules`).toBe('Crumb #12 · Quicksort');
    });
  });

  test.describe('at tablet width (860x800)', () => {
    test.use({ viewport: { width: 860, height: 800 } });

    test('Keyboard controls sit collapsed beside Run and Skip at 860x800', async ({ crumbsPage }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();

      const ctx = `${CRUMBS_12.name} at 860x800`;
      await crumbsPage.expectKeyboardControlsCollapsed(ctx);
      await crumbsPage.expectKeyboardControlsBesideActions(ctx);
      expect(await crumbsPage.eyebrowText(ctx), `${ctx}: the eyebrow line above Crumb rules`).toBe('Crumb #12 · Quicksort');
    });
  });

  test.describe('just above the mobile breakpoint (540x800)', () => {
    test.use({ viewport: { width: 540, height: 800 } });

    test('Keyboard controls stay readable beside Run, Skip, Share and its clipboard error at 540x800', async ({
      crumbsPage,
      crumbsHistory,
    }) => {
      const dated: DatedCrumb = { ...CRUMBS_12.crumb, date: '2026-12-21' };
      const tries = Array.from({ length: 3 }, () => ({ values: CRUMBS_12.start.values, score: CRUMBS_12.start.count }));
      await crumbsHistory.serveOnly(dated);
      await crumbsPage.open();
      await crumbsHistory.writeSavedDays(HISTORY_STORAGE_KEY, [{ crumb: dated, tries, completed: true }]);
      const ctx = `${CRUMBS_12.name} dated ${dated.date} at 540x800`;
      await crumbsHistory.reload(ctx);

      await crumbsPage.failShareCopy(ctx);
      await crumbsPage.expectKeyboardControlsCollapsed(ctx);
      await crumbsPage.expectKeyboardControlsBesideActions(ctx);
      expect(await crumbsPage.eyebrowText(ctx), `${ctx}: the eyebrow line above Crumb rules`).toBe('Crumb #12 · 2026-12-21 · Quicksort');
    });
  });

  test('starting Run from the keyboard moves focus to Skip', async ({ crumbsPage }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();

    const ctx = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)}`;
    await crumbsPage.focusButton('Run');
    await crumbsPage.pressKey('Enter');
    await crumbsPage.expectButtonFocused(
      'Skip',
      `${ctx}: after focusing Run and pressing Enter, focus must move to Skip (not drop to the page body or jump past Skip to the visualiser)`,
    );
    await crumbsPage.pressKey('Enter');
    await crumbsPage.expectProgressAtEnd(`${ctx}: pressing Enter on the focused Skip button`);
    expect(await crumbsPage.counter(ctx), `${ctx}: Enter on Skip should jump Comparisons counter to ${CRUMBS_12.start.count}`).toBe(CRUMBS_12.start.count);
  });
});
