import { test, expect } from '../support/test';
import {
  FINISHED,
  describeHeap,
  expectHeap,
  expectIdleRandomHeap,
  expectLit,
  expectNarration,
  expectNothingLit,
  expectValidHeap,
  heapLink,
  shape,
  summary,
} from '../support/heap-checks';
import { ORDER_NAMES, type HeapOrder, type HeapPage } from '../support/heap-page';
import { watchPageErrors } from '../support/page-errors';
import { viewVisualiserInFreshPage, VisualiserStageView, WIDE } from '../support/stage-playback';
import type { TopicSlug } from '../support/topics';

/**
 * The binary heap at /visualiser/heaps (docs/heap.md): up to 15 keys from 0 to 99 in the max or min order the
 * header's "Heap order" picker shows; picking the other order re-inserts the keys in array order. Tests that need
 * fixed starting keys open a share link (`max-503040102035`: order, dash, two digits per key), and their expected
 * heaps follow the engine's rules (docs/heap.md, checkpoint 1), worked by hand.
 */

const MAX6 = [50, 30, 40, 10, 20, 35];
const MIN6 = [10, 30, 20, 40, 35, 25];
/** MAX6 rebuilt as a min-heap: 50, 30, 40, 10, 20, 35 inserted in that order into an empty min-heap. */
const MAX6_AS_MIN = [10, 20, 35, 50, 30, 40];
/** MAX6_AS_MIN rebuilt back into a max-heap. */
const MAX6_AS_MIN_AS_MAX = [50, 35, 40, 10, 30, 20];
const FULL: Record<HeapOrder, number[]> = {
  max: Array.from({ length: 15 }, (_, i) => 99 - i),
  min: Array.from({ length: 15 }, (_, i) => 10 + i),
};
const ORDERS: HeapOrder[] = ['max', 'min'];
const show = (value: unknown) => JSON.stringify(value);
const better = (order: HeapOrder, cmp: 'i' | 'best') =>
  cmp === 'i' ? `if (h->a[i] ${order === 'max' ? '>' : '<'} h->a[p]) {` : `if (h->a[best] ${order === 'max' ? '>' : '<'} h->a[i]) {`;
const SWAP_UP = 'swap(&h->a[i], &h->a[p]);';
const SWAP_DOWN = 'swap(&h->a[i], &h->a[best]);';
const OTHER_TOPICS: TopicSlug[] = ['linked-lists', 'binary-search-trees', 'avl-trees', 'sorting-algorithms'];

/** Per order: a 6-key heap, a key that sifts up part of the way, and the heaps after inserting it and after a pop. */
const CASES: Record<HeapOrder, { start: number[]; key: number; inserted: number[]; popped: number[]; why: string }> = {
  max: {
    start: MAX6,
    key: 45,
    inserted: [50, 30, 45, 10, 20, 35, 40],
    popped: [40, 30, 35, 10, 20],
    why: '45 goes to index 6, swaps with its parent 40, then stops under 50; pop takes 50, moves 35 to the root and swaps it with its larger child 40',
  },
  min: {
    start: MIN6,
    key: 15,
    inserted: [10, 30, 15, 40, 35, 25, 20],
    popped: [20, 30, 25, 40, 35],
    why: '15 goes to index 6, swaps with its parent 20, then stops under 10; pop takes 10, moves 25 to the root and swaps it with its smaller child 20',
  },
};

