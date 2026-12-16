// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { HeapOrder } from '@/Services/crumbs/crumbs';
import { canvasMarkup, resetCanvases } from '@/test/hashTableVisualiser';
import { FIFTEEN, show } from '@/test/heapScene';
import { keyProblems, setUpHeapWasmEnvironment, wasmHeapLoad } from '@/test/heapRun';
import { restingShownProblems, stateOf } from '@/test/heapStops';
import { isHeap, readHeapState, type HeapState } from '../util/heapState';
import type { ParsedHeapShare } from '../util/shareEncoding';
import GraphicalHeap from './GraphicalHeap';

setUpHeapWasmEnvironment();

const MAX_HEAP: HeapState = { order: 'max', items: [9, 4, 7, 1, 3] };
const MIN_HEAP: HeapState = { order: 'min', items: [1, 3, 7, 4, 9] };
const EMPTY_MAX: HeapState = { order: 'max', items: [] };

const expectDrawn = (keys: readonly number[], label: string) => {
  expect(
    restingShownProblems(keys),
    `${label}: the tree and the bars should show ${show(keys)} at rest`
  ).toEqual([]);
};

describe('GraphicalHeap commands', () => {
  it('documentation: insert takes a value; pop, switchToMin and switchToMax take none, and the switches stay out of the menu', () => {
    const { documentation } = new GraphicalHeap();
    const want: Record<string, { args: string[]; hidden: boolean }> = {
      insert: { args: ['value'], hidden: false },
      pop: { args: [], hidden: false },
      switchToMin: { args: [], hidden: true },
      switchToMax: { args: [], hidden: true },
    };
    const ids = Object.entries(want).map(([command, { args, hidden }]) => {
      const usage = documentation[command];
      expect(
        usage,
        `documentation.${command} should exist; commands were ${show(Object.keys(documentation))}`
      ).toBeDefined();
      expect(usage.args, `documentation.${command}.args should be ${show(args)}`).toEqual(args);
      expect(
        usage.description.trim().length > 0,
        `documentation.${command}.description should be non-empty, got ${show(usage.description)}`
      ).toBe(true);
      expect(
        usage.menu === 'hidden',
        `documentation.${command}.menu should ${hidden ? '' : 'not '}be 'hidden', got ${show(usage.menu)}`
      ).toBe(hidden);
      expect(
        typeof usage.id,
        `documentation.${command}.id should be a number from injectIds, got ${show(usage.id)}`
      ).toBe('number');
      return usage.id;
    });
    expect(new Set(ids).size, `the four command ids should all differ, got ${show(ids)}`).toBe(4);
  });
});

