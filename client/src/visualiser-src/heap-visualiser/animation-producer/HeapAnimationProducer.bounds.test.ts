// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { SVG } from '@svgdotjs/svg.js';
import {
  FIFTEEN,
  SEVEN,
  TEXT_HALF,
  boxText,
  domOf,
  num,
  outsideProblems,
  pointBox,
  round,
  setUpHeapEnvironment,
  show,
} from '@/test/heapScene';
import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { boxWidth, textCy } from '@/visualiser-src/sorting-visualiser/util/constants';
import { getBarHeight, getCx, getX, getY } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { barsOffset, restingBounds } from '../util/layout';
import { drawHeap } from '../data-structure/heapScene';
import HeapAnimationProducer from './HeapAnimationProducer';

setUpHeapEnvironment();

type Scene = ReturnType<typeof drawHeap>;
type Step = { what: string; run: (p: HeapAnimationProducer, s: Scene) => void };

const barBoxes = (
  i: number,
  key: number,
  offset: { x: number; y: number },
  labelY: number
): Record<string, DrawingBounds> => ({
  [`bar ${i} (key ${key}) rect`]: {
    x: getX(i) + offset.x,
    y: getY(key) + offset.y,
    width: boxWidth,
    height: getBarHeight(key),
  },
  [`bar ${i} value number`]: pointBox({ x: getCx(i) + offset.x, y: textCy + offset.y }, TEXT_HALF),
  [`index label ${i}`]: pointBox({ x: getCx(i) + offset.x, y: labelY + offset.y }, TEXT_HALF),
});

const drawnIndexLabelY = (scene: Scene) =>
  scene.indexLabels.length ? num(domOf(scene.indexLabels[0]), 'y') : NaN;

const append = (key: number): Step => ({
  what: `appendKey(${key})`,
  run: (p, s) => p.appendKey(s, key),
});
const light = (index: number, tone: 'accent' | 'compare' | 'pointer' | 'danger' | null): Step => ({
  what: `highlightKey(${index}, ${tone === null ? 'null' : `'${tone}'`})`,
  run: (p, s) => p.highlightKey(s, index, tone),
});
const swap = (a: number, b: number): Step => ({
  what: `swapKeys(${a}, ${b})`,
  run: (p, s) => p.swapKeys(s, a, b),
});
const lastToRoot: Step = { what: 'replaceRootWithLast', run: (p, s) => p.replaceRootWithLast(s) };
const onlyKey: Step = { what: 'removeOnlyKey', run: (p, s) => p.removeOnlyKey(s) };
const clear: Step = { what: 'clearScene', run: (p, s) => p.clearScene(s) };
const holdOnly: Step = {
  what: 'only a hold runner, addSequenceAnimation(canvas.animate())',
  run: (p) => p.addSequenceAnimation(SVG(getCanvasTarget().canvas).animate()),
};

const drawThenPlayEachGroupAsOneSequence = (start: number[], groups: Step[][]) => {
  const scene = drawHeap(start);
  const producer = new HeapAnimationProducer();
  groups.forEach((group) => {
    group.forEach((step) => step.run(producer, scene));
    producer.finishSequence();
  });
  const labelY = drawnIndexLabelY(scene);
  const story = (k: number) =>
    `drawHeap(${show(start)}), then ${groups
      .map((g, i) => `sequence ${i + 1} [${g.map((s) => s.what).join(', ')}]`)
      .join(', ')}: allRunners[${k}].bounds`;
  return { producer, labelY, story };
};

const barAtOffsetsFor = (
  verb: 'entering' | 'leaving',
  index: number,
  key: number,
  counts: number[],
  labelY: number,
  only?: 'rect' | 'label'
) =>
  Object.fromEntries(
    counts.flatMap((count) => {
      const o = barsOffset(count);
      return Object.entries(barBoxes(index, key, o, labelY))
        .filter(
          ([name]) => !only || (only === 'rect' ? name.includes('rect') : name.startsWith('index'))
        )
        .map(([name, b]) => [`${verb} ${name} at barsOffset(${count}) ${show(o)}`, b]);
    })
  );

