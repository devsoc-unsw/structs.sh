// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { withFrameClock } from '@/test/hashTableVisualiser';
import { show } from '@/test/heapScene';
import { CASES, type NamedCase, caseFor, setUpHeapWasmEnvironment, sigOf } from '@/test/heapRun';
import { restingShownProblems, runCase, stateOf, stopProblems } from '@/test/heapStops';
import { playPaused, seekTo, settle } from '@/test/heapTimeline';
import { insertCodeSnippet, popCodeSnippet, rebuildCodeSnippet } from '../util/codeSnippets';

setUpHeapWasmEnvironment();

afterEach(() => vi.restoreAllMocks());

const SNIPPET = { insert: insertCodeSnippet, pop: popCodeSnippet, rebuild: rebuildCodeSnippet };

const runCheckingSig = (c: NamedCase) => {
  const run = runCase(c);
  expect(
    sigOf(run.wasm.steps),
    `test fixture check: the engine's steps for ${c.name} (see test/heapRun.ts for the letters)`
  ).toBe(c.sig);
  return run;
};

describe.each(CASES)('$name', (c) => {
  it('updates order and data to the engine result, shows the C function and plays one stop per engine step', () => {
    const { heap, wasm, producer } = runCheckingSig(c);
    expect(
      stateOf(heap),
      `${c.name}: heap.order and heap.data straight after the call should be the engine's result`
    ).toEqual({ order: c.order, items: wasm.items });
    const controller = playPaused(producer);
    expect(
      controller.stepTimes.length,
      `${c.name}: want one stop (stepTimes entry) per engine step ${c.sig} (${wasm.steps.length}); stepTimes ${show(controller.stepTimes)}`
    ).toBe(wasm.steps.length);
    expect(
      controller.code,
      `${c.name}: the controller's code panel should show the ${c.op.kind} C function for a ${c.order}-heap`
    ).toBe(SNIPPET[c.op.kind](c.order));
    const end = controller.countersAt(controller.duration);
    expect(end, `${c.name}: countersAt(duration) should be the engine's totals exactly`).toEqual({
      comparisons: wasm.comparisons,
      swaps: wasm.swaps,
    });
    expect(
      controller.counterAt(controller.duration),
      `${c.name}: counterAt(duration) should be the engine's ${wasm.comparisons} comparisons`
    ).toBe(wasm.comparisons);
  });

  it('at each stop: its C line, the running counts, the tree and bars, and the lit keys and tones', () => {
    withFrameClock(() => {
      const { producer, stops } = runCheckingSig(c);
      const controller = playPaused(producer);
      expect(
        stopProblems(controller, stops),
        `${c.name} (${c.sig}): seeking to each controller.stepTimes[i], what is shown for engine step i`
      ).toEqual([]);
    });
  });

  it('finish() shows the engine result at rest, and seekTime(0) shows the start at rest again', () => {
    withFrameClock(() => {
      const { wasm, producer } = runCheckingSig(c);
      const controller = playPaused(producer);
      controller.finish();
      settle();
      expect(
        restingShownProblems(wasm.items),
        `${c.name}: after finish() the tree and bars should show the engine's ${show(wasm.items)}, all at rest`
      ).toEqual([]);
      seekTo(controller, 0);
      expect(
        restingShownProblems(c.start),
        `${c.name}: after finish() then seekTime(0) the tree and bars should show the start ${show(c.start)}, all at rest`
      ).toEqual([]);
    });
  });
});

const SIFT_UP_ENDS = (['max', 'min'] as const).flatMap((order) => [
  { c: caseFor(order, 'insert', 'into an empty heap'), want: [7] },
  { c: caseFor(order, 'insert', 'sifts to the root'), want: [7] },
  { c: caseFor(order, 'insert', 'settles at once'), want: [13] },
  { c: caseFor(order, 'insert', 'sifts part way'), want: [13] },
  { c: caseFor(order, 'rebuild', 'one key'), want: [11] },
  { c: caseFor(order, 'rebuild', '5 keys'), want: [11, 11, 17, 11, 17] },
]);

describe('the step that ends a sift-up highlights the line that ends the loop', () => {
  it.each(SIFT_UP_ENDS)('$c.name ($c.sig): lines $want', ({ c, want }) => {
    withFrameClock(() => {
      const { wasm, producer } = runCheckingSig(c);
      const controller = playPaused(producer);
      const code = controller.code.split('\n');
      const withText = (line: number | null | undefined) =>
        `${line} "${line == null ? '' : code[line - 1]?.trim()}"`;
      const endKind = c.op.kind === 'insert' ? 'settled' : 'reinserted';
      const got = wasm.steps.flatMap((step, i) => {
        if (step.kind !== endKind) return [];
        seekTo(controller, controller.stepTimes[i]);
        return [withText(controller.currentLine)];
      });
      expect(
        got,
        `${c.name} (${c.sig}): controller.currentLine at each ${endKind} step, in order. Want "while (i > 0) {" when the key reached the root or had no comparison, and "break;" after a comparison that didn't swap`
      ).toEqual(want.map(withText));
    });
  });
});