describe('GraphicalHeap state API', () => {
  it('a new heap is an empty max-heap with nothing drawn', () => {
    const heap = new GraphicalHeap();
    expect(stateOf(heap), 'new GraphicalHeap(): order and data').toEqual(EMPTY_MAX);
    expect(heap.snapshotState(), 'new GraphicalHeap().snapshotState()').toEqual(EMPTY_MAX);
    expectDrawn([], 'new GraphicalHeap()');
  });

  it.each([{ keys: [30, 10, 50, 20, 40] }, { keys: [5, 5, 5, 9] }, { keys: [] as number[] }])(
    'load($keys) inserts the keys in order into an empty max-heap and draws it',
    ({ keys }) => {
      const heap = new GraphicalHeap();
      heap.loadState(MIN_HEAP);
      heap.load(keys);
      const want = wasmHeapLoad('max', keys);
      expect(
        stateOf(heap),
        `loadState(${show(MIN_HEAP)}) then load(${show(keys)}): want the engine's max-heap from inserting them in order`
      ).toEqual({ order: 'max', items: want });
      expectDrawn(want, `load(${show(keys)})`);
    }
  );

  it.each(['max', 'min'] as const)(
    "loadKeys('%s', keys) inserts the keys in order into an empty heap of that order",
    (order) => {
      const keys = [30, 10, 50, 20, 40, 10];
      const heap = new GraphicalHeap();
      heap.loadKeys(order, keys);
      const want = wasmHeapLoad(order, keys);
      expect(
        stateOf(heap),
        `loadKeys('${order}', ${show(keys)}): want the engine's ${order}-heap from inserting them in order`
      ).toEqual({ order, items: want });
      expectDrawn(want, `loadKeys('${order}', ${show(keys)})`);
    }
  );

  it.each([
    { state: MAX_HEAP },
    { state: MIN_HEAP },
    { state: { order: 'min', items: [] } as HeapState },
    { state: { order: 'max', items: FIFTEEN } as HeapState },
  ])('loadState($state) keeps the order and items exactly and draws them', ({ state }) => {
    const heap = new GraphicalHeap();
    const input = { order: state.order, items: [...state.items] };
    heap.loadState(input);
    input.items.push(0);
    expect(
      stateOf(heap),
      `loadState(${show(state)}), then pushing 0 onto the caller's array: the heap keeps its own copy`
    ).toEqual(state);
    expectDrawn(state.items, `loadState(${show(state)})`);
  });

  it.each([
    { state: { order: 'max', items: [1, 5] }, why: '5 is better than its parent 1 in a max-heap' },
    { state: { order: 'up', items: [] }, why: 'unknown order' },
    { state: { order: 'max', items: [100] }, why: 'key above 99' },
    { state: { order: 'max', items: [1.5] }, why: 'non-integer key' },
    {
      state: { order: 'max', items: Array.from({ length: 16 }, (_, i) => 99 - i) },
      why: '16 keys',
    },
    { state: [9, 4, 7], why: 'a plain key list, not a HeapState' },
    { state: null, why: 'null' },
  ])('loadState throws and keeps the heap for an invalid state ($why)', ({ state, why }) => {
    const heap = new GraphicalHeap();
    heap.loadState(MAX_HEAP);
    expect(
      () => heap.loadState(state as HeapState),
      `loadState(${show(state)}) on ${show(MAX_HEAP)} should throw: ${why}`
    ).toThrow();
    expect(
      stateOf(heap),
      `after the failed loadState(${show(state)}) the heap should still be ${show(MAX_HEAP)}`
    ).toEqual(MAX_HEAP);
    expectDrawn(MAX_HEAP.items, `after the failed loadState(${show(state)})`);
  });

  it.each([
    { start: undefined, order: 'max' as const, how: 'new GraphicalHeap()' },
    { start: MIN_HEAP, order: 'min' as const, how: `loadState(${show(MIN_HEAP)})` },
  ])(
    'generate() after $how keeps the $order order: 7 distinct keys from 0 to 99, drawn (20 runs)',
    ({ start, order, how }) => {
      for (let run = 1; run <= 20; run += 1) {
        resetCanvases();
        const heap = new GraphicalHeap();
        if (start) heap.loadState(start);
        heap.generate();
        const label = `${how} then generate(), run ${run}, gave ${show(stateOf(heap))}`;
        expect(heap.order, `${label}: generate() keeps the heap's order`).toBe(order);
        expect(keyProblems(heap.data, 7), `${label}: want 7 distinct keys from 0 to 99`).toEqual(
          []
        );
        expect(isHeap(order, heap.data), `${label}: should be a valid ${order}-heap`).toBe(true);
        expectDrawn(heap.data, label);
      }
    }
  );

  it.each([MAX_HEAP, MIN_HEAP, EMPTY_MAX, { order: 'min', items: [] } as HeapState])(
    'emptyVariantState() on the $order-heap $items is an empty heap of that order a fresh heap restores',
    (state) => {
      const heap = new GraphicalHeap();
      heap.loadState(state);
      const empty = heap.emptyVariantState();
      const label = `loadState(${show(state)}) then emptyVariantState()`;
      expect(empty, `${label}: the order kept, no keys`).toEqual({ order: state.order, items: [] });
      expect(stateOf(heap), `${label}: the heap itself should be unchanged`).toEqual(state);
      resetCanvases();
      const fresh = new GraphicalHeap();
      fresh.restoreState(empty);
      expect(stateOf(fresh), `a fresh GraphicalHeap, restoreState(${show(empty)})`).toEqual({
        order: state.order,
        items: [],
      });
      expectDrawn([], `a fresh GraphicalHeap, restoreState(${show(empty)})`);
    }
  );

  it('data and snapshotState() return fresh copies callers cannot use to change the heap', () => {
    const heap = new GraphicalHeap();
    heap.loadState(MIN_HEAP);
    const { data } = heap;
    data.push(99);
    data[0] = 50;
    expect(
      heap.data,
      `loadState(${show(MIN_HEAP)}), then editing the array .data returned: the heap's data should be unchanged`
    ).toEqual(MIN_HEAP.items);
    const snapshot = heap.snapshotState();
    expect(snapshot, `snapshotState() of ${show(MIN_HEAP)}`).toEqual(MIN_HEAP);
    snapshot.items.push(98);
    snapshot.order = 'max';
    expect(
      heap.snapshotState(),
      `loadState(${show(MIN_HEAP)}), then editing the snapshotState() result: the heap should be unchanged`
    ).toEqual(MIN_HEAP);
  });

  it('restoreState(number[]) loads the keys into a max-heap like load()', () => {
    const heap = new GraphicalHeap();
    heap.loadState(MIN_HEAP);
    heap.restoreState([1, 12, 5]);
    const want = wasmHeapLoad('max', [1, 12, 5]);
    expect(
      stateOf(heap),
      `loadState(${show(MIN_HEAP)}) then restoreState([1, 12, 5]): want the max-heap load([1, 12, 5]) gives`
    ).toEqual({ order: 'max', items: want });
    expectDrawn(want, 'restoreState([1, 12, 5])');
  });

  it.each<{ share: ParsedHeapShare; want: HeapState; why: string }>([
    { share: { kind: 'heap', state: MIN_HEAP }, want: MIN_HEAP, why: 'the heap exactly as shared' },
    {
      share: { kind: 'insertInOrder', order: 'min', keys: [50, 30, 40] },
      want: { order: 'min', items: [30, 50, 40] },
      why: '50, 30, 40 inserted in that order into an empty min-heap',
    },
  ])(
    'restoreState($share.kind share) from a link rebuilds and draws it',
    ({ share, want, why }) => {
      const heap = new GraphicalHeap();
      heap.loadState(MAX_HEAP);
      heap.restoreState(share);
      const label = `loadState(${show(MAX_HEAP)}) then restoreState(${show(share)})`;
      expect(stateOf(heap), `${label}: want ${why}`).toEqual(want);
      expectDrawn(want.items, label);
    }
  );

  it.each([
    {
      what: `insert(55) on the min-heap ${show(MIN_HEAP.items)}`,
      run: (h: GraphicalHeap) => {
        h.loadState(MIN_HEAP);
        h.insert(55);
      },
    },
    {
      what: `pop() then switchToMax() on the min-heap ${show(MIN_HEAP.items)}`,
      run: (h: GraphicalHeap) => {
        h.loadState(MIN_HEAP);
        h.pop();
        h.switchToMax();
      },
    },
    { what: 'load([30, 10, 50, 20, 40])', run: (h: GraphicalHeap) => h.load([30, 10, 50, 20, 40]) },
    {
      what: "loadKeys('min', [30, 10, 50])",
      run: (h: GraphicalHeap) => h.loadKeys('min', [30, 10, 50]),
    },
  ])('snapshotState() after $what is a valid HeapState a fresh heap restores', ({ what, run }) => {
    const heap = new GraphicalHeap();
    run(heap);
    const snapshot = heap.snapshotState();
    const label = `snapshotState() after ${what} = ${show(snapshot)}`;
    expect(snapshot, `${label}: should equal { order, items: data }`).toEqual(stateOf(heap));
    expect(readHeapState(snapshot), `${label}: readHeapState should accept it unchanged`).toEqual(
      snapshot
    );
    resetCanvases();
    const fresh = new GraphicalHeap();
    const snapshotBefore = structuredClone(snapshot);
    fresh.restoreState(snapshot);
    expect(fresh.snapshotState(), `${label}, restored into a fresh GraphicalHeap`).toEqual(
      snapshot
    );
    expectDrawn(snapshot.items, `${label}, restored into a fresh GraphicalHeap`);
    fresh.insert(0);
    expect(
      snapshot,
      `${label}, restored into a fresh GraphicalHeap, then insert(0) on that heap: the caller's snapshot must stay ${show(snapshotBefore)}`
    ).toEqual(snapshotBefore);
  });
});

