import type { HashStep } from '@/Services/challenges/challenges';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import type VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { getCx, getX } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { boxWidth, textCy } from '@/visualiser-src/sorting-visualiser/util/constants';
import {
  CAPACITY,
  boxElement,
  canvasElement,
  indexElement,
  isShown,
  normaliseColour,
  paintOf,
  shiftOf,
  show,
  styleValue,
  valueElement,
  wrapShown,
} from './hashTableVisualiser';

/**
 * How the hash table looks while an operation plays (docs/hash-table.md, step R): which buckets are
 * lit in which canvasTheme colour, the text colours, sorting's pointer under the probed bucket, the
 * wrap arc, and the C line at each stop. Reads the markup described in ./hashTableVisualiser.
 */

/** The highlight roles a bucket can show, named by the canvasTheme token it is painted in. */
export const ROLES = ['compare', 'accent', 'danger', 'pointer'] as const;
export type Role = 'idle' | (typeof ROLES)[number];

/**
 * What bucket `index`'s `[data-hash-box]` is painted as: 'idle' (fill nodeFill, stroke ink), a role
 * from ROLES (fill and stroke both that canvasTheme colour), or a description of anything else.
 */
export const bucketRole = (index: number): string => {
  const box = boxElement(index);
  if (!box) return `<no [data-hash-box] in [data-hash-slot="${index}"]>`;
  const fill = paintOf(box, 'fill');
  const stroke = paintOf(box, 'stroke');
  if (fill === normaliseColour(canvasTheme.nodeFill) && stroke === normaliseColour(canvasTheme.ink))
    return 'idle';
  const role = ROLES.find(
    (name) =>
      fill === normaliseColour(canvasTheme[name]) && stroke === normaliseColour(canvasTheme[name])
  );
  return role ?? `unknown paint (fill ${fill}, stroke ${stroke})`;
};

/** The buckets not painted idle, as { index: role }. */
export const litRoles = (): Record<number, string> =>
  Object.fromEntries(
    Array.from({ length: CAPACITY }, (_, i) => [i, bucketRole(i)] as const).filter(
      ([, role]) => role !== 'idle'
    )
  );

/**
 * Why the bucket texts are painted wrongly, or [] when right: a lit bucket's key text is onAccent
 * and an idle one's is ink; every bucket number stays ink and not bold.
 */
export const textPaintProblems = (): string[] =>
  Array.from({ length: CAPACITY }, (_, i) => {
    const issues: string[] = [];
    const role = bucketRole(i);
    const value = valueElement(i);
    const wantValue = role === 'idle' ? 'ink' : 'onAccent';
    const valueFill = paintOf(value, 'fill');
    if (!value) issues.push(`bucket ${i}: no [data-hash-value]`);
    else if (!boxElement(i)) issues.push(`bucket ${i}: no [data-hash-box]`);
    else if (valueFill !== normaliseColour(canvasTheme[wantValue]))
      issues.push(
        `bucket ${i} (${role}): key text fill ${valueFill}, want ${wantValue} ${normaliseColour(canvasTheme[wantValue])}`
      );
    const label = indexElement(i);
    const labelFill = paintOf(label, 'fill');
    const weight = (
      (label && styleValue(label, 'font-weight')) ??
      label?.getAttribute('font-weight') ??
      ''
    )
      .trim()
      .toLowerCase();
    if (!label) issues.push(`bucket ${i}: no [data-hash-index]`);
    else {
      if (labelFill !== normaliseColour(canvasTheme.ink))
        issues.push(
          `bucket ${i}: number text fill ${labelFill}, want ink ${normaliseColour(canvasTheme.ink)} (bucket numbers are never recoloured)`
        );
      if (weight !== '' && weight !== 'normal' && weight !== '400')
        issues.push(`bucket ${i}: number text font-weight ${weight}, want normal (never bolded)`);
    }
    return issues;
  }).flat();

/** The v1 parts that must be gone: separate highlight and target rects, banners and the status line. */
export const RETIRED_PARTS = [
  '[data-hash-highlight]',
  '[data-hash-target]',
  '[data-hash-banner]',
  '[data-hash-phone-banner]',
  '[data-step-status]',
] as const;

/** Which RETIRED_PARTS selectors match anything in the document. */
export const retiredPartsFound = () =>
  RETIRED_PARTS.filter((selector) => document.querySelector(selector) !== null);

