// DOM readers for `linked-list-index-drift` (3c.1): reads OperationBuilder
// lists, inputs, buttons, queued operations, hints, ScoreCard readouts/chips/
// score/badge/miss/messages, phone strip, toolbar, and linked-list SVG geometry
// (without registering any visualiser cell). Registers no Bombadil extractor.
import { isShown } from '../shared/opacity.ts';
import { drawingCenter, siblingTagged, toDrawingMatrix } from '../shared/svgGeometry.ts';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { readFade, type AnimatedNode, type DrawingFade } from '../visualiser/fadeChecks.ts';
import type {
  LinkedListArrowState,
  LinkedListNodeLabel,
  LinkedListNodeState,
  LinkedListPointerState,
  LinkedListSnapshot,
} from '../visualiser/linkedListChecks.ts';
import { CRUMBS_PATH, textOf } from './crumbsPage.ts';
import type { SeenDriftEditor, SeenOpItem } from './driftChecks.ts';
import { readToolbar, toolbarSpots, type ToolbarSpots } from './playPage.ts';
import type { SeenPlayback } from './playbackWatch.ts';
import { reachTarget, runnerBox } from './reachPage.ts';
import { FASTEST } from './runGuards.ts';
import { alertsOf } from './runPage.ts';
import type { SeenStrip } from './stripChecks.ts';
import { readStrip } from './stripPage.ts';
import type { Box, Readout } from './swapChecks.ts';
import { boxOf, chipItems, gameButton, scoreOutput, seenText } from './swapPage.ts';

const TRIES_LABEL = 'crumbs-tries-label';
const SCORE_LABEL = 'crumbs-score-label';

export type DriftSpots = {
  kindSelect: ClickTarget | null;
  valueInput: ClickTarget | null;
  indexInput: ClickTarget | null;
  addBtn: ClickTarget | null;
  clearBtn: ClickTarget | null;
  removeBtns: (ClickTarget | null)[];
  run: ClickTarget | null;
  skip: ClickTarget | null;
  speed: { target: ClickTarget | null; label: string; open: boolean; fastest: ClickTarget | null } | null;
  toolbar: ToolbarSpots;
};

export type DriftBoxes = {
  addBtn: Box | null;
  clearBtn: Box | null;
  removeBtns: (Box | null)[];
  run: Box | null;
  skip: Box | null;
};

export type SeenDriftPage = {
  editor: SeenDriftEditor;
  readouts: Readout[];
  chips: string[];
  triesLeft: string;
  scoreLabel: string | null;
  badge: string | null;
  miss: string | null;
  messages: string[];
  sharePresent: boolean;
  strip: SeenStrip | null;
  toolbar: SeenPlayback | null;
  list: LinkedListSnapshot;
  fade: DrawingFade;
  alerts: string[];
  spots: DriftSpots;
  boxes: DriftBoxes;
  runner: { top: number; bottom: number } | null;
};

function readPointer(svg: SVGSVGElement, group: Element | undefined, win: Window): LinkedListPointerState {
  if (!group) return { kind: 'hidden' };
  const tri = group.querySelector<SVGGraphicsElement>('path');
  if (tri === null || !isShown(tri, svg, win)) return { kind: 'hidden' };
  return { kind: 'shown', ...drawingCenter(svg, tri) };
}

function readArrow(svg: SVGSVGElement, path: Element | null, win: Window): LinkedListArrowState {
  if (!path || !(path instanceof SVGGeometryElement) || !isShown(path, svg, win)) return { kind: 'hidden' };
  const len = path.getTotalLength();
  if (!(len > 0)) return { kind: 'hidden' };
  const m = toDrawingMatrix(svg, path);
  const s = new DOMPoint(path.getPointAtLength(0).x, path.getPointAtLength(0).y).matrixTransform(m);
  const e = new DOMPoint(path.getPointAtLength(len).x, path.getPointAtLength(len).y).matrixTransform(m);
  return { kind: 'shown', startX: s.x, startY: s.y, endX: e.x, endY: e.y };
}

function readLabel(svg: SVGSVGElement, el: Element | null, win: Window): LinkedListNodeLabel {
  if (!el || !isShown(el, svg, win)) return { kind: 'missing' };
  const raw = textOf(el);
  return /^-?\d+$/.test(raw) ? { kind: 'integer', value: Number(raw) } : { kind: 'invalid' };
}

