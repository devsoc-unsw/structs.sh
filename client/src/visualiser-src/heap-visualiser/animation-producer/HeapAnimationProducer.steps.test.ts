// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { withFrameClock } from '@/test/hashTableVisualiser';
import {
  FIFTEEN,
  SEVEN,
  domOf,
  drawingProblems,
  isHidden,
  opacityOf,
  restingProblems,
  setUpHeapEnvironment,
  show,
} from '@/test/heapScene';
import { runnerDurations, sceneNames, timelineOf } from '@/test/heapTimeline';
import { drawHeap } from '../data-structure/heapScene';
import HeapAnimationProducer from './HeapAnimationProducer';

setUpHeapEnvironment();

type Scene = ReturnType<typeof drawHeap>;
type Act = {
  what: string;
  run: (p: HeapAnimationProducer, s: Scene) => void;
  itemsAfter: number[];
};

const playAsSteps = (start: number[], acts: Act[]) => {
  const scene = drawHeap(start);
  const producer = new HeapAnimationProducer();
  acts.forEach((act) => {
    act.run(producer, scene);
    producer.finishSequence();
  });
  return { scene, producer, timeline: timelineOf(producer) };
};

const append = (key: number, itemsAfter: number[]): Act => ({
  what: `appendKey(${key})`,
  run: (p, s) => p.appendKey(s, key),
  itemsAfter,
});
const swap = (a: number, b: number, itemsAfter: number[]): Act => ({
  what: `swapKeys(${a}, ${b})`,
  run: (p, s) => p.swapKeys(s, a, b),
  itemsAfter,
});
const lastToRoot = (itemsAfter: number[]): Act => ({
  what: 'replaceRootWithLast',
  run: (p, s) => p.replaceRootWithLast(s),
  itemsAfter,
});
const onlyKey = (): Act => ({
  what: 'removeOnlyKey',
  run: (p, s) => p.removeOnlyKey(s),
  itemsAfter: [],
});
const clear = (): Act => ({
  what: 'clearScene',
  run: (p, s) => p.clearScene(s),
  itemsAfter: [],
});

const STORIES: { name: string; start: number[]; acts: Act[] }[] = [
  {
    name: 'insert 60 into [50, 30, 40] (append, then sift up twice)',
    start: [50, 30, 40],
    acts: [
      append(60, [50, 30, 40, 60]),
      swap(3, 1, [50, 60, 40, 30]),
      swap(1, 0, [60, 50, 40, 30]),
    ],
  },
  {
    name: 'two appends in a row onto [50]',
    start: [50],
    acts: [append(30, [50, 30]), append(20, [50, 30, 20])],
  },
  {
    name: 'pop from [90, 70, 80, 10, 20, 30, 40] (last to root, then sift down twice)',
    start: [90, 70, 80, 10, 20, 30, 40],
    acts: [
      lastToRoot([40, 70, 80, 10, 20, 30]),
      swap(0, 2, [80, 70, 40, 10, 20, 30]),
      swap(2, 5, [80, 70, 30, 10, 20, 40]),
    ],
  },
  {
    name: 'pop then insert on a full heap',
    start: FIFTEEN,
    acts: [lastToRoot([5, ...FIFTEEN.slice(1, 14)]), append(1, [5, ...FIFTEEN.slice(1, 14), 1])],
  },
  {
    name: 'rebuild [90, 70, 80] (clear, then append 10 and 20)',
    start: [90, 70, 80],
    acts: [clear(), append(10, [10]), append(20, [10, 20])],
  },
  {
    name: 'pop the only key, then insert again',
    start: [42],
    acts: [onlyKey(), append(17, [17])],
  },
];

describe('steps play in order and step back', () => {
  it.each(STORIES)('$name', ({ start, acts }) => {
    withFrameClock(() => {
      const { scene, timeline } = playAsSteps(start, acts);
      const states = [start, ...acts.map((a) => a.itemsAfter)];
      const story = `drawHeap(${show(start)}), then ${acts.map((a) => a.what).join(', ')} as ${acts.length} steps`;
      expect(drawingProblems(start), `${story}, at time 0: problems`).toEqual([]);
      acts.forEach((act, k) => {
        timeline.seek(timeline.ends[k]);
        expect(
          drawingProblems(states[k + 1]),
          `${story}, seek to the end of step ${k + 1} (${act.what}): problems`
        ).toEqual([]);
      });
      expect(restingProblems(scene, states[acts.length]), `${story}, at the end: problems`).toEqual(
        []
      );
      for (let k = acts.length - 1; k >= 0; k -= 1) {
        timeline.back();
        expect(
          drawingProblems(states[k]),
          `${story}, stepBackwards() to before step ${k + 1} (${acts[k].what}): problems`
        ).toEqual([]);
      }
      timeline.seek(timeline.controller.duration);
      timeline.seek(0);
      expect(drawingProblems(start), `${story}, end then seekTime(0): problems`).toEqual([]);
    });
  });

  it('a node, edge, bar and index label appended in a later step stay hidden until it plays', () => {
    withFrameClock(() => {
      const { scene, timeline } = playAsSteps(
        [50, 30],
        [swap(0, 1, [30, 50]), append(20, [30, 50, 20])]
      );
      const names = sceneNames(scene);
      const added = [
        domOf(scene.nodes[2].nodeTarget),
        domOf(scene.nodes[2].textTarget),
        domOf(scene.nodes[0].rightLineTarget),
        domOf(scene.bars[2].boxTarget),
        domOf(scene.bars[2].numberTarget),
        domOf(scene.indexLabels[2]),
      ];
      const shown = () =>
        added
          .filter((el) => !isHidden(el))
          .map((el) => `${names.get(el)} opacity ${opacityOf(el)}`);
      const story = 'drawHeap([50, 30]), swapKeys(0, 1), then appendKey(20)';
      [
        { at: 0, when: 'at time 0' },
        { at: timeline.during(0, 0.5), when: 'halfway through step 1 (the swap)' },
        { at: timeline.ends[0], when: 'at the end of step 1' },
      ].forEach(({ at, when }) => {
        timeline.seek(at);
        expect(shown(), `${story}, ${when}: parts of key 20 already showing`).toEqual([]);
      });
      timeline.seek(timeline.controller.duration);
      timeline.back();
      expect(shown(), `${story}, end then stepBackwards(): parts of key 20 still showing`).toEqual(
        []
      );
    });
  });
});

