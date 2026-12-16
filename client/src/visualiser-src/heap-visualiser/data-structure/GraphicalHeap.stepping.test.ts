// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { HeapOp, HeapOrder } from '@/Services/crumbs/crumbs';
import type { RunnerInfo } from '@/visualiser-src/common/AnimationProducer';
import { getX } from '@/visualiser-src/sorting-visualiser/util/helpers';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { withFrameClock } from '@/test/hashTableVisualiser';
import {
  all,
  barsGroupOffset,
  barsGroups,
  boxText,
  circleCentre,
  isVisible,
  opacityOf,
  pt,
  rectBox,
  show,
} from '@/test/heapScene';
import {
  CASES,
  caseFor,
  ins,
  POP,
  REBUILD,
  setUpHeapWasmEnvironment,
  stopsFor,
  wasmHeapRun,
} from '@/test/heapRun';
import { restingShownProblems, runCase, stopProblems, walkProblems } from '@/test/heapStops';
import { playPaused, seekTo, settle, timelineOf } from '@/test/heapTimeline';
import type HeapAnimationProducer from '../animation-producer/HeapAnimationProducer';
import type { HeapState } from '../util/heapState';
import { barsOffset, stepFocus, treeSlot } from '../util/layout';

setUpHeapWasmEnvironment();

const timedSteps = (producer: HeapAnimationProducer): RunnerInfo[] =>
  producer.allRunners.filter((info) => info.isTimestamped);

const longestRunnerMs = (info: RunnerInfo | undefined) =>
  info ? Math.max(0, ...info.runners.map((r) => r.duration())) : NaN;

const WALKED_EVERY_STEP_KIND = (['max', 'min'] as const).flatMap((order) => {
  const rebuildOrder = order === 'max' ? 'min' : 'max';
  return [
    caseFor(order, 'insert', 'sifts to the root'),
    caseFor(order, 'insert', 'opening 7 keys'),
    caseFor(order, 'insert', 'full heap'),
    caseFor(order, 'pop', 'opening 7 keys'),
    caseFor(order, 'pop', '15 keys'),
    caseFor(order, 'pop', 'tie picks left'),
    caseFor(order, 'pop', 'one key'),
    caseFor(order, 'pop', 'empty heap'),
    caseFor(rebuildOrder, 'rebuild', '5 keys'),
    caseFor(rebuildOrder, 'rebuild', 'one key'),
    caseFor(rebuildOrder, 'rebuild', 'empty heap'),
  ];
});

describe('stepping forward and back', () => {
  it.each(WALKED_EVERY_STEP_KIND)(
    '$name: each stepForwards() stops at the next step with the drawing right, and stepBackwards() returns through each',
    (c) => {
      withFrameClock(() => {
        const { producer, stops } = runCase(c);
        const controller = playPaused(producer);
        expect(
          walkProblems(controller, c.start, stops),
          `${c.name} (${c.sig}): from time 0, one stepForwards() per engine step, then stepBackwards() to 0; the tree, the bars and the lit keys at each stop; stepTimes ${show(controller.stepTimes)}`
        ).toEqual([]);
      });
    }
  );
});

describe('the focus each step publishes', () => {
  it.each(CASES)('$name: focus is stepFocus(keys after the step, the indices it works on)', (c) => {
    const { producer, stops } = runCase(c);
    const timed = timedSteps(producer);
    expect(
      timed.length,
      `${c.name}: want one timestamped sequence in producer.allRunners per engine step (${stops.length}), got ${timed.length}`
    ).toBe(stops.length);
    const problems = stops.flatMap((stop) => {
      const { count, indices } = stop.stepFocusArgs;
      const want = stepFocus(count, indices);
      const got = timed[stop.index]?.focus;
      return boxText(got) === boxText(want)
        ? []
        : [
            `step ${stop.index} ${show(stop.step)}: focus ${boxText(got)}, want stepFocus(${count}, ${show(indices)}) = ${boxText(want)}`,
          ];
    });
    expect(problems, `${c.name}: allRunners[i].focus for each engine step i`).toEqual([]);
  });
});

