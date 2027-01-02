// Layout and popup checks for the visualiser at desktop, phone (390x844),
// landscape phone (844x390) and narrow (320x568) viewports, as the resize
// spec sees them after each SetViewport, and B72's narrow Speed menu gate.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  EXPECTED_SPEED_OPTION_COUNT,
  HEADER_COLLAPSE_MAX_WIDTH_PX,
  MIN_STAGE_HEIGHT_PX,
  MIN_STAGE_WIDTH_PX,
  RESIZE_TOPICS,
  SHORT_VIEWPORT_MAX_HEIGHT_PX,
  VISUALISER_VIEWPORTS,
  isBoxFullyInViewport,
  isBoxHorizontallyInViewport,
  rectsOverlap,
  viewportNameOf,
  visualiserLayoutDifference,
} from './resizeChecks.ts';
import { isB72SpeedClip, popupViewportDifference, SINGLE_COLUMN_SPEED_MIN_SIDE_PX, speedListScrolls } from './resizePopupChecks.ts';

/** JSON for messages, with NaN/Infinity spelled out instead of collapsing to null. */
const finite = (_key, x) => (typeof x === 'number' && !Number.isFinite(x) ? String(x) : x);
const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value, finite));

/** Runs one table row: calls `fn(...args)` and asserts the result, naming inputs, rule and actual. */
const expectResult = (name, fn, args, expected, why) => {
  const actual = fn(...args);
  assert.equal(
    actual,
    expected,
    `${name}(${args.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
  );
};

/** Asserts a `...Difference` result: null when `valid`, otherwise a non-empty diagnostic string. */
const expectDifference = (name, actual, valid, label, why) => {
  if (valid) {
    assert.equal(actual, null, `${name}(${label}) should be null because ${why}; got ${show(actual)}`);
    return;
  }
  assert.ok(
    typeof actual === 'string' && actual.trim().length > 0,
    `${name}(${label}) should be a non-empty diagnostic because ${why}; got ${show(actual)}`,
  );
};

// ---------- Fixtures ----------

const rect = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });
const vp = (width, height) => ({ width, height });
const DESKTOP = vp(1280, 800);
const PHONE = vp(390, 844);
const LANDSCAPE = vp(844, 390);
const NARROW = vp(320, 568);
const NAMED = [['desktop', DESKTOP], ['phone', PHONE], ['landscape', LANDSCAPE], ['narrow', NARROW]];

/** A stage spanning the viewport under the header, at least 200px tall even on 844x390. */
const defaultStage = ({ width, height }) => rect(0, 56, width, Math.max(200, Math.min(400, height - 170)));

/**
 * A valid layout snapshot for `viewport`. Stage children (shapes, data actions,
 * zoom controls) are placed from `stage`; `overrides` are spread last.
 */
const layout = (viewport, { stage = defaultStage(viewport), ...overrides } = {}) => {
  const { width } = viewport;
  const collapsed = width <= 560;
  return {
    viewport,
    horizontalOverflow: false,
    brandBox: rect(8, 8, 100, 32),
    hasHeaderThemeToggle: !collapsed,
    themeToggleBox: collapsed ? null : rect(width - 48, 8, 40, 32),
    hasMoreButton: collapsed,
    stageBox: stage,
    stageInsets: { top: 56, right: collapsed ? 58 : 0 },
    cameraTransform: 'translate(10px, 20px) scale(1)',
    hasInvalidCameraTransform: false,
    visibleShapeCount: 3,
    shapesBox: rect(stage.left + 20, stage.top + 20, stage.width - 40, stage.height - 40),
    dataActionsBox: rect(stage.left + 8, stage.top + 8, 80, 32),
    zoomControlsBox: rect(stage.right - 104, stage.top + 8, 96, 32),
    transportBox: rect(8, stage.bottom + 8, width - 16, 40),
    sliderBox: rect(8, stage.bottom + 56, width - 16, 16),
    speedTriggerBox: rect(width - 80, stage.bottom + 8, 72, 40),
    operationsBox: rect(8, stage.bottom + 80, width - 16, 120),
    codePanelBox: rect(8, stage.bottom + 210, width - 16, 200),
    ...overrides,
  };
};

const vpLabel = ({ width, height }) => `${width}x${height}`;
const checkLayout = (snap, valid, why, options) => () => {
  const args = options === undefined ? [snap] : [snap, options];
  const label = `${vpLabel(snap.viewport)} ${args.map(show).join(', ')}`;
  expectDifference('visualiserLayoutDifference', visualiserLayoutDifference(...args), valid, label, why);
};

// ---------- Constants ----------

describe('resize constants', () => {
  it('pins the viewports, breakpoints, stage minimums, speed option count and topics', () => {
    const cases = [
      ['VISUALISER_VIEWPORTS', VISUALISER_VIEWPORTS, { desktop: DESKTOP, phone: PHONE, landscape: LANDSCAPE, narrow: NARROW }],
      ['HEADER_COLLAPSE_MAX_WIDTH_PX', HEADER_COLLAPSE_MAX_WIDTH_PX, 560],
      ['SHORT_VIEWPORT_MAX_HEIGHT_PX', SHORT_VIEWPORT_MAX_HEIGHT_PX, 520],
      ['MIN_STAGE_WIDTH_PX', MIN_STAGE_WIDTH_PX, 200],
      ['MIN_STAGE_HEIGHT_PX', MIN_STAGE_HEIGHT_PX, 200],
      ['EXPECTED_SPEED_OPTION_COUNT', EXPECTED_SPEED_OPTION_COUNT, 11],
      ['SINGLE_COLUMN_SPEED_MIN_SIDE_PX', SINGLE_COLUMN_SPEED_MIN_SIDE_PX, 373],
      ['RESIZE_TOPICS', RESIZE_TOPICS, ['linked-lists', 'binary-search-trees', 'sorting-algorithms', 'hash-tables']],
    ];
    for (const [name, actual, expected] of cases) {
      assert.deepEqual(actual, expected, `${name} should be ${show(expected)} to match the visualiser's layout; got ${show(actual)}`);
    }
  });
});

