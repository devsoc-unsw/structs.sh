import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { markerLength } from '@/visualiser-src/common/constants';
import { nodeWidth } from '@/visualiser-src/common/settings';
import { textCy } from '@/visualiser-src/sorting-visualiser/util/constants';
import { getCx, getX } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { HASH_TABLE_CAPACITY } from './shareEncoding';

/** The top of every bucket: buckets sit where sorting's bars sit, with their bottom at `textCy - 10`. */
export const bucketTop = textCy - 10 - nodeWidth;

const POINTER_BOTTOM = textCy + 30;
const WRAP_TOP = POINTER_BOTTOM + 10;
const WRAP_CONTROL = WRAP_TOP + 50;
const WRAP_BOTTOM = WRAP_TOP + 0.75 * (WRAP_CONTROL - WRAP_TOP);
const PADDING = 12;

/** The arc under the row from bucket 10 back to bucket 0; its arrowhead points up at bucket 0. */
export const wrapPath = (): string => {
  const startX = getCx(HASH_TABLE_CAPACITY - 1);
  const endX = getCx(0);
  const endY = WRAP_TOP + markerLength / 2;
  return `M ${startX} ${WRAP_TOP} C ${startX} ${WRAP_CONTROL}, ${endX} ${WRAP_CONTROL}, ${endX} ${endY}`;
};

/** Everything the table draws: buckets, their numbers, the probe pointer and the wrap arc. */
export const tableBounds = (): DrawingBounds => ({
  x: getX(0) - PADDING,
  y: bucketTop - PADDING,
  width: getX(HASH_TABLE_CAPACITY - 1) + nodeWidth - getX(0) + 2 * PADDING,
  height: WRAP_BOTTOM - bucketTop + 2 * PADDING,
});

/** Bucket `index` with its number and the probe pointer under it. */
export const bucketBounds = (index: number): DrawingBounds => ({
  x: getX(index) - PADDING,
  y: bucketTop - PADDING,
  width: nodeWidth + 2 * PADDING,
  height: POINTER_BOTTOM - bucketTop + 2 * PADDING,
});
