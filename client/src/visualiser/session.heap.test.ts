// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { HeapOrder } from '@/Services/crumbs/crumbs';
import { isHeap, type HeapState } from '@/visualiser-src/heap-visualiser/util/heapState';
import { withFrameClock } from '@/test/hashTableVisualiser';
import { show } from '@/test/heapScene';
import { keyProblems, setUpHeapWasmEnvironment } from '@/test/heapRun';
import { restingShownProblems } from '@/test/heapStops';
import { settle } from '@/test/heapTimeline';
import { canvasThemes } from './canvasThemes';
import { VisualiserSession } from './session';

setUpHeapWasmEnvironment();

const MAX_HEAP: HeapState = { order: 'max', items: [9, 4, 7, 1, 3] };
const MIN_HEAP: HeapState = { order: 'min', items: [1, 3, 7, 4, 9] };

const expectDrawn = (keys: readonly number[], label: string) => {
  expect(
    restingShownProblems(keys),
    `${label}: the tree and the bars should show ${show(keys)} at rest`
  ).toEqual([]);
};

const heapSession = (state: HeapState) => {
  const session = new VisualiserSession();
  session.attach('Heaps', canvasThemes.light, { kind: 'state', state }, undefined, true);
  settle();
  return session;
};

const runAndPauseMidway = (session: VisualiserSession, command: string, args: string[]) => {
  expect(session.run(command, args), `session.run('${command}', ${show(args)})`).toBe('');
  session.pause();
  const { stepTimes } = session.getSnapshot();
  session.seekToTime(stepTimes[Math.floor(stepTimes.length / 2)]);
  settle();
  expect(
    session.getSnapshot().playback,
    `session.run('${command}', ${show(args)}), paused at stop ${Math.floor(stepTimes.length / 2)} of ${stepTimes.length}`
  ).toBe('paused');
};

/** Each start leaves the session on a heap of `order`; the header picker shows that order. */
type Start = {
  name: string;
  how: string;
  attached: HeapState;
  order: HeapOrder;
  start: (s: VisualiserSession) => void;
};
const STARTS: Start[] = [
  {
    name: 'a min-heap',
    how: `attached to ${show(MIN_HEAP)}`,
    attached: MIN_HEAP,
    order: 'min',
    start: () => {},
  },
  {
    name: 'a max-heap switched to min',
    how: `attached to ${show(MAX_HEAP)}, run('switchToMin') finished`,
    attached: MAX_HEAP,
    order: 'min',
    start: (s) => {
      expect(s.run('switchToMin', []), "session.run('switchToMin', [])").toBe('');
      s.finish();
      settle();
    },
  },
  {
    name: 'a max-heap paused mid-switch to min',
    how: `attached to ${show(MAX_HEAP)}, paused midway through run('switchToMin')`,
    attached: MAX_HEAP,
    order: 'min',
    start: (s) => runAndPauseMidway(s, 'switchToMin', []),
  },
  {
    name: 'a min-heap paused mid-insert',
    how: `attached to ${show(MIN_HEAP)}, paused midway through run('insert', ['2'])`,
    attached: MIN_HEAP,
    order: 'min',
    start: (s) => runAndPauseMidway(s, 'insert', ['2']),
  },
  {
    name: 'a max-heap',
    how: `attached to ${show(MAX_HEAP)}`,
    attached: MAX_HEAP,
    order: 'max',
    start: () => {},
  },
];

const startSession = ({ how, attached, order, start }: Start) => {
  const session = heapSession(attached);
  start(session);
  const picked = (session.state as HeapState).order;
  expect(picked, `${how}: the order before Clear or New (what the picker shows)`).toBe(order);
  return session;
};

describe('VisualiserSession on a heap keeps the order the picker shows', () => {
  it.each(STARTS)(
    'clear() on $name: an empty heap of that order, idle and drawn empty',
    (start) => {
      withFrameClock(() => {
        const session = startSession(start);
        session.clear();
        settle();
        const what = `${start.how}, then session.clear()`;
        expect(session.data, `${what}: session.data`).toEqual([]);
        expect(
          session.state,
          `${what}: session.state should keep the ${start.order} order`
        ).toEqual({
          order: start.order,
          items: [],
        });
        expect(session.getSnapshot().lastRun, `${what}: lastRun (Clear starts no run)`).toBe(null);
        expectDrawn([], `${what}: the drawing should be an empty heap`);

        const want = start.order === 'min' ? [10, 30] : [30, 10];
        const then = `${what}, then insert 30 and insert 10`;
        expect(session.run('insert', ['30']), `${what}, then session.run('insert', ['30'])`).toBe(
          ''
        );
        expect(session.run('insert', ['10']), `${then}: session.run('insert', ['10'])`).toBe('');
        session.finish();
        settle();
        expect(
          session.state,
          `${then}: the inserts should run in the ${start.order} order the cleared heap kept`
        ).toEqual({ order: start.order, items: want });
        expectDrawn(want, `${then}, finished`);
        session.dispose();
      });
    }
  );

  it.each(STARTS)('generate() on $name: 7 distinct keys in a heap of that order, idle', (start) => {
    withFrameClock(() => {
      const session = startSession(start);
      session.generate();
      settle();
      const state = session.state as HeapState;
      const what = `${start.how}, then session.generate(), gave ${show(state)}`;
      expect(state.order, `${what}: New should keep the ${start.order} order`).toBe(start.order);
      expect(keyProblems(state.items, 7), `${what}: want 7 distinct keys from 0 to 99`).toEqual([]);
      expect(isHeap(start.order, state.items), `${what}: a valid ${start.order}-heap`).toBe(true);
      expect(session.data, `${what}: session.data should match the state's items`).toEqual(
        state.items
      );
      expect(session.getSnapshot().lastRun, `${what}: lastRun (New starts no run)`).toBe(null);
      expectDrawn(state.items, what);
      session.dispose();
    });
  });
});