// ---------- viewportNameOf ----------

describe('viewportNameOf', () => {
  for (const [name, viewport] of NAMED) {
    it(`names ${vpLabel(viewport)} as ${name}`, () => {
      expectResult('viewportNameOf', viewportNameOf, [viewport], name, `${vpLabel(viewport)} is the ${name} viewport`);
    });
  }
  const unnamed = [
    [vp(390, 845), 'one pixel taller than the phone is not the phone'],
    [vp(844, 844), 'only the exact landscape size counts'],
    [vp(800, 1280), 'a rotated desktop is not the desktop'],
    [vp(1024, 768), 'an unlisted size has no name'],
  ];
  for (const [viewport, why] of unnamed) {
    it(`is null for ${vpLabel(viewport)}: ${why}`, () => expectResult('viewportNameOf', viewportNameOf, [viewport], null, why));
  }
});

// ---------- isBoxHorizontallyInViewport / isBoxFullyInViewport ----------

describe('isBoxHorizontallyInViewport', () => {
  const fn = isBoxHorizontallyInViewport;
  const cases = [
    [[rect(0, 0, 390, 40), 390], true, 'a box spanning exactly the viewport width fits'],
    [[rect(-2, 0, 100, 40), 390], true, '2px left overhang is within the default tolerance'],
    [[rect(-3, 0, 100, 40), 390], false, '3px left overhang is beyond the default 2px tolerance'],
    [[rect(292, 0, 100, 40), 390], true, 'right edge 392 is within 2px of 390'],
    [[rect(293, 0, 100, 40), 390], false, 'right edge 393 is beyond 2px of 390'],
    [[rect(10, -500, 100, 2000), 390], true, 'only the horizontal extent is checked'],
    [[rect(-1, 0, 100, 40), 390, 0], false, 'with tolerance 0 a 1px overhang fails'],
    [[rect(-8, 0, 100, 40), 390, 10], true, 'a custom 10px tolerance accepts an 8px overhang'],
    [[null, 390], false, 'a missing box is not in the viewport'],
    [[{ ...rect(0, 0, 100, 40), left: NaN }, 390], false, 'a NaN edge is not a real position'],
  ];
  for (const [args, expected, why] of cases) it(`${expected}: ${why}`, () => expectResult('isBoxHorizontallyInViewport', fn, args, expected, why));
});

