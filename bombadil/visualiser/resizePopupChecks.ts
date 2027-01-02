// Pure checks for the resize spec's popups: the Speed menu, More menu and
// Shortcuts dialog staying on screen at every window size, and B72's narrow
// temporary gate. Nothing here imports Bombadil, so Node can load it directly
// in resizeChecks.test.mjs.
import {
  describeBox,
  EXPECTED_SPEED_OPTION_COUNT,
  isBoxFullyInViewport,
  isSizedBox,
  SHORT_VIEWPORT_MAX_HEIGHT_PX,
  type PopupSnapshot,
  type RectBox,
  type Viewport,
} from './resizeChecks.ts';

/** The room one column of 11 speeds needs on one side of its trigger: about 365px, plus the 8px offset. */
export const SINGLE_COLUMN_SPEED_MIN_SIDE_PX = 373;

/**
 * How much shorter than the roomier side of its trigger a clamped Speed menu
 * may be: Base UI opens it on that side and caps it at the side less
 * Transport.tsx's 8px `sideOffset` and its default 8px `collisionPadding`
 * (16px; 18px measured on 320x568), plus 6px for sub-pixel layout.
 */
export const B72_PLACEMENT_SLACK_PX = 24;

/** A clipped list only counts as scrollable when a user can scroll to its last speed. */
export const speedListScrolls = (overflowY: string, scrollHeight: number, clientHeight: number): boolean =>
  (overflowY === 'auto' || overflowY === 'scroll') && scrollHeight > clientHeight;

const TOLERANCE_PX = 2;

const isAcross = (box: RectBox, outer: RectBox): boolean =>
  box.left >= outer.left - TOLERANCE_PX && box.right <= outer.right + TOLERANCE_PX;

const isInside = (box: RectBox, outer: RectBox): boolean =>
  isAcross(box, outer) && box.top >= outer.top - TOLERANCE_PX && box.bottom <= outer.bottom + TOLERANCE_PX;

/** Why the open Speed menu does not show all 11 speeds inside its own on-screen box, or null. */
function speedDifference(box: RectBox | null, options: RectBox[], viewport: Viewport, size: string): string | null {
  if (!isBoxFullyInViewport(box, viewport, TOLERANCE_PX) || box === null) {
    return `the Speed menu ${describeBox(box)} is not wholly on screen at ${size}`;
  }
  if (options.length !== EXPECTED_SPEED_OPTION_COUNT) {
    return `the Speed menu shows ${options.length} speeds, not ${EXPECTED_SPEED_OPTION_COUNT}, at ${size}`;
  }
  const off = options.findIndex((option) => !isBoxFullyInViewport(option, viewport, TOLERANCE_PX));
  if (off >= 0) return `speed option ${off + 1} ${describeBox(options[off])} is off screen at ${size}`;
  const hidden = options.findIndex((option) => !isInside(option, box));
  return hidden < 0
    ? null
    : `speed option ${hidden + 1} ${describeBox(options[hidden])} is cut off by the Speed menu ${describeBox(box)} at ${size}`;
}

/** Why the open popup is not wholly on screen, or null. */
export function popupViewportDifference(popup: PopupSnapshot, viewport: Viewport): string | null {
  const size = `${viewport.width}x${viewport.height}`;
  switch (popup.kind) {
    case 'closed':
      return null;
    case 'speed':
      return speedDifference(popup.box, popup.options, viewport, size);
    case 'menu':
      if (!isBoxFullyInViewport(popup.box, viewport, TOLERANCE_PX)) {
        return `the More menu ${describeBox(popup.box)} is not wholly on screen at ${size}`;
      }
      return popup.itemCount >= 1 ? null : `the More menu has no items at ${size}`;
    case 'dialog':
      if (!isBoxFullyInViewport(popup.box, viewport, TOLERANCE_PX)) {
        return `the Shortcuts dialog ${describeBox(popup.box)} is not wholly on screen at ${size}`;
      }
      if (!isBoxFullyInViewport(popup.dialogClose.box, viewport, TOLERANCE_PX)) {
        return `the Shortcuts dialog's Close button ${describeBox(popup.dialogClose.box)} is off screen at ${size}`;
      }
      if (popup.dialogClose.disabled) return `the Shortcuts dialog Close button is disabled at ${size}`;
      return popup.dialogClose.target === null
        ? `the Shortcuts dialog Close button is hidden or covered and cannot be clicked at ${size}`
        : null;
    default:
      return popup satisfies never;
  }
}

/**
 * B72 (docs/bombadil-findings.md), a temporary gate: on a window taller than
 * the 4-across rule's 520px, one column of 11 speeds cannot fit on either side
 * of a trigger with under 373px above and below it, so the menu scrolls
 * inside its own on-screen box, clamped to the roomier side, and clips speeds
 * vertically. It never excuses a speed cut off sideways, a menu off screen, a
 * menu shorter than its side allows (a smaller max-height), a list that cannot
 * be scrolled, or a trigger with room on either side (any trigger on a
 * 1280x800 desktop or a 390x844 phone).
 */
export function isB72SpeedClip(
  popup: PopupSnapshot,
  viewport: Viewport,
  scrolls: boolean,
  triggerBox: RectBox | null,
): boolean {
  if (popup.kind !== 'speed' || !scrolls || viewport.height <= SHORT_VIEWPORT_MAX_HEIGHT_PX) return false;
  const { box, options } = popup;
  if (options.length !== EXPECTED_SPEED_OPTION_COUNT) return false;
  if (box === null || !isBoxFullyInViewport(box, viewport, TOLERANCE_PX)) return false;
  const across = (option: RectBox) =>
    option.left >= -TOLERANCE_PX && option.right <= viewport.width + TOLERANCE_PX && isAcross(option, box);
  if (!options.every(across)) return false;
  if (!isSizedBox(triggerBox)) return false;
  const aboveSpace = triggerBox.top;
  const belowSpace = viewport.height - triggerBox.bottom;
  const maxSideSpace = Math.max(aboveSpace, belowSpace);
  if (maxSideSpace >= SINGLE_COLUMN_SPEED_MIN_SIDE_PX || box.height < maxSideSpace - B72_PLACEMENT_SLACK_PX) {
    return false;
  }
  const onAbove = aboveSpace >= belowSpace && box.bottom <= triggerBox.top + TOLERANCE_PX;
  const onBelow = belowSpace >= aboveSpace && box.top >= triggerBox.bottom - TOLERANCE_PX;
  return onAbove || onBelow;
}