export const pointerElements = () =>
  Array.from(canvasElement().querySelectorAll('[data-hash-pointer]'));

/**
 * The one `[data-hash-pointer]`'s shape on the canvas, from its `points` plus any transforms: its
 * box, its tip (the highest point), whether it is shown, and its tag. Null unless exactly one.
 */
export const pointerShape = () => {
  const elements = pointerElements();
  if (elements.length !== 1) return null;
  const [el] = elements;
  const numbers = (el.getAttribute('points') ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  const shift = shiftOf(el);
  const points = Array.from({ length: Math.floor(numbers.length / 2) }, (_, i) => ({
    x: numbers[2 * i] + shift.x,
    y: numbers[2 * i + 1] + shift.y,
  }));
  if (points.length === 0)
    return {
      tag: el.tagName.toLowerCase(),
      shown: isShown(el),
      x: NaN,
      y: NaN,
      width: NaN,
      height: NaN,
      tipX: NaN,
      tipY: NaN,
    };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const tip = points.reduce((best, p) => (p.y < best.y ? p : best));
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    tag: el.tagName.toLowerCase(),
    shown: isShown(el),
    x: round(Math.min(...xs)),
    y: round(Math.min(...ys)),
    width: round(Math.max(...xs) - Math.min(...xs)),
    height: round(Math.max(...ys) - Math.min(...ys)),
    tipX: round(tip.x),
    tipY: round(tip.y),
  };
};

/** Where sorting's pointer (GraphicalSortsElement.pointer) sits under bucket `index`, pointing up. */
export const sortingPointerUnder = (index: number) => ({
  x: getX(index) + boxWidth / 2 - 5,
  y: textCy + 15,
  width: 10,
  height: 15,
  tipX: getCx(index),
  tipY: textCy + 15,
});

/**
 * Why the probe pointer is wrong, or '' when right: exactly one `[data-hash-pointer]` polygon,
 * hidden when `index` is null, else shown with sorting's pointer shape under bucket `index`.
 */
export const pointerProblem = (index: number | null): string => {
  const count = pointerElements().length;
  if (index === null && count === 0) return '';
  if (count !== 1) return `want exactly one [data-hash-pointer] on the canvas, found ${count}`;
  const shape = pointerShape();
  if (!shape) return 'no [data-hash-pointer]';
  if (shape.tag !== 'polygon')
    return `[data-hash-pointer] should be a <polygon> (sorting's pointer), got <${shape.tag}>`;
  if (index === null)
    return shape.shown
      ? `pointer should be hidden (opacity 0, no probe active) but is shown at ${show(shape)}`
      : '';
  if (!shape.shown) return `pointer should be shown under bucket ${index} but is hidden`;
  const want = sortingPointerUnder(index);
  const keys = ['x', 'y', 'width', 'height', 'tipX', 'tipY'] as const;
  const off = keys.filter((key) => !(Math.abs(shape[key] - want[key]) <= 0.5));
  return off.length === 0
    ? ''
    : `pointer should sit under bucket ${index} where sorting puts it ${show(want)}; got ${show(shape)} (off in ${off.join(', ')})`;
};

/** A C statement each non-probe step may highlight, matched against `codeLines[line - 1]`. */
const STATEMENT: Record<Exclude<HashStep['kind'], 'probe'>, RegExp> = {
  computeHash: /key % ht->size/,
  place: /ht->(keys|state)\[target\]/,
  alreadyPresent: /^\s*return;/,
  tableFull: /Table is full/,
  found: /return true;/,
  markTombstone: /= DELETED;/,
  notFound: /return false;|^\s*return;|Not found/,
};

const statementFor = (step: HashStep, isInsert: boolean): RegExp => {
  if (step.kind !== 'probe') return STATEMENT[step.kind];
  if (step.slot.kind === 'empty') return /state\[idx\]\s*==\s*EMPTY/;
  if (step.slot.kind === 'tombstone' && isInsert) {
    return step.firstTombstone === step.index
      ? /^\s*target = idx;$/
      : /state\[idx\]\s*==\s*DELETED/;
  }
  return /state\[idx\]\s*==\s*OCCUPIED/;
};

/** The bucket the pointer sits under at a step: none for computeHash, notFound and tableFull. */
export const pointerIndexOf = (step: HashStep): number | null =>
  step.kind === 'computeHash' || step.kind === 'notFound' || step.kind === 'tableFull'
    ? null
    : step.index;