describe('isBoxFullyInViewport', () => {
  const fn = isBoxFullyInViewport;
  const cases = [
    [[rect(0, 0, 844, 390), LANDSCAPE], true, 'a box covering exactly the viewport fits'],
    [[rect(700, 300, 100, 92), LANDSCAPE], true, 'bottom 392 is within 2px of 390'],
    [[rect(700, 300, 100, 93), LANDSCAPE], false, 'bottom 393 clips below the 390px landscape viewport'],
    [[rect(700, -3, 100, 50), LANDSCAPE], false, 'top -3 clips above the viewport'],
    [[rect(-3, 10, 100, 50), LANDSCAPE], false, 'left -3 clips past the left edge'],
    [[rect(800, 10, 47, 50), LANDSCAPE], false, 'right 847 clips past the right edge'],
    [[rect(10, 10, 100, 50), LANDSCAPE, 0], true, 'a box well inside fits with tolerance 0'],
    [[rect(10, 341, 100, 50), LANDSCAPE, 0], false, 'with tolerance 0, bottom 391 clips'],
    [[null, PHONE], false, 'a missing box is not in the viewport'],
    [[{ ...rect(0, 0, 100, 40), bottom: Infinity }, PHONE], false, 'an infinite edge is not a real position'],
  ];
  for (const [args, expected, why] of cases) it(`${expected}: ${why}`, () => expectResult('isBoxFullyInViewport', fn, args, expected, why));
});

// ---------- rectsOverlap ----------

describe('rectsOverlap', () => {
  const a = rect(0, 0, 100, 40);
  const cases = [
    [[a, rect(100, 0, 100, 40)], false, 'boxes that only touch at an edge do not overlap'],
    [[a, rect(99, 0, 100, 40)], false, 'a 1px overlap is within the default 1px tolerance'],
    [[a, rect(98, 0, 100, 40)], true, 'a 2px overlap is beyond the default 1px tolerance'],
    [[a, rect(50, 40, 100, 40)], false, 'boxes stacked vertically do not overlap'],
    [[a, rect(50, 20, 100, 40)], true, 'boxes crossing on both axes overlap'],
    [[a, rect(10, 10, 20, 20)], true, 'a box inside another overlaps it'],
    [[rect(10, 10, 20, 20), a], true, 'overlap is symmetric'],
    [[a, rect(99, 0, 100, 40), 0], true, 'with tolerance 0 a 1px overlap counts'],
  ];
  for (const [args, expected, why] of cases) it(`${expected}: ${why}`, () => expectResult('rectsOverlap', rectsOverlap, args, expected, why));
});

// ---------- visualiserLayoutDifference ----------

describe('visualiserLayoutDifference accepts valid layouts', () => {
  for (const [name, viewport] of NAMED) {
    it(`accepts the ${name} layout`, checkLayout(layout(viewport), true, `every ${vpLabel(viewport)} element is on screen`));
  }
  const accepted = [
    [layout(vp(560, 800)), 'at exactly 560px the header is collapsed into More'],
    [layout(vp(561, 800)), 'at 561px the header shows its own theme toggle'],
    [layout(DESKTOP, { hasMoreButton: true }), 'above 560px a More button is not forbidden'],
    [layout(PHONE, { stage: rect(0, 56, 200, 200) }), 'a 200x200 stage meets both minimums'],
    [layout(PHONE, { cameraTransform: 'translate(0px, 0px) scale(0.05)' }), '0.05 is the minimum camera scale'],
    [layout(PHONE, { cameraTransform: 'translate(-50px, 30px) scale(3)' }), '3 is the maximum camera scale'],
    [layout(PHONE, { cameraTransform: '', visibleShapeCount: 0, shapesBox: null }), 'an empty stage may have no camera yet'],
    [layout(PHONE, { shapesBox: rect(-4, 52, 398, 408) }), 'shapes 4px past every stage edge are within tolerance'],
    [layout(PHONE, { visibleShapeCount: 0, shapesBox: rect(-100, 0, 600, 900) }), 'with no visible shapes their box is ignored'],
    [layout(PHONE, { dataActionsBox: null, zoomControlsBox: null }), 'stage overlays may be absent'],
    [layout(PHONE, { transportBox: rect(8, 900, 374, 40), codePanelBox: rect(8, 1200, 374, 200) }), 'controls below the fold are only checked horizontally'],
  ];
  for (const [snap, why] of accepted) it(`accepts: ${why}`, checkLayout(snap, true, why));

  it('accepts shapes overflowing the stage when checkShapesInsideStage is false', checkLayout(
    layout(LANDSCAPE, { shapesBox: rect(-200, 0, 1400, 900) }), true, 'the caller opted out of the shapes-in-stage check', { checkShapesInsideStage: false },
  ));
  it('still checks shapes when checkShapesInsideStage is true', checkLayout(
    layout(LANDSCAPE, { shapesBox: rect(-200, 0, 1400, 900) }), false, 'shapes spill far outside the stage', { checkShapesInsideStage: true },
  ));
});

