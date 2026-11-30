import { Animator } from '@svgdotjs/svg.js';
import { beforeAll, vi } from 'vitest';
import {
  loadChallenges,
  runHashTableStepLog,
  type HashOp,
  type HashRunResult,
  type HashSlot,
} from '@/Services/challenges/challenges';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { nodeWidth } from '@/visualiser-src/common/settings';
import {
  CODE_CANVAS,
  CODE_CONTAINER,
  VISUALISER_CANVAS,
  defaultSpeed,
  strokeWidth,
} from '@/visualiser-src/common/constants';
import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { getX } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { textCy } from '@/visualiser-src/sorting-visualiser/util/constants';
import { setUpParityEnvironment } from './sortingParity';
import { stubSvgLayout } from './svgLayout';

/**
 * Shared helpers for the hash table visualiser tests. They read the drawing only through the
 * `data-hash-*` attributes the visualiser promises (docs/hash-table.md, step R): per bucket a
 * `[data-hash-slot="i"]` group holding the `[data-hash-box]` rect, the `[data-hash-value]` key text
 * and the `[data-hash-index]` number text; one `[data-hash-pointer]` polygon (sorting's pointer);
 * and `[data-hash-wrap]` for the 10 → 0 wrap arc. Colours are read against `canvasTheme`.
 */

export const CAPACITY = 11;

export const show = (value: unknown) => JSON.stringify(value);

/** Loads the real challenges.wasm (built by `pnpm run challenges`) before any test in the file. */
export const setUpHashTableEnvironment = () => {
  setUpParityEnvironment();
  stubSvgLayout();
  beforeAll(async () => {
    await loadChallenges();
  });
};

