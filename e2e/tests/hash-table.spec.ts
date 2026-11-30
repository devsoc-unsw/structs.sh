import { test, expect } from '../support/test';
import { describeSlots, keysOf } from '../support/hash-table-page';
import {
  FINISHED,
  table,
  probeOrder,
  summary,
  shape,
  expectNoStepStatus,
  expectPointer,
  rowMismatches,
  pointerPlacement,
  expectGeneratedTable,
} from '../support/hash-table-checks';
import { watchPageErrors } from '../support/page-errors';
import { viewVisualiserInFreshPage, VisualiserStageView, WIDE } from '../support/stage-playback';

/**
 * The linear-probing hash table at /visualiser/hash-tables (docs/hash-table.md, checkpoint 3 and
 * step R). 11 buckets, h(k) = k % 11, probing +1 and wrapping from bucket 10 to 0. Deleting leaves
 * a DEL tombstone (dashed border) that searches probe past and inserts reuse. The steps come from
 * the Rust runner in challenges.wasm, so the page loads that first and offers Retry if it fails.
 *
 * Since step R the table is drawn from sorting's parts: buckets on sorting's row, sorting's pointer
 * under the probed bucket, and highlights that light a whole bucket. There is no step status line:
 * the code panel's title names the operation and its body is empty until "Finished…".
 *
 * Tables used here (from share links, so each test starts the same):
 * - CHAIN, the link 122334: 12, 23 and 34 all hash to 1, so they sit in buckets 1, 2 and 3.
 * - TOMBSTONE, the link s--12xx34--------------: CHAIN after delete(23), bucket 2 is DEL.
 */

const CHAIN = [12, 23, 34];
const TOMBSTONE = 's--12xx34--------------';
const show = (value: unknown) => JSON.stringify(value);