describe('visualiserLayoutDifference rejects header problems', () => {
  const rejected = [
    [layout(PHONE, { horizontalOverflow: true }), 'the page scrolls sideways'],
    [layout(PHONE, { brandBox: null }), 'the brand link is missing'],
    [layout(PHONE, { brandBox: rect(300, 8, 100, 32) }), 'the brand runs off the right edge'],
    [layout(LANDSCAPE, { brandBox: rect(-5, 8, 100, 32) }), 'the brand runs off the left edge'],
    [layout(PHONE, { hasHeaderThemeToggle: true, themeToggleBox: rect(342, 8, 40, 32) }), 'at 390px the theme toggle belongs in More'],
    [layout(PHONE, { hasMoreButton: false }), 'at 390px the collapsed header needs a More button'],
    [layout(NARROW, { hasMoreButton: false }), 'at 320px the collapsed header needs a More button'],
    [layout(vp(560, 800), { hasHeaderThemeToggle: true, themeToggleBox: rect(512, 8, 40, 32) }), '560px is still collapsed'],
    [layout(vp(561, 800), { hasHeaderThemeToggle: false, themeToggleBox: null }), '561px must show the header toggle'],
    [layout(LANDSCAPE, { hasHeaderThemeToggle: false, themeToggleBox: null }), '844x390 is wider than 560 so the toggle stays'],
    [layout(DESKTOP, { themeToggleBox: null }), 'the desktop theme toggle has no box'],
    [layout(LANDSCAPE, { themeToggleBox: rect(820, 8, 40, 32) }), 'the landscape theme toggle runs off the right edge'],
  ];
  for (const [snap, why] of rejected) it(`rejects: ${why}`, checkLayout(snap, false, why));
});

describe('visualiserLayoutDifference rejects stage and camera problems', () => {
  const rejected = [
    [layout(PHONE, { shapesBox: null }), 'three SVG shapes collapsed by scale(0) have no screen bounds'],
    [layout(PHONE, { stageBox: null }), 'the stage is missing'],
    [layout(PHONE, { stageBox: rect(-20, 56, 410, 400) }), 'the stage hangs off the left edge'],
    [layout(PHONE, { stage: rect(0, 56, 199, 400) }), 'the stage is under 200px wide'],
    [layout(LANDSCAPE, { stage: rect(0, 56, 844, 199) }), 'the landscape stage is squashed under 200px tall'],
    [layout(PHONE, { hasInvalidCameraTransform: true }), 'the page flagged the camera transform as invalid'],
    [layout(PHONE, { cameraTransform: 'rotate(45deg)' }), 'the camera never rotates'],
    [layout(PHONE, { cameraTransform: 'matrix(1, 0, 0, 1, 0, 0)' }), 'matrix() is not the camera format'],
    [layout(PHONE, { cameraTransform: 'translate(0px, 0px) scale(0.04)' }), 'scale 0.04 is below 0.05'],
    [layout(LANDSCAPE, { cameraTransform: 'translate(0px, 0px) scale(3.01)' }), 'scale 3.01 is above 3'],
    [layout(PHONE, { cameraTransform: '' }), 'visible shapes need a fitted camera'],
  ];
  for (const [snap, why] of rejected) it(`rejects: ${why}`, checkLayout(snap, false, why));
});

describe('visualiserLayoutDifference rejects shapes outside the stage', () => {
  const stage = defaultStage(PHONE);
  const inside = rect(stage.left + 20, stage.top + 20, stage.width - 40, stage.height - 40);
  const rejected = [
    [{ ...inside, left: stage.left - 5 }, 'shapes 5px past the stage left edge'],
    [{ ...inside, right: stage.right + 5 }, 'shapes 5px past the stage right edge'],
    [{ ...inside, top: stage.top - 5 }, 'shapes 5px above the stage'],
    [{ ...inside, bottom: stage.bottom + 5 }, 'shapes 5px below the stage, clipped on a phone'],
    [{ ...inside, left: NaN }, 'a NaN shapes box is not a real position'],
    [{ ...inside, bottom: Infinity }, 'an infinite shapes box is not a real position'],
  ];
  for (const [shapesBox, why] of rejected) it(`rejects: ${why}`, checkLayout(layout(PHONE, { shapesBox }), false, why));
});

