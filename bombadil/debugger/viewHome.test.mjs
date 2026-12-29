// viewHome.ts: the view the page locks to (B50), Bombadil's own copy of the
// client's rule. Each node needs room round its centre: left max(60, half),
// right max(110, half), 140 above, 60 below with no names or 170 + 40 * (n - 1)
// with n names, where half is 10 + 12 * (longest name + 1). The view is at most
// 100% and at least 25%, zoomed out just enough for the room to fit, centred on
// the mean moved as little as needed, or on the room's middle on an axis that
// is full. The box is 2 * max(side, 500) * 100 / scale on each side round the
// centre. observeHome waits 300ms at the same box and scale.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, expectCall, load, show } from './configTestKit.mjs';

const { homeOf, observeHome, REST_MS } = await load('./viewHome.ts');

const box = (x, y, width, height) => ({ x, y, width, height });
const node = (x, y, ...names) => ({ x, y, names });
const row = (count, y = 0, from = 0) => Array.from({ length: count }, (_, i) => node(from + 200 * i, y));
const column = (count, x = 0, from = 0) => Array.from({ length: count }, (_, i) => node(x, from + 200 * i));

// What each pane shows at 100%: 489x350 (1280x800) 1397.14 x 1000; 364x638 (phone) 1000 x 1752.75; 799x600 1598 x 1200.
const DESKTOP = { width: 489, height: 350 };
const PHONE = { width: 364, height: 638 };
const LARGE = { width: 799, height: 600 };
const DESKTOP_WIDE = (489 * 1000) / 350;
const PHONE_HIGH = (638 * 1000) / 364;

/** The home at (x, y) and `scale` in `pane`: its viewBox is 2 * max(side, 500) * 100 / scale round the centre. */
function home(pane, x, y, scale = 100) {
  const width = (2 * Math.max(pane.width, 500) * 100) / scale;
  const height = (2 * Math.max(pane.height, 500) * 100) / scale;
  return { box: box(x - width / 2, y - height / 2, width, height), scale };
}

const close = (a, b) => typeof a === 'number' && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
const sameHome = (a, b) =>
  a !== null && typeof a === 'object' && close(a.scale, b.scale) && ['x', 'y', 'width', 'height'].every((k) => close(a.box?.[k], b.box[k]));

function describeDrawing(nodes, pane) {
  const shown = nodes.slice(0, 5).map(({ x, y, names }) => `(${x}, ${y})${names.length ? ` [${names.map((n) => (n.length > 12 ? `${n.length} letters` : n)).join(', ')}]` : ''}`);
  return `nodes ${shown.join(' ') || 'none'}${nodes.length > 5 ? ` and ${nodes.length - 5} more` : ''} in a ${pane.width}x${pane.height} pane`;
}

