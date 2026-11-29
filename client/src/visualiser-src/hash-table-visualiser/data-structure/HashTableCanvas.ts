import { G, Polygon, Rect, SVG, Svg, Text } from '@svgdotjs/svg.js';
import type { HashSlot } from '@/Services/challenges/challenges';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import {
  HIGHLIGHT_INSET,
  INDEX_FONT_SIZE,
  INDEX_Y,
  ROW_Y,
  SLOT_SIZE,
  TOMBSTONE_DASH,
  TOMBSTONE_FONT_SIZE,
  VALUE_FONT_SIZE,
  pointerPoints,
  slotCentreX,
  slotX,
  wrapArrowPoints,
  wrapPath,
} from '../util/layout';

export const TOMBSTONE_TEXT_OPACITY = 0.75;

/** The drawn parts of one bucket that an animation changes. */
export interface SlotView {
  group: G;
  solidBorder: Rect;
  dashedBorder: Rect;
  highlight: Rect;
  targetHighlight: Rect;
  indexLabel: Text;
  value: Text;
  slotKind: HashSlot['kind'];
}

/** The drawn table: buckets, wrap cue and moving probe pointer. */
export interface HashTableView {
  slots: SlotView[];
  wrap: G;
  pointer: Polygon;
}

const slotLabel = (slot: HashSlot): string => {
  switch (slot.kind) {
    case 'occupied':
      return String(slot.key);
    case 'tombstone':
      return 'DEL';
    case 'empty':
      return '';
    default:
      return slot satisfies never;
  }
};

const centredText = (parent: G, content: string, x: number, y: number, size: number): Text =>
  parent
    .plain(content)
    .attr({ x, y, 'text-anchor': 'middle', 'dominant-baseline': 'middle' })
    .font({ family: canvasTheme.fontFamily, size })
    .fill(canvasTheme.ink);

/** Adds a hidden value label to bucket `index`, for an animation to fade in. */
export const addValueText = (group: G, index: number, slot: HashSlot, active = false): Text => {
  const isTombstone = slot.kind === 'tombstone';
  return centredText(
    group,
    slotLabel(slot),
    slotCentreX(index),
    ROW_Y + SLOT_SIZE / 2,
    isTombstone ? TOMBSTONE_FONT_SIZE : VALUE_FONT_SIZE
  )
    .attr({
      'data-hash-value': '',
      'fill-opacity': !active && isTombstone ? TOMBSTONE_TEXT_OPACITY : 1,
    })
    .fill(active ? canvasTheme.onAccent : canvasTheme.ink)
    .opacity(0);
};

const border = (group: G, index: number): Rect =>
  group
    .rect(SLOT_SIZE, SLOT_SIZE)
    .attr({ x: slotX(index), y: ROW_Y })
    .fill('none')
    .stroke({ color: canvasTheme.ink, width: 2 });

const drawSlot = (canvas: Svg, slot: HashSlot, index: number): SlotView => {
  const group = canvas.group().attr('data-hash-slot', String(index));
  group
    .rect(SLOT_SIZE, SLOT_SIZE)
    .attr({ x: slotX(index), y: ROW_Y })
    .fill(canvasTheme.nodeFill)
    .stroke('none');
  const isTombstone = slot.kind === 'tombstone';
  const solidBorder = border(group, index).opacity(isTombstone ? 0 : 1);
  const dashedBorder = border(group, index)
    .attr({ 'stroke-dasharray': TOMBSTONE_DASH, 'stroke-opacity': 0.7 })
    .opacity(isTombstone ? 1 : 0);
  const highlight = group
    .rect(SLOT_SIZE - 2 * HIGHLIGHT_INSET, SLOT_SIZE - 2 * HIGHLIGHT_INSET)
    .attr({ x: slotX(index) + HIGHLIGHT_INSET, y: ROW_Y + HIGHLIGHT_INSET, rx: 3 })
    .attr('data-hash-highlight', '')
    .fill(canvasTheme.compare)
    .stroke('none')
    .opacity(0);
  const targetHighlight = group
    .rect(SLOT_SIZE - 2 * HIGHLIGHT_INSET, SLOT_SIZE - 2 * HIGHLIGHT_INSET)
    .attr({ x: slotX(index) + HIGHLIGHT_INSET, y: ROW_Y + HIGHLIGHT_INSET, rx: 3 })
    .attr('data-hash-target', '')
    .fill(canvasTheme.pointer)
    .stroke('none')
    .opacity(0);
  const indexLabel = centredText(
    group,
    String(index),
    slotCentreX(index),
    INDEX_Y,
    INDEX_FONT_SIZE
  ).attr({ 'data-hash-index': '', 'font-weight': 400 });
  const value = addValueText(group, index, slot).opacity(1);
  return {
    group,
    solidBorder,
    dashedBorder,
    highlight,
    targetHighlight,
    indexLabel,
    value,
    slotKind: slot.kind,
  };
};

const drawWrap = (canvas: Svg): G => {
  const wrap = canvas.group().attr('data-hash-wrap', '').opacity(0);
  wrap.path(wrapPath()).fill('none').stroke({ color: canvasTheme.pointer, width: 2.5 });
  wrap.polygon(wrapArrowPoints()).fill(canvasTheme.pointer).stroke('none');
  return wrap;
};

const drawPointer = (canvas: Svg): Polygon =>
  canvas
    .polygon(pointerPoints(0))
    .attr('data-hash-pointer', '')
    .fill(canvasTheme.compare)
    .stroke('none')
    .opacity(0);

/** Clears the canvas and draws `slots` as a still table. */
export const drawHashTable = (slots: readonly HashSlot[]): HashTableView => {
  const canvas = SVG(getCanvasTarget().canvas) as Svg;
  canvas.clear();
  const slotViews = slots.map((slot, index) => drawSlot(canvas, slot, index));
  return { slots: slotViews, wrap: drawWrap(canvas), pointer: drawPointer(canvas) };
};