describe('visualiserLayoutDifference rejects misplaced stage overlays', () => {
  const inset = rect(100, 56, 1000, 400);
  const rejected = [
    [{ dataActionsBox: rect(97, 64, 80, 32) }, 'data actions start 3px left of the stage'],
    [{ zoomControlsBox: rect(1007, 64, 96, 32) }, 'zoom controls end 3px right of the stage'],
    [{ dataActionsBox: rect(1050, 64, 80, 32) }, 'data actions spill past the stage right edge'],
    [{ dataActionsBox: rect(300, 64, 200, 32), zoomControlsBox: rect(400, 64, 96, 32) }, 'data actions and zoom controls overlap'],
  ];
  for (const [overrides, why] of rejected) it(`rejects: ${why}`, checkLayout(layout(DESKTOP, { stage: inset, ...overrides }), false, why));

  const accepted = [
    [{ dataActionsBox: rect(98, 64, 80, 32) }, 'data actions 2px left of the stage are within tolerance'],
    [{ zoomControlsBox: rect(1006, 64, 96, 32) }, 'zoom controls 2px right of the stage are within tolerance'],
    [{ dataActionsBox: rect(300, 64, 100, 32), zoomControlsBox: rect(400, 64, 96, 32) }, 'touching overlays do not overlap'],
  ];
  for (const [overrides, why] of accepted) it(`accepts: ${why}`, checkLayout(layout(DESKTOP, { stage: inset, ...overrides }), true, why));

  it('rejects data actions past the left edge of a full-width phone stage', checkLayout(
    layout(PHONE, { dataActionsBox: rect(-3, 64, 80, 32) }), false, 'the overlay is cut off by the viewport',
  ));
});

describe('visualiserLayoutDifference rejects missing or clipped controls', () => {
  for (const key of ['transportBox', 'sliderBox', 'speedTriggerBox', 'operationsBox', 'codePanelBox']) {
    for (const [name, viewport] of [['phone', PHONE], ['landscape', LANDSCAPE]]) {
      it(`rejects a missing ${key} on ${name}`, checkLayout(layout(viewport, { [key]: null }), false, `${key} must be rendered`));
      const clipped = rect(viewport.width - 60, 500, 70, 40);
      it(`rejects ${key} clipped at the right edge on ${name}`, checkLayout(
        layout(viewport, { [key]: clipped }), false, `${key} ends 10px past ${viewport.width}px`,
      ));
    }
  }
});