export const resetCanvases = () => {
  const visualiserId = VISUALISER_CANVAS.replace(/^#/, '');
  const codeId = CODE_CANVAS.replace(/^#/, '');
  document.body.innerHTML = `<svg id="${visualiserId}"></svg><svg id="${codeId}"></svg><div id="${CODE_CONTAINER}"></div>`;
};

export const E: HashSlot = { kind: 'empty' };
export const T: HashSlot = { kind: 'tombstone' };
export const K = (key: number): HashSlot => ({ kind: 'occupied', key });

/** An 11-slot table, empty except for `filled` (index → slot). */
export const table = (filled: Record<number, HashSlot> = {}): HashSlot[] =>
  Array.from({ length: CAPACITY }, (_, i) => filled[i] ?? E);

/** Short text for a table: `[-, DEL, 14, ...]`. */
export const pictureOf = (slots: readonly HashSlot[]) =>
  `[${slots.map((s) => (s.kind === 'empty' ? '-' : s.kind === 'tombstone' ? 'DEL' : s.key)).join(', ')}]`;

/** The wasm's answer for one operation on `slots`: the reference every visualiser check uses. */
export const wasmRun = (slots: readonly HashSlot[], op: HashOp): HashRunResult =>
  runHashTableStepLog({ capacity: CAPACITY, slots: [...slots], op });

/** Inserts `keys` in order into an empty table through the wasm. */
export const wasmLoad = (keys: readonly number[]): HashSlot[] =>
  keys.reduce<HashSlot[]>((slots, key) => wasmRun(slots, { kind: 'insert', key }).slots, table());

export const canvasElement = (): Element => {
  const canvas = document.querySelector(getCanvasTarget().canvas);
  if (!canvas) throw new Error(`test setup: no canvas ${getCanvasTarget().canvas}`);
  return canvas;
};

export const canvasMarkup = () => canvasElement().outerHTML.toLowerCase();

export const slotElements = () => Array.from(canvasElement().querySelectorAll('[data-hash-slot]'));

export const slotElement = (index: number) =>
  canvasElement().querySelector(`[data-hash-slot="${index}"]`);

const hiddenItself = (el: Element) => {
  const style = el.getAttribute('style') ?? '';
  const styleOpacity = style.match(/(?:^|;)\s*opacity\s*:\s*([\d.]+)/);
  const opacity = el.getAttribute('opacity');
  return (
    (opacity !== null && Number(opacity) < 0.5) ||
    (styleOpacity !== null && Number(styleOpacity[1]) < 0.5) ||
    /display\s*:\s*none/.test(style) ||
    /visibility\s*:\s*hidden/.test(style) ||
    el.getAttribute('display') === 'none' ||
    el.getAttribute('visibility') === 'hidden'
  );
};

/** Whether `el` is in the canvas and neither it nor an ancestor is hidden (opacity < 0.5, display none, visibility hidden). */
export const isShown = (el: Element | null) => {
  const canvas = canvasElement();
  if (!el || !canvas.contains(el)) return false;
  for (let node: Element | null = el; node && node !== canvas; node = node.parentElement) {
    if (hiddenItself(node)) return false;
  }
  return true;
};

/** The non-blank texts of the shown `[data-hash-value]` elements in bucket `index`. */
export const shownValues = (index: number): string[] => {
  const slot = slotElement(index);
  if (!slot) return [`<no [data-hash-slot="${index}"]>`];
  return Array.from(slot.querySelectorAll('[data-hash-value]'))
    .filter(isShown)
    .map((el) => (el.textContent ?? '').trim())
    .filter((text) => text !== '');
};

/** What bucket `slot` should show: nothing when empty, the key, or `DEL`. */
export const expectedValues = (slot: HashSlot): string[] =>
  slot.kind === 'empty' ? [] : slot.kind === 'tombstone' ? ['DEL'] : [String(slot.key)];

/** Every bucket's shown values, for comparing against `slots.map(expectedValues)`. */
export const allShownValues = () => Array.from({ length: CAPACITY }, (_, i) => shownValues(i));

/** Bucket `index`'s rect: `[data-hash-slot="index"] [data-hash-box]`. */
export const boxElement = (index: number) =>
  slotElement(index)?.querySelector('[data-hash-box]') ?? null;

/** Bucket `index`'s key text (a key, `DEL`, or empty): `[data-hash-slot="index"] [data-hash-value]`. */
export const valueElement = (index: number) =>
  slotElement(index)?.querySelector('[data-hash-value]') ?? null;

/** Bucket `index`'s number text under it: `[data-hash-slot="index"] [data-hash-index]`. */
export const indexElement = (index: number) =>
  slotElement(index)?.querySelector('[data-hash-index]') ?? null;

/** An inline style property's value, e.g. styleValue(el, 'fill'), or undefined. */
export const styleValue = (el: Element, name: string) =>
  (el.getAttribute('style') ?? '').match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`))?.[1];

/** A colour as lower-case #rrggbb, whether written #RGB, #RRGGBB or rgb(r, g, b). */
export const normaliseColour = (value: string | null | undefined) => {
  const text = (value ?? '').trim().toLowerCase();
  const rgb = text.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
  if (rgb) {
    return `#${rgb
      .slice(1, 4)
      .map((n) => Number(n).toString(16).padStart(2, '0'))
      .join('')}`;
  }
  const short = text.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : text;
};

/** The `fill` or `stroke` an element is painted with (its style wins over its attribute), normalised. */
export const paintOf = (el: Element | null | undefined, name: 'fill' | 'stroke') =>
  el ? normaliseColour(styleValue(el, name) ?? el.getAttribute(name)) : '<missing element>';

/** Whether bucket `index`'s `[data-hash-box]` is shown with a dashed stroke. */
export const isDashed = (index: number) => {
  const box = boxElement(index);
  if (!box || !isShown(box)) return false;
  const dash = (styleValue(box, 'stroke-dasharray') ?? box.getAttribute('stroke-dasharray') ?? '')
    .trim()
    .toLowerCase();
  return dash !== '' && dash !== 'none' && !/^0(\s*,?\s*0)*$/.test(dash);
};

/** What bucket `index` shows: its value texts and whether its box is dashed. */
export const slotLook = (index: number) => ({
  values: shownValues(index),
  dashed: isDashed(index),
});

export const wrapShown = () => isShown(canvasElement().querySelector('[data-hash-wrap]'));

const translationOf = (el: Element) => {
  const transform = el.getAttribute('transform') ?? '';
  const matrix = transform.match(/matrix\(([^)]+)\)/);
  if (matrix) {
    const parts = matrix[1].split(/[\s,]+/).map(Number);
    return { x: parts[4] ?? 0, y: parts[5] ?? 0 };
  }
  const translate = transform.match(/translate\(\s*([-\d.e]+)(?:[\s,]+([-\d.e]+))?\s*\)/);
  return translate ? { x: Number(translate[1]), y: Number(translate[2] ?? 0) } : { x: 0, y: 0 };
};

/** The sum of the translate/matrix shifts on `el` and its ancestors up to the canvas. */
export const shiftOf = (el: Element) => {
  const canvas = canvasElement();
  const shift = { x: 0, y: 0 };
  for (let node: Element | null = el; node && node !== canvas; node = node.parentElement) {
    const step = translationOf(node);
    shift.x += step.x;
    shift.y += step.y;
  }
  return shift;
};

/**
 * Where an element sits on the canvas: its own `x`/`y` (or, for a group, its first `<rect>`'s, else
 * its first child with `y`), plus any translate/matrix transforms up to the canvas.
 */
export const positionOf = (el: Element) => {
  const hasOwn = el.hasAttribute('x') || el.hasAttribute('y');
  const anchor = hasOwn ? el : (el.querySelector('rect') ?? el.querySelector('[y]') ?? el);
  const shift = shiftOf(anchor);
  return {
    x: Number(anchor.getAttribute('x') ?? 0) + shift.x,
    y: Number(anchor.getAttribute('y') ?? 0) + shift.y,
  };
};

/** Bucket `index`'s `[data-hash-box]` on the canvas: position, size and stroke width. */
export const boxGeometry = (index: number) => {
  const box = boxElement(index);
  if (!box) return null;
  return {
    ...positionOf(box),
    width: Number(box.getAttribute('width')),
    height: Number(box.getAttribute('height')),
    strokeWidth: Number(styleValue(box, 'stroke-width') ?? box.getAttribute('stroke-width')),
  };
};

/** Where sorting's row puts bucket `index`: x = getX(i), bottom on textCy - 10, a 50 px square, stroke 2. */
export const sortingRowBox = (index: number) => ({
  x: getX(index),
  y: textCy - 10 - nodeWidth,
  width: nodeWidth,
  height: nodeWidth,
  strokeWidth,
});

/** A paused VisualiserController with `producer`'s timeline built, at time 0. */
export const play = (producer: AnimationProducer) => {
  const controller = new VisualiserController();
  controller.constructTimeline(producer, () => {});
  controller.pause();
  return controller;
};

export const validBox = (box: DrawingBounds | null | undefined) =>
  !!box &&
  [box.x, box.y, box.width, box.height].every(Number.isFinite) &&
  box.width > 0 &&
  box.height > 0;

const FRAME_MS = 1000 / 60;

/** Drops a frame svg.js asked for, so the next animation asks the current requestAnimationFrame. */
const dropPendingFrame = () => {
  if (Animator.nextDraw !== null) cancelAnimationFrame(Animator.nextDraw);
  Animator.nextDraw = null;
};

/**
 * Runs `body` with fake timers, one svg.js animation frame every 1/60 s, as in
 * VisualiserController.stepping.test.ts. Earlier tests' frames wait on the real clock, so drop them.
 */
export const withFrameClock = (body: () => void) => {
  dropPendingFrame();
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) =>
    setTimeout(() => draw(performance.now()), FRAME_MS)
  );
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  try {
    body();
  } finally {
    vi.advanceTimersByTime(1000);
    dropPendingFrame();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
};

/**
 * From time 0, presses stepForwards() `presses` times, letting frames run until each press stops,
 * then stepBackwards() as many times. Lists presses that did not stop at, or go back to, the
 * neighbouring entry of `controller.stepTimes` (within 1 ms). Call inside withFrameClock.
 */
export const stepBothWaysProblems = (controller: VisualiserController, presses: number) => {
  const { stepTimes } = controller;
  const limit = controller.duration / defaultSpeed + 5_000;
  const problems: string[] = [];
  controller.seekTime(0);
  for (let k = 0; k < presses; k += 1) {
    controller.stepForwards();
    const started = controller.stepping;
    for (let waited = 0; controller.stepping && waited < limit; waited += FRAME_MS) {
      vi.advanceTimersByTime(FRAME_MS);
    }
    const at = controller.time;
    if (!started) problems.push(`stepForwards() press ${k + 1} did not set controller.stepping`);
    if (controller.stepping) problems.push(`stepForwards() press ${k + 1} never stopped`);
    if (Math.abs(at - stepTimes[k]) > 1)
      problems.push(
        `stepForwards() press ${k + 1} stopped at ${at}, want stepTimes[${k}] = ${stepTimes[k]}`
      );
  }
  for (let k = presses - 1; k >= 0; k -= 1) {
    const before = controller.time;
    const want = k === 0 ? 0 : stepTimes[k - 1];
    controller.stepBackwards();
    if (!(controller.time < before) || Math.abs(controller.time - want) > 1)
      problems.push(
        `stepBackwards() from ${before} went to ${controller.time}, want ${k === 0 ? 'the start, 0' : `stepTimes[${k - 1}] = ${want}`}`
      );
  }
  return problems;
};
