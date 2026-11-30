// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HashSlot } from '@/Services/challenges/challenges';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import type VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  allShownValues,
  expectedValues,
  isDashed,
  K,
  normaliseColour,
  paintOf,
  pictureOf,
  play,
  resetCanvases,
  setUpHashTableEnvironment,
  show,
  slotElement,
  T,
  table,
  valueElement,
  wasmRun,
} from '@/test/hashTableVisualiser';
import {
  bucketRole,
  litRoles,
  pointerProblem,
  pointerShape,
  sampleTimeline,
  sortingPointerUnder,
  textPaintProblems,
  valueOpacity,
  wrapOpacity,
} from '@/test/hashTableLook';
import GraphicalHashTable from './data-structure/GraphicalHashTable';

/**
 * GraphicalHashTable's highlights and probe pointer, drawn with sorting's parts
 * (docs/hash-table.md, step R): whole buckets lit in canvasTheme colours at once, sorting's pointer
 * under the probed bucket moving in sorting's 300 ms straight moves, and keys fading in over svg.js's
 * default 400 ms. Needs `pnpm run challenges` first.
 */

setUpHashTableEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

describe('Sorting’s highlights and pointer', () => {
  /** 12 and 34 hash to 1; 23 was deleted from bucket 2. */
  const CHAIN_WITH_DEL = table({ 1: K(12), 2: T, 3: K(34) });
  const CHAIN = pictureOf(CHAIN_WITH_DEL);

  const run = (start: HashSlot[], op: 'insert' | 'search' | 'delete', key: number) => {
    const hashTable = new GraphicalHashTable();
    hashTable.loadSlots(start);
    const { steps } = wasmRun(start, { kind: op, key });
    return { controller: play(hashTable[op](key)), steps };
  };

  /** Seeks `controller` to stop `i` (controller.stepTimes[i]). */
  const at = (controller: VisualiserController, i: number) => {
    controller.seekTime(controller.stepTimes[i]);
    return controller;
  };

  it(`search(34) on ${CHAIN}: the probed bucket is lit compare with the pointer under it, then accent when found, and rewinding clears both`, () => {
    const { controller, steps } = run(CHAIN_WITH_DEL, 'search', 34);
    const name = `search(34) on ${CHAIN}`;
    expect(
      steps.map((s) => s.kind),
      `fixture check: wasm ${name} steps`
    ).toEqual(['computeHash', 'probe', 'probe', 'probe', 'found']);

    at(controller, 0);
    expect(litRoles(), `${name}, stop 0 (computeHash): lit buckets`).toEqual({});
    expect(pointerProblem(null), `${name}, stop 0 (computeHash): pointer`).toBe('');

    at(controller, 1);
    expect(litRoles(), `${name}, stop 1 (probe bucket 1): lit buckets`).toEqual({ 1: 'compare' });
    expect(pointerProblem(1), `${name}, stop 1 (probe bucket 1): pointer`).toBe('');

    at(controller, 2);
    expect(litRoles(), `${name}, stop 2 (probe the DEL in bucket 2): lit buckets`).toEqual({
      2: 'compare',
    });
    expect(isDashed(2), `${name}, stop 2: the lit DEL bucket keeps its dashed border`).toBe(true);
    expect(paintOf(valueElement(2), 'fill'), `${name}, stop 2: the lit DEL text is onAccent`).toBe(
      normaliseColour(canvasTheme.onAccent)
    );
    expect(pointerProblem(2), `${name}, stop 2 (probe bucket 2): pointer`).toBe('');

    at(controller, 3);
    expect(litRoles(), `${name}, stop 3 (probe bucket 3): bucket 2 goes back to idle`).toEqual({
      3: 'compare',
    });
    expect(isDashed(2), `${name}, stop 3: bucket 2 back to idle is still dashed`).toBe(true);
    expect(textPaintProblems(), `${name}, stop 3: key and number text colours`).toEqual([]);

    at(controller, 4);
    expect(litRoles(), `${name}, stop 4 (found in bucket 3): lit buckets`).toEqual({ 3: 'accent' });
    expect(pointerProblem(3), `${name}, stop 4 (found in bucket 3): pointer`).toBe('');

    controller.seekTime(0);
    expect(litRoles(), `${name}, seekTime(0) after playing: lit buckets`).toEqual({});
    expect(pointerProblem(null), `${name}, seekTime(0) after playing: pointer`).toBe('');
  });

  it.each([
    {
      what: 'adjacent probes, bucket 1 → 2',
      start: CHAIN_WITH_DEL,
      op: 'search' as const,
      key: 34,
      fromStop: 1,
      from: 1,
      to: 2,
    },
    {
      what: 'the wrap, bucket 10 → 0',
      start: table({ 10: K(10) }),
      op: 'insert' as const,
      key: 21,
      fromStop: 1,
      from: 10,
      to: 0,
    },
  ])(
    'the pointer makes sorting’s straight 300 ms move for $what',
    ({ start, op, key, fromStop, from, to }) => {
      const name = `${op}(${key}) on ${pictureOf(start)}, pointer from bucket ${from} (stop ${fromStop}) to bucket ${to} (stop ${fromStop + 1})`;
      const { controller } = run(start, op, key);
      at(controller, fromStop);
      expect(pointerProblem(from), `${name}: at stop ${fromStop}`).toBe('');
      const fromX = sortingPointerUnder(from).x;
      const toX = sortingPointerUnder(to).x;
      const samples = sampleTimeline(
        controller,
        controller.stepTimes[fromStop],
        controller.stepTimes[fromStop + 1],
        2,
        pointerShape
      );
      const missing = samples.filter((s) => s.value === null).map((s) => s.t);
      expect(missing, `${name}: times with no single [data-hash-pointer]`).toEqual([]);
      const lo = Math.min(fromX, toX) + 0.5;
      const hi = Math.max(fromX, toX) - 0.5;
      const moving = samples.filter((s) => s.value && s.value.x > lo && s.value.x < hi);
      expect(
        moving.length > 0,
        `${name}: sampled every 2 ms, the pointer should pass through x between ${fromX} and ${toX} (a straight move, not a jump); x seen ${show([...new Set(samples.map((s) => s.value?.x))])}`
      ).toBe(true);
      const span = moving.length ? moving[moving.length - 1].t - moving[0].t + 2 : 0;
      expect(
        span >= 200 && span <= 320,
        `${name}: the pointer should be between buckets for about 300 ms (sorting's movePointer, animate(300)); it was for ${span} ms`
      ).toBe(true);
      const ys = [...new Set(samples.map((s) => s.value?.y))];
      expect(
        ys,
        `${name}: the pointer should move in a straight line at y = textCy + 15 = ${sortingPointerUnder(to).y}`
      ).toEqual([sortingPointerUnder(to).y]);
      const xs = samples.map((s) => s.value?.x ?? NaN);
      const backwards = xs.findIndex(
        (x, i) => i > 0 && (to > from ? x < xs[i - 1] - 0.01 : x > xs[i - 1] + 0.01)
      );
      expect(
        backwards,
        `${name}: the pointer should only move towards bucket ${to}; it turned back at sample ${backwards} (x ${show(xs)})`
      ).toBe(-1);
      at(controller, fromStop + 1);
      expect(pointerProblem(to), `${name}: at stop ${fromStop + 1}`).toBe('');
    }
  );

  it(`highlights change at once, as sorting’s highlightItem does (search(34) on ${CHAIN}, probe bucket 1 → 2)`, () => {
    const { controller } = run(CHAIN_WITH_DEL, 'search', 34);
    const name = `search(34) on ${CHAIN}, from stop 1 to stop 2, sampled every 1 ms`;
    const idle = [canvasTheme.nodeFill, canvasTheme.ink].map(normaliseColour);
    const compare = normaliseColour(canvasTheme.compare);
    const samples = sampleTimeline(
      controller,
      controller.stepTimes[1],
      controller.stepTimes[2],
      1,
      () => ({
        b1: [bucketRole(1), paintOf(slotElement(1)?.querySelector('[data-hash-box]'), 'fill')],
        b2: [bucketRole(2), paintOf(slotElement(2)?.querySelector('[data-hash-box]'), 'fill')],
      })
    );
    (['b1', 'b2'] as const).forEach((bucket) => {
      const between = samples.filter(
        (s) => s.value[bucket][0] !== 'idle' && s.value[bucket][0] !== 'compare'
      );
      expect(
        between.length <= 1,
        `${name}: bucket ${bucket.slice(1)} should switch straight between idle (${show(idle)}) and compare (${compare}), with no fade; ${between.length} samples were in between, e.g. ${show(between.slice(0, 3))}`
      ).toBe(true);
    });
    expect(samples.at(-1)?.value.b2[0], `${name}: bucket 2 at the end of the step`).toBe('compare');
  });

  it(`insert(45) on ${CHAIN}: the first DEL is remembered in pointer colour while probing on, then placed in accent`, () => {
    const { controller, steps } = run(CHAIN_WITH_DEL, 'insert', 45);
    const name = `insert(45) on ${CHAIN}`;
    expect(
      steps.map((s) =>
        s.kind === 'probe' || s.kind === 'place' ? `${s.kind}@${s.index}` : s.kind
      ),
      `fixture check: wasm ${name} steps`
    ).toEqual(['computeHash', 'probe@1', 'probe@2', 'probe@3', 'probe@4', 'place@2']);
    at(controller, 2);
    expect(litRoles(), `${name}, stop 2 (probe the DEL in bucket 2): lit buckets`).toEqual({
      2: 'compare',
    });
    [3, 4].forEach((stop) => {
      at(controller, stop);
      expect(
        litRoles(),
        `${name}, stop ${stop} (probe bucket ${stop}): bucket 2 remembered in pointer, bucket ${stop} probed in compare`
      ).toEqual({ 2: 'pointer', [stop]: 'compare' });
      expect(textPaintProblems(), `${name}, stop ${stop}: key and number text colours`).toEqual([]);
      expect(pointerProblem(stop), `${name}, stop ${stop}: pointer`).toBe('');
    });
    controller.finish();
    expect(litRoles(), `${name}, after finish() (placed in bucket 2): lit buckets`).toEqual({
      2: 'accent',
    });
    expect(pointerProblem(2), `${name}, after finish(): pointer under bucket 2`).toBe('');
    expect(isDashed(2), `${name}, after finish(): bucket 2 holds 45, so its border is solid`).toBe(
      false
    );
    at(controller, 4);
    expect(
      litRoles(),
      `${name}, finish() then seekTime(stepTimes[4]): the remembered DEL comes back`
    ).toEqual({ 2: 'pointer', 4: 'compare' });
  });

  it(`insert(34) on ${CHAIN}: Already present lights bucket 3 in accent and forgets the remembered DEL`, () => {
    const { controller, steps } = run(CHAIN_WITH_DEL, 'insert', 34);
    const name = `insert(34) on ${CHAIN}`;
    expect(steps.at(-1)?.kind, `fixture check: wasm ${name} ends`).toBe('alreadyPresent');
    controller.finish();
    expect(litRoles(), `${name}, after finish(): lit buckets`).toEqual({ 3: 'accent' });
    expect(isDashed(2), `${name}, after finish(): bucket 2 is still a dashed DEL`).toBe(true);
    expect(allShownValues(), `${name}, after finish(): the table is unchanged`).toEqual(
      CHAIN_WITH_DEL.map(expectedValues)
    );
  });

  it('delete(12) on [-, 12, …]: the deleted bucket becomes a dashed DEL lit in danger', () => {
    const { controller } = run(table({ 1: K(12) }), 'delete', 12);
    const name = `delete(12) on ${pictureOf(table({ 1: K(12) }))}`;
    controller.finish();
    expect(litRoles(), `${name}, after finish(): lit buckets`).toEqual({ 1: 'danger' });
    expect(isDashed(1), `${name}, after finish(): bucket 1 is dashed`).toBe(true);
    expect(allShownValues()[1], `${name}, after finish(): bucket 1 text`).toEqual(['DEL']);
    expect(pointerProblem(1), `${name}, after finish(): pointer`).toBe('');
  });

  it('search(23) on [-, 12, …]: a miss ends with no bucket lit and the pointer hidden', () => {
    const { controller, steps } = run(table({ 1: K(12) }), 'search', 23);
    const name = `search(23) on ${pictureOf(table({ 1: K(12) }))}`;
    expect(steps.at(-1)?.kind, `fixture check: wasm ${name} ends`).toBe('notFound');
    controller.finish();
    expect(litRoles(), `${name}, after finish(): lit buckets`).toEqual({});
    expect(pointerProblem(null), `${name}, after finish(): pointer`).toBe('');
  });

  it('in the dark theme the probe is lit in the dark compare colour', () => {
    setCanvasTheme(canvasThemes.dark);
    const { controller } = run(CHAIN_WITH_DEL, 'search', 34);
    at(controller, 1);
    expect(
      litRoles(),
      `dark theme, search(34) on ${CHAIN}, stop 1: lit buckets (compare = ${canvasThemes.dark.compare})`
    ).toEqual({ 1: 'compare' });
  });

  it('insert(23) into an empty table: the key fades in over svg.js’s default 400 ms', () => {
    const { controller } = run(table(), 'insert', 23);
    const name =
      'insert(23) into an empty table, key text in bucket 1 between stop 1 (probe) and stop 2 (place)';
    const samples = sampleTimeline(
      controller,
      controller.stepTimes[1],
      controller.stepTimes[2],
      2,
      () => ({
        text: (valueElement(1)?.textContent ?? '').trim(),
        opacity: valueOpacity(1),
      })
    );
    const visible = samples.filter((s) => s.value.text === '23' && s.value.opacity > 0.001);
    const full = samples.find((s) => s.value.text === '23' && s.value.opacity >= 0.999);
    expect(
      visible.length > 0 && full !== undefined,
      `${name}: "23" should appear and reach opacity 1; samples ${show(samples.filter((_, i) => i % 25 === 0))}`
    ).toBe(true);
    const span = (full?.t ?? 0) - (visible[0]?.t ?? 0);
    expect(
      span >= 360 && span <= 440,
      `${name}: the fade from opacity 0 to 1 should take about 400 ms (svg.js animate() default); it took ${span} ms`
    ).toBe(true);
  });

  /** The share link s--1223xx34----------21: 32 % 11 = 10 holds 21, so insert(32) wraps to the empty bucket 0. */
  const wrappingInsert = () => {
    const start = table({ 1: K(12), 2: K(23), 3: T, 4: K(34), 10: K(21) });
    const name = `insert(32) on s--1223xx34----------21 ${pictureOf(start)}`;
    const { controller, steps } = run(start, 'insert', 32);
    expect(
      steps.map((s) =>
        s.kind === 'probe' || s.kind === 'place' ? `${s.kind}@${s.index}` : s.kind
      ),
      `fixture check: wasm ${name} steps`
    ).toEqual(['computeHash', 'probe@10', 'probe@0', 'place@0']);
    return { name, controller, stepTimes: controller.stepTimes };
  };

  it('the wrap arc starts fading in alongside the pointer’s 10 → 0 move, not after it', () => {
    const { name, controller, stepTimes } = wrappingInsert();
    const wrapFrom = stepTimes[1];
    const tenX = sortingPointerUnder(10).x;
    const zeroX = sortingPointerUnder(0).x;
    const moving = sampleTimeline(controller, wrapFrom, stepTimes[2], 5, pointerShape).filter(
      (s) => s.value !== null && s.value.x > zeroX + 0.5 && s.value.x < tenX - 0.5
    );
    expect(
      moving.length > 0,
      `${name}, stop 2 (probe bucket 0 after 10), playing from t=${wrapFrom} to ${stepTimes[2]} ms: the pointer should pass between bucket 10 (x ${tenX}) and bucket 0 (x ${zeroX})`
    ).toBe(true);
    const mid = moving[Math.floor(moving.length / 2)];
    controller.seekTime(mid.t);
    const fadingIn = wrapOpacity();
    expect(
      fadingIn > 0,
      `${name}, stop 2 (probe bucket 0 after 10), sampled at t=${mid.t} ms (${mid.t - wrapFrom} ms after stop 1 ended, pointer mid-move at x ${mid.value?.x}): [data-hash-wrap] opacity should already be above 0, fading in alongside the pointer's move from the step's start; got ${fadingIn}`
    ).toBe(true);
  });

  it('the wrap arc starts fading out as the step after the wrap starts', () => {
    const { name, controller, stepTimes } = wrappingInsert();
    const nextFrom = stepTimes[2];
    const sampled = Math.min(nextFrom + 25 + 150, stepTimes[3] - 1);
    controller.seekTime(sampled);
    const fadingOut = wrapOpacity();
    expect(
      fadingOut < 1,
      `${name}, stop 3 (place 32 in bucket 0, the step after the wrap), sampled at t=${sampled} ms (${sampled - nextFrom} ms after stop 2 ended): [data-hash-wrap] opacity should already be below 1, fading out from the step's start; got ${fadingOut}`
    ).toBe(true);
  });
});