describe('visualiserLayoutDifference with checkFitted: a drawing at rest is centred and fitted in the stage less its insets', () => {
  // Desktop: the usable stage is x 0..1280, y 112..556 (56px kept for the data actions).
  const desktopStage = rect(0, 56, 1280, 500);
  const desktop = (shapesBox, scale, overrides = {}) => layout(DESKTOP, {
    stage: desktopStage, shapesBox, cameraTransform: `translate(0px, 0px) scale(${scale})`, ...overrides,
  });
  const smallOffCentre = desktop(rect(20, 150, 200, 100), 0.5);
  const centredAtMax = desktop(rect(440, 234, 400, 200), 1.25);
  // Phone: the usable stage is x 12..320, y 112..336 (58px zoom column, 56px data actions); free margins 15.4px across.
  const phoneStage = rect(12, 56, 366, 280);
  const phone = (shapesBox, scale) => layout(PHONE, { stage: phoneStage, shapesBox, cameraTransform: `translate(0px, 0px) scale(${scale})` });
  const phoneFitted = phone(rect(27.4, 174, 277.2, 100), 0.4);
  const phoneIgnoringZoomColumn = phone(rect(56.4, 174, 277.2, 100), 0.4);

  const rows = [
    [desktop(null, 1), { checkFitted: true, checkShapesInsideStage: false }, false, 'visible shapes with no bounds cannot be fitted even if containment is disabled'],
    [smallOffCentre, { checkFitted: true }, false, 'a small drawing at the top left of a widened stage is contained but neither centred nor fitted, as when Stage misses a resize'],
    [smallOffCentre, { checkFitted: false }, true, 'during playback only containment is checked, and the drawing is inside the stage'],
    [smallOffCentre, undefined, true, 'checkFitted is off unless asked for'],
    [centredAtMax, { checkFitted: true }, true, 'a drawing centred in the usable stage at the largest scale, 1.25, is fitted'],
    [desktop(rect(440, 206, 400, 200), 1.25), { checkFitted: true }, false, 'centred on the whole stage, ignoring the 56px data-actions inset, is 28px too high'],
    [desktop(rect(540, 284, 200, 100), 0.9), { checkFitted: true }, false, 'a centred drawing below scale 1.25 that reaches no free margin could be drawn bigger'],
    [desktop(rect(440, 234, 400, 200), 1.3), { checkFitted: true }, false, 'scale 1.3 is over the 1.25 fit limit'],
    [phoneFitted, { checkFitted: true }, true, 'a phone drawing filling the stage left of the zoom column, centred, is fitted'],
    [phoneIgnoringZoomColumn, { checkFitted: true }, false, 'centred on the whole phone stage, the drawing runs under the 58px zoom column'],
    [phoneIgnoringZoomColumn, { checkFitted: false }, true, 'the same drawing is still contained in the phone stage'],
    [desktop(rect(20, 150, 200, 100), 0.5, { visibleShapeCount: 0, shapesBox: null }), { checkFitted: true }, true, 'an empty stage has nothing to fit'],
  ];
  for (const [snap, options, valid, why] of rows) {
    it(`${valid ? 'accepts' : 'rejects'}: ${why}`, checkLayout(snap, valid, why, options));
  }
  it('names the stage insets when a drawing is not fitted', () => {
    const actual = visualiserLayoutDifference(phoneIgnoringZoomColumn, { checkFitted: true });
    assert.match(actual ?? '', /56px top, 58px right/, `a fit diagnostic should name the insets it measured against; got ${show(actual)}`);
  });
});

// ---------- popupViewportDifference ----------

const speedOptions = (left, top, count = 11, height = 24) =>
  Array.from({ length: count }, (_, i) => rect(left, top + i * height, 112, height));
const checkPopup = (popup, viewport, valid, why) => () => {
  const label = `${show(popup)}, ${vpLabel(viewport)}`;
  expectDifference('popupViewportDifference', popupViewportDifference(popup, viewport), valid, label, why);
};

