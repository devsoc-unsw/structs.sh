import type { DrawingBounds } from '../../common/AnimationProducer';
import { canvasTheme } from '../../common/canvasTheme';
import { strokeWidth } from '../../common/constants';
import { boxWidth, whitespace, textCy, leftOffset } from './constants';

const LABEL_HALF_HEIGHT = 12;
const POINTER_WIDTH = 10;
const POINTER_BOTTOM = textCy + 30;

export function getX(index: number): number {
  return leftOffset + index * (boxWidth + whitespace);
}

export function getCx(index: number): number {
  return leftOffset + index * (boxWidth + whitespace) + boxWidth / 2;
}

export function getBarHeight(value: number): number {
  return Math.sqrt(Math.abs(value) * 90) * canvasTheme.sortBarScale;
}

export function getY(value: number): number {
  return textCy - 10 - getBarHeight(value);
}

const maxHeightOf = (values: readonly number[]): number =>
  values.reduce((tallest, value) => Math.max(tallest, getBarHeight(value)), 0);

/** Drawing bounds covering every bar and its row-2 drop position during Merge sort. */
export function mergeSortBounds(values: readonly number[], drop: number): DrawingBounds | null {
  if (values.length < 2) return null;
  const strokeHalf = strokeWidth / 2;
  const left = getX(0) - strokeHalf;
  const right = getX(values.length - 1) + boxWidth + strokeHalf;
  const top = textCy - 10 - maxHeightOf(values) - strokeHalf;
  const bottom = textCy + drop + LABEL_HALF_HEIGHT;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Drawing bounds covering every bar plus Quick sort's `-1` and `len` end pointers. */
export function quickSortBounds(values: readonly number[]): DrawingBounds | null {
  if (values.length < 2) return null;
  const strokeHalf = strokeWidth / 2;
  const left = Math.min(getX(0) - strokeHalf, getX(-1) + boxWidth / 2 - POINTER_WIDTH / 2);
  const right = Math.max(
    getX(values.length - 1) + boxWidth + strokeHalf,
    getX(values.length) + boxWidth / 2 + POINTER_WIDTH / 2
  );
  const top = textCy - 10 - maxHeightOf(values) - strokeHalf;
  return { x: left, y: top, width: right - left, height: POINTER_BOTTOM - top };
}
