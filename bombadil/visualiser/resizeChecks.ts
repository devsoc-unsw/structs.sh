// Pure checks for the visualiser's layout on any window size: desktop, a
// 390x844 phone, the same phone turned to 844x390, and a 320x568 narrow phone;
// resizePopupChecks.ts checks the popups.
// Nothing here imports Bombadil, so Node can load it directly in
// resizeChecks.test.mjs.
import { fitDifference } from '../crumbs/cameraFit.ts';
import { MAX_CAMERA_SCALE, MIN_CAMERA_SCALE, parseCameraTransform } from './chromeChecks.ts';

/** The window sizes the resize spec turns between. */
export const VISUALISER_VIEWPORTS = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 390, height: 844 },
  landscape: { width: 844, height: 390 },
  narrow: { width: 320, height: 568 },
} as const;

export type VisualiserViewportName = keyof typeof VISUALISER_VIEWPORTS;

/** At or below this width the header drops its Dark mode toggle for StructureNav's More menu (VisualiserHeader.tsx). */
export const HEADER_COLLAPSE_MAX_WIDTH_PX = 560;
/** At or below this height the Speed menu lays its speeds out 4 across (Transport.module.css). */
export const SHORT_VIEWPORT_MAX_HEIGHT_PX = 520;
/** The smallest stage that still shows a drawing. */
export const MIN_STAGE_WIDTH_PX = 200;
export const MIN_STAGE_HEIGHT_PX = 200;
/** The Speed menu's speeds (Transport.tsx). */
export const EXPECTED_SPEED_OPTION_COUNT = 11;

/** The topics the resize spec visits, one per kind of drawing. */
export const RESIZE_TOPICS = ['linked-lists', 'binary-search-trees', 'sorting-algorithms', 'hash-tables'] as const;

/** A box in viewport pixels, as from `getBoundingClientRect`. */
export type RectBox = { left: number; top: number; right: number; bottom: number; width: number; height: number };

export type Viewport = { width: number; height: number };

/** The open popup, if any, and where its parts sit. */
export type PopupSnapshot =
  | { kind: 'closed' }
  | { kind: 'speed'; box: RectBox | null; options: RectBox[] }
  | { kind: 'menu'; box: RectBox | null; itemCount: number }
  | { kind: 'dialog'; box: RectBox | null; dialogClose: DialogClose };

/** The Shortcuts dialog's Close button: where it sits, and where to click it when it is shown and uncovered. */
export type DialogClose = { box: RectBox | null; disabled: boolean; target: object | null };

/** Where the visualiser's landmarks sit, read from the page. */
export type VisualiserLayoutSnapshot = {
  viewport: Viewport;
  horizontalOverflow: boolean;
  brandBox: RectBox | null;
  hasHeaderThemeToggle: boolean;
  themeToggleBox: RectBox | null;
  hasMoreButton: boolean;
  stageBox: RectBox | null;
  /** The stage's bands kept free above (data actions) and at the right (zoom column), from --fit-inset-*. */
  stageInsets: { top: number; right: number };
  cameraTransform: string;
  hasInvalidCameraTransform: boolean;
  visibleShapeCount: number;
  shapesBox: RectBox | null;
  dataActionsBox: RectBox | null;
  zoomControlsBox: RectBox | null;
  transportBox: RectBox | null;
  sliderBox: RectBox | null;
  speedTriggerBox: RectBox | null;
  operationsBox: RectBox | null;
  codePanelBox: RectBox | null;
};

/** The named viewport of exactly this size, or null. */
export function viewportNameOf(viewport: Viewport): VisualiserViewportName | null {
  for (const name of Object.keys(VISUALISER_VIEWPORTS) as VisualiserViewportName[]) {
    const size = VISUALISER_VIEWPORTS[name];
    if (size.width === viewport.width && size.height === viewport.height) return name;
  }
  return null;
}

const hasFiniteEdges = (box: RectBox): boolean =>
  [box.left, box.top, box.right, box.bottom, box.width, box.height].every(Number.isFinite);

/** A box with finite edges and a positive size. */
export const isSizedBox = (box: RectBox | null): box is RectBox =>
  box !== null && hasFiniteEdges(box) && box.width > 0 && box.height > 0;

/** A shown box whose left and right edges sit within the viewport's width. */
export function isBoxHorizontallyInViewport(box: RectBox | null, viewportWidth: number, tolerancePx = 2): boolean {
  if (!Number.isFinite(viewportWidth) || !Number.isFinite(tolerancePx)) return false;
  if (!isSizedBox(box)) return false;
  return box.left >= -tolerancePx && box.right <= viewportWidth + tolerancePx;
}