describe('popupViewportDifference', () => {
  const landscapeSpeed = { kind: 'speed', box: rect(700, 100, 120, 272), options: speedOptions(704, 104) };
  const phoneSpeed = { kind: 'speed', box: rect(260, 500, 120, 272), options: speedOptions(264, 504) };
  const menu = { kind: 'menu', box: rect(190, 56, 192, 240), itemCount: 6 };
  const dialogClose = { box: rect(334, 128, 32, 32), disabled: false, target: { point: { x: 350, y: 144 } } };
  const dialog = { kind: 'dialog', box: rect(16, 120, 358, 480), dialogClose };
  const landscapeDialog = { ...dialog, box: rect(16, 29, 358, 331.6) };

  const accepted = [
    [{ kind: 'closed' }, PHONE, 'a closed popup has nothing to check'],
    [{ kind: 'closed' }, vp(1, 1), 'closed is accepted on any viewport'],
    [landscapeSpeed, LANDSCAPE, 'all 11 speed options fit above the 390px landscape bottom'],
    [phoneSpeed, PHONE, 'all 11 speed options fit on the phone'],
    [{ ...landscapeSpeed, box: rect(700, 120, 120, 272), options: speedOptions(704, 128) }, LANDSCAPE, 'the last option ends at 392, within 2px'],
    [menu, PHONE, 'the More menu fits the phone with items'],
    [{ ...menu, itemCount: 1 }, PHONE, 'one item is enough'],
    [{ ...menu, box: rect(120, 56, 192, 240) }, NARROW, 'the More menu fits the 320px viewport'],
    [landscapeDialog, LANDSCAPE, 'the landscape dialog has a clickable Close button'],
    [dialog, PHONE, 'the dialog and its close button fit the phone'],
  ];
  for (const [popup, viewport, why] of accepted) it(`accepts: ${why}`, checkPopup(popup, viewport, true, why));

  const rejected = [
    [{ ...landscapeSpeed, box: null }, LANDSCAPE, 'an open speed menu needs a box'],
    [{ ...landscapeSpeed, box: rect(760, 100, 120, 272) }, LANDSCAPE, 'the speed menu runs off the right edge'],
    [{ ...landscapeSpeed, options: speedOptions(704, 104, 10) }, LANDSCAPE, 'only 10 of the 11 speed options are listed'],
    [{ ...landscapeSpeed, options: speedOptions(704, 104, 12) }, LANDSCAPE, '12 speed options is not the expected 11'],
    [{ ...landscapeSpeed, options: speedOptions(704, 129) }, LANDSCAPE, 'the last speed option ends at 393, clipped below 390'],
    [{ ...landscapeSpeed, box: rect(700, 140, 120, 272), options: speedOptions(704, 144) }, LANDSCAPE, 'the speed menu bottom is clipped on landscape'],
    [{ ...phoneSpeed, options: [rect(-10, 504, 112, 24), ...speedOptions(264, 528, 10)] }, PHONE, 'one option is cut off on the left'],
    [{ kind: 'speed', box: rect(260, 100, 120, 100), options: speedOptions(264, 104) }, PHONE, 'a 100px-tall menu clips speeds 5 to 11, which are on screen but past its bottom'],
    [{ kind: 'speed', box: rect(260, 300, 120, 272), options: speedOptions(264, 280) }, PHONE, 'speed 1 starts 20px above the menu it scrolled out of'],
    [{ ...phoneSpeed, options: [rect(200, 504, 112, 24), ...speedOptions(264, 528, 10)] }, PHONE, 'speed 1 sticks 60px out of the menu on the left'],
    [{ ...menu, box: null }, PHONE, 'an open menu needs a box'],
    [{ ...menu, itemCount: 0 }, PHONE, 'an open menu must list at least one item'],
    [{ ...menu, box: rect(190, 200, 192, 240) }, LANDSCAPE, 'the menu bottom 440 is clipped below 390'],
    [{ ...dialog, box: null }, PHONE, 'an open dialog needs a box'],
    [{ ...landscapeDialog, dialogClose: { ...dialogClose, target: null } }, LANDSCAPE, 'a covered or hidden Close button still has an on-screen box'],
    [{ ...landscapeDialog, dialogClose: { ...dialogClose, disabled: true } }, LANDSCAPE, 'a disabled Close button cannot dismiss Shortcuts'],
    [{ ...dialog, dialogClose: { ...dialogClose, box: null, target: null } }, PHONE, 'an open dialog needs a close button'],
    [{ ...dialog, dialogClose: { ...dialogClose, box: rect(334, -3, 32, 32) } }, PHONE, 'the close button is clipped above the viewport'],
    [dialog, vp(320, 568), 'the dialog is wider than the 320px viewport'],
    [dialog, LANDSCAPE, 'the 480px tall dialog does not fit 390px landscape'],
  ];
  for (const [popup, viewport, why] of rejected) it(`rejects: ${why}`, checkPopup(popup, viewport, false, why));
});

// ---------- isB72SpeedClip ----------