function readLinkedListSvg(doc: Document, win: Window): { list: LinkedListSnapshot; fade: DrawingFade } {
  const el = doc.getElementById('visualiser-canvas');
  const svg = el instanceof SVGSVGElement ? el : null;
  if (!svg) return { list: { kind: 'absent' }, fade: { status: 'still' } };
  const fade = readFade(Array.from(svg.querySelectorAll('*')) as unknown as AnimatedNode[], win.performance.timeOrigin);
  if (svg.children.length === 0) return { list: { kind: 'empty-svg' }, fade };

  const heads = Array.from(svg.querySelectorAll(':scope > text')).filter((t) => textOf(t) === 'head' && isShown(t, svg, win));
  const headArrow = readArrow(svg, siblingTagged(heads[0]?.nextElementSibling, 'path'), win);
  const currs = Array.from(svg.querySelectorAll(':scope > g#current'));
  const prevs = Array.from(svg.querySelectorAll(':scope > g#prev'));
  const nodes: LinkedListNodeState[] = [];
  let span: { min: number; max: number } | null = null;
  for (const circle of Array.from(svg.querySelectorAll<SVGCircleElement>(':scope > circle'))) {
    const { cx, cy } = drawingCenter(svg, circle);
    if (Number.isFinite(cx)) span = span === null ? { min: cx, max: cx } : { min: Math.min(span.min, cx), max: Math.max(span.max, cx) };
    if (!isShown(circle, svg, win)) continue;
    nodes.push({
      cx,
      cy,
      label: readLabel(svg, siblingTagged(circle.nextElementSibling, 'text'), win),
      arrow: readArrow(svg, siblingTagged(circle.previousElementSibling, 'path'), win),
    });
  }
  return {
    list: {
      kind: 'drawn',
      headLabelCount: heads.length,
      headArrow,
      currGroupCount: currs.length,
      prevGroupCount: prevs.length,
      curr: readPointer(svg, currs[0], win),
      prev: readPointer(svg, prevs[0], win),
      nodes,
      allNodeCxSpan: span,
      expectedCount: null,
    },
    fade,
  };
}

function readReadouts(doc: Document, win: Window): Readout[] {
  return Array.from(doc.querySelectorAll('main output[aria-labelledby]')).flatMap((out) => {
    const id = out.getAttribute('aria-labelledby') ?? '';
    if (id === TRIES_LABEL || id === SCORE_LABEL) return [];
    return [{ label: textOf(doc.getElementById(id)), value: seenText(doc, win, out) }];
  });
}

function labelledScore(doc: Document, win: Window): string | null {
  const el = scoreOutput(doc);
  if (el === null) return null;
  const val = seenText(doc, win, el);
  const parent = el.parentElement;
  return parent && val === textOf(el) ? seenText(doc, win, parent) : val;
}

const interactiveTarget = (doc: Document, win: Window, el: Element | null): ClickTarget | null =>
  el !== null && win.getComputedStyle(el).pointerEvents !== 'none' ? reachTarget(doc, win, el) : null;