/** A shown box that sits wholly on screen. */
export function isBoxFullyInViewport(box: RectBox | null, viewport: Viewport, tolerancePx = 2): boolean {
  if (!Number.isFinite(viewport.height)) return false;
  if (!isBoxHorizontallyInViewport(box, viewport.width, tolerancePx)) return false;
  return box !== null && box.top >= -tolerancePx && box.bottom <= viewport.height + tolerancePx;
}

/** Two shown boxes that overlap by more than `tolerancePx` on both axes. */
export function rectsOverlap(a: RectBox, b: RectBox, tolerancePx = 1): boolean {
  if (!isSizedBox(a) || !isSizedBox(b)) return false;
  const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return overlapX > tolerancePx && overlapY > tolerancePx;
}

/** A box in words, for diagnostics. */
export const describeBox = (box: RectBox | null): string =>
  box === null ? 'missing' : `[${box.left}, ${box.right}] x [${box.top}, ${box.bottom}] (${box.width}x${box.height})`;

/** Why the camera transform is wrong for the drawing, or null. */
function cameraDifference(snap: VisualiserLayoutSnapshot): string | null {
  if (snap.hasInvalidCameraTransform) {
    return `Stage camera transform "${snap.cameraTransform}" holds NaN, Infinity or is missing once fitted`;
  }
  const parsed = parseCameraTransform(snap.cameraTransform);
  switch (parsed.kind) {
    case 'invalid':
      return `Stage camera transform "${parsed.raw}" is not translate(...) scale(...)`;
    case 'parsed':
      return parsed.scale >= MIN_CAMERA_SCALE && parsed.scale <= MAX_CAMERA_SCALE
        ? null
        : `Stage camera scale ${parsed.scale} is outside [${MIN_CAMERA_SCALE}, ${MAX_CAMERA_SCALE}]`;
    case 'none':
      return snap.visibleShapeCount > 0
        ? `Stage shows ${snap.visibleShapeCount} shapes with no camera transform`
        : null;
    default:
      return parsed satisfies never;
  }
}

const SHAPES_SLACK_PX = 4;
const STAGE_SLACK_PX = 2;

/** Why the drawn shapes spill out of the stage, or null. */
function shapesDifference(shapes: RectBox, stage: RectBox): string | null {
  if (!isSizedBox(shapes)) return `drawn shapes have no size: ${describeBox(shapes)}`;
  const inside =
    shapes.left >= stage.left - SHAPES_SLACK_PX &&
    shapes.right <= stage.right + SHAPES_SLACK_PX &&
    shapes.top >= stage.top - SHAPES_SLACK_PX &&
    shapes.bottom <= stage.bottom + SHAPES_SLACK_PX;
  return inside ? null : `drawn shapes ${describeBox(shapes)} spill out of the stage ${describeBox(stage)}`;
}

/** How far off a fitted drawing may be, as a share of the stage's size, past cameraFit.ts's 2px (all 4 topics measured 0px off). */
const FIT_LOOSE = 0.005;

/** Why a drawing at rest is not centred and fitted in the stage less its insets (stageBounds.ts fitView), or null. */
function fittedDifference(snap: VisualiserLayoutSnapshot, shapes: RectBox, stage: RectBox): string | null {
  const parsed = parseCameraTransform(snap.cameraTransform);
  if (parsed.kind !== 'parsed') return null;
  const { top, right } = snap.stageInsets;
  const usable = { x: stage.left, y: stage.top + top, width: stage.width - right, height: stage.height - top };
  const box = { x: shapes.left, y: shapes.top, width: shapes.width, height: shapes.height };
  const fit = fitDifference(box, usable, parsed.scale, FIT_LOOSE);
  return fit === null ? null : `${fit} (shapes ${describeBox(shapes)}, stage ${describeBox(stage)} less insets ${top}px top, ${right}px right)`;
}

/** Why a control on the stage (data actions or zoom) is misplaced, or null. */
function stageControlDifference(name: string, box: RectBox | null, stage: RectBox, vw: number): string | null {
  if (box === null) return null;
  if (!isSizedBox(box)) return `${name} has no size: ${describeBox(box)}`;
  if (!isBoxHorizontallyInViewport(box, vw)) {
    return `${name} ${describeBox(box)} is off the ${vw}px-wide viewport`;
  }
  if (box.left < stage.left - STAGE_SLACK_PX || box.right > stage.right + STAGE_SLACK_PX) {
    return `${name} ${describeBox(box)} sits outside the stage ${describeBox(stage)}`;
  }
  return null;
}