test.describe('heap', () => {
  test('is reachable from the Data structures navigation in a visualiser header', async ({ visualiser, heap, page }) => {
    const ctx = '/visualiser/linked-lists, then Heaps in the header’s Data structures navigation';
    await visualiser.open('linked-lists');
    await visualiser.switchTopic('heaps');
    await expect(page, `${ctx}: should go to /visualiser/heaps`).toHaveURL(/\/visualiser\/heaps$/);
    const state = await heap.settled(ctx);
    expect(state.tree, `${ctx}: the heap should open with 7 keys (${describeHeap(state)})`).toHaveLength(7);
  });

  test('is reachable from the landing page’s structure picker', async ({ landingPage, heap, page }) => {
    const ctx = '/, the Heaps card in "Pick a structure", then Open Heaps';
    await landingPage.open();
    await landingPage.openTopic('heaps');
    await expect(page, `${ctx}: should go to /visualiser/heaps`).toHaveURL(/\/visualiser\/heaps$/);
    const state = await heap.settled(ctx);
    expect(state.tree, `${ctx}: the heap should open with 7 keys (${describeHeap(state)})`).toHaveLength(7);
  });

  test('opens with 7 distinct random keys in a max-heap, the tree and the array agreeing', async ({ visualiser, heap }) => {
    const ctx = '/visualiser/heaps (no data in the link)';
    await visualiser.open('heaps');
    expectIdleRandomHeap(await heap.settled(ctx), 'max', ctx, 'a link with no data should open a max-heap');
    expect(await heap.pickedOrder(ctx), `${ctx}: the order checked in the header's "Heap order" picker`).toBe('max');
    expect((await heap.orderOptions(ctx)).sort(), `${ctx}: the options of the header's "Heap order" picker`).toEqual([ORDER_NAMES.max, ORDER_NAMES.min]);
  });

  for (const order of ORDERS) {
    const { start, key, inserted, why } = CASES[order];
    const link = heapLink(order, start);

    test(`insert into a ${order}-heap sifts the key up and ends on break`, { tag: '@cross-browser' }, async ({ visualiser, heap }) => {
      const ctx = `/visualiser/heaps/${link}, insert(${key})`;
      await visualiser.open('heaps', link);
      expectHeap(await heap.settled(`/visualiser/heaps/${link}`), start, `/visualiser/heaps/${link}, as opened`);
      await visualiser.runToEnd('insert', key);
      const end = await heap.settled(`${ctx}, at the end`);
      expectHeap(end, inserted, `${ctx}, at the end (${why})`);
      expectValidHeap(end, order, [...start, key], `${ctx}, at the end`);
      expectNothingLit(end, `${ctx}, at the end`);
      expect(end.narration, `${ctx}, at the end: the code panel`).toEqual({ title: `Insert ${key}`, body: FINISHED });
      expect(end.codeLine, `${ctx}, at the end: the highlighted C line (sifting stopped at a parent it isn't ${order === 'max' ? 'larger' : 'smaller'} than)`).toBe('break;');

      const steps = await heap.stepThrough(ctx);
      expect(
        steps.map((step) => step.codeLine),
        `${ctx}: the C line lit at each Next step: append, compare with parent 40/20 (${order === 'max' ? '>' : '<'}), swap, compare with the root, stop`,
      ).toEqual(['h->a[i] = key;', better(order, 'i'), SWAP_UP, better(order, 'i'), 'break;']);
      steps.forEach((step, i) => expectNarration(step, `Insert ${key}`, `${ctx}, step ${i + 1}`));
    });

    test(`pop from a ${order}-heap removes the ${order === 'max' ? 'largest' : 'smallest'} key at the root and sifts down`, async ({ visualiser, heap }) => {
      const { popped } = CASES[order];
      const root = start[0];
      const ctx = `/visualiser/heaps/${link}, pop`;
      await visualiser.open('heaps', link);
      await visualiser.runToEnd('pop');
      const end = await heap.settled(`${ctx}, at the end`);
      expectHeap(end, popped, `${ctx}, at the end (${why})`);
      expectValidHeap(end, order, start.slice(1), `${ctx}, at the end`);
      expect(end.tree, `${ctx}, at the end: the old root ${root} should be gone from the tree`).not.toContain(root);
      expect(end.narration, `${ctx}, at the end: the code panel`).toEqual({ title: 'Pop', body: FINISHED });
      expect(end.codeLine, `${ctx}, at the end: the highlighted C line`).toBe('return root;');
      expect(end.codeLineNumber, `${ctx}, at the end: the lit line should be the last "return root;", just above pop's closing brace`).toBe(end.codeLineCount - 1);

      const steps = await heap.stepThrough(ctx);
      expect(
        steps.map((step) => step.codeLine),
        `${ctx}: the C line lit at each Next step: take the root, move the last key to the root, compare it with the ${order === 'max' ? 'larger' : 'smaller'} child, swap, return`,
      ).toEqual(['int root = h->a[0];', 'h->a[0] = h->a[h->size];', better(order, 'best'), SWAP_DOWN, 'return root;']);
      expectLit(steps[0], [root], `${ctx}, step 1 (take the root ${root})`);
      steps.forEach((step, i) => expectNarration(step, 'Pop', `${ctx}, step ${i + 1}`));
    });
  }

  test('the header’s Heap order picker rebuilds the same keys into the other order and back', async ({ visualiser, heap }) => {
    const link = heapLink('max', MAX6);
    const ctx = `/visualiser/heaps/${link}, Min-heap in the header's "Heap order" picker`;
    await visualiser.open('heaps', link);
    expect(await heap.pickedOrder(`/visualiser/heaps/${link}`), `/visualiser/heaps/${link}: the order checked in the picker`).toBe('max');

    await heap.chooseOrder('min', ctx);
    await heap.transport.skipToEnd(ctx);
    const asMin = await heap.settled(`${ctx}, at the end`);
    expectHeap(asMin, MAX6_AS_MIN, `${ctx}, at the end (50, 30, 40, 10, 20, 35 inserted in that order into a min-heap)`);
    expectValidHeap(asMin, 'min', MAX6, `${ctx}, at the end`);
    expect(asMin.narration, `${ctx}, at the end: the code panel`).toEqual({ title: 'Switch to min-heap', body: FINISHED });
    expect(asMin.codeLineNumber, `${ctx}, at the end: the lit line should be rebuild's closing brace, its last line ("${asMin.codeLine}")`).toBe(asMin.codeLineCount);
    expect(await heap.pickedOrder(`${ctx}, at the end`), `${ctx}, at the end: the order checked in the picker`).toBe('min');
    const rebuilding = await heap.stepThrough(ctx);
    expect(
      rebuilding.some((step) => step.codeLine === better('min', 'i')),
      `${ctx}: some step should light the rebuild's comparison written for a min-heap, "${better('min', 'i')}" (lines lit: ${show(rebuilding.map((s) => s.codeLine))})`,
    ).toBe(true);

    const insert = `${ctx}, then insert(5)`;
    await visualiser.runToEnd('insert', 5);
    const inserted = await heap.settled(insert);
    expectHeap(inserted, [5, 20, 10, 50, 30, 40, 35], `${insert}: the heap is now a min-heap, so 5 sifts up to the root`);
    expect(inserted.codeLine, `${insert}, at the end: the highlighted C line (5 reached the root)`).toBe('while (i > 0) {');

    const back = `/visualiser/heaps/${heapLink('min', MAX6_AS_MIN)}, Max-heap in the picker`;
    await visualiser.open('heaps', heapLink('min', MAX6_AS_MIN));
    await heap.chooseOrder('max', back);
    await heap.transport.skipToEnd(back);
    const asMax = await heap.settled(`${back}, at the end`);
    expectHeap(asMax, MAX6_AS_MIN_AS_MAX, `${back}, at the end (10, 20, 35, 50, 30, 40 inserted in that order into a max-heap)`);
    expect(asMax.narration, `${back}, at the end: the code panel`).toEqual({ title: 'Switch to max-heap', body: FINISHED });
    expect(await heap.pickedOrder(`${back}, at the end`), `${back}, at the end: the order checked in the picker`).toBe('max');
  });

  for (const order of ORDERS) {
    test(`insert into a full ${order}-heap plays, lights return; and leaves the 15 keys as they were`, async ({ visualiser, heap }) => {
      const link = heapLink(order, FULL[order]);
      const ctx = `/visualiser/heaps/${link} (15 keys, full), insert(50)`;
      await visualiser.open('heaps', link);
      expectHeap(await heap.settled(`/visualiser/heaps/${link}`), FULL[order], `/visualiser/heaps/${link}, as opened`);
      await heap.expectRunEnabled('insert', `/visualiser/heaps/${link} (full)`);
      await visualiser.runToEnd('insert', 50);
      const end = await heap.settled(`${ctx}, at the end`);
      expectHeap(end, FULL[order], `${ctx}, at the end: the heap should stay as it was`);
      expect(end.narration, `${ctx}, at the end: the code panel`).toEqual({ title: 'Insert 50', body: FINISHED });
      expect(end.codeLine, `${ctx}, at the end: the highlighted C line (insert's early return when the heap is full)`).toBe('return;');
      const steps = await heap.stepThrough(ctx);
      expect(steps.map((step) => step.codeLine), `${ctx}: the C line lit at each Next step (one step: the early return)`).toEqual(['return;']);
    });

    test(`pop from an empty ${order}-heap plays, lights return -1; and leaves it empty`, async ({ visualiser, heap }) => {
      const ctx = `/visualiser/heaps/${order} (empty), pop`;
      await visualiser.open('heaps', order);
      expectHeap(await heap.settled(`/visualiser/heaps/${order}`), [], `/visualiser/heaps/${order}, as opened`);
      expect(await heap.pickedOrder(`/visualiser/heaps/${order}`), `/visualiser/heaps/${order}: the order checked in the picker`).toBe(order);
      await heap.expectRunEnabled('pop', `/visualiser/heaps/${order} (empty)`);
      await visualiser.runToEnd('pop');
      const end = await heap.settled(`${ctx}, at the end`);
      expectHeap(end, [], `${ctx}, at the end: the heap should stay empty`);
      expect(end.narration, `${ctx}, at the end: the code panel`).toEqual({ title: 'Pop', body: FINISHED });
      expect(end.codeLine, `${ctx}, at the end: the highlighted C line (pop's early return when the heap is empty)`).toBe('return -1;');
      const steps = await heap.stepThrough(ctx);
      expect(steps.map((step) => step.codeLine), `${ctx}: the C line lit at each Next step (one step: the early return)`).toEqual(['return -1;']);

      await visualiser.runToEnd('insert', 42);
      expectHeap(await heap.settled(`${ctx}, then insert(42)`), [42], `${ctx}, then insert(42): the empty heap takes a key`);
    });
  }

  test('playback controls and the C code panel follow an insert step by step', async ({ visualiser, heap }) => {
    const link = heapLink('max', MAX6);
    const ctx = `/visualiser/heaps/${link}, insert(60): 60 sifts up past 40 and 50 to the root`;
    await visualiser.open('heaps', link);
    await visualiser.runToEnd('insert', 60);
    const steps = await heap.stepThrough(ctx);
    const compare = better('max', 'i');
    const expected = [
      { what: 'append 60 at index 6', codeLine: 'h->a[i] = key;', items: [50, 30, 40, 10, 20, 35, 60], lit: [60] },
      { what: 'compare 60 with its parent 40', codeLine: compare, items: [50, 30, 40, 10, 20, 35, 60], lit: [60, 40] },
      { what: 'swap 60 and 40', codeLine: SWAP_UP, items: [50, 30, 60, 10, 20, 35, 40], lit: [60, 40] },
      { what: 'compare 60 with its parent 50', codeLine: compare, items: [50, 30, 60, 10, 20, 35, 40], lit: [60, 50] },
      { what: 'swap 60 and 50', codeLine: SWAP_UP, items: [60, 30, 50, 10, 20, 35, 40], lit: [60, 50] },
      { what: '60 settles at the root', codeLine: 'while (i > 0) {', items: [60, 30, 50, 10, 20, 35, 40], lit: [] },
    ];
    expect(
      steps.map((step) => step.codeLine),
      `${ctx}: one Next step per append, comparison, swap and the end (C lines shown)`,
    ).toHaveLength(expected.length);
    for (const [i, want] of expected.entries()) {
      const at = `${ctx}, step ${i + 1} (${want.what})`;
      expect(steps[i].codeLine, `${at}: the highlighted C line`).toBe(want.codeLine);
      expectHeap(steps[i], want.items, at);
      expectLit(steps[i], want.lit, at);
      expectNarration(steps[i], 'Insert 60', at);
    }

    await heap.transport.rewind();
    const start = await heap.settled(`${ctx}, Back to the start`);
    expectHeap(start, MAX6, `${ctx}, Back to the start: the heap as before the insert`);
    expectNothingLit(start, `${ctx}, Back to the start`);
    const third = await heap.advanceSteps(3, `${ctx}, Back to the start`);
    expect(summary(third), `${ctx}, Back to the start then Next step x3: should match step 3 of the step-through`).toEqual(summary(steps[2]));
    const back = await heap.previousStep(`${ctx}, at step 3`);
    expect(summary(back), `${ctx}, at step 3 then Previous step: should match step 2 of the step-through`).toEqual(summary(steps[1]));

    const played = await heap.playToEnd(`${ctx}, at step 2 then Play`);
    expect(summary(played), `${ctx}, Play to the end: should match the last step of the step-through`).toEqual(summary(steps[steps.length - 1]));
    expect(played.narration, `${ctx}, Play to the end: the code panel`).toEqual({ title: 'Insert 60', body: FINISHED });
  });

  test.describe('theme', () => {
    test.use({ colorScheme: 'light', viewport: WIDE });

    test('switching theme redraws a min-heap in its order and keeps an insert at its step, with no errors', async ({ browser, page, visualiser, heap }) => {
      const link = heapLink('min', MIN6);
      const ctx = `/visualiser/heaps/${link}`;
      const view = new VisualiserStageView(page);
      const fresh = await viewVisualiserInFreshPage(browser, 'dark', 'heaps', link, async () => {}, ctx);
      const loggedErrors = watchPageErrors(page);
      await visualiser.open('heaps', link);
      expectHeap(await heap.settled(`${ctx}, in light`), MIN6, `${ctx}, in light`);

      await view.switchTheme('dark', ctx);
      await view.expectLooks(fresh.looks, `${ctx}, switched light to dark: the drawing should look like a fresh dark page of the same link`);
      expectHeap(await heap.settled(`${ctx}, switched to dark`), MIN6, `${ctx}, switched to dark: the same heap`);
      expect(await heap.pickedOrder(`${ctx}, switched to dark`), `${ctx}, switched to dark: the order checked in the picker`).toBe('min');

      const run = `${ctx}, in dark, insert(15), Back to the start, Next step x3`;
      await visualiser.runToEnd('insert', 15);
      await heap.transport.rewind();
      const mid = await heap.advanceSteps(3, run);
      await view.switchTheme('light', run);
      const after = await heap.settled(`${run}, switched dark to light`);
      expect(shape(after), `${run}, switched dark to light: the run should stay at the same step`).toEqual(shape(mid));
      const end = await heap.playToEnd(`${run}, switched, then Play`);
      expectHeap(end, CASES.min.inserted, `${run}, switched, played to the end: 15 should sift up as in a min-heap`);
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors through both theme switches`).toEqual([]);
    });

    test('switching theme in the middle of a switch to min-heap keeps the rebuild at its step, with no errors', async ({ page, visualiser, heap }) => {
      const link = heapLink('max', MAX6);
      const ctx = `/visualiser/heaps/${link}, Min-heap in the picker, Back to the start, Next step x5`;
      const view = new VisualiserStageView(page);
      const loggedErrors = watchPageErrors(page);
      await visualiser.open('heaps', link);
      await heap.chooseOrder('min', ctx);
      await heap.transport.skipToEnd(ctx);
      await heap.transport.rewind();
      const mid = await heap.advanceSteps(5, ctx);
      await view.switchTheme('dark', ctx);
      const after = await heap.settled(`${ctx}, switched light to dark`);
      expect(shape(after), `${ctx}, switched light to dark: the rebuild should stay at the same step`).toEqual(shape(mid));
      const end = await heap.playToEnd(`${ctx}, switched, then Play`, 60_000);
      expectHeap(end, MAX6_AS_MIN, `${ctx}, switched, played to the end: the keys rebuilt as a min-heap`);
      expect(end.narration, `${ctx}, switched, played to the end: the code panel`).toEqual({ title: 'Switch to min-heap', body: FINISHED });
      expect(await heap.pickedOrder(`${ctx}, switched, played to the end`), `${ctx}, played to the end: the order checked in the picker`).toBe('min');
      expect(loggedErrors(), `${ctx}: console errors and uncaught page errors through the theme switch`).toEqual([]);
    });
  });

  test.describe('share links', () => {
    for (const { segment, order, items } of [
      { segment: heapLink('max', MAX6), order: 'max' as const, items: MAX6 },
      { segment: heapLink('min', MIN6), order: 'min' as const, items: MIN6 },
      { segment: heapLink('min', MIN6).toUpperCase(), order: 'min' as const, items: MIN6 },
    ]) {
      test(`${segment} opens that ${order}-heap as it stands`, async ({ visualiser, heap }) => {
        const ctx = `/visualiser/heaps/${segment}`;
        await visualiser.open('heaps', segment);
        expectHeap(await heap.settled(ctx), items, `${ctx}: the keys in array order, as written in the link`);
        expect(await heap.pickedOrder(ctx), `${ctx}: the order checked in the header's picker should be the link's prefix`).toBe(order);
      });
    }

    for (const { segment, order, items, why } of [
      {
        segment: heapLink('min', MAX6),
        order: 'min' as const,
        items: MAX6_AS_MIN,
        why: '50, 30, 40, 10, 20, 35 isn’t a min-heap, so they are inserted in that order into a min-heap',
      },
      { segment: '103020', order: 'max' as const, items: [30, 10, 20], why: 'no prefix: 10, 30, 20 inserted in that order into a max-heap' },
    ]) {
      test(`${segment} inserts its keys in order (${order}-heap)`, async ({ visualiser, heap }) => {
        const ctx = `/visualiser/heaps/${segment}`;
        await visualiser.open('heaps', segment);
        expectHeap(await heap.settled(ctx), items, `${ctx}: ${why}`);
        expect(await heap.pickedOrder(ctx), `${ctx}: the order checked in the header's picker`).toBe(order);
      });
    }

    test('Copy link keeps the order prefix after an insert and after switching order, and the link restores both', async ({ visualiser, heap }) => {
      const link = heapLink('max', MAX6);
      const ctx = `/visualiser/heaps/${link}, insert(45)`;
      await visualiser.open('heaps', link);
      await visualiser.runToEnd('insert', 45);
      const afterInsert = new URL(await visualiser.copyLink());
      expect(afterInsert.pathname, `${ctx}, Copy link: the copied path (order, a dash, two digits per key in array order)`).toBe(
        `/visualiser/heaps/${heapLink('max', CASES.max.inserted)}`,
      );

      const switched = `${ctx}, Min-heap in the picker`;
      await heap.chooseOrder('min', switched);
      await heap.transport.skipToEnd(switched);
      const asMin = [10, 20, 35, 50, 30, 45, 40];
      expectHeap(await heap.settled(switched), asMin, `${switched}: 50, 30, 45, 10, 20, 35, 40 inserted in that order into a min-heap`);
      const afterSwitch = new URL(await visualiser.copyLink());
      expect(afterSwitch.pathname, `${switched}, Copy link: the copied path should carry the min prefix`).toBe(`/visualiser/heaps/${heapLink('min', asMin)}`);

      const reopened = `opening ${afterSwitch.pathname}`;
      await visualiser.open('heaps', afterSwitch.pathname.split('/').pop());
      expectHeap(await heap.settled(reopened), asMin, `${reopened}: the heap as copied`);
      expect(await heap.pickedOrder(reopened), `${reopened}: the order checked in the picker`).toBe('min');
      const again = new URL(await visualiser.copyLink());
      expect(again.pathname, `${reopened}, Copy link straight away: the same path should come back`).toBe(afterSwitch.pathname);
    });

    test('Copy link on an empty min-heap is the order alone', async ({ visualiser, heap }) => {
      const ctx = '/visualiser/heaps/min (empty), Copy link';
      await visualiser.open('heaps', 'min');
      expectHeap(await heap.settled(ctx), [], ctx);
      const link = new URL(await visualiser.copyLink());
      expect(link.pathname, `${ctx}: the copied path`).toBe('/visualiser/heaps/min');
    });
  });

  test.describe('New heap and Clear keep the order the picker shows', () => {
    /** Checks the page settled on 7 distinct random keys in an idle heap of `order`, with `order` picked. */
    const expectNewHeap = async (heap: HeapPage, order: HeapOrder, ctx: string) => {
      const state = await heap.settled(ctx);
      expectIdleRandomHeap(state, order, ctx, `New heap should keep the ${order} order`);
      expect(await heap.pickedOrder(ctx), `${ctx}: the order checked in the header's "Heap order" picker`).toBe(order);
      return state;
    };

    for (const order of ORDERS) {
      test(`New heap on a ${order}-heap gives 7 distinct random keys in a ${order}-heap, idle`, async ({ visualiser, heap }) => {
        const link = heapLink(order, CASES[order].start);
        const ctx = `/visualiser/heaps/${link}, New heap`;
        await visualiser.open('heaps', link);
        await visualiser.createNew();
        const state = await expectNewHeap(heap, order, ctx);
        const copied = new URL(await visualiser.copyLink());
        expect(copied.pathname, `${ctx}, Copy link: the copied path should carry the ${order} prefix`).toBe(`/visualiser/heaps/${heapLink(order, state.array)}`);
      });
    }

    test('Clear after choosing Min-heap leaves an empty min-heap that inserts and refills as a min-heap', async ({ visualiser, heap }) => {
      const link = heapLink('max', MAX6);
      const switched = `/visualiser/heaps/${link}, Min-heap in the picker`;
      const ctx = `${switched}, Clear`;
      await visualiser.open('heaps', link);
      await heap.chooseOrder('min', switched);
      await heap.transport.skipToEnd(switched);
      expectHeap(await heap.settled(switched), MAX6_AS_MIN, `${switched}: rebuilt as a min-heap before Clear`);

      await visualiser.clear();
      const cleared = await heap.settled(ctx);
      expectHeap(cleared, [], `${ctx}: the heap should be empty`);
      expect(cleared.narration, `${ctx}: the code panel should show no narration, as no operation ran`).toEqual({ title: '', body: '' });
      expect(await heap.pickedOrder(ctx), `${ctx}: Clear should keep Min-heap checked in the header's "Heap order" picker`).toBe('min');
      const copied = new URL(await visualiser.copyLink());
      expect(copied.pathname, `${ctx}, Copy link: an empty min-heap is the order alone`).toBe('/visualiser/heaps/min');

      const inserted = `${ctx}, then insert(30) and insert(10)`;
      await visualiser.runToEnd('insert', 30);
      await visualiser.runToEnd('insert', 10);
      expectHeap(await heap.settled(inserted), [10, 30], `${inserted}: 10 sifts above 30 only if the cleared heap kept the min order`);

      await visualiser.createNew();
      await expectNewHeap(heap, 'min', `${inserted}, then New heap`);
    });
  });

  test('the header fits the viewport with Min-heap checked in the Heap order picker at 1440, 600 and 390 pixels wide, keeping Tab order and focus as it resizes', async ({ page, visualiser, heap }) => {
    const [link, min] = [heapLink('min', [10, 20, 30]), ORDER_NAMES.min];
    const opened = `/visualiser/heaps/${link} (${min}, the rightmost "Heap order" radio, checked) opened once at 1440x900`;
    const resize = async (width: number, height: number, pickerRow: 'inline' | 'below') => {
      const ctx = `${opened}, then resized to ${width}x${height} without reloading`;
      await page.setViewportSize({ width, height });
      await heap.waitForPickerRow(pickerRow, ctx);
      return ctx;
    };
    const expectHeaderFits = async (ctx: string) => {
      const layout = await heap.headerLayout(ctx);
      const past = `header elements past the ${layout.viewportWidth}px viewport: ${show(layout.overflowing)}; layout reported ${show(layout)}`;
      expect.soft(layout.headerOverflowPx, `${ctx}: how far the page header (brand, Data structures navigation, "Heap order" picker, buttons) sticks out sideways; ${past}`).toBeLessThanOrEqual(0);
      expect.soft(layout.pageOverflowPx, `${ctx}: how far the page scrolls sideways; ${past}`).toBeLessThanOrEqual(0);
      expect.soft(layout.pickerRight, `${ctx}: the "Heap order" picker's right edge should be inside the ${layout.viewportWidth}px viewport; ${past}`).toBeLessThanOrEqual(layout.viewportWidth);
      expect.soft(layout.pickerOverflowPx, `${ctx}: how far the "Heap order" picker's radios (the checked ${min} radio shifts when checked) stick out of the picker's own box (scrollWidth - clientWidth); ${past}`).toBeLessThanOrEqual(0);
      const tabs = await heap.headerTabOrder(ctx);
      const pressed = `Tab from "structs.sh home" focused ${show(tabs.labels)}`;
      expect.soft(tabs.problems, `${ctx}: pressing Tab through the header should never move focus up to a row drawn above the control it left; ${pressed}`).toEqual([]);
      expect.soft(tabs.labels, `${ctx}: pressing Tab through the header should reach the checked "${min}" radio; ${pressed}`).toContain(min);
    };
    const expectFocusKept = async (ctx: string, from: string) =>
      expect.soft(await heap.focusedHeaderControl(), `${ctx}: with the checked "${min}" radio focused by Tab at ${from}, moving the "Heap order" picker to its new row should keep focus on it (null: focus left the header, dropped to <body>)`).toBe(min);

    await page.setViewportSize({ width: 1440, height: 900 });
    await visualiser.open('heaps', link);
    await heap.settled(opened);
    expect(await heap.pickedOrder(opened), `${opened}: the share link's min order should check ${min} in the "Heap order" picker`).toBe('min');
    await expectHeaderFits(opened);
    await heap.tabToCheckedOrder(opened);
    const narrow = await resize(600, 900, 'below');
    await expectFocusKept(narrow, '1440x900');
    await expectHeaderFits(narrow);
    const phone = await resize(390, 844, 'below');
    await expectHeaderFits(phone);
    await heap.tabToCheckedOrder(phone);
    await expectFocusKept(await resize(1440, 900, 'inline'), '390x844');
  });

  test('the other visualisers’ headers show no variant picker', async ({ visualiser, heap }) => {
    for (const topic of OTHER_TOPICS) {
      await visualiser.open(topic);
      expect(
        await heap.headerPickers(),
        `/visualiser/${topic}: radio groups or comboboxes in the page header; the variant picker shows only for topics that declare variants`,
      ).toEqual([]);
    }
  });
});