/** Reads the full `linked-list-index-drift` page, or null when off /crumbs or OperationBuilder is absent. */
export function readDriftPage(doc: Document, win: Window): SeenDriftPage | null {
  if (win.location.pathname !== CRUMBS_PATH) return null;
  const group = doc.querySelector('main [role="group"][aria-label="Operation builder"]');
  if (group === null) return null;

  const listItems = (label: string): string[] =>
    Array.from(doc.querySelectorAll(`main ol[aria-label="${label}"] > li`), (li) => textOf(li));
  const select = group.querySelector<HTMLSelectElement>('select[aria-label="Operation"]');
  const valInput = group.querySelector<HTMLInputElement>('input[aria-label="Value"]');
  const idxInput = group.querySelector<HTMLInputElement>('input[aria-label="Index"]');
  const addBtn = gameButton(doc, 'Add operation');
  const clearBtn = gameButton(doc, 'Clear operations');
  const runBtn = gameButton(doc, 'Run');
  const skipBtn = gameButton(doc, 'Skip');
  const shareBtn = gameButton(doc, 'Share');
  const hintEl = group.parentElement?.querySelector('span[aria-live="polite"]') ?? null;

  const opLis = Array.from(doc.querySelectorAll('main ol[aria-label="Operation list"] > li'));
  const removeEls = opLis.map((li) => li.querySelector<HTMLButtonElement>('button'));
  const items: SeenOpItem[] = opLis.map((li, i) => ({
    text: textOf(li.querySelector('code')),
    invalid: li.getAttribute('data-invalid') === 'true',
    hasRemove: removeEls[i] !== null && !removeEls[i].disabled,
  }));
  const removeBtns = removeEls.map((btn) => interactiveTarget(doc, win, btn));
  const removeBoxes = removeEls.map((btn) => (btn ? boxOf(btn) : null));

  const trigger = doc.querySelector('main [aria-label="Speed"]');
  const open = trigger?.getAttribute('aria-expanded') === 'true';
  const fastOpt = Array.from(doc.querySelectorAll('[role="option"]')).find((o) => textOf(o) === FASTEST);
  const triesEl = doc.querySelector(`main output[aria-labelledby="${TRIES_LABEL}"]`);
  const badgeEl = doc.querySelector('main output[aria-label="Goal reached"]');
  const missEl = doc.querySelector('main output[aria-label="Try result"]');
  // Polite messages under actions (excluding OperationBuilder's form hint).
  const messages = Array.from(doc.querySelectorAll('main span[aria-live="polite"]'))
    .filter((span) => span !== hintEl)
    .map((span) => seenText(doc, win, span));

  const { list, fade } = readLinkedListSvg(doc, win);
  return {
    editor: {
      start: listItems('Start list'),
      target: listItems('Target list'),
      kind: select?.value === 'delete' ? 'delete' : 'insert',
      valueInput: valInput?.value ?? '',
      indexInput: idxInput?.value ?? '',
      kindDisabled: select?.disabled ?? true,
      valueDisabled: valInput ? valInput.disabled : null,
      indexDisabled: idxInput?.disabled ?? true,
      addDisabled: addBtn?.disabled ?? true,
      clearDisabled: clearBtn?.disabled ?? true,
      runDisabled: runBtn?.disabled ?? true,
      skipDisabled: skipBtn?.disabled ?? true,
      hint: hintEl ? textOf(hintEl) : '',
      items,
      hasKeyboardHelp: doc.querySelector('main details') !== null,
    },
    readouts: readReadouts(doc, win),
    chips: chipItems(doc).map((c) => seenText(doc, win, c)),
    triesLeft: triesEl ? seenText(doc, win, triesEl) : '',
    scoreLabel: labelledScore(doc, win),
    badge: badgeEl ? seenText(doc, win, badgeEl) : null,
    miss: missEl ? seenText(doc, win, missEl) : null,
    messages,
    sharePresent: shareBtn !== undefined,
    strip: readStrip(doc, win),
    toolbar: readToolbar(doc),
    list,
    fade,
    alerts: alertsOf(doc, win),
    runner: runnerBox(doc),
    boxes: {
      addBtn: addBtn ? boxOf(addBtn) : null,
      clearBtn: clearBtn ? boxOf(clearBtn) : null,
      removeBtns: removeBoxes,
      run: runBtn ? boxOf(runBtn) : null,
      skip: skipBtn ? boxOf(skipBtn) : null,
    },
    spots: {
      kindSelect: select ? reachTarget(doc, win, select) : null,
      valueInput: valInput ? reachTarget(doc, win, valInput) : null,
      indexInput: idxInput ? reachTarget(doc, win, idxInput) : null,
      addBtn: addBtn ? reachTarget(doc, win, addBtn) : null,
      clearBtn: clearBtn ? reachTarget(doc, win, clearBtn) : null,
      removeBtns,
      run: interactiveTarget(doc, win, runBtn ?? null),
      skip: interactiveTarget(doc, win, skipBtn ?? null),
      speed: trigger
        ? {
            target: reachTarget(doc, win, trigger),
            label: textOf(trigger),
            open,
            fastest: open && fastOpt ? clickTarget(doc, win, fastOpt) : null,
          }
        : null,
      toolbar: toolbarSpots(doc, win),
    },
  };
}
