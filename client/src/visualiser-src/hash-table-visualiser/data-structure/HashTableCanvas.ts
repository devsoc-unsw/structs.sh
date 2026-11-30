import { G, Marker, Path, Polygon, Rect, SVG, Svg, Text } from '@svgdotjs/svg.js';
import type { HashSlot } from '@/Services/challenges/challenges';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { markerLength, pathD } from '@/visualiser-src/common/constants';
import { lineStyle, nodeStyle, nodeWidth, textStyle } from '@/visualiser-src/common/settings';
import GraphicalSortsElement from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSortsElement';
import { textAttributes, textCy } from '@/visualiser-src/sorting-visualiser/util/constants';
import { getCx, getX } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { bucketTop, wrapPath } from '../util/layout';

const TOMBSTONE_DASH = '6 4';
const TOMBSTONE_TEXT_OPACITY = 0.75;

/** One drawn bucket: its box and the key inside it, as sorting's producers highlight them. */
interface HashBucket {
  boxTarget: Rect;
  numberTarget: Text;
}

/** The drawn table: buckets, wrap cue and probe pointer. */
export interface HashTableView {
  buckets: HashBucket[];
  wrap: G;
  pointer: Polygon;
}

/** What a bucket's key text says for a slot, its font size, and the bucket's border dash. */
export interface KeyLook {
  label: string;
  fontSize: string | null;
  dash: string | null;
}

/** `DEL` takes the bucket number's text attributes, which leave the font size alone, so it fits. */
export const keyLook = (slot: HashSlot): KeyLook => {
  switch (slot.kind) {
    case 'occupied':
      return { label: String(slot.key), fontSize: textStyle['font-size'], dash: null };
    case 'tombstone':
      return { label: 'DEL', fontSize: null, dash: TOMBSTONE_DASH };
    case 'empty':
      return { label: '', fontSize: textStyle['font-size'], dash: null };
    default:
      return slot satisfies never;
  }
};

/** The key text's fill opacity: a `DEL` at rest is muted, anything highlighted is full. */
export const keyOpacity = (kind: HashSlot['kind'], highlighted: boolean): number =>
  kind === 'tombstone' && !highlighted ? TOMBSTONE_TEXT_OPACITY : 1;

const drawBucket = (canvas: Svg, slot: HashSlot, index: number): HashBucket => {
  const group = canvas.group().attr('data-hash-slot', String(index));
  const look = keyLook(slot);
  const boxTarget = group
    .rect(nodeWidth, nodeWidth)
    .attr(nodeStyle)
    .attr({ x: getX(index), y: bucketTop, opacity: 1, 'data-hash-box': '' });
  if (look.dash) boxTarget.attr('stroke-dasharray', look.dash);
  const numberTarget = group
    .plain(look.label)
    .attr(textStyle)
    .attr({
      x: getCx(index),
      y: bucketTop + nodeWidth / 2,
      opacity: 1,
      'fill-opacity': keyOpacity(slot.kind, false),
      'data-hash-value': '',
    })
    .attr('font-size', look.fontSize);
  group
    .text(String(index))
    .attr(textAttributes)
    .attr({ opacity: 1, 'data-hash-index': '' })
    .cx(getCx(index))
    .cy(textCy);
  return { boxTarget, numberTarget };
};

function addArrowhead(this: Path, add: Marker) {
  add.path(pathD);
  add.fill(canvasTheme.pointer);
  this.attr('markerUnits', 'userSpaceOnUse');
}

const drawWrap = (canvas: Svg): G => {
  const wrap = canvas.group().attr('data-hash-wrap', '').opacity(0);
  wrap
    .path(wrapPath())
    .attr(lineStyle)
    .attr({ opacity: 1, stroke: canvasTheme.pointer })
    .fill('none')
    .marker('end', markerLength, markerLength, addArrowhead);
  return wrap;
};

/** Clears the canvas and draws `slots` as a still table, with the hidden pointer under `pointerAt`. */
export const drawHashTable = (slots: readonly HashSlot[], pointerAt = 0): HashTableView => {
  const canvas = SVG(getCanvasTarget().canvas) as Svg;
  canvas.clear();
  const buckets = slots.map((slot, index) => drawBucket(canvas, slot, index));
  const wrap = drawWrap(canvas);
  const pointer = GraphicalSortsElement.pointer(pointerAt, canvasTheme.compare).attr(
    'data-hash-pointer',
    ''
  );
  return { buckets, wrap, pointer };
};
