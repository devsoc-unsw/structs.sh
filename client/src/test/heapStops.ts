import { vi } from 'vitest';
import type { HeapOrder } from '@/Services/crumbs/crumbs';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { defaultSpeed } from '@/visualiser-src/common/constants';
import type VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { textCy } from '@/visualiser-src/sorting-visualiser/util/constants';
import { getCx, getX } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { treeSlot } from '@/visualiser-src/heap-visualiser/util/layout';
import GraphicalHeap from '@/visualiser-src/heap-visualiser/data-structure/GraphicalHeap';
import {
  all,
  barsGroupOffset,
  barsGroups,
  circleCentre,
  drawingProblems,
  isVisible,
  num,
  paint,
  pt,
  rectBox,
  round,
  show,
  textAnchor,
} from './heapScene';
import { type NamedCase, type Stop, type Tone, stopsFor, wasmHeapRun } from './heapRun';
import { litLook, restLook, seekTo, settle } from './heapTimeline';

const FRAME_MS = 1000 / 60;

export const heapHolding = (c: NamedCase) => {
  const heap = new GraphicalHeap();
  heap.loadState({ order: c.fromOrder, items: [...c.start] });
  return heap;
};

export const runOn = (heap: GraphicalHeap, c: NamedCase) => {
  if (c.op.kind === 'insert') return heap.insert(c.op.key);
  if (c.op.kind === 'pop') return heap.pop();
  return heap.rebuild(c.order);
};

/** Runs the case's operation on a fresh GraphicalHeap holding its start, beside the engine's answer. */
export const runCase = (c: NamedCase) => {
  const heap = heapHolding(c);
  const wasm = wasmHeapRun(c.order, c.start, c.op);
  const producer = runOn(heap, c);
  return { heap, wasm, producer, stops: stopsFor(c.op.kind, c.start, wasm.steps) };
};

const looksDrawnAtSlot = (i: number) => {
  const groups = barsGroups();
  const inBars = (el: Element) => groups.some((g) => g.contains(el));
  const offset = barsGroupOffset() ?? { x: NaN, y: NaN };
  const slot = pt(treeSlot(i));
  const texts = all('text').filter(isVisible);
  const circle = all('circle')
    .filter(isVisible)
    .find((c) => pt(circleCentre(c)) === slot);
  const label = texts.filter((t) => !inBars(t)).find((t) => pt(textAnchor(t)) === slot);
  const rect = all('rect')
    .filter(isVisible)
    .filter(inBars)
    .find((r) => round(rectBox(r).x) === round(getX(i) + offset.x));
  const number = texts
    .filter(inBars)
    .filter((t) => round(num(t, 'y')) === textCy)
    .find((t) => round(textAnchor(t).x) === round(getCx(i) + offset.x));
  return {
    circleFill: paint(circle, 'fill'),
    circleStroke: paint(circle, 'stroke'),
    nodeLabel: paint(label, 'fill'),
    rectFill: paint(rect, 'fill'),
    rectStroke: paint(rect, 'stroke'),
    number: paint(number, 'fill'),
  };
};

const TONES: Tone[] = ['accent', 'compare', 'pointer', 'danger'];

/** 'rest', a tone name, or the colours read when they match neither (both views at index i). */
const toneAt = (i: number): string => {
  const got = show(looksDrawnAtSlot(i));
  if (got === show(restLook(canvasTheme))) return 'rest';
  const tone = TONES.find((t) => got === show(litLook(canvasTheme[t], canvasTheme.onAccent)));
  return tone ?? `colours ${got}`;
};

const toneProblems = (tones: readonly (Tone | null)[]): string[] =>
  tones.flatMap((want, i) => {
    const got = toneAt(i);
    const name = want ?? 'rest';
    return got === name ? [] : [`index ${i}: want node and bar ${name}, got ${got}`];
  });

export const shownProblems = (items: readonly number[], tones: readonly (Tone | null)[]) => [
  ...drawingProblems(items),
  ...toneProblems(tones),
];

