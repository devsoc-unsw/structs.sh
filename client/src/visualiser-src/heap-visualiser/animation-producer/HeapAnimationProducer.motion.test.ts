// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { getX, getY } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { withFrameClock } from '@/test/hashTableVisualiser';
import {
  FIFTEEN,
  SEVEN,
  all,
  barsGroupOffset,
  circleCentre,
  domOf,
  edgeText,
  isHidden,
  isVisible,
  layeringProblems,
  lineText,
  opacityOf,
  pt,
  rectBox,
  restingProblems,
  setUpHeapEnvironment,
  show,
} from '@/test/heapScene';
import { timelineOf } from '@/test/heapTimeline';
import { barsOffset, treeSlot } from '../util/layout';
import { drawHeap } from '../data-structure/heapScene';
import HeapAnimationProducer from './HeapAnimationProducer';

setUpHeapEnvironment();

type Scene = ReturnType<typeof drawHeap>;
const FRACTIONS = [0.25, 0.5, 0.75];
/** svg.js 3's default easing, '>' (defaults.timeline.ease), at linear progress f. */
const defaultEase = (f: number) => Math.sin((f * Math.PI) / 2);
const swapped = (items: readonly number[], a: number, b: number) =>
  items.map((k, i) => (i === a ? items[b] : i === b ? items[a] : k));
const near = (p: { x: number; y: number }, q: { x: number; y: number }) =>
  Math.abs(p.x - q.x) < 0.05 && Math.abs(p.y - q.y) < 0.05;
const lerp = (p: { x: number; y: number }, q: { x: number; y: number }, t: number) => ({
  x: p.x + (q.x - p.x) * t,
  y: p.y + (q.y - p.y) * t,
});

const playAsOneStep = (items: number[], act: (p: HeapAnimationProducer, s: Scene) => void) => {
  const scene = drawHeap(items);
  const producer = new HeapAnimationProducer();
  act(producer, scene);
  producer.finishSequence();
  return { scene, timeline: timelineOf(producer) };
};

const visibleEdges = () => all('line').filter(isVisible).map(lineText).sort();
const halfShownEdges = () =>
  all('line')
    .filter((l) => !isVisible(l) && !isHidden(l))
    .map((l) => `${lineText(l)} opacity ${opacityOf(l)}`);

describe('after each method has played', () => {
  it.each([
    { items: [] as number[], key: 42 },
    { items: [50], key: 30 },
    { items: [50, 30], key: 40 },
    { items: SEVEN, key: 5 },
    { items: FIFTEEN.slice(0, 14), key: 5 },
  ])('appendKey($key) onto $items', ({ items, key }) => {
    withFrameClock(() => {
      const { scene, timeline } = playAsOneStep(items, (p, s) => p.appendKey(s, key));
      timeline.seek(timeline.controller.duration);
      const want = [...items, key];
      const label = `drawHeap(${show(items)}), appendKey(${key}), played to the end`;
      expect(restingProblems(scene, want), `${label}: problems`).toEqual([]);
      expect(layeringProblems(), `${label}: layering problems`).toEqual([]);
    });
  });

  it.each([
    { items: SEVEN, a: 1, b: 3 },
    { items: SEVEN, a: 0, b: 2 },
    { items: SEVEN, a: 2, b: 5 },
    { items: FIFTEEN, a: 0, b: 1 },
    { items: FIFTEEN, a: 6, b: 14 },
    { items: FIFTEEN, a: 3, b: 7 },
  ])('swapKeys($a, $b) on $items.length keys', ({ items, a, b }) => {
    withFrameClock(() => {
      const { scene, timeline } = playAsOneStep(items, (p, s) => p.swapKeys(s, a, b));
      timeline.seek(timeline.controller.duration);
      const label = `drawHeap(${show(items)}), swapKeys(${a}, ${b}), played to the end`;
      expect(restingProblems(scene, swapped(items, a, b)), `${label}: problems`).toEqual([]);
    });
  });

  it.each([{ items: [50, 30] }, { items: SEVEN }, { items: [...SEVEN, 5] }, { items: FIFTEEN }])(
    'replaceRootWithLast on $items',
    ({ items }) => {
      withFrameClock(() => {
        const { scene, timeline } = playAsOneStep(items, (p, s) => p.replaceRootWithLast(s));
        timeline.seek(timeline.controller.duration);
        const want = [items[items.length - 1], ...items.slice(1, -1)];
        const label = `drawHeap(${show(items)}), replaceRootWithLast, played to the end (want ${show(want)})`;
        expect(restingProblems(scene, want), `${label}: problems`).toEqual([]);
        expect(layeringProblems(), `${label}: layering problems`).toEqual([]);
      });
    }
  );

  it('removeOnlyKey on [42] leaves nothing visible', () => {
    withFrameClock(() => {
      const { scene, timeline } = playAsOneStep([42], (p, s) => p.removeOnlyKey(s));
      timeline.seek(timeline.controller.duration);
      expect(
        restingProblems(scene, []),
        'drawHeap([42]), removeOnlyKey, played to the end: problems'
      ).toEqual([]);
    });
  });

  it.each([{ items: [42] }, { items: SEVEN }, { items: FIFTEEN }])(
    'clearScene on $items empties the scene, and appendKey builds on it',
    ({ items }) => {
      withFrameClock(() => {
        const { scene, timeline } = playAsOneStep(items, (p, s) => p.clearScene(s));
        timeline.seek(timeline.controller.duration);
        const label = `drawHeap(${show(items)}), clearScene, played to the end`;
        expect(restingProblems(scene, []), `${label}: problems`).toEqual([]);
        const producer = new HeapAnimationProducer();
        producer.appendKey(scene, 7);
        producer.finishSequence();
        producer.appendKey(scene, 3);
        producer.finishSequence();
        const next = timelineOf(producer);
        next.seek(next.controller.duration);
        expect(
          restingProblems(scene, [7, 3]),
          `${label}, then appendKey(7) and appendKey(3) on the same scene, played: problems`
        ).toEqual([]);
      });
    }
  );
});