test.describe('hash table', () => {
  test('opens with 11 numbered buckets holding 5 or 6 keys, two of them colliding', async ({ visualiser, hashTable }) => {
    const ctx = '/visualiser/hash-tables (no data in the link)';
    await visualiser.open('hash-tables');
    const state = await hashTable.settled(ctx);
    expect(state.slots.map((slot) => slot.label), `${ctx}: the numbers drawn under the buckets`).toEqual(
      Array.from({ length: 11 }, (_, i) => String(i)),
    );
    expectGeneratedTable(state.slots, ctx);
    expect(state.narration, `${ctx}: the code panel should show no narration before an operation runs`).toEqual({ title: '', body: '' });
    expect(await hashTable.retiredParts(), `${ctx}: v1 parts still in the page (highlight/target rects, banners, step status line)`).toEqual([]);
    expect(state.lit, `${ctx}: lit buckets before any operation`).toEqual([]);
    expectPointer(state, null, ctx);
    expect(await visualiser.values(), `${ctx}: the values drawn, left to right, should be the stored keys without the bucket numbers`).toEqual(
      keysOf(state.slots),
    );
  });

  test('buckets, bucket numbers and the probe pointer sit on sorting’s row', async ({ visualiser, hashTable }) => {
    const sortingValues = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
    await visualiser.open('sorting-algorithms', sortingValues);
    const row = await hashTable.sortingRow(11);

    const ctx = '/visualiser/hash-tables/122334, search(34), Back to the start, Next step x2 (probing bucket 1)';
    await visualiser.open('hash-tables', CHAIN);
    await visualiser.runToEnd('search', 34);
    await hashTable.transport.rewind();
    await hashTable.nextStep(ctx);
    const state = await hashTable.nextStep(ctx);
    expect(rowMismatches(state, row), `${ctx}: where the buckets, bucket numbers and keys sit against sorting's row (sorting-algorithms ${show(sortingValues)})`).toEqual([]);
    expectPointer(state, 1, ctx);
    expect(
      pointerPlacement(state, 1),
      `${ctx}: sorting's pointer is 10 wide and 15 tall, its tip 25 below bucket 1's bottom (textCy + 15); pointer ${show(state.pointer.box)}, bucket ${show(state.slots[1]?.box)}`,
    ).toEqual({ width: 10, height: 15, belowBucket: 25 });
  });

  test('insert wraps from bucket 10 to bucket 0, with the pointer under each probed bucket and no step status', async ({ visualiser, hashTable }) => {
    const ctx = '/visualiser/hash-tables/10 (10 in bucket 10), insert(21): 21 % 11 = 10 is taken, so it wraps to bucket 0';
    await visualiser.open('hash-tables', [10]);
    await visualiser.runToEnd('insert', 21);
    const end = await hashTable.settled(`${ctx}, at the end`);
    expect(describeSlots(end.slots), `${ctx}, at the end: the buckets`).toBe(table({ 0: 21, 10: 10 }));
    expect(end.narration, `${ctx}, at the end: the code panel`).toEqual({ title: 'Insert 21', body: FINISHED });
    expect(end.lit, `${ctx}, at the end: the bucket 21 was placed in should be lit`).toEqual([0]);
    expectPointer(end, 0, `${ctx}, at the end`);

    const steps = await hashTable.stepThrough(ctx);
    steps.forEach((step, i) => expectNoStepStatus(step, 'Insert 21', `${ctx}, step ${i + 1}`));
    expect(await hashTable.retiredParts(), `${ctx}: v1 parts in the page after stepping through`).toEqual([]);
    expect(probeOrder(steps), `${ctx}: buckets the pointer sat under, in order (pointers ${show(steps.map((s) => s.pointer.under))})`).toEqual([10, 0]);
    expect(steps[0].wrapShown, `${ctx}, step 1 (hash): the wrap arc should be hidden before any wrap`).toBe(false);
    const atTen = steps.findIndex((step) => step.pointer.under === 10);
    expect(steps[atTen]?.wrapShown, `${ctx}, step ${atTen + 1} (probing bucket 10): the wrap arc should still be hidden`).toBe(false);
    const wrapped = steps.findIndex((step, i) => i > atTen && step.pointer.under === 0);
    expect(wrapped, `${ctx}: a step should probe bucket 0 after bucket 10 (pointers ${show(steps.map((s) => s.pointer.under))})`).toBeGreaterThan(atTen);
    expect(steps[wrapped]?.wrapShown, `${ctx}, step ${wrapped + 1} (probing bucket 0 after 10): the 10 → 0 wrap arc should be visible`).toBe(true);
    expect(steps[wrapped]?.lit, `${ctx}, step ${wrapped + 1}: the lit bucket`).toEqual([0]);

    const placed = steps.findIndex((step) => step.slots[0].value === '21');
    expect(placed, `${ctx}: 21 should appear in bucket 0 only at the last step, after the probes (tables ${show(steps.map((s) => describeSlots(s.slots)))})`).toBe(steps.length - 1);
    expect(placed, `${ctx}: placement should be animated after at least one probe step`).toBeGreaterThan(0);
  });

  test('inserting a key already present leaves the table as it was and lights the bucket holding it', async ({ visualiser, hashTable }) => {
    const ctx = '/visualiser/hash-tables/122334, insert(23)';
    await visualiser.open('hash-tables', CHAIN);
    await visualiser.runToEnd('insert', 23);
    const end = await hashTable.settled(`${ctx}, at the end`);
    expect(describeSlots(end.slots), `${ctx}, at the end: the buckets should be unchanged`).toBe(table({ 1: 12, 2: 23, 3: 34 }));
    expect(end.lit, `${ctx}, at the end: bucket 2, which already holds 23, should be lit`).toEqual([2]);
    expectPointer(end, 2, `${ctx}, at the end`);
    expect(end.narration, `${ctx}, at the end: the code panel`).toEqual({ title: 'Insert 23', body: FINISHED });
  });

  test('search finds a key past collisions, and a missing key stops at an empty bucket', async ({ visualiser, hashTable }) => {
    const ctx = '/visualiser/hash-tables/122334';
    await visualiser.open('hash-tables', CHAIN);
    await visualiser.runToEnd('search', 34);
    const found = await hashTable.settled(`${ctx}, search(34)`);
    expect(found.lit, `${ctx}, search(34) at the end: the lit bucket (34 found in bucket 3)`).toEqual([3]);
    expectPointer(found, 3, `${ctx}, search(34) at the end`);
    expect(found.codeLine, `${ctx}, search(34) at the end: the highlighted C line`).toMatch(/return true;/);
    expect(describeSlots(found.slots), `${ctx}, search(34): the buckets should be unchanged`).toBe(table({ 1: 12, 2: 23, 3: 34 }));
    const searching = await hashTable.stepThrough(`${ctx}, search(34)`);
    const probing = searching.find((step) => step.pointer.under === 1);
    expect(probing?.lit, `${ctx}, search(34), the step probing bucket 1: the lit bucket`).toEqual([1]);
    expect(
      found.litColours[3],
      `${ctx}, search(34): a found bucket's colour should differ from a probed bucket's (${probing?.litColours[1]})`,
    ).not.toBe(probing?.litColours[1]);

    const missing = `${ctx}, search(45): 45 % 11 = 1, probing 1, 2, 3 then the empty bucket 4`;
    await visualiser.runToEnd('search', 45);
    const end = await hashTable.settled(`${missing}, at the end`);
    expect(end.lit, `${missing}, at the end: no bucket lit for a miss`).toEqual([]);
    expectPointer(end, null, `${missing}, at the end`);
    expect(end.codeLine, `${missing}, at the end: the highlighted C line`).toMatch(/return false;/);
    expect(describeSlots(end.slots), `${missing}: the buckets should be unchanged`).toBe(table({ 1: 12, 2: 23, 3: 34 }));
    const steps = await hashTable.stepThrough(missing);
    expect(probeOrder(steps), `${missing}: buckets the pointer sat under, in order (lit ${show(steps.map((s) => s.lit))})`).toEqual([1, 2, 3, 4]);
  });

  test('delete leaves a dashed DEL that search probes past and the next colliding insert remembers and reuses', async ({ visualiser, hashTable }) => {
    const ctx = '/visualiser/hash-tables/122334';
    await visualiser.open('hash-tables', CHAIN);
    await visualiser.runToEnd('delete', 23);
    const deleted = await hashTable.settled(`${ctx}, delete(23)`);
    expect(describeSlots(deleted.slots), `${ctx}, delete(23): the buckets`).toBe(table({ 1: 12, 2: 'DEL', 3: 34 }));
    expect(deleted.slots[2].border, `${ctx}, delete(23): bucket 2's border should be dashed (DEL)`).toBe('dashed');
    expect(deleted.lit, `${ctx}, delete(23) at the end: the deleted bucket should be lit`).toEqual([2]);

    await visualiser.runToEnd('search', 34);
    const found = await hashTable.settled(`${ctx}, delete(23), search(34)`);
    expect(found.lit, `${ctx}, delete(23), search(34): the search should probe past DEL in bucket 2 and find 34 in bucket 3`).toEqual([3]);
    expect(
      deleted.litColours[2],
      `${ctx}: a deleted bucket's colour should differ from a found one's (${found.litColours[3]})`,
    ).not.toBe(found.litColours[3]);

    const reuse = `${ctx}, delete(23), insert(45): 45 % 11 = 1, the first DEL is bucket 2`;
    await visualiser.runToEnd('insert', 45);
    const end = await hashTable.settled(reuse);
    expect(describeSlots(end.slots), `${reuse}: the buckets`).toBe(table({ 1: 12, 2: 45, 3: 34 }));
    expect(end.slots[2].border, `${reuse}: bucket 2's border should be solid again once it holds a key`).toBe('solid');
    expect(end.lit, `${reuse}, at the end: the bucket 45 was placed in`).toEqual([2]);
    expectPointer(end, 2, `${reuse}, at the end`);

    const steps = await hashTable.stepThrough(reuse);
    for (const probed of [3, 4]) {
      const step = steps.find((s) => s.pointer.under === probed);
      expect(step?.lit, `${reuse}, the step probing bucket ${probed}: bucket 2 (the remembered DEL) and bucket ${probed} should be lit`).toEqual([2, probed]);
      expect(
        step?.litColours[2],
        `${reuse}, the step probing bucket ${probed}: the remembered DEL's colour should differ from the probed bucket's (${step?.litColours[probed]})`,
      ).not.toBe(step?.litColours[probed]);
    }
  });

  test('playback controls and the C code panel follow the probe step by step', async ({ visualiser, hashTable }) => {
    const ctx = '/visualiser/hash-tables/122334, insert(45): probes buckets 1, 2, 3, then places 45 in empty bucket 4';
    await visualiser.open('hash-tables', CHAIN);
    await visualiser.runToEnd('insert', 45);
    const steps = await hashTable.stepThrough(ctx);
    const occupied = /state\[idx\] == OCCUPIED/;
    const expected = [
      { what: 'hash', codeLine: /key % ht->size/, pointer: null, lit: [] },
      { what: 'probe bucket 1 (12)', codeLine: occupied, pointer: 1, lit: [1] },
      { what: 'probe bucket 2 (23)', codeLine: occupied, pointer: 2, lit: [2] },
      { what: 'probe bucket 3 (34)', codeLine: occupied, pointer: 3, lit: [3] },
      { what: 'probe bucket 4 (empty)', codeLine: /state\[idx\] == EMPTY/, pointer: 4, lit: [4] },
      { what: 'place 45 in bucket 4', codeLine: /keys\[target\] = key/, pointer: 4, lit: [4] },
    ];
    expect(steps.map((step) => step.codeLine), `${ctx}: one Next step per hash, probe and placement (C lines shown)`).toHaveLength(expected.length);
    for (const [i, want] of expected.entries()) {
      const at = `${ctx}, step ${i + 1} (${want.what})`;
      expect(steps[i].codeLine, `${at}: the highlighted C line`).toMatch(want.codeLine);
      expect(steps[i].lit, `${at}: the lit buckets`).toEqual(want.lit);
      expectPointer(steps[i], want.pointer, at);
      expectNoStepStatus(steps[i], 'Insert 45', at);
    }

    await hashTable.transport.rewind();
    const start = await hashTable.settled(`${ctx}, Back to the start`);
    expect(describeSlots(start.slots), `${ctx}, Back to the start: the buckets as before the insert`).toBe(table({ 1: 12, 2: 23, 3: 34 }));
    expect(start.lit, `${ctx}, Back to the start: no bucket lit`).toEqual([]);
    await hashTable.nextStep(`${ctx}, Back to the start`);
    await hashTable.nextStep(`${ctx}, Back to the start, Next step`);
    const third = await hashTable.nextStep(`${ctx}, Back to the start, Next step x2`);
    expect(summary(third), `${ctx}, Back to the start then Next step x3: should match step 3 of the step-through`).toEqual(summary(steps[2]));
    const back = await hashTable.previousStep(`${ctx}, at step 3`);
    expect(summary(back), `${ctx}, at step 3 then Previous step: should match step 2 of the step-through`).toEqual(summary(steps[1]));

    await hashTable.transport.play();
    await expect
      .poll(() => hashTable.transport.roundedProgress(ctx), { timeout: 30_000, message: `${ctx}, at step 2 then Play: Animation progress should reach 100` })
      .toBe(100);
    const played = await hashTable.settled(`${ctx}, played to the end`);
    expect(summary(played), `${ctx}, Play to the end: should match the last step of the step-through`).toEqual(summary(steps[steps.length - 1]));
    expect(played.narration, `${ctx}, Play to the end: the code panel`).toEqual({ title: 'Insert 45', body: FINISHED });
    await expect
      .poll(() => hashTable.codeLineInView(), {
        message: `${ctx}, Play to the end: the highlighted placement line should stay scrolled into view after "Finished…" appears`,
      })
      .toBe(true);

    await hashTable.transport.setSpeed(0.25);
    expect(await hashTable.transport.speed(), `${ctx}: after choosing 0.25×, the Speed picker`).toBe(0.25);
    await hashTable.transport.replay();
    await expect.poll(() => hashTable.transport.progress(ctx), { message: `${ctx}, Replay at 0.25×: Animation progress should drop below 100` }).toBeLessThan(100);
    await hashTable.transport.pause();
    const paused = await hashTable.transport.progress(ctx);
    await expect(
      expect.poll(() => hashTable.transport.progress(ctx), { timeout: 1_000 }).not.toBe(paused),
      `${ctx}, Replay at 0.25× then Pause at ${paused}: Animation progress should not move for 1 s`,
    ).rejects.toThrow();
    await hashTable.transport.play();
    await expect
      .poll(() => hashTable.transport.roundedProgress(ctx), { timeout: 60_000, message: `${ctx}, paused at ${paused} then Play at 0.25×: Animation progress should reach 100` })
      .toBe(100);
  });

  test.describe('theme', () => {
    test.use({ colorScheme: 'light', viewport: WIDE });

    test('switching theme redraws the table with its DEL bucket and keeps a run at its step, with no errors', async ({ browser, page, visualiser, hashTable }) => {
      const ctx = `/visualiser/hash-tables/${TOMBSTONE} (bucket 2 is DEL)`;
      const view = new VisualiserStageView(page);
      const fresh = await viewVisualiserInFreshPage(browser, 'dark', 'hash-tables', TOMBSTONE, async () => {}, ctx);
      const loggedErrors = watchPageErrors(page);
      await visualiser.open('hash-tables', TOMBSTONE);
      const before = await hashTable.settled(`${ctx}, in light`);
      expect(describeSlots(before.slots), `${ctx}, in light: the buckets`).toBe(table({ 1: 12, 2: 'DEL', 3: 34 }));

      await view.switchTheme('dark', ctx);
      await view.expectLooks(fresh.looks, `${ctx}, switched light to dark: the drawing should look like a fresh dark page of the same link`);
      const dark = await hashTable.settled(`${ctx}, switched to dark`);
      expect(describeSlots(dark.slots), `${ctx}, switched to dark: the buckets, DEL included`).toBe(describeSlots(before.slots));
      expect(dark.slots[2].border, `${ctx}, switched to dark: bucket 2's border should still be dashed (DEL)`).toBe('dashed');

      const run = `${ctx}, in dark, insert(45), Back to the start, Next step x3`;
      await visualiser.runToEnd('insert', 45);
      await hashTable.transport.rewind();
      await hashTable.nextStep(run);
      await hashTable.nextStep(run);
      const mid = await hashTable.nextStep(run);
      await view.switchTheme('light', run);
      const after = await hashTable.settled(`${run}, switched dark to light`);
      expect(shape(after), `${run}, switched dark to light: the run should stay at the same step`).toEqual(shape(mid));
      expect(after.slots[2].border, `${run}, switched dark to light: bucket 2 (remembered DEL) should still be dashed`).toBe('dashed');
      await hashTable.transport.play();
      await expect
        .poll(() => hashTable.transport.roundedProgress(run), { timeout: 30_000, message: `${run}, switched, then Play: Animation progress should reach 100` })
        .toBe(100);
      const end = await hashTable.settled(`${run}, switched, played to the end`);
      expect(describeSlots(end.slots), `${run}, switched, played to the end: 45 should reuse DEL in bucket 2`).toBe(table({ 1: 12, 2: 45, 3: 34 }));
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors through both theme switches`).toEqual([]);
    });
  });

  test('Copy link keeps all 11 buckets, DEL included, and the link restores them', async ({ visualiser, hashTable }) => {
    const ctx = '/visualiser/hash-tables/122334, delete(23), Copy link';
    await visualiser.open('hash-tables', CHAIN);
    await visualiser.runToEnd('delete', 23);
    const link = new URL(await visualiser.copyLink());
    expect(link.pathname, `${ctx}: the copied link's path (s, then -- empty, xx DEL or two digits per bucket)`).toBe(`/visualiser/hash-tables/${TOMBSTONE}`);

    await visualiser.open('hash-tables', link.pathname.split('/').pop());
    const restored = await hashTable.settled(`${ctx}, then opening ${link.pathname}`);
    expect(describeSlots(restored.slots), `opening ${link.pathname}: the buckets`).toBe(table({ 1: 12, 2: 'DEL', 3: 34 }));
    expect(restored.slots[2].border, `opening ${link.pathname}: bucket 2's border should be dashed (DEL)`).toBe('dashed');
    await visualiser.runToEnd('search', 34);
    const found = await hashTable.settled(`opening ${link.pathname}, search(34)`);
    expect(found.lit, `opening ${link.pathname}, search(34): the restored DEL should be probed past and 34 found in bucket 3`).toEqual([3]);
    expectPointer(found, 3, `opening ${link.pathname}, search(34)`);
  });

  test('a plain two-digit link inserts its keys in order', async ({ visualiser, hashTable }) => {
    await visualiser.open('hash-tables', [34, 23, 12]);
    const chain = await hashTable.settled('/visualiser/hash-tables/342312');
    expect(describeSlots(chain.slots), '/visualiser/hash-tables/342312: 34, 23, 12 all hash to 1, inserted in that order').toBe(table({ 1: 34, 2: 23, 3: 12 }));

    await visualiser.open('hash-tables', [10, 21]);
    const wrapped = await hashTable.settled('/visualiser/hash-tables/1021');
    expect(describeSlots(wrapped.slots), '/visualiser/hash-tables/1021: 10 into bucket 10, then 21 wraps to bucket 0').toBe(table({ 0: 21, 10: 10 }));
  });

  test('Clear empties all 11 buckets and New hash table generates a colliding table', async ({ visualiser, hashTable }) => {
    const ctx = '/visualiser/hash-tables/122334';
    await visualiser.open('hash-tables', CHAIN);
    await visualiser.clear();
    const cleared = await hashTable.settled(`${ctx}, Clear`);
    expect(describeSlots(cleared.slots), `${ctx}, Clear: the buckets`).toBe(table({}));
    const link = new URL(await visualiser.copyLink());
    expect(link.pathname, `${ctx}, Clear, Copy link: the path`).toBe('/visualiser/hash-tables/empty');

    await visualiser.createNew();
    await expect
      .poll(async () => keysOf(await hashTable.slots()).length, { message: `${ctx}, Clear, New hash table: keys should be drawn` })
      .toBeGreaterThan(0);
    const generated = await hashTable.settled(`${ctx}, Clear, New hash table`);
    expectGeneratedTable(generated.slots, `${ctx}, Clear, New hash table`);
  });

  test('is reachable from the landing page and the visualiser header', async ({ landingPage, visualiser, hashTable, page }) => {
    await landingPage.open();
    await landingPage.openTopic('hash-tables');
    await expect(page, 'Opening Hash Tables from the landing page should go to /visualiser/hash-tables').toHaveURL(/\/visualiser\/hash-tables$/);
    await hashTable.settled('/ then Open Hash Tables');

    await visualiser.open('linked-lists');
    await visualiser.switchTopic('hash-tables');
    await expect(page, 'Choosing Hash Tables in the /visualiser/linked-lists header should go to /visualiser/hash-tables').toHaveURL(
      /\/visualiser\/hash-tables$/,
    );
    await hashTable.settled('/visualiser/linked-lists then Hash Tables in the header');
  });

  test('shows a loading status until challenges.wasm arrives', async ({ hashTable, page }) => {
    const ctx = '/visualiser/hash-tables/122334 with challenges.wasm held back';
    const release = await hashTable.holdChallengesWasm();
    await page.goto('/visualiser/hash-tables/122334');
    await hashTable.expectLoading(ctx);
    await release();
    const state = await hashTable.settled(`${ctx}, then let through`);
    expect(describeSlots(state.slots), `${ctx}, then let through: the buckets`).toBe(table({ 1: 12, 2: 23, 3: 34 }));
  });

  test('a failed challenges.wasm load shows an alert, and Retry draws the table', async ({ hashTable, page }) => {
    const ctx = '/visualiser/hash-tables/122334 with the first challenges.wasm request answered 500';
    const failed = await hashTable.failChallengesWasmOnce();
    await page.goto('/visualiser/hash-tables/122334');
    await hashTable.expectLoadError(ctx);
    expect(failed(), `${ctx}: challenges.wasm requests answered with 500`).toBe(1);

    await hashTable.retry();
    const state = await hashTable.settled(`${ctx}, then Retry`);
    expect(describeSlots(state.slots), `${ctx}, then Retry: the buckets`).toBe(table({ 1: 12, 2: 23, 3: 34 }));
    await hashTable.expectNoLoadError(`${ctx}, then Retry`);
  });

  test('switching to another topic while challenges.wasm is pending keeps the new topic drawing intact', async ({ visualiser, hashTable, page }) => {
    const ctx = '/visualiser/hash-tables with challenges.wasm held back, switching to linked-lists before release';
    const loggedErrors = watchPageErrors(page);
    const release = await hashTable.holdChallengesWasm();
    await page.goto('/visualiser/hash-tables');
    await hashTable.expectLoading(ctx);

    await visualiser.switchTopic('linked-lists');
    await expect(page, `${ctx}: clicking Linked Lists in the header should navigate to /visualiser/linked-lists`).toHaveURL(
      /\/visualiser\/linked-lists$/,
    );
    await expect
      .poll(async () => (await visualiser.values()).length, {
        message: `${ctx}: the linked list should draw without waiting for challenges.wasm`,
      })
      .toBeGreaterThan(0);
    const drawnBeforeRelease = await visualiser.values();

    await release();
    await visualiser.waitForDrawingToSettle();
    expect(await visualiser.values(), `${ctx}, after challenges.wasm resolves: the linked-list drawing should stay intact`).toEqual(
      drawnBeforeRelease,
    );
    expect(await hashTable.slots(), `${ctx}, after challenges.wasm resolves: no hash-table buckets should overwrite the linked list`).toEqual([]);
    expect(loggedErrors(), `${ctx}: console errors and uncaught page errors`).toEqual([]);
  });

  test.describe('phone layout', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('keeps the stage free of banners and the Code panel free of step status, while the drawing follows every probe', async ({ visualiser, hashTable }) => {
      const ctx = `/visualiser/hash-tables/${TOMBSTONE} at 390x844, insert(45)`;
      await visualiser.open('hash-tables', TOMBSTONE);
      expect(await hashTable.retiredParts(), `${ctx}: no banner, overlay pill or step status should be in the page`).toEqual([]);

      await visualiser.runToEnd('insert', 45);
      await hashTable.transport.rewind();
      const expected = [
        { what: 'hash', pointer: null, lit: [] },
        { what: 'probe bucket 1 (12)', pointer: 1, lit: [1] },
        { what: 'probe bucket 2 (DEL)', pointer: 2, lit: [2] },
        { what: 'probe bucket 3 (34), remembering DEL in 2', pointer: 3, lit: [2, 3] },
        { what: 'probe bucket 4 (empty), remembering DEL in 2', pointer: 4, lit: [2, 4] },
        { what: 'place 45 in bucket 2 (reused DEL)', pointer: 2, lit: [2] },
      ];
      for (const [i, want] of expected.entries()) {
        const at = `${ctx}, step ${i + 1} (${want.what})`;
        const state = await hashTable.nextStep(at);
        expect(state.lit, `${at}: the lit buckets`).toEqual(want.lit);
        expectPointer(state, want.pointer, at);
        expectNoStepStatus(state, 'Insert 45', at);
      }
      expect(await hashTable.retiredParts(), `${ctx}: no banner or step status should appear during playback`).toEqual([]);
    });
  });
});