describe('every step lasts long enough to read its code line', () => {
  it.each(CASES)('$name: every step lasts at least 400 ms', (c) => {
    const { producer, stops } = runCase(c);
    const timed = timedSteps(producer);
    const problems = stops.flatMap((stop) => {
      const ms = longestRunnerMs(timed[stop.index]);
      return ms >= 400 ? [] : [`step ${stop.index} ${show(stop.step)}: longest runner ${ms} ms`];
    });
    expect(
      problems,
      `${c.name} (${c.sig}): steps shorter than 400 ms, so their code line can't be read`
    ).toEqual([]);
  });
});

const isMidFade = (el: Element) => {
  const opacity = opacityOf(el);
  return opacity > 0.05 && opacity < 0.95;
};

const near = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;

const strictlyBetween = (value: number, a: number, b: number) =>
  value > Math.min(a, b) + 0.5 && value < Math.max(a, b) - 0.5;

const inBars = (el: Element) => barsGroups().some((g) => g.contains(el));

describe('real operations animate mid-step rather than jumping and holding', () => {
  it('append fades the new node in and slides the bars group mid-step', () => {
    withFrameClock(() => {
      const c = caseFor('max', 'insert', 'sifts to the root');
      const { producer, stops } = runCase(c);
      const idx = stops.findIndex((s) => s.step.kind === 'append');
      const timeline = timelineOf(producer);
      timeline.seek(timeline.during(idx, 0.4));
      const groupX = barsGroupOffset()?.x ?? NaN;
      const fromX = barsOffset(c.start.length).x;
      const toX = barsOffset(c.start.length + 1).x;
      expect(
        all('circle').filter(isMidFade).length,
        `${c.name} at 40% of append: expected a circle mid-fade, got opacities ${show(all('circle').map(opacityOf))}`
      ).toBeGreaterThanOrEqual(1);
      expect(
        strictlyBetween(groupX, fromX, toX),
        `${c.name} at 40% of append: bars group x ${groupX} should be between ${fromX} and ${toX}`
      ).toBe(true);
    });
  });

  it('swap keeps the exact swapped nodes and bars visible while moving between their endpoints', () => {
    withFrameClock(() => {
      const c = caseFor('max', 'insert', 'sifts to the root');
      const { producer, stops } = runCase(c);
      const idx = stops.findIndex((s) => s.step.kind === 'swap');
      const { step } = stops[idx];
      if (step.kind !== 'swap') throw new Error('expected swap step');
      const timeline = timelineOf(producer);
      timeline.seek(idx === 0 ? 0 : timeline.ends[idx - 1]);
      const offsetBefore = barsGroupOffset();
      expect(offsetBefore, `${c.name} before swap: [data-heap-bars] offset`).not.toBeNull();
      if (!offsetBefore) return;
      const tracked = [step.parent, step.child].map((slot) => {
        const resting = treeSlot(slot);
        const circle = all('circle').find((el) => isVisible(el) && near(circleCentre(el), resting));
        const restingBarX = getX(slot) + offsetBefore.x;
        const bar = all('rect').find(
          (r) => inBars(r) && isVisible(r) && Math.abs(rectBox(r).x - restingBarX) < 0.5
        );
        expect(circle, `${c.name} before swap: visible circle at slot ${slot}`).toBeDefined();
        expect(bar, `${c.name} before swap: visible bar at slot ${slot}`).toBeDefined();
        if (!circle || !bar) {
          throw new Error(`missing visible circle or bar at slot ${slot} before swap`);
        }
        return { slot, circle, bar };
      });

      timeline.seek(timeline.during(idx, 0.4));
      const offset = barsGroupOffset();
      expect(offset, `${c.name} at 40% of swap: [data-heap-bars] offset`).not.toBeNull();
      if (!offset) return;
      const count = stops[idx].items.length;
      const [parentSlot, childSlot] = [treeSlot(step.parent), treeSlot(step.child)];
      const restingSlots = Array.from({ length: count }, (_, i) => treeSlot(i));
      const [parentBarX, childBarX] = [getX(step.parent) + offset.x, getX(step.child) + offset.x];
      const restingBarXs = Array.from({ length: count }, (_, i) => getX(i) + offset.x);

      tracked.forEach(({ slot, circle, bar }) => {
        const pos = circleCentre(circle);
        expect(
          isVisible(circle) &&
            strictlyBetween(pos.x, parentSlot.x, childSlot.x) &&
            strictlyBetween(pos.y, parentSlot.y, childSlot.y) &&
            !restingSlots.some((s) => near(pos, s)),
          `${c.name} at 40% of swap(${step.parent}, ${step.child}): slot ${slot}'s circle (opacity ${opacityOf(circle)}) at ${pt(pos)} should stay visible strictly between ${pt(parentSlot)} and ${pt(childSlot)} and off resting slots`
        ).toBe(true);
        const barX = rectBox(bar).x;
        expect(
          isVisible(bar) &&
            strictlyBetween(barX, parentBarX, childBarX) &&
            !restingBarXs.some((rx) => Math.abs(barX - rx) < 0.5),
          `${c.name} at 40% of swap(${step.parent}, ${step.child}): slot ${slot}'s bar (opacity ${opacityOf(bar)}) at x=${barX} should stay visible strictly between x=${parentBarX} and x=${childBarX} and off resting slots`
        ).toBe(true);
      });
    });
  });

  it('moveLastToRoot fades the root, slides the last key toward the root, and slides the bars group mid-step', () => {
    withFrameClock(() => {
      const c = caseFor('max', 'pop', 'opening 7 keys');
      const { producer, stops } = runCase(c);
      const idx = stops.findIndex((s) => s.step.kind === 'moveLastToRoot');
      const timeline = timelineOf(producer);
      timeline.seek(timeline.during(idx, 0.4));
      const resting = c.start.map((_, i) => treeSlot(i));
      const circles = all('circle').filter(isVisible).map(circleCentre);
      const inFlight = circles.filter((p) => !resting.some((slot) => near(p, slot)));
      expect(
        inFlight.length,
        `${c.name} at 40% of moveLastToRoot: expected a moving circle off resting slots, got ${show(circles.map(pt))}`
      ).toBeGreaterThanOrEqual(1);
      expect(
        all('circle').filter(isMidFade).length,
        `${c.name} at 40% of moveLastToRoot: expected old root circle mid-fade, got opacities ${show(all('circle').map(opacityOf))}`
      ).toBeGreaterThanOrEqual(1);
      const groupX = barsGroupOffset()?.x ?? NaN;
      const fromX = barsOffset(c.start.length).x;
      const toX = barsOffset(c.start.length - 1).x;
      expect(
        strictlyBetween(groupX, fromX, toX),
        `${c.name} at 40% of moveLastToRoot: bars group x ${groupX} should be between ${fromX} and ${toX}`
      ).toBe(true);
    });
  });

  it('poppedLast fades the sole circle and bar rect mid-step', () => {
    withFrameClock(() => {
      const c = caseFor('max', 'pop', 'one key');
      const { producer, stops } = runCase(c);
      const idx = stops.findIndex((s) => s.step.kind === 'poppedLast');
      const timeline = timelineOf(producer);
      timeline.seek(timeline.during(idx, 0.4));
      expect(
        all('circle').filter(isMidFade).length,
        `${c.name} at 40% of poppedLast: circle opacities ${show(all('circle').map(opacityOf))}`
      ).toBe(1);
      expect(
        all('rect').filter((r) => inBars(r) && isMidFade(r)).length,
        `${c.name} at 40% of poppedLast: bar opacities ${show(all('rect').filter(inBars).map(opacityOf))}`
      ).toBe(1);
    });
  });

  it('startRebuild fades all initial circles and bar rects mid-step', () => {
    withFrameClock(() => {
      const c = caseFor('min', 'rebuild', '5 keys');
      const { producer, stops } = runCase(c);
      const idx = stops.findIndex((s) => s.step.kind === 'startRebuild');
      const timeline = timelineOf(producer);
      timeline.seek(timeline.during(idx, 0.4));
      expect(
        all('circle').filter(isMidFade).length,
        `${c.name} at 40% of startRebuild: expected ${c.start.length} circles mid-fade, got opacities ${show(all('circle').map(opacityOf))}`
      ).toBe(c.start.length);
      expect(
        all('rect').filter((r) => inBars(r) && isMidFade(r)).length,
        `${c.name} at 40% of startRebuild: expected ${c.start.length} bar rects mid-fade, got opacities ${show(all('rect').filter(inBars).map(opacityOf))}`
      ).toBe(c.start.length);
    });
  });
});