const HOLEY = Object.assign([] as number[], { 0: 1, 2: 2, length: 3 });
const BAD_KEYS = [
  ...[-1, 100, 1.5, NaN].map((k) => ({ name: `[${k}]`, keys: [k] })),
  { name: '[1, <hole>, 2]', keys: HOLEY },
];
const BAD_CALLS = BAD_KEYS.flatMap(({ name, keys }) => [
  ...(keys.length === 1 ? [MIN_HEAP, EMPTY_MAX] : []).map((start) => ({
    what: `insert(${keys[0]})`,
    start,
    call: (h: GraphicalHeap) => h.insert(keys[0]),
  })),
  { what: `load(${name})`, start: MIN_HEAP, call: (h: GraphicalHeap) => h.load(keys) },
  {
    what: `loadKeys('max', ${name})`,
    start: MIN_HEAP,
    call: (h: GraphicalHeap) => h.loadKeys('max', keys),
  },
  {
    what: `loadKeys('min', ${name})`,
    start: MAX_HEAP,
    call: (h: GraphicalHeap) => h.loadKeys('min', keys),
  },
]);

describe('GraphicalHeap rejects bad keys', () => {
  it.each(BAD_CALLS)(
    '$what on the $start.order-heap $start.items throws RangeError and changes nothing',
    ({ what, start, call }) => {
      const heap = new GraphicalHeap();
      heap.loadState(start);
      const look = () => ({ order: heap.order, data: heap.data, snapshot: heap.snapshotState() });
      const [before, markup] = [look(), canvasMarkup()];
      expect(
        () => call(heap),
        `${what} on ${show(start)} should throw RangeError (keys are whole numbers from 0 to 99)`
      ).toThrow(RangeError);
      expect(
        look(),
        `after the failed ${what} on ${show(start)}: order, data and snapshotState() unchanged`
      ).toEqual(before);
      expect(
        canvasMarkup() === markup,
        `after the failed ${what} on ${show(start)}: the drawn SVG markup should be unchanged`
      ).toBe(true);
    }
  );
});

describe('GraphicalHeap rebuild into the order it already has', () => {
  it.each([
    { state: MAX_HEAP, call: 'switchToMax' as const },
    { state: MIN_HEAP, call: 'switchToMin' as const },
  ])(
    "rebuild('$state.order') and $call() on a $state.order-heap give a producer with no steps and change nothing",
    ({ state, call }) => {
      const heap = new GraphicalHeap();
      heap.loadState(state);
      [
        { what: `rebuild('${state.order}')`, run: () => heap.rebuild(state.order as HeapOrder) },
        { what: `${call}()`, run: () => heap[call]() },
      ].forEach(({ what, run }) => {
        const producer = run();
        const label = `${what} on ${show(state)}`;
        expect(
          producer.allRunners.length,
          `${label}: want no steps, got ${producer.allRunners.length}`
        ).toBe(0);
        expect(stateOf(heap), `${label}: the heap should be unchanged`).toEqual(state);
        expectDrawn(state.items, label);
      });
    }
  );
});