const stopName = (stop: Stop) =>
  `stop ${stop.index} ${show(stop.step)}, leaving ${show(stop.items)}`;

/**
 * At each controller.stepTimes[i], reached by seeking forward: the C line, the running counts and
 * the drawing (both views and their tones) for engine step i. Call inside withFrameClock.
 */
export const stopProblems = (controller: VisualiserController, stops: readonly Stop[]) => {
  const code = controller.code.split('\n');
  return stops.flatMap((stop) => {
    const t = controller.stepTimes[stop.index];
    seekTo(controller, t);
    const line = controller.currentLine;
    const counters = controller.countersAt(t);
    const issues = [
      line === stop.line
        ? ''
        : `currentLine ${line} "${code[(line ?? 0) - 1]?.trim()}", want line ${stop.line} "${code[stop.line - 1]?.trim()}"`,
      show(Object.keys(counters).sort()) === show(['comparisons', 'swaps']) &&
      counters.comparisons === stop.counters.comparisons &&
      counters.swaps === stop.counters.swaps
        ? ''
        : `countersAt(${t}) ${show(counters)}, want exactly ${show(stop.counters)}`,
      controller.counterAt(t) === stop.counters.comparisons
        ? ''
        : `counterAt(${t}) ${controller.counterAt(t)}, want the comparisons ${stop.counters.comparisons}`,
      ...shownProblems(stop.items, stop.tones),
    ].filter(Boolean);
    return issues.length ? [`${stopName(stop)} at t=${t}: ${issues.join('; ')}`] : [];
  });
};

/**
 * From time 0, stepForwards() once per stop, letting frames run until each press stops, checking
 * the drawing and tones there; then stepBackwards() back to 0, checking each earlier stop and the
 * start. Call inside withFrameClock.
 */
export const walkProblems = (
  controller: VisualiserController,
  start: readonly number[],
  stops: readonly Stop[]
) => {
  const { stepTimes } = controller;
  const limit = controller.duration / defaultSpeed + 5_000;
  const problems: string[] = [];
  const check = (where: string, items: readonly number[], tones: readonly (Tone | null)[]) => {
    const issues = shownProblems(items, tones);
    if (issues.length) problems.push(`${where}: ${issues.join('; ')}`);
  };
  seekTo(controller, 0);
  check(
    'at time 0 (the start, nothing lit)',
    start,
    start.map(() => null)
  );
  stops.forEach((stop) => {
    controller.stepForwards();
    for (let waited = 0; controller.stepping && waited < limit; waited += FRAME_MS) {
      vi.advanceTimersByTime(FRAME_MS);
    }
    settle();
    const at = controller.time;
    if (controller.stepping) problems.push(`stepForwards() press ${stop.index + 1} never stopped`);
    if (Math.abs(at - stepTimes[stop.index]) > 1)
      problems.push(
        `stepForwards() press ${stop.index + 1} stopped at ${at}, want stepTimes[${stop.index}] = ${stepTimes[stop.index]}`
      );
    check(
      `after stepForwards() press ${stop.index + 1}, ${stopName(stop)}`,
      stop.items,
      stop.tones
    );
  });
  for (let k = stops.length - 1; k >= 0; k -= 1) {
    controller.stepBackwards();
    settle();
    const before = k === 0 ? null : stops[k - 1];
    const want = k === 0 ? 0 : stepTimes[k - 1];
    if (Math.abs(controller.time - want) > 1)
      problems.push(
        `stepBackwards() from stop ${k} went to ${controller.time}, want ${k === 0 ? 'the start, 0' : `stepTimes[${k - 1}] = ${want}`}`
      );
    if (before) check(`stepBackwards() to ${stopName(before)}`, before.items, before.tones);
    else
      check(
        'stepBackwards() to time 0 (the start, nothing lit)',
        start,
        start.map(() => null)
      );
  }
  return problems;
};

export const restingShownProblems = (items: readonly number[]) =>
  shownProblems(
    items,
    items.map(() => null)
  );

export const stateOf = (heap: GraphicalHeap): { order: HeapOrder; items: number[] } => ({
  order: heap.order,
  items: heap.data,
});
