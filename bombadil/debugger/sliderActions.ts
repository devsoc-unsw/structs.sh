// Timeline slider actions for the timeline spec (2b.2): clicks anywhere
// along the rail, drags released inside, past either end or above it, and
// keys while its input has focus. stepExtractor.ts works out where each one
// should land (sliderJumps.ts).
import { actions, extract, getFingerprint, type ActionTemplate, type Fingerprint } from '@antithesishq/bombadil/browser';
import { SLIDER_INPUT } from './editorExtractor.ts';
import { insideRail, SLIDER_KEY_CODES } from './sliderJumps.ts';
import { isSliderFocused, SLIDER } from './stepExtractor.ts';

type SliderGeometry =
  | { kind: 'none' }
  | {
      kind: 'shown';
      fingerprint: Fingerprint;
      left: number;
      right: number;
      y: number;
      thumbX: number;
      focused: boolean;
      viewportWidth: number;
    };

/** Where along the rail no other element covers it, checked at both ends and the middle. */
function isUncovered(doc: Document, slider: Element, left: number, right: number, y: number): boolean {
  return [left + 1, (left + right) / 2, right - 1].every((x) => {
    const hit = doc.elementFromPoint(x, y);
    return hit !== null && slider.contains(hit);
  });
}

/** The slider's rail and thumb, once it has a step to show and is on screen and uncovered. */
const sliderGeometry = extract((state): SliderGeometry => {
  const doc = state.document;
  const slider = doc.querySelector(SLIDER);
  const max = parseFloat(slider?.querySelector(SLIDER_INPUT)?.getAttribute('max') ?? '');
  if (!slider || !(max >= 0)) return { kind: 'none' };
  const box = slider.getBoundingClientRect();
  const y = box.top + box.height / 2;
  if (box.width <= 2 || y < 0 || box.right > state.window.innerWidth || y >= state.window.innerHeight) return { kind: 'none' };
  if (!isUncovered(doc, slider, box.left, box.right, y)) return { kind: 'none' };
  const thumb = slider.querySelector('.MuiSlider-thumb')?.getBoundingClientRect();
  return {
    kind: 'shown',
    fingerprint: getFingerprint(slider),
    left: box.left,
    right: box.right,
    y,
    thumbX: thumb ? thumb.left + thumb.width / 2 : box.left,
    focused: isSliderFocused(doc),
    viewportWidth: state.window.innerWidth,
  };
});

/** A click at a random point along the rail. */
export const sliderClicks = actions((): ActionTemplate[] => {
  const g = sliderGeometry.current;
  if (g.kind === 'none') return [];
  return [{ Click: { fingerprint: g.fingerprint, point: { x: [Math.ceil(g.left + 1), Math.floor(g.right - 1)], y: g.y } } }];
});

/** A click at the rail's right end: the slider jumps to the last step. */
export const sliderEndClick = actions((): ActionTemplate[] => {
  const g = sliderGeometry.current;
  if (g.kind === 'none') return [];
  return [{ Click: { fingerprint: g.fingerprint, point: { x: Math.floor(g.right - 1), y: g.y } } }];
});

/** Fractions of the rail where drags start and end. */
const DRAG_STARTS = [0.25, 0.75] as const;
const DRAG_ENDS = [0.05, 0.4, 0.6, 0.95] as const;
/** How far past either end, or above the rail, a drag may be released. */
const OUTSIDE_PX = 30;

/** Drags from the thumb or the rail to points along it, past either end or above it. */
export const sliderDrags = actions((): ActionTemplate[] => {
  const g = sliderGeometry.current;
  if (g.kind === 'none') return [];
  const at = (fraction: number): number => g.left + (g.right - g.left) * fraction;
  const ends = [
    ...DRAG_ENDS.map((fraction) => ({ x: at(fraction), y: g.y })),
    { x: Math.max(g.left - OUTSIDE_PX, 0), y: g.y },
    { x: Math.min(g.right + OUTSIDE_PX, g.viewportWidth - 1), y: g.y },
    { x: at(0.5), y: g.y - OUTSIDE_PX },
  ];
  const starts = [insideRail(g.thumbX, { left: g.left, width: g.right - g.left }), ...DRAG_STARTS.map(at)];
  return starts.flatMap((x) =>
    ends.map((to): ActionTemplate => ({ MouseDrag: { from: { x, y: g.y }, to, steps: 3, delayMillis: 10 } })),
  );
});

/** Every key the slider handles, while its input has focus. */
export const sliderKeys = actions((): ActionTemplate[] => {
  const g = sliderGeometry.current;
  if (g.kind === 'none' || !g.focused) return [];
  return Object.values(SLIDER_KEY_CODES).map((code): ActionTemplate => ({ PressKey: { code } }));
});

/** Whether keys would go to the slider now. */
export const isSliderKeyable = (): boolean => {
  const g = sliderGeometry.current;
  return g.kind === 'shown' && g.focused;
};