describe('while a swap plays', () => {
  it.each([
    { items: SEVEN, a: 1, b: 3 },
    { items: SEVEN, a: 0, b: 2 },
    { items: FIFTEEN, a: 0, b: 1 },
    { items: FIFTEEN, a: 6, b: 14 },
  ])(
    'swapKeys($a, $b) on $items.length keys: edges stay put, keys move in straight lines',
    ({ items, a, b }) => {
      withFrameClock(() => {
        const scene = drawHeap(items);
        const before = visibleEdges();
        const [na, nb, ba, bb] = [scene.nodes[a], scene.nodes[b], scene.bars[a], scene.bars[b]];
        const producer = new HeapAnimationProducer();
        producer.swapKeys(scene, a, b);
        producer.finishSequence();
        const timeline = timelineOf(producer);
        const offset = barsOffset(items.length);
        FRACTIONS.forEach((f) => {
          timeline.seek(timeline.during(0, f));
          const label = `drawHeap(${show(items)}), swapKeys(${a}, ${b}) at ${f * 100}% of the step`;
          expect(visibleEdges(), `${label}: visible edges should be exactly those before`).toEqual(
            before
          );
          expect(halfShownEdges(), `${label}: edges part-way faded`).toEqual([]);
          const e = defaultEase(f);
          [
            { node: na, bar: ba, from: a, to: b, key: items[a] },
            { node: nb, bar: bb, from: b, to: a, key: items[b] },
          ].forEach(({ node, bar, from, to, key }) => {
            const want = lerp(treeSlot(from), treeSlot(to), e);
            const got = circleCentre(domOf(node.nodeTarget));
            expect(
              near(got, want),
              `${label}: key ${key}'s circle at ${pt(got)}, want ${pt(want)} on the straight line slot ${from} -> ${to} with svg.js's default easing`
            ).toBe(true);
            const rect = rectBox(domOf(bar.boxTarget));
            const wantRect = {
              x: getX(from) + (getX(to) - getX(from)) * e + offset.x,
              y: getY(key) + offset.y,
            };
            expect(
              near(rect, wantRect),
              `${label}: key ${key}'s bar top-left at ${pt(rect)}, want ${pt(wantRect)} sliding along the row from index ${from} to ${to}`
            ).toBe(true);
          });
        });
      });
    }
  );
});