/**
 * The buckets lit at a step, as { index: role }: the probed bucket in compare (plus, in an insert,
 * the remembered first DEL in pointer once the probe has moved past it), a found, placed or
 * already-present bucket in accent, a deleted one in danger, and nothing otherwise.
 */
export const expectedRoles = (step: HashStep, isInsert: boolean): Record<number, Role> => {
  switch (step.kind) {
    case 'probe': {
      const roles: Record<number, Role> = { [step.index]: 'compare' };
      if (isInsert && step.firstTombstone !== null && step.firstTombstone !== step.index)
        roles[step.firstTombstone] = 'pointer';
      return roles;
    }
    case 'place':
    case 'found':
    case 'alreadyPresent':
      return { [step.index]: 'accent' };
    case 'markTombstone':
      return { [step.index]: 'danger' };
    default:
      return {};
  }
};

/** Indices of the steps that probe bucket 0 straight after probing bucket 10. */
export const wrapStepIndices = (steps: readonly HashStep[]) =>
  steps.flatMap((step, i) => {
    const prev = steps[i - 1];
    const wraps = step.kind === 'probe' && step.index === 0 && prev?.kind === 'probe';
    return wraps && prev.index === 10 ? [i] : [];
  });

/**
 * Seeks to each `controller.stepTimes[i]` and lists where the drawing disagrees with `steps[i]`:
 * the highlighted C statement, which buckets are lit in which canvasTheme colour, the key and
 * number text colours, the pointer under the step's bucket (hidden when there is none), and the
 * wrap arc hidden before the 10 → 0 probe and shown on it.
 */
export const stopProblems = (controller: VisualiserController, steps: readonly HashStep[]) => {
  const codeLines = controller.code.split('\n');
  const isInsert = /void insert\(/.test(controller.code);
  const wrapAt = wrapStepIndices(steps);
  const firstWrap = wrapAt[0] ?? Infinity;
  return steps.flatMap((step, i) => {
    controller.seekTime(controller.stepTimes[i]);
    const line = controller.currentLine;
    const statement = line === null ? '<no line>' : (codeLines[line - 1] ?? '<past the end>');
    const wantStatement = statementFor(step, isInsert);
    const lit = show(litRoles());
    const wantLit = show(expectedRoles(step, isInsert));
    const issues = [
      wantStatement.test(statement)
        ? ''
        : `highlights line ${line} "${statement.trim()}", want a line matching ${wantStatement}`,
      lit === wantLit ? '' : `lit buckets (index: role) ${lit}, want ${wantLit}`,
      ...textPaintProblems(),
      pointerProblem(pointerIndexOf(step)),
      i < firstWrap && wrapShown()
        ? `[data-hash-wrap] shown before any 10 → 0 probe (the wrap is at step ${show(wrapAt)})`
        : '',
      wrapAt.includes(i) && !wrapShown()
        ? '10 → 0 probe: [data-hash-wrap] should be shown (opacity 1)'
        : '',
    ].filter(Boolean);
    return issues.length ? [`stop ${i} ${show(step)}: ${issues.join('; ')}`] : [];
  });
};

/** Seeks to `from`, `from + every`, … up to `to` and records `read()` at each time. */
export const sampleTimeline = <T>(
  controller: VisualiserController,
  from: number,
  to: number,
  every: number,
  read: () => T
) => {
  const samples: { t: number; value: T }[] = [];
  for (let t = from; t <= to; t += every) {
    controller.seekTime(t);
    samples.push({ t, value: read() });
  }
  return samples;
};

/** The opacity `el` is drawn at: its own times its ancestors' up to the canvas, or NaN when missing. */
const opacityOnCanvas = (el: Element | null) => {
  if (!el) return NaN;
  const canvas = canvasElement();
  let total = 1;
  for (let node: Element | null = el; node && node !== canvas; node = node.parentElement) {
    const own = node.getAttribute('opacity') ?? styleValue(node, 'opacity');
    if (own !== null && own !== undefined && own.trim() !== '') total *= Number(own);
  }
  return total;
};

/** The opacity bucket `index`'s key text is drawn at: its own times its ancestors' up to the canvas. */
export const valueOpacity = (index: number) => opacityOnCanvas(valueElement(index));

/** The opacity the `[data-hash-wrap]` arc is drawn at, or NaN when there is none. */
export const wrapOpacity = () => opacityOnCanvas(canvasElement().querySelector('[data-hash-wrap]'));