/** homeOf on frozen copies is `expected`, numbers within 1e-6. */
function expectHome(nodes, pane, expected, why) {
  const actual = homeOf(deepFreeze(structuredClone(nodes)), deepFreeze({ ...pane }));
  assert.ok(sameHome(actual, expected), `homeOf(${describeDrawing(nodes, pane)}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
  return actual;
}

describe('homeOf: a drawing that fits round its mean is shown as before', () => {
  it('at its mean at exactly 100%', () => {
    const start = expectHome([node(200, 100, 'list'), node(400, 100), node(400, 550)], DESKTOP, home(DESKTOP, 1000 / 3, 250),
      'the room 130..510 x -40..610 is inside the 1397.14 x 1000 the pane shows round the mean (333.3, 250)');
    assert.equal(start.scale, 100, `a drawing that fits should be at exactly 100%; got ${show(start.scale)}`);
    for (const pane of [DESKTOP, PHONE, LARGE]) {
      expectHome([node(0, 0)], pane, home(pane, 0, 0), 'one node is its own mean');
      expectHome([node(0, 0, 'list'), node(200, 0)], pane, home(pane, 100, 0), 'linked_list.c line 19: room -70..310 fits round (100, 0)');
    }
  });
});

describe('homeOf: the edge of fitting', () => {
  // 8-letter names: half 10 + 12 * 9 = 118 each side.
  const named = (d) => [node(0, 0, 'pointerA'), node(d, 0, 'pointerB')];
  it('a room 1397 wide fits the 1397.14 shown; 1398 zooms out to centre on its middle', () => {
    expectHome(named(1161), DESKTOP, home(DESKTOP, 580.5, 0), 'room -118..1279 fits at 100% round its mean 580.5');
    expectHome(named(1162), DESKTOP, home(DESKTOP, 581, 0, (100 * DESKTOP_WIDE) / 1398), 'room -118..1280 is 1398 wide: 1397.14 / 1398');
  });
  it('a room 1000 high fits, moved up from its mean; 1001 zooms out', () => {
    expectHome([node(0, 0), node(0, 800)], DESKTOP, home(DESKTOP, 0, 360), 'room -140..860 fills the 1000 shown only round 360, not the mean 400');
    expectHome([node(0, 0), node(0, 801)], DESKTOP, home(DESKTOP, 0, 360.5, 100000 / 1001), 'room -140..861 is 1001 high; middle 360.5');
  });
});

describe('homeOf: too big for 100%', () => {
  it('a tall drawing fills the height round its middle; x keeps the mean', () => {
    expectHome([0, 300, 600, 900].map((y) => node(0, y)), DESKTOP, home(DESKTOP, 0, 410, 100 / 1.1), 'room -140..960 is 1100 high');
    expectHome(column(9), PHONE, home(PHONE, 0, 760, (100 * PHONE_HIGH) / 1800), 'room -140..1660 is 1800 high; the phone shows 1752.75');
  });
  it('nine nodes in a row with "list" on the first, at 1280x800, on a phone and at 1900x1300', () => {
    const nine = [node(0, 0, 'list'), ...row(8, 0, 200)];
    const at1280 = expectHome(nine, DESKTOP, home(DESKTOP, 820, 0, (100 * DESKTOP_WIDE) / 1780), 'room -70..1710 is 1780 wide: 78.5%');
    assert.ok(Math.abs(at1280.box.width - 1780 * 1000 / DESKTOP_WIDE) < 1e-6, `at 78.5% the 489x350 box should be 1274.0 wide; got ${show(at1280.box)}`);
    expectHome(nine, PHONE, home(PHONE, 820, 0, 100000 / 1780), 'the phone shows 1000 of 1780: 56.2%');
    expectHome(nine, LARGE, home(LARGE, 820, 0, 159800 / 1780), '1598 of 1780: 89.8%');
  });
});

describe('homeOf: names', () => {
  it('a long name widens the room both ways', () => {
    // 30 letters: half 10 + 12 * 31 = 382, so room -60..1382 (1442 wide), middle 661.
    expectHome([...row(5), node(1000, 0, 'x'.repeat(30))], DESKTOP, home(DESKTOP, 661, 0, (100 * DESKTOP_WIDE) / 1442), 'the name makes the room 1442 wide');
  });
  it('the longest of several names counts, in either order', () => {
    for (const names of [['p', 'y'.repeat(40)], ['y'.repeat(40), 'p']]) {
      expectHome([node(0, 0, ...names)], PHONE, home(PHONE, 0, 0, 100000 / 1004), 'the 40-letter name: half 502, room 1004 wide, the phone shows 1000');
    }
  });
  it('a short name keeps 60 left and 110 right', () => {
    expectHome([node(0, 0, 'ab'), node(1227, 0, 'ab')], DESKTOP, home(DESKTOP, 1337 - DESKTOP_WIDE / 2, 0), '"ab" has half 46; room -60..1337 fits only right of the mean 613.5');
  });
  it('many names push the room down', () => {
    const letters = (n) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));
    expectHome([node(0, 0, ...letters(10))], DESKTOP, home(DESKTOP, 0, 30), 'ten names: 530 below, 30 past what the mean shows');
    expectHome([node(0, 0, ...letters(20))], DESKTOP, home(DESKTOP, 0, 395, 100000 / 1070), 'twenty names: 930 below, room 1070 high');
  });
});

describe('homeOf: moves only as far as it must', () => {
  it('on x and y, both ways', () => {
    // Room -60..1310: centre in 611.43..638.57. Room -140..850: centre in 350..360.
    expectHome([0, 200, 400, 1200].map((x) => node(x, 0)), DESKTOP, home(DESKTOP, 1310 - DESKTOP_WIDE / 2, 0), 'the mean 450 is left of 611.43');
    expectHome([0, 800, 1000, 1200].map((x) => node(x, 0)), DESKTOP, home(DESKTOP, -60 + DESKTOP_WIDE / 2, 0), 'the mean 750 is right of 638.57');
    expectHome([0, 100, 790].map((y) => node(0, y)), DESKTOP, home(DESKTOP, 0, 350), 'the mean 296.7 is above 350');
    expectHome([0, 690, 790].map((y) => node(0, y)), DESKTOP, home(DESKTOP, 0, 360), 'the mean 493.3 is below 360');
  });
});

describe('homeOf: limits and empty cases', () => {
  it('never below 25%: too big on both axes is centred on its middle', () => {
    expectHome([...row(30), ...column(29, 0, 200)], DESKTOP, home(DESKTOP, 2925, 2860, 25), 'room -60..5910 x -140..5860 is more than the 5588.6 x 4000 shown at 25%');
    expectHome(row(30), DESKTOP, home(DESKTOP, 2925, 0, 25), 'x is too wide at 25%; y fits round the mean 0');
  });
  it('no nodes: (0, 0) at 100%; a zero-sided pane: the mean at 100%', () => {
    const panes = [DESKTOP, PHONE, { width: 0, height: 0 }, { width: 0, height: 350 }, { width: 489, height: 0 }];
    for (const pane of panes) expectHome([], pane, home(pane, 0, 0), 'nothing is drawn');
    for (const pane of panes.slice(2)) {
      expectHome([node(0, 0), node(200, 100)], pane, home(pane, 100, 50), 'nothing is shown, so nothing is measured');
      expectHome(row(30), pane, home(pane, 2900, 0), 'nothing is shown, even for a huge drawing');
    }
  });
  it('reads its frozen inputs only', () => {
    const nodes = deepFreeze([node(0, 0, 'list', 'head'), ...row(9, 0, 200)]);
    assert.doesNotThrow(() => homeOf(nodes, deepFreeze({ width: 489, height: 350 })), 'homeOf should only read its frozen nodes, names and pane');
  });
});

describe('homeOf: 300 random drawings and panes', () => {
  /** mulberry32 */
  const random = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const roomOf = ({ x, y, names }) => {
    const half = names.length === 0 ? 0 : 10 + 12 * (Math.max(...names.map((n) => n.length)) + 1);
    return { left: x - Math.max(60, half), right: x + Math.max(110, half), top: y - 140, bottom: y + (names.length === 0 ? 60 : 170 + 40 * (names.length - 1)) };
  };
  it('the scale is 25..100; above 25% every room is in the box; below 100% one axis of the pane or a clear region is full', () => {
    const next = random(50);
    const int = (from, to) => from + Math.floor(next() * (to - from + 1));
    const insetsList = [
      { right: 0, top: 0, bottom: 0 },
      { right: 60, top: 0, bottom: 0 },
      { right: 0, top: 50, bottom: 40 },
    ];
    let zoomedOut = 0;
    for (let i = 0; i < 300; i += 1) {
      const pane = { width: int(80, 2200), height: int(80, 2200) };
      const spread = [300, 1500, 6000][int(0, 2)];
      const nodes = Array.from({ length: int(1, 30) }, () => node(int(-spread, spread), int(-spread, spread),
        ...Array.from({ length: next() < 0.5 ? 0 : int(1, 5) }, () => 'n'.repeat(int(1, 45)))));
      const { box: shown, scale } = homeOf(deepFreeze(structuredClone(nodes)), deepFreeze({ ...pane }));
      const context = `homeOf(${describeDrawing(nodes, pane)}) gave ${show(shown)} at ${scale}%`;
      assert.ok(scale >= 25 && scale <= 100, `${context}: the scale should be 25..100`);
      // The svg fits the whole box, so on the axis it does not fill it shows more.
      const units = Math.max(shown.width / pane.width, shown.height / pane.height);
      const seen = { left: shown.x + shown.width / 2 - (pane.width * units) / 2, top: shown.y + shown.height / 2 - (pane.height * units) / 2, width: pane.width * units, height: pane.height * units };
      const rooms = nodes.map(roomOf);
      const slack = 1e-6 * Math.max(seen.width, seen.height);
      if (scale > 25) {
        rooms.forEach((room, n) => assert.ok(room.left >= seen.left - slack && room.right <= seen.left + seen.width + slack
          && room.top >= seen.top - slack && room.bottom <= seen.top + seen.height + slack, `${context}: node ${n}'s room ${show(room)} should be in view ${show(seen)}`));
      }
      if (scale < 100) {
        zoomedOut += 1;
        const width = Math.max(...rooms.map((r) => r.right)) - Math.min(...rooms.map((r) => r.left));
        const height = Math.max(...rooms.map((r) => r.bottom)) - Math.min(...rooms.map((r) => r.top));
        const fillsOne = insetsList.some((insets) => {
          const w = Math.max(1, pane.width - insets.right) * units;
          const h = Math.max(1, pane.height - insets.top - insets.bottom) * units;
          const fill = Math.max(width / w, height / h);
          return Math.abs(fill - 1) <= 1e-6 || (scale === 25 && fill >= 1 - 1e-6);
        });
        assert.ok(fillsOne, `${context}: below 100% the ${width}x${height} room should fill one axis of ${show(seen)} or a control-clear region`);
      }
    }
    assert.ok(zoomedOut > 30 && zoomedOut < 270, `the sweep should mix drawings that fit and drawings that do not; ${zoomedOut} of 300 zoomed out`);
  });

  it('keeps a top-right node and a bottom-right name clear of the controls, and handles boundary cases', () => {
    const edgesOf = (shown, pane) => {
      const units = Math.max(shown.width / pane.width, shown.height / pane.height);
      const right = shown.x + shown.width / 2 + (pane.width * units) / 2;
      const top = shown.y + shown.height / 2 - (pane.height * units) / 2;
      const bottom = shown.y + shown.height / 2 + (pane.height * units) / 2;
      return { units, right, top, bottom };
    };
    const topRight = [node(0, 0, 'list'), ...row(6, 0, 200), node(200, 350, 'other'), node(200, 700, 'solo', 'extra')];
    const topHome = homeOf(topRight, DESKTOP);
    const t = edgesOf(topHome.box, DESKTOP);
    assert.ok(1200 + 52 <= t.right - 50 * t.units + 1e-6 * t.units || 0 - 52 >= t.top + 50 * t.units - 1e-6 * t.units,
      `homeOf(top-right node in 489x350) gave ${show(topHome)}: node (1200, 0) should clear the lock button`);

    // Bottom-right name flush with the left-of-controls edge stays at 100% and clears the percent label.
    const bottomRight = [node(0, 0), node(0, 300), node(800, 600, 'bottomRightPtr')];
    const bottomHome = homeOf(bottomRight, DESKTOP);
    const b = edgesOf(bottomHome.box, DESKTOP);
    assert.equal(bottomHome.scale, 100, `bottom-right name in 489x350 should fit left of controls at 100%; got ${show(bottomHome)}`);
    assert.ok(800 + 190 <= b.right - 60 * b.units + 1e-6 * b.units || 600 + 170 <= b.bottom - 40 * b.units + 1e-6 * b.units,
      `homeOf(bottom-right name in 489x350) gave ${show(bottomHome)}: bottomRightPtr should clear the percent label`);

    // Wide name below top-right node does not trigger lock-button avoidance.
    const separate = homeOf([node(0, 0), node(1000, 0, 'bottomRightPtr'), node(0, 900)], { width: 640, height: 550 });
    assert.equal(separate.scale, 100, `wide name below top-right node in 640x550 should stay at 100%; got ${show(separate)}`);

    // Exact 25% fit in the left region clears the lock button.
    const exactPane = { width: 600, height: 550 };
    const exactHome = homeOf([node(0, 0), node(4000, 0), node(0, 4200)], exactPane);
    const e = edgesOf(exactHome.box, exactPane);
    assert.equal(exactHome.scale, 25, `exact 25% fit in 600x550 should be 25%; got ${show(exactHome)}`);
    assert.ok(4000 + 52 <= e.right - 50 * e.units + 1e-6 * e.units || 0 - 52 >= e.top + 50 * e.units - 1e-6 * e.units,
      `exact 25% fit in 600x550 gave ${show(exactHome)}: node (4000, 0) should clear the lock button`);
  });
});