describe('isB72SpeedClip excuses only a single-column Speed menu with no room on either side of its trigger', () => {
  // B72 as measured: on 320x568 the trigger sits at y 191..225 and the menu opens below,
  // clamped to 325px, so speeds 10 and 11 scroll past its bottom and the window's.
  const trigger = rect(240, 191, 72, 34);
  const options = (count = 11, left = 204, top = 241) => speedOptions(left, top, count, 32.8);
  const clipped = { kind: 'speed', box: rect(200, 233, 120, 325), options: options() };
  const check = (popup, viewport, scrolls, triggerBox, expected, why) => () =>
    expectResult('isB72SpeedClip', isB72SpeedClip, [popup, viewport, scrolls, triggerBox], expected, why);

  it('true: 320x568 with the trigger mid-screen, the scrolling menu clips speeds only vertically', check(
    clipped, NARROW, true, trigger, true, 'there are 191px above and 343px below the trigger, both under 373px',
  ));
  it('true: the same clip with the menu above a trigger centred at y=284', check(
    { kind: 'speed', box: rect(200, 10, 120, 249), options: options(11, 204, -60) }, NARROW, true, rect(240, 267, 72, 34), true,
    'there are 267px above and 267px below the trigger',
  ));
  it('true: a tied trigger (267px above and below) also accepts the menu wholly below it', check(
    { kind: 'speed', box: rect(200, 309, 120, 249), options: options(11, 204, 317) }, NARROW, true, rect(240, 267, 72, 34), true,
    'both sides tie at 267px so opening wholly below the trigger uses the roomier side',
  ));
  for (const [overflowY, scrollHeight, expected] of [
    ['auto', 361, true], ['scroll', 361, true], ['hidden', 361, false], ['clip', 361, false],
    ['visible', 361, false], ['auto', 321, false], ['scroll', 321, false],
  ]) {
    it(`checks overflow-y: ${overflowY} and ${scrollHeight}px content in the measured 321px list`, () => {
      const scrolls = speedListScrolls(overflowY, scrollHeight, 321);
      assert.equal(isB72SpeedClip(clipped, NARROW, scrolls, trigger), expected,
        `B72 requires user scrolling, got overflow-y: ${overflowY} and ${scrollHeight}px content inside 321px`);
    });
  }
  it('the clip is really failing popupViewportDifference', () => {
    const actual = popupViewportDifference(clipped, NARROW);
    assert.ok(typeof actual === 'string', `popupViewportDifference(${show(clipped)}, 320x568) should fail for B72's clip; got ${show(actual)}`);
  });

  const rejected = [
    [{ ...clipped, box: rect(200, 100, 120, 325) }, NARROW, true, trigger, 'a 325px menu at y 100..425 overlaps the trigger at y 191..225 instead of opening below it'],
    [{ ...clipped, box: rect(200, 10, 120, 175) }, NARROW, true, trigger, 'a menu above the trigger uses the smaller 191px side instead of the roomier 343px side below'],
    [{ ...clipped, box: rect(200, 233, 120, 100) }, NARROW, true, trigger, 'a max-height of 100px wastes space below the trigger even when the list scrolls'],
    [clipped, PHONE, true, rect(300, 500, 72, 34), 'on 390x844 a trigger at y 500 has 500px above it, so an enlarged scrolling list is a new bug'],
    [clipped, PHONE, true, rect(300, 200, 72, 34), 'on 390x844 a trigger at y 200 has 610px below it'],
    [clipped, DESKTOP, true, rect(1100, 700, 72, 34), 'on 1280x800 a trigger at y 700 has 700px above it'],
    [clipped, DESKTOP, true, rect(1100, 300, 72, 34), 'on 1280x800 a trigger at y 300 has 466px below it'],
    [{ ...clipped, box: rect(600, 20, 120, 325), options: options(11, 604, 28) }, LANDSCAPE, true, rect(640, 191, 72, 34), 'at 390px tall the speeds are laid out 4 across, so they must all fit'],
    [{ ...clipped, options: [rect(250, 241, 112, 32.8), ...options(10, 204, 274)] }, NARROW, true, trigger, 'speed 1 runs off the right of the 320px window: never excuse sideways clipping'],
    [{ ...clipped, options: [rect(150, 241, 112, 32.8), ...options(10, 204, 274)] }, NARROW, true, trigger, 'speed 1 sticks out of the menu on the left'],
    [clipped, NARROW, true, rect(240, 60, 72, 34), 'a trigger at y 60 has 474px below it, room for one column'],
    [clipped, NARROW, true, rect(240, 400, 72, 34), 'a trigger at y 400 has 400px above it, room for one column'],
    [clipped, NARROW, true, rect(240, SINGLE_COLUMN_SPEED_MIN_SIDE_PX, 72, 34), 'exactly 373px above the trigger is room enough'],
    [{ ...clipped, box: rect(200, 280, 120, 325) }, NARROW, true, trigger, 'the menu box itself runs off the bottom of the window'],
    [{ ...clipped, box: null }, NARROW, true, trigger, 'an open menu needs a box'],
    [clipped, NARROW, false, trigger, 'a menu that does not scroll clips nothing by B72'],
    [{ ...clipped, options: options(10) }, NARROW, true, trigger, 'only 10 speeds is another bug'],
    [clipped, NARROW, true, null, 'without the trigger the lack of room cannot be shown'],
    [clipped, NARROW, true, { ...trigger, top: NaN }, 'a NaN trigger box is not a real position'],
    [{ kind: 'menu', box: rect(120, 56, 192, 240), itemCount: 6 }, NARROW, true, trigger, 'only the Speed menu is gated'],
  ];
  for (const [popup, viewport, scrolls, triggerBox, why] of rejected) {
    it(`false: ${why}`, check(popup, viewport, scrolls, triggerBox, false, why));
  }
});