describe('each method adds to the current sequence only', () => {
  it.each([
    { what: 'appendKey(5)', run: (p: HeapAnimationProducer, s: Scene) => p.appendKey(s, 5) },
    {
      what: "highlightKey(1, 'accent')",
      run: (p: HeapAnimationProducer, s: Scene) => p.highlightKey(s, 1, 'accent'),
    },
    {
      what: 'highlightKey(1, null)',
      run: (p: HeapAnimationProducer, s: Scene) => p.highlightKey(s, 1, null),
    },
    { what: 'swapKeys(1, 3)', run: (p: HeapAnimationProducer, s: Scene) => p.swapKeys(s, 1, 3) },
    {
      what: 'replaceRootWithLast',
      run: (p: HeapAnimationProducer, s: Scene) => p.replaceRootWithLast(s),
    },
    { what: 'clearScene', run: (p: HeapAnimationProducer, s: Scene) => p.clearScene(s) },
  ])('$what on SEVEN', ({ what, run }) => {
    const scene = drawHeap(SEVEN);
    const producer = new HeapAnimationProducer();
    run(producer, scene);
    expect(
      producer.allRunners.length,
      `drawHeap(SEVEN), ${what} without finishSequence(): allRunners should stay empty (the caller ends the step)`
    ).toBe(0);
    expect(
      producer.currentSequence.length > 0,
      `drawHeap(SEVEN), ${what}: should add runners to currentSequence, got ${producer.currentSequence.length}`
    ).toBe(true);
  });
});

describe('runner durations', () => {
  const fadeParts = (count: number) =>
    Array.from({ length: count }, (_, i) => [
      `node ${i} circle`,
      `node ${i} label`,
      `node ${i} left edge`,
      `node ${i} right edge`,
      `node ${i} left arrowhead`,
      `node ${i} right arrowhead`,
      `bar ${i} rect`,
      `bar ${i} value number`,
      `index label ${i}`,
    ]).flat();
  const durationCase = (
    what: string,
    start: number[],
    run: (p: HeapAnimationProducer, s: Scene) => void,
    animatedParts: string[]
  ) => ({ what, start, run, animatedParts });
  it.each([
    durationCase('appendKey(5) onto SEVEN', SEVEN, (p, s) => p.appendKey(s, 5), [
      'node 7 circle',
      'node 7 label',
      'node 3 left edge',
      'bar 7 rect',
      'bar 7 value number',
      'index label 7',
      '[data-heap-bars] group',
    ]),
    durationCase('appendKey(42) onto []', [], (p, s) => p.appendKey(s, 42), [
      'node 0 circle',
      'node 0 label',
      'bar 0 rect',
      'bar 0 value number',
      'index label 0',
    ]),
    durationCase('swapKeys(1, 3) on SEVEN', SEVEN, (p, s) => p.swapKeys(s, 1, 3), [
      'node 1 circle',
      'node 1 label',
      'node 3 circle',
      'node 3 label',
      'bar 1 rect',
      'bar 1 value number',
      'bar 3 rect',
      'bar 3 value number',
    ]),
    durationCase('replaceRootWithLast on SEVEN', SEVEN, (p, s) => p.replaceRootWithLast(s), [
      'node 0 circle',
      'node 0 label',
      'node 2 right edge',
      'bar 0 rect',
      'bar 0 value number',
      'index label 6',
      '[data-heap-bars] group',
    ]),
    durationCase('removeOnlyKey on [42]', [42], (p, s) => p.removeOnlyKey(s), fadeParts(1)),
    durationCase('clearScene on SEVEN', SEVEN, (p, s) => p.clearScene(s), fadeParts(7)),
  ])('$what: every runner lasts 400 ms', ({ what, start, run, animatedParts }) => {
    const scene = drawHeap(start);
    const before = sceneNames(scene);
    const producer = new HeapAnimationProducer();
    run(producer, scene);
    const names = sceneNames(scene, before);
    const got = runnerDurations(producer.currentSequence, names);
    const label = `drawHeap(${show(start)}), ${what}`;
    expect(
      got.filter((r) => r.ms !== 400).map((r) => `${r.target}: ${r.ms} ms`),
      `${label}: runners not lasting 400 ms (tree moves, fades, show/hide, freeNode, bar swaps and the group slide all take 400 ms)`
    ).toEqual([]);
    const animated = new Set(got.map((r) => r.target));
    expect(
      animatedParts.filter((t) => !animated.has(t)),
      `${label}: parts with no runner; runners were on ${show([...animated])}`
    ).toEqual([]);
  });
});
