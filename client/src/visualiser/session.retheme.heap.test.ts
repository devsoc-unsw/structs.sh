// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { HeapOp } from '@/Services/crumbs/crumbs';
import type { HeapState } from '@/visualiser-src/heap-visualiser/util/heapState';
import { canvasMarkup, withFrameClock } from '@/test/hashTableVisualiser';
import { show } from '@/test/heapScene';
import { POP, REBUILD, ins, setUpHeapWasmEnvironment, stopsFor, wasmHeapRun } from '@/test/heapRun';
import { restingShownProblems, shownProblems } from '@/test/heapStops';
import { settle } from '@/test/heapTimeline';
import { canvasThemes } from './canvasThemes';
import { VisualiserSession } from './session';

setUpHeapWasmEnvironment();

const attachHeapInLightTheme = (state: HeapState) => {
  const session = new VisualiserSession();
  session.attach('Heaps', canvasThemes.light, { kind: 'state', state }, undefined, true);
  settle();
  return session;
};

const TOKENS = ['ink', 'nodeFill', 'accent', 'compare', 'pointer', 'danger', 'onAccent'] as const;

const themeProblems = (theme: 'light' | 'dark', drawn: boolean) => {
  const markup = canvasMarkup();
  const otherName = theme === 'light' ? 'dark' : 'light';
  const [want, other] = [canvasThemes[theme], canvasThemes[otherName]];
  const has = (colour: unknown) => markup.includes(String(colour).toLowerCase());
  return [
    ...(['ink', 'nodeFill'] as const)
      .filter((token) => drawn && !has(want[token]))
      .map((token) => `${theme} ${token} ${want[token]} is not used`),
    ...TOKENS.filter((token) => other[token] !== want[token] && has(other[token])).map(
      (token) => `${otherName} ${token} ${other[token]} leaks into the ${theme} drawing`
    ),
  ];
};

const MAX_HEAP: HeapState = { order: 'max', items: [9, 4, 7, 1, 3] };
const MIN_HEAP: HeapState = { order: 'min', items: [1, 3, 7, 4, 9] };

describe('VisualiserSession.retheme() on a heap, idle', () => {
  it.each([
    { label: 'a max-heap', start: MAX_HEAP },
    { label: 'a min-heap', start: MIN_HEAP },
    { label: 'an empty min-heap', start: { order: 'min', items: [] } as HeapState },
  ])('keeps the order and items of $label and redraws them dark', ({ start }) => {
    withFrameClock(() => {
      const session = attachHeapInLightTheme(start);
      session.retheme(canvasThemes.dark);
      settle();
      const what = `idle retheme(dark) on ${show(start)}`;

      expect(session.state, `${what}: session.state afterwards`).toEqual(start);
      expect(session.data, `${what}: session.data should be ${show(start.items)}`).toEqual(
        start.items
      );
      expect(session.getSnapshot().lastRun, `${what} must not create a run`).toBe(null);
      expect(restingShownProblems(start.items), `${what}: the drawing, at rest`).toEqual([]);
      expect(themeProblems('dark', start.items.length > 0), `${what}: canvas colours`).toEqual([]);
      session.dispose();
    });
  });
});

/**
 * Each run's end state is worked by hand from the engine rules (docs/heap.md, 1a): insert sifts up,
 * pop moves the last key to the root and sifts down (left child on a tie), and a switch re-inserts
 * the keys in array order under the new order. The tests also check them against the engine.
 */
const RUNS: {
  label: string;
  start: HeapState;
  command: 'insert' | 'pop' | 'switchToMin' | 'switchToMax';
  args: string[];
  op: HeapOp;
  end: HeapState;
}[] = [
  {
    label: 'insert 8 into a max-heap',
    start: MAX_HEAP,
    command: 'insert',
    args: ['8'],
    op: ins(8),
    end: { order: 'max', items: [9, 4, 8, 1, 3, 7] },
  },
  {
    label: 'insert 2 into a min-heap',
    start: MIN_HEAP,
    command: 'insert',
    args: ['2'],
    op: ins(2),
    end: { order: 'min', items: [1, 3, 2, 4, 9, 7] },
  },
  {
    label: 'pop a max-heap',
    start: MAX_HEAP,
    command: 'pop',
    args: [],
    op: POP,
    end: { order: 'max', items: [7, 4, 3, 1] },
  },
  {
    label: 'pop a min-heap',
    start: MIN_HEAP,
    command: 'pop',
    args: [],
    op: POP,
    end: { order: 'min', items: [3, 4, 7, 9] },
  },
  {
    label: 'switch a max-heap to min',
    start: MAX_HEAP,
    command: 'switchToMin',
    args: [],
    op: REBUILD,
    end: { order: 'min', items: [1, 3, 7, 9, 4] },
  },
  {
    label: 'switch a min-heap to max',
    start: MIN_HEAP,
    command: 'switchToMax',
    args: [],
    op: REBUILD,
    end: { order: 'max', items: [9, 7, 3, 1, 4] },
  },
];

type Run = (typeof RUNS)[number];

const describeRun = (run: Run) => `${run.command}(${run.args.join(', ')}) on ${show(run.start)}`;

