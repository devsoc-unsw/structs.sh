// Where the timeline slider (MUI Slider, min 0, step 1) lands after a
// pointer or a key, as measured on the page. Pure, so the extractor and the
// actions agree on it.

/** The slider root's horizontal box, in viewport pixels. */
export type SliderBox = { left: number; width: number };

/** Key codes the slider handles while its input has focus. */
export const SLIDER_KEY_CODES = {
  pageUp: 33,
  pageDown: 34,
  end: 35,
  home: 36,
  arrowLeft: 37,
  arrowUp: 38,
  arrowRight: 39,
  arrowDown: 40,
} as const;

/** Within this many pixels of halfway between two steps, either may be chosen (Chromium rounds the pointer). */
const HALFWAY_SLACK_PX = 1;

const clamp = (value: number, max: number): number => Math.min(max, Math.max(0, value));

/**
 * Where to press for a drag from `x`: `x`, kept at least a pixel inside both ends.
 * A press on the right edge hits only while the thumb is there, and the thumb may
 * have just moved away; a press inside hits either way.
 */
export const insideRail = (x: number, box: SliderBox): number => Math.min(box.left + box.width - 1, Math.max(box.left + 1, x));

/** The steps a pointer pressed or released at `x` may land on: the nearest, and its neighbour near halfway. */
export function jumpsFromPointer(x: number, box: SliderBox, max: number): number[] {
  if (max <= 0 || box.width <= 0) return [0];
  const position = ((x - box.left) / box.width) * max;
  const below = Math.floor(position);
  const fromHalfway = Math.abs(position - below - 0.5) * (box.width / max);
  const steps = fromHalfway <= HALFWAY_SLACK_PX ? [below, below + 1] : [Math.round(position)];
  return Array.from(new Set(steps.map((step) => clamp(step, max))));
}

/** The step a key moves the slider to from the value it showed, or null for a key it ignores. */
export function jumpFromKey(code: number, value: number, max: number): number | null {
  switch (code) {
    case SLIDER_KEY_CODES.pageUp:
      return clamp(value + 10, max);
    case SLIDER_KEY_CODES.pageDown:
      return clamp(value - 10, max);
    case SLIDER_KEY_CODES.end:
      return clamp(max, max);
    case SLIDER_KEY_CODES.home:
      return 0;
    case SLIDER_KEY_CODES.arrowRight:
    case SLIDER_KEY_CODES.arrowUp:
      return clamp(value + 1, max);
    case SLIDER_KEY_CODES.arrowLeft:
    case SLIDER_KEY_CODES.arrowDown:
      return clamp(value - 1, max);
    default:
      return null;
  }
}

/** A slider move made inside the page: a press at a fraction of the rail, or a key code. */
export type SliderMove = { click: number } | { key: number };

/** A press on the middle of `step`, so no neighbour is as near (unless steps are 2px apart). */
export const pressOnStep = (step: number, latest: number): SliderMove => ({ click: step / latest });

/** The steps a move made at step `value` of `max` may land on. A key the slider ignores leaves it there. */
export function jumpsFromMove(move: SliderMove, value: number, max: number, box: SliderBox): number[] {
  if ('click' in move) return jumpsFromPointer(box.left + box.width * move.click, box, max);
  return [jumpFromKey(move.key, value, max) ?? value];
}