const DRAWS_NOTHING = [
  ...(['max', 'min'] as const).flatMap((order) => {
    const rebuildTo = order === 'max' ? 'min' : 'max';
    return [
      { c: caseFor(order, 'insert', 'full heap'), kind: 'heapFull' },
      { c: caseFor(order, 'pop', 'empty heap'), kind: 'empty' },
      { c: caseFor(order, 'pop', 'two keys'), kind: 'settled' },
      { c: caseFor(rebuildTo, 'rebuild', 'empty heap'), kind: 'startRebuild' },
    ];
  }),
  ...CASES.filter((c) => c.op.kind === 'rebuild').map((c) => ({ c, kind: 'rebuilt' })),
];

describe('a step that draws nothing holds for exactly 400 ms', () => {
  it.each(DRAWS_NOTHING)('$c.name ($c.sig): the $kind step', ({ c, kind }) => {
    const { producer, wasm } = runCase(c);
    const index = wasm.steps.findIndex((step) => step.kind === kind);
    expect(index, `${c.name}: the engine's steps ${c.sig} should include ${kind}`).not.toBe(-1);
    const ms = longestRunnerMs(timedSteps(producer)[index]);
    expect(
      ms,
      `${c.name} (${c.sig}): step ${index} ${show(wasm.steps[index])} lights and moves nothing, so its longest runner should be the 400 ms hold, got ${ms} ms`
    ).toBe(400);
  });
});