const middleStop = (run: Run) => {
  const { steps } = wasmHeapRun(run.end.order, run.start.items, run.op);
  const stops = stopsFor(run.op.kind, run.start.items, steps);
  return stops[Math.floor(stops.length / 2)];
};

const pauseAtMiddleStop = (run: Run) => {
  const session = attachHeapInLightTheme(run.start);
  expect(session.run(run.command, run.args), `session.run for ${describeRun(run)}`).toBe('');
  expect(
    session.state,
    `${describeRun(run)} should end at ${show(run.end)}, got ${show(session.state)}`
  ).toEqual(run.end);
  session.pause();
  const { stepTimes } = session.getSnapshot();
  expect(
    stepTimes.length,
    `${describeRun(run)} should have at least 3 stops to pause between; stepTimes ${show(stepTimes)}`
  ).toBeGreaterThanOrEqual(3);
  session.seekToTime(stepTimes[Math.floor(stepTimes.length / 2)]);
  settle();
  const before = session.getSnapshot();
  expect(before.playback, `${describeRun(run)} should be paused mid-way`).toBe('paused');
  return { session, before };
};

describe('VisualiserSession.retheme() on a heap, mid-run', () => {
  it.each(RUNS)(
    '$label: rebuilds from the pre-run heap, re-runs dark and keeps position and the drawing',
    (run) => {
      withFrameClock(() => {
        const { session, before } = pauseAtMiddleStop(run);
        const stop = middleStop(run);
        const what = `retheme(dark) paused at stop ${stop.index} ${show(stop.step)} of ${describeRun(run)}`;
        expect(
          shownProblems(stop.items, stop.tones),
          `before ${what}: the light drawing at that stop`
        ).toEqual([]);
        session.retheme(canvasThemes.dark);
        settle();
        const after = session.getSnapshot();

        expect(session.state, `${what}: the re-run should end at ${show(run.end)}`).toEqual(
          run.end
        );
        expect(after.lastRun, `${what} keeps the same lastRun`).toEqual(before.lastRun);
        expect(after.duration, `${what} keeps the duration ${before.duration}`).toBe(
          before.duration
        );
        expect(after.step, `${what} keeps the step ${before.step}`).toBe(before.step);
        expect(after.progress, `${what} keeps progress ${before.progress}`).toBeCloseTo(
          before.progress,
          6
        );
        expect(after.playback, `${what}: a paused run stays paused`).toBe('paused');
        expect(
          shownProblems(stop.items, stop.tones),
          `${what}: the dark drawing at the same stop, with the same keys lit in dark tones`
        ).toEqual([]);
        expect(themeProblems('dark', true), `${what}: canvas colours while paused`).toEqual([]);

        session.finish();
        settle();
        const done = `finishing after ${what}`;
        expect(session.state, `${done}: session.state`).toEqual(run.end);
        expect(session.data, `${done}: session.data`).toEqual(run.end.items);
        expect(restingShownProblems(run.end.items), `${done}: the drawing, at rest`).toEqual([]);
        expect(themeProblems('dark', true), `${done}: canvas colours`).toEqual([]);
        session.dispose();
      });
    }
  );

  it.each(RUNS.filter((run) => run.command.startsWith('switch')))(
    '$label: a second retheme mid-switch still rebuilds from the same pre-run heap',
    (run) => {
      withFrameClock(() => {
        const { session } = pauseAtMiddleStop(run);
        session.retheme(canvasThemes.dark);
        session.retheme(canvasThemes.light);
        settle();
        const stop = middleStop(run);
        const what = `retheme(dark) then retheme(light) paused at stop ${stop.index} of ${describeRun(run)}`;

        expect(session.state, `${what} should end in the new order`).toEqual(run.end);
        expect(
          shownProblems(stop.items, stop.tones),
          `${what}: the light drawing at the same stop`
        ).toEqual([]);
        expect(themeProblems('light', true), `${what}: canvas colours`).toEqual([]);
        session.finish();
        settle();
        expect(
          restingShownProblems(run.end.items),
          `${what}, finished: the drawing, at rest`
        ).toEqual([]);
        session.dispose();
      });
    }
  );
});

describe('VisualiserSession.retheme() on a heap after a run has finished', () => {
  it.each(RUNS)('$label, finished: keeps the end state, stays complete and redraws dark', (run) => {
    withFrameClock(() => {
      const session = attachHeapInLightTheme(run.start);
      expect(session.run(run.command, run.args), `session.run for ${describeRun(run)}`).toBe('');
      session.finish();
      settle();
      const before = session.getSnapshot();
      session.retheme(canvasThemes.dark);
      settle();
      const after = session.getSnapshot();
      const what = `retheme(dark) after ${describeRun(run)} finished`;

      expect(session.state, `${what}: session.state`).toEqual(run.end);
      expect(after.playback, `${what}: the run was ${before.playback} and should stay so`).toBe(
        before.playback
      );
      expect(after.progress, `${what} keeps progress ${before.progress}`).toBeCloseTo(
        before.progress,
        6
      );
      expect(restingShownProblems(run.end.items), `${what}: the drawing, at rest`).toEqual([]);
      expect(themeProblems('dark', true), `${what}: canvas colours`).toEqual([]);
      session.dispose();
    });
  });
});