/** Why a required control is missing or off screen sideways, or null. */
function requiredDifference(name: string, box: RectBox | null, vw: number): string | null {
  if (box === null) return `${name} is missing`;
  return isBoxHorizontallyInViewport(box, vw) ? null : `${name} ${describeBox(box)} is off the ${vw}px-wide viewport`;
}

/**
 * Why the visualiser's layout is wrong for its window, or null: no sideways
 * scroll, the header collapsed exactly at 560px and below, a big enough stage
 * with a valid camera holding the drawing (and, with `checkFitted`, at rest,
 * centred and fitted to it), and every control on screen.
 */
export function visualiserLayoutDifference(
  snap: VisualiserLayoutSnapshot,
  options?: { checkShapesInsideStage?: boolean; checkFitted?: boolean },
): string | null {
  const vw = snap.viewport.width;
  const size = `${vw}x${snap.viewport.height}`;
  if (snap.horizontalOverflow) return `the page scrolls sideways at ${size}`;
  if (!isBoxHorizontallyInViewport(snap.brandBox, vw)) {
    return `the structs.sh brand ${describeBox(snap.brandBox)} is off screen at ${size}`;
  }
  if (vw <= HEADER_COLLAPSE_MAX_WIDTH_PX) {
    if (snap.hasHeaderThemeToggle) {
      return `the header keeps its Dark mode toggle at ${size} (collapses at <= ${HEADER_COLLAPSE_MAX_WIDTH_PX}px)`;
    }
    if (!snap.hasMoreButton) return `the collapsed header has no More button at ${size}`;
  } else {
    if (!snap.hasHeaderThemeToggle) {
      return `the header lost its Dark mode toggle at ${size} (only collapses at <= ${HEADER_COLLAPSE_MAX_WIDTH_PX}px)`;
    }
    if (!isBoxHorizontallyInViewport(snap.themeToggleBox, vw)) {
      return `the Dark mode toggle ${describeBox(snap.themeToggleBox)} is off screen at ${size}`;
    }
  }
  const stage = snap.stageBox;
  if (!isBoxHorizontallyInViewport(stage, vw) || stage === null) {
    return `the stage ${describeBox(stage)} is off screen at ${size}`;
  }
  if (stage.width < MIN_STAGE_WIDTH_PX || stage.height < MIN_STAGE_HEIGHT_PX) {
    return `the stage ${describeBox(stage)} is smaller than ${MIN_STAGE_WIDTH_PX}x${MIN_STAGE_HEIGHT_PX} at ${size}`;
  }
  const camera = cameraDifference(snap);
  if (camera !== null) return `${camera} at ${size}`;
  const checkShapes = options?.checkShapesInsideStage !== false || options?.checkFitted === true;
  if (checkShapes && snap.visibleShapeCount > 0 && snap.shapesBox === null) {
    return `stage has ${snap.visibleShapeCount} visible shape(s) with no measurable screen bounds at ${size}`;
  }
  if (options?.checkShapesInsideStage !== false && snap.visibleShapeCount > 0 && snap.shapesBox !== null) {
    const shapes = shapesDifference(snap.shapesBox, stage);
    if (shapes !== null) return `${shapes} at ${size}`;
  }
  if (options?.checkFitted === true && snap.visibleShapeCount > 0 && snap.shapesBox !== null) {
    const fitted = fittedDifference(snap, snap.shapesBox, stage);
    if (fitted !== null) return `${fitted} at ${size}`;
  }
  const data = stageControlDifference('the data actions', snap.dataActionsBox, stage, vw);
  if (data !== null) return `${data} at ${size}`;
  const zoom = stageControlDifference('the zoom controls', snap.zoomControlsBox, stage, vw);
  if (zoom !== null) return `${zoom} at ${size}`;
  if (snap.dataActionsBox && snap.zoomControlsBox && rectsOverlap(snap.dataActionsBox, snap.zoomControlsBox)) {
    return `the data actions ${describeBox(snap.dataActionsBox)} overlap the zoom controls ${describeBox(snap.zoomControlsBox)} at ${size}`;
  }
  const required: [string, RectBox | null][] = [
    ['the playback toolbar', snap.transportBox],
    ['the timeline slider', snap.sliderBox],
    ['the Speed trigger', snap.speedTriggerBox],
    ['the operations panel', snap.operationsBox],
    ['the code panel', snap.codePanelBox],
  ];
  for (const [name, box] of required) {
    const difference = requiredDifference(name, box, vw);
    if (difference !== null) return `${difference} at ${size}`;
  }
  return null;
}