describe('while replaceRootWithLast plays', () => {
  it('on SEVEN: root edges stay, the edge into slot 6 fades where it stands, the last key slides to the root', () => {
    withFrameClock(() => {
      const items = SEVEN;
      const scene = drawHeap(items);
      const [last, lastBar] = [scene.nodes[6], scene.bars[6]];
      const intoLast = domOf(scene.nodes[2].rightLineTarget);
      const intoLastAt = lineText(intoLast);
      const producer = new HeapAnimationProducer();
      producer.replaceRootWithLast(scene);
      producer.finishSequence();
      const timeline = timelineOf(producer);
      const [from, to] = [barsOffset(7), barsOffset(6)];
      FRACTIONS.forEach((f) => {
        timeline.seek(timeline.during(0, f));
        const label = `drawHeap(SEVEN), replaceRootWithLast at ${f * 100}% of the step`;
        const shown = visibleEdges();
        [
          [0, 1],
          [0, 2],
          [1, 3],
          [1, 4],
          [2, 5],
        ].forEach(([p, c]) => {
          expect(
            shown.includes(edgeText(p, c)),
            `${label}: edge slot ${p} -> ${c} should stay visible and in place; visible ${show(shown)}`
          ).toBe(true);
        });
        expect(
          lineText(intoLast),
          `${label}: the edge into slot 6 should fade where it stands`
        ).toBe(intoLastAt);
        const e = defaultEase(f);
        const want = lerp(treeSlot(6), treeSlot(0), e);
        const got = circleCentre(domOf(last.nodeTarget));
        expect(
          near(got, want),
          `${label}: key ${items[6]}'s circle at ${pt(got)}, want ${pt(want)} on the straight line slot 6 -> 0 with the default easing`
        ).toBe(true);
        const offset = lerp(from, to, e);
        const groupAt = barsGroupOffset();
        expect(
          groupAt !== null && near(groupAt, offset),
          `${label}: [data-heap-bars] translate ${groupAt && pt(groupAt)}, want ${pt(offset)} sliding from barsOffset(7) to barsOffset(6) with the default easing`
        ).toBe(true);
        const rect = rectBox(domOf(lastBar.boxTarget));
        const wantRect = {
          x: getX(6) + (getX(0) - getX(6)) * e + offset.x,
          y: getY(items[6]) + offset.y,
        };
        expect(
          near(rect, wantRect),
          `${label}: key ${items[6]}'s bar top-left at ${pt(rect)}, want ${pt(wantRect)} sliding along the row to index 0 while the group slides`
        ).toBe(true);
      });
      timeline.seek(timeline.controller.duration);
      expect(
        isHidden(intoLast) && lineText(intoLast) === intoLastAt,
        `drawHeap(SEVEN), replaceRootWithLast at the end: edge into slot 6 opacity ${opacityOf(intoLast)} at ${lineText(intoLast)}, want 0 at ${intoLastAt}`
      ).toBe(true);
    });
  });
});

describe('while appendKey plays', () => {
  it('appendKey(5) onto SEVEN: the node fades in at slot 7, its parent edge in place, the group slides', () => {
    withFrameClock(() => {
      const scene = drawHeap(SEVEN);
      const producer = new HeapAnimationProducer();
      producer.appendKey(scene, 5);
      producer.finishSequence();
      const added = scene.nodes[7];
      const parentEdge = domOf(scene.nodes[3].leftLineTarget);
      const timeline = timelineOf(producer);
      const [from, to] = [barsOffset(7), barsOffset(8)];
      FRACTIONS.forEach((f) => {
        timeline.seek(timeline.during(0, f));
        const label = `drawHeap(SEVEN), appendKey(5) at ${f * 100}% of the step`;
        const got = added ? circleCentre(domOf(added.nodeTarget)) : { x: NaN, y: NaN };
        expect(
          near(got, treeSlot(7)),
          `${label}: new node's circle at ${pt(got)}, want it fading in at slot 7 ${pt(treeSlot(7))}`
        ).toBe(true);
        expect(
          lineText(parentEdge),
          `${label}: slot 3's left edge (to the new node) should already be plotted to slot 7`
        ).toBe(edgeText(3, 7));
        const offset = lerp(from, to, defaultEase(f));
        const groupAt = barsGroupOffset();
        expect(
          groupAt !== null && near(groupAt, offset),
          `${label}: [data-heap-bars] translate ${groupAt && pt(groupAt)}, want ${pt(offset)} sliding from barsOffset(7) to barsOffset(8) with the default easing`
        ).toBe(true);
      });
    });
  });
});