const withRestNamed = <T extends { after: Step[] }>(cases: T[]) =>
  cases.map((c) => ({
    ...c,
    rest: c.after.length ? `then ${c.after.map((step) => step.what).join(', ')}` : 'alone',
  }));

const restingBoundsOf = (counts: number[]) =>
  Object.fromEntries(
    counts
      .filter((c) => c > 0)
      .map((c) => [`restingBounds(${c})`, restingBounds(c) as DrawingBounds])
  );

const FOURTEEN = FIFTEEN.slice(0, 14);

describe('a sequence that changes the count frames both drawings and the bar entering or leaving', () => {
  it.each(
    withRestNamed([
      { start: [] as number[], key: 42, after: [] },
      { start: [50], key: 30, after: [] },
      { start: [50], key: 30, after: [light(1, 'accent')] },
      { start: [50], key: 30, after: [light(1, 'accent'), light(0, 'compare')] },
      { start: SEVEN, key: 5, after: [] },
      { start: SEVEN, key: 5, after: [light(7, 'accent'), light(3, 'compare')] },
      { start: [50, 30, 40], key: 60, after: [light(3, 'accent'), swap(3, 1)] },
      { start: FOURTEEN, key: 99, after: [] },
      { start: FOURTEEN, key: 99, after: [light(14, 'accent'), light(6, 'compare')] },
    ])
  )('appendKey($key) onto $start.length keys, $rest', ({ start, key, after }) => {
    const { producer, labelY, story } = drawThenPlayEachGroupAsOneSequence(start, [
      [append(key), ...after],
    ]);
    const n = start.length;
    const bounds = producer.allRunners[0]?.bounds;
    const parts = {
      ...restingBoundsOf([n, n + 1]),
      ...barAtOffsetsFor('entering', n, key, n === 0 ? [1] : [n, n + 1], labelY),
    };
    expect(
      outsideProblems(story(0), bounds, parts),
      `${story(0)} = ${boxText(bounds)} should hold the old and new resting drawing and the entering bar and index label at both group offsets; misses`
    ).toEqual([]);
  });

  it.each(
    withRestNamed([
      { start: [50, 30], after: [] },
      { start: [50, 30], after: [light(0, 'accent')] },
      { start: SEVEN, after: [] },
      { start: SEVEN, after: [light(0, 'accent')] },
      { start: SEVEN, after: [light(0, 'accent'), light(1, 'compare'), light(2, 'pointer')] },
      { start: [...SEVEN, 5], after: [] },
      { start: FIFTEEN, after: [] },
      { start: FIFTEEN, after: [light(0, 'accent'), swap(0, 1)] },
    ])
  )('replaceRootWithLast on $start.length keys, $rest', ({ start, after }) => {
    const { producer, labelY, story } = drawThenPlayEachGroupAsOneSequence(start, [
      [lastToRoot, ...after],
    ]);
    const n = start.length;
    const bounds = producer.allRunners[0]?.bounds;
    const parts = {
      ...restingBoundsOf([n, n - 1]),
      ...barAtOffsetsFor('leaving', 0, start[0], [n, n - 1], labelY, 'rect'),
      ...barAtOffsetsFor('leaving', n - 1, start[n - 1], [n, n - 1], labelY, 'label'),
    };
    expect(
      outsideProblems(story(0), bounds, parts),
      `${story(0)} = ${boxText(bounds)} should hold the old and new resting drawing, the leaving root bar and the leaving index label ${n - 1} at both group offsets; misses`
    ).toEqual([]);
  });

  it.each([
    { step: onlyKey, start: [42] },
    { step: clear, start: SEVEN },
    { step: clear, start: FIFTEEN },
  ])('$step.what on $start.length keys frames the drawing that fades out', ({ step, start }) => {
    const { producer, story } = drawThenPlayEachGroupAsOneSequence(start, [[step]]);
    const bounds = producer.allRunners[0]?.bounds;
    expect(
      outsideProblems(story(0), bounds, restingBoundsOf([start.length])),
      `${story(0)} = ${boxText(bounds)} should hold the whole drawing before it fades; misses`
    ).toEqual([]);
  });
});