describe('observeHome', () => {
  const moving = { status: 'moving' };
  const measuring = (shown, since) => ({ status: 'measuring', home: shown, since });
  const stable = (shown, since) => ({ status: 'stable', home: shown, since });
  const sample = (state, shown, now, expected, why) => expectCall('observeHome', observeHome, [state, shown, now], expected, why);
  const START = home(DESKTOP, 1000 / 3, 250);
  const MIDDLE = home(DESKTOP, 1000 / 3 + 30, 250);
  const ZOOMED = { box: START.box, scale: 78.5 };

  it('REST_MS is 300', () => assert.equal(REST_MS, 300, `REST_MS should be 300ms of the same home before it is stable; got ${show(REST_MS)}`));
  it('requires 300ms at the same box and scale even when an intermediate drawing has valid nodes', () => {
    const first = sample(moving, MIDDLE, 100, measuring(MIDDLE, 100), 'a valid drawing can still be in motion');
    const changed = sample(first, START, 399, measuring(START, 399), 'a new box restarts the interval at 299ms');
    const early = sample(changed, structuredClone(START), 400, measuring(START, 399), 'only the old box has had 300ms');
    const waiting = sample(early, structuredClone(START), 698, measuring(START, 399), 'the current home has held for 299ms');
    const settled = sample(waiting, structuredClone(START), 699, stable(START, 399), '300ms at the same home keeps the start time');
    sample(settled, structuredClone(START), 800, stable(START, 399), 'an unchanged home stays stable');
    sample(settled, MIDDLE, 900, measuring(MIDDLE, 900), 'a settled drawing can move again');
  });
  it('a change of scale alone restarts the 300ms, at any stage', () => {
    sample(measuring(START, 100), ZOOMED, 350, measuring(ZOOMED, 350), 'the same box at 78.5% is another home');
    sample(stable(START, 100), ZOOMED, 900, measuring(ZOOMED, 900), 'a stable home that zooms out is measured again');
  });
  it('a missing drawing clears the home and its start time at any stage', () => {
    for (const state of [moving, measuring(START, 100), stable(START, 100)]) sample(state, null, 500, moving, 'a missing drawing breaks the interval');
  });
});