type Op = { command: string; args: string[]; op: HeapOp; order: (o: HeapOrder) => HeapOrder };
const OPS: Op[] = [
  { command: 'insert', args: ['50'], op: ins(50), order: (o) => o },
  { command: 'pop', args: [], op: POP, order: (o) => o },
  { command: 'switchToMin', args: [], op: REBUILD, order: () => 'min' },
  { command: 'insert', args: ['5'], op: ins(5), order: (o) => o },
  { command: 'pop', args: [], op: POP, order: (o) => o },
  { command: 'switchToMax', args: [], op: REBUILD, order: () => 'max' },
  { command: 'pop', args: [], op: POP, order: (o) => o },
];

const SEVEN_OPERATIONS_TIMEOUT_MS = 30_000;

describe('operations one after another from the 7-key opening heap', () => {
  it.each([1, 2, 3])(
    'generate() (run %i), then insert, pop, switchToMin, insert, pop, switchToMax, pop through doOperation',
    () => {
      withFrameClock(() => {
        const controller = new VisualiserController('Heaps');
        const state = () => controller.snapshotState() as HeapState;
        controller.generateDataStructure();
        const opening = state();
        expect(
          { order: opening.order, count: opening.items.length },
          `generateDataStructure(): want a 7-key max-heap, got ${show(opening)}`
        ).toEqual({ order: 'max', count: 7 });
        expect(
          restingShownProblems(opening.items),
          `generateDataStructure() gave ${show(opening)}: the drawing at rest`
        ).toEqual([]);
        let story = `generate() gave ${show(opening)}`;
        OPS.forEach(({ command, args, op, order }) => {
          const before = state();
          const after = order(before.order);
          const wasm = wasmHeapRun(after, before.items, op);
          story = `${story}, then ${command}(${args.join(', ')})`;
          expect(
            controller.doOperation(command, () => {}, ...args),
            `${story} should succeed (return '')`
          ).toBe('');
          controller.pause();
          seekTo(controller, 0);
          expect(
            restingShownProblems(before.items),
            `${story}, at time 0: the heap before it, ${show(before.items)}, at rest`
          ).toEqual([]);
          expect(
            stopProblems(controller, stopsFor(op.kind, before.items, wasm.steps)),
            `${story}: at each stop`
          ).toEqual([]);
          controller.finish();
          settle();
          expect(state(), `${story}: order and data after it`).toEqual({
            order: after,
            items: wasm.items,
          });
          expect(
            restingShownProblems(wasm.items),
            `${story}, after finish(): the engine's ${show(wasm.items)} at rest`
          ).toEqual([]);
        });
      });
    },
    SEVEN_OPERATIONS_TIMEOUT_MS
  );
});