describe('the next sequence starts afresh', () => {
  const rounded = (b: DrawingBounds | null | undefined) =>
    b ? { x: round(b.x), y: round(b.y), width: round(b.width), height: round(b.height) } : b;

  it.each([
    { start: [50], first: [append(30), light(1, 'accent')], second: [light(1, null)], count: 2 },
    { start: SEVEN, first: [append(5)], second: [light(7, 'accent')], count: 8 },
    { start: SEVEN, first: [lastToRoot, light(0, 'accent')], second: [light(0, null)], count: 6 },
    { start: SEVEN, first: [lastToRoot], second: [swap(0, 2)], count: 6 },
  ])(
    'a plain sequence after a count-changing one on $start.length keys publishes restingBounds($count)',
    ({ start, first, second, count }) => {
      const { producer, story } = drawThenPlayEachGroupAsOneSequence(start, [first, second]);
      expect(
        rounded(producer.allRunners[1]?.bounds),
        `${story(1)} should be only this step's resting drawing, restingBounds(${count}) = ${boxText(restingBounds(count))}, not the previous sequence's union carried over`
      ).toEqual(rounded(restingBounds(count)));
    }
  );

  it.each(
    [
      { start: SEVEN, first: [lastToRoot] },
      { start: SEVEN, first: [lastToRoot, light(0, 'accent')] },
      { start: [50], first: [append(30)] },
      { start: [] as number[], first: [append(42)] },
      { start: SEVEN, first: [append(5), light(7, 'accent')] },
      { start: SEVEN, first: [clear] },
      { start: SEVEN, first: [light(1, 'accent')] },
      { start: SEVEN, first: [swap(1, 3)] },
    ].map((c) => ({ ...c, firstWhat: c.first.map((step) => step.what).join(', ') }))
  )(
    'a hold-only sequence after [$firstWhat] on $start.length keys publishes null bounds',
    ({ start, first }) => {
      const { producer, story } = drawThenPlayEachGroupAsOneSequence(start, [first, [holdOnly]]);
      const bounds = producer.allRunners[1]?.bounds;
      expect(
        producer.allRunners.length,
        `${story(1)}: want 2 published steps (the hold runner makes the second one), got ${producer.allRunners.length}`
      ).toBe(2);
      expect(
        bounds ?? null,
        `${story(1)} = ${boxText(bounds)} should be null: no heap method ran in it, so it must not repeat sequence 1's bounds ${boxText(producer.allRunners[0]?.bounds)}`
      ).toBeNull();
    }
  );

  it('a hold-only first sequence publishes null bounds', () => {
    const { producer, story } = drawThenPlayEachGroupAsOneSequence(SEVEN, [[holdOnly]]);
    const bounds = producer.allRunners[0]?.bounds;
    expect(bounds ?? null, `${story(0)} = ${boxText(bounds)} should be null`).toBeNull();
  });

  it('a heap method after a hold-only sequence publishes its own bounds again', () => {
    const { producer, story } = drawThenPlayEachGroupAsOneSequence(SEVEN, [
      [lastToRoot],
      [holdOnly],
      [light(0, 'accent')],
    ]);
    const bounds = producer.allRunners[2]?.bounds;
    expect(
      outsideProblems(story(2), bounds, { 'restingBounds(6)': restingBounds(6) as DrawingBounds }),
      `${story(2)} = ${boxText(bounds)} should frame the 6-key resting drawing; misses`
    ).toEqual([]);
  });
});
