import { describe, expect, it } from 'vitest';
import { homeView, type DrawnNode } from './homeView';
import type { Size, View } from './viewState';

// The room a node needs round its centre, from the spec (B50):
// left max(60, half), right max(110, half), above 140, below 60 with no names
// and 170 + 40 * (n - 1) with n names; half is 10 + 12 * (longest name + 1).
//
// What a pane shows at 100%: the viewBox is 2 * max(side, 500) on each side and
// the svg fits all of it, so the axis with more units per px sets both.
//   489x350 (1280x800): viewBox 1000x1000, 1000/350 units per px -> 1397.142857 x 1000
//   364x638 (phone):    viewBox 1000x1276, 1000/364 units per px -> 1000 x 1752.747253
//   799x600 (1900x1300): viewBox 1598x1200, 2 units per px       -> 1598 x 1200
const DESKTOP = Object.freeze({ width: 489, height: 350 });
const PHONE = Object.freeze({ width: 364, height: 638 });
const LARGE = Object.freeze({ width: 799, height: 600 });
const DESKTOP_WIDE = (489 * 1000) / 350;
const PHONE_HIGH = (638 * 1000) / 364;

const node = (x: number, y: number, ...names: string[]): DrawnNode => ({ x, y, names });
const row = (count: number, y = 0, from = 0): DrawnNode[] =>
  Array.from({ length: count }, (_, i) => node(from + 200 * i, y));
const column = (count: number, x = 0, from = 0): DrawnNode[] =>
  Array.from({ length: count }, (_, i) => node(x, from + 200 * i));
const letters = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));
/** Two nodes d apart named with 8 letters: half is 10 + 12 * 9 = 118 each side, 170 below. */
const named = (d: number) => [node(0, 0, 'pointerA'), node(d, 0, 'pointerB')];
/** Nine nodes 200 apart, "list" on the first: room -70..1710 x -140..170, middle x 820. */
const NINE = [node(0, 0, 'list'), ...row(8, 0, 200)];
const at = (x: number, y: number, scale = 100): View => ({ center: { x, y }, scale });

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function describeDrawing(nodes: readonly DrawnNode[], pane: Size): string {
  const listed = nodes.slice(0, 5).map(({ x, y, names }) => {
    const shortened = names.map((n) => (n.length > 12 ? `${n.length} letters` : n));
    return names.length === 0 ? `(${x}, ${y})` : `(${x}, ${y}) [${shortened.join(', ')}]`;
  });
  const more = nodes.length > 5 ? ` and ${nodes.length - 5} more` : '';
  return `nodes ${listed.join(' ') || 'none'}${more} in a ${pane.width}x${pane.height} pane`;
}

const homeOf = (nodes: readonly DrawnNode[], pane: Size) =>
  homeView(deepFreeze(structuredClone(nodes)), deepFreeze({ ...pane }));

type Case = { name: string; nodes: DrawnNode[]; pane: Size; expected: View; why: string };

const CASES: Case[] = [
  // A drawing that fits at 100% round its mean is shown exactly as before.
  {
    name: 'the measured three-node start is at its mean (333.3, 250)',
    nodes: [node(200, 100, 'list'), node(400, 100), node(400, 550)],
    pane: DESKTOP,
    expected: at(1000 / 3, 250),
    why: 'its room 130..510 x -40..610 ("list": half 70) is inside -365.2..1031.9 x -250..750, what the pane shows round the mean',
  },
  ...[DESKTOP, PHONE, LARGE].flatMap((pane) => [
    {
      name: `one node in ${pane.width}x${pane.height}`,
      nodes: [node(0, 0)],
      pane,
      expected: at(0, 0),
      why: 'one node is its own mean and needs 170x200',
    },
    {
      name: `linked_list.c line 19 in ${pane.width}x${pane.height}`,
      nodes: [node(0, 0, 'list'), node(200, 0)],
      pane,
      expected: at(100, 0),
      why: 'the room -70..310 x -140..170 fits round the mean (100, 0) in the smallest pane',
    },
  ]),
  // The edge of fitting at 100%.
  {
    name: 'a row 1397 wide just fits',
    nodes: named(1161),
    pane: DESKTOP,
    expected: at(580.5, 0),
    why: 'the room -118..1279 is 1397 wide, under the 1397.14 shown, and its mean is its middle',
  },
  {
    name: 'a row 1398 wide just does not',
    nodes: named(1162),
    pane: DESKTOP,
    expected: at(581, 0, (100 * DESKTOP_WIDE) / 1398),
    why: 'the room -118..1280 is 1398 wide, so it zooms out to 1397.14 / 1398 round its middle 581',
  },
  {
    name: 'a column 1000 high just fits',
    nodes: [node(0, 0), node(0, 800)],
    pane: DESKTOP,
    expected: at(0, 360),
    why: 'the room -140..860 fills the 1000 shown only round 360; the mean 400 would cut off the bottom',
  },
  {
    name: 'a column 1001 high just does not',
    nodes: [node(0, 0), node(0, 801)],
    pane: DESKTOP,
    expected: at(0, 360.5, 100000 / 1001),
    why: 'the room -140..861 is 1001 high, so it zooms out to 1000 / 1001 round its middle',
  },
  // Too big for 100%.
  {
    name: 'a tall drawing',
    nodes: [0, 300, 600, 900].map((y) => node(0, y)),
    pane: DESKTOP,
    expected: at(0, 410, 100 / 1.1),
    why: 'the room -140..960 is 1100 high; at 90.9% the pane shows 1536.9 wide, so x keeps the mean 0',
  },
  {
    name: 'a column of 9 on a phone',
    nodes: column(9),
    pane: PHONE,
    expected: at(0, 760, (100 * PHONE_HIGH) / 1800),
    why: 'the room -140..1660 is 1800 high; the phone shows 1752.75',
  },
  {
    name: 'nine in a row at 1280x800',
    nodes: NINE,
    pane: DESKTOP,
    expected: at(820, 0, (100 * DESKTOP_WIDE) / 1780),
    why: '1397.14 of the 1780-wide room fit, 78.5%; y keeps the mean 0',
  },
  {
    name: 'nine in a row on a phone',
    nodes: NINE,
    pane: PHONE,
    expected: at(820, 0, 100000 / 1780),
    why: '1000 of 1780 fit, 56.2%',
  },
  {
    name: 'nine in a row at 1900x1300',
    nodes: NINE,
    pane: LARGE,
    expected: at(820, 0, 159800 / 1780),
    why: '1598 of 1780 fit, 89.8%',
  },
  // Names.
  {
    name: 'a long name on the last node',
    nodes: [...row(5), node(1000, 0, 'x'.repeat(30))],
    pane: DESKTOP,
    expected: at(661, 0, (100 * DESKTOP_WIDE) / 1442),
    why: 'a 30-letter name has half 382, so the room is -60..1382 (1442 wide, middle 661); without it -60..1110 would fit',
  },
  ...[
    ['p', 'y'.repeat(40)],
    ['y'.repeat(40), 'p'],
  ].map((names) => ({
    name: `the longest of ${names.map((n) => n.length).join(' and ')} letters counts`,
    nodes: [node(0, 0, ...names)],
    pane: PHONE,
    expected: at(0, 0, 100000 / 1004),
    why: 'the 40-letter name has half 502, so the room is 1004 wide and the phone shows 1000',
  })),
  {
    name: 'a short name keeps 60 left and 110 right',
    nodes: [node(0, 0, 'ab'), node(1227, 0, 'ab')],
    pane: DESKTOP,
    expected: at(1337 - DESKTOP_WIDE / 2, 0),
    why: '"ab" has half 46; the room -60..1337 fits, but round the mean 613.5 the right edge 1312.1 would cut it, so it moves right',
  },
  {
    name: 'ten names',
    nodes: [node(0, 0, ...letters(10))],
    pane: DESKTOP,
    expected: at(0, 30),
    why: 'the room goes 530 below, 30 past what the mean shows, so the centre moves down 30',
  },
  {
    name: 'twenty names',
    nodes: [node(0, 0, ...letters(20))],
    pane: DESKTOP,
    expected: at(0, 395, 100000 / 1070),
    why: 'the room goes 930 below, 1070 high in all, middle 395',
  },
  // A drawing that fits but not round its mean moves only as far as it must.
  ...[
    {
      across: [0, 200, 400, 1200],
      x: 1310 - DESKTOP_WIDE / 2,
      why: 'the mean 450 is left of 611.43',
    },
    {
      across: [0, 800, 1000, 1200],
      x: -60 + DESKTOP_WIDE / 2,
      why: 'the mean 750 is right of 638.57',
    },
  ].map(({ across, x, why }) => ({
    name: `a row at ${across.join(', ')} moves on x`,
    nodes: across.map((nx) => node(nx, 0)),
    pane: DESKTOP,
    expected: at(x, 0),
    why: `the room -60..1310 fits only with the centre in 611.43..638.57, and ${why}`,
  })),
  ...[
    { ys: [0, 100, 790], y: 350, why: 'the mean 296.7 is above 350' },
    { ys: [0, 690, 790], y: 360, why: 'the mean 493.3 is below 360' },
  ].map(({ ys, y, why }) => ({
    name: `a column at ${ys.join(', ')} moves on y`,
    nodes: ys.map((ny) => node(0, ny)),
    pane: DESKTOP,
    expected: at(0, y),
    why: `the room -140..850 fits only with the centre in 350..360, and ${why}`,
  })),
  // Never below 25%.
  {
    name: 'too big for 25% on both axes',
    nodes: [...row(30), ...column(29, 0, 200)],
    pane: DESKTOP,
    expected: at(2925, 2860, 25),
    why: 'the room -60..5910 x -140..5860 is more than the 5588.6 x 4000 shown at 25%, so it is centred on its middle, not the mean (1474.6, 1474.6)',
  },
  {
    name: 'too wide for 25%',
    nodes: row(30),
    pane: DESKTOP,
    expected: at(2925, 0, 25),
    why: 'x is too wide even at 25% so it takes the middle; y fits round its mean 0',
  },
  // Nothing to fit.
  ...[
    DESKTOP,
    PHONE,
    LARGE,
    { width: 0, height: 0 },
    { width: 0, height: 350 },
    { width: 489, height: 0 },
  ].map((pane) => ({
    name: `no nodes in ${pane.width}x${pane.height}`,
    nodes: [],
    pane,
    expected: at(0, 0),
    why: 'nothing is drawn',
  })),
  ...[
    { width: 0, height: 350 },
    { width: 489, height: 0 },
    { width: 0, height: 0 },
  ].flatMap((pane) => [
    {
      name: `two nodes in ${pane.width}x${pane.height}`,
      nodes: [node(0, 0), node(200, 100)],
      pane,
      expected: at(100, 50),
      why: 'nothing is shown, so nothing is measured: the mean at 100%',
    },
    {
      name: `thirty nodes in ${pane.width}x${pane.height}`,
      nodes: row(30),
      pane,
      expected: at(2900, 0),
      why: 'nothing is shown, so even a huge drawing is at 100% on its mean',
    },
  ]),
];

describe('homeView: worked examples', () => {
  it.each(CASES)('$name', ({ nodes, pane, expected, why }) => {
    const home = homeOf(nodes, pane);
    const context = describeDrawing(nodes, pane);
    expect(
      home.scale,
      `${context}: the scale should be ${expected.scale}% because ${why}`
    ).toBeCloseTo(expected.scale, 6);
    expect(
      home.center.x,
      `${context}: the centre x should be ${expected.center.x} because ${why}`
    ).toBeCloseTo(expected.center.x, 6);
    expect(
      home.center.y,
      `${context}: the centre y should be ${expected.center.y} because ${why}`
    ).toBeCloseTo(expected.center.y, 6);
  });

  it('a drawing that fits is at exactly 100%, not a float near it', () => {
    expect(
      homeOf(CASES[0].nodes, DESKTOP).scale,
      'the measured three-node start in a 489x350 pane fits, so its scale should be exactly 100'
    ).toBe(100);
  });

  it('reads frozen nodes, names and pane only', () => {
    const nodes = deepFreeze([node(0, 0, 'list', 'head'), ...row(9, 0, 200)]);
    const pane = deepFreeze({ width: 489, height: 350 });
    expect(
      () => homeView(nodes, pane),
      'homeView on 10 frozen nodes with frozen names in a frozen 489x350 pane should not write to them'
    ).not.toThrow();
    expect(
      homeView(nodes, pane),
      'homeView on the same input twice should give the same view'
    ).toEqual(homeView(nodes, pane));
  });
});

// A sweep over random drawings and panes ----------------------------------------
type Box = { left: number; right: number; top: number; bottom: number };

/** Park-Miller: the same numbers for the same seed. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function roomOf({ x, y, names }: DrawnNode): Box {
  const longest = Math.max(0, ...names.map((name) => name.length));
  const half = names.length === 0 ? 0 : 10 + 12 * (longest + 1);
  const below = names.length === 0 ? 60 : 170 + 40 * (names.length - 1);
  return {
    left: x - Math.max(60, half),
    right: x + Math.max(110, half),
    top: y - 140,
    bottom: y + below,
  };
}

function boundsOf(nodes: readonly DrawnNode[]): Box {
  const rooms = nodes.map(roomOf);
  return {
    left: Math.min(...rooms.map((r) => r.left)),
    right: Math.max(...rooms.map((r) => r.right)),
    top: Math.min(...rooms.map((r) => r.top)),
    bottom: Math.max(...rooms.map((r) => r.bottom)),
  };
}

/** What the pane shows at `scale`, in drawing units. */
function shownAt(pane: Size, scale: number): Size {
  const units = Math.max(
    (2 * Math.max(pane.width, 500)) / pane.width,
    (2 * Math.max(pane.height, 500)) / pane.height
  );
  return { width: (pane.width * units * 100) / scale, height: (pane.height * units * 100) / scale };
}

const next = random(50);
const int = (from: number, to: number) => from + Math.floor(next() * (to - from + 1));
const SWEEP = Array.from({ length: 600 }, () => {
  const side = () => (next() < 0.08 ? 0 : int(80, 2200));
  const pane = { width: side(), height: side() };
  const spread = [300, 1500, 6000][int(0, 2)];
  const nodes = Array.from({ length: int(0, 30) }, () => {
    const names = Array.from({ length: next() < 0.5 ? 0 : int(1, 5) }, () =>
      'n'.repeat(int(1, 45))
    );
    return node(int(-spread, spread), int(-spread, spread), ...names);
  });
  return { pane, nodes, home: homeOf(nodes, pane) };
});
const MEASURED = SWEEP.filter(
  ({ nodes, pane }) => nodes.length > 0 && pane.width > 0 && pane.height > 0
);
const slack = (size: number) => 1e-6 * Math.max(1, size);

const isCovered = (nodes: readonly DrawnNode[], pane: Size, view: View): boolean => {
  const shown = shownAt(pane, view.scale);
  const units = shown.width / pane.width;
  const eps = 1e-6 * units;
  const [right, top, bottom] = [
    view.center.x + shown.width / 2,
    view.center.y - shown.height / 2,
    view.center.y + shown.height / 2,
  ];
  return nodes.some(({ x, y, names }) =>
    [
      { right: x + 52, top: y - 52, bottom: y + 52 },
      ...names.map((n, i) => ({
        right: x + 10 + 12 * (n.length + 1),
        top: y + 115 + 40 * i,
        bottom: y + 170 + 40 * i,
      })),
    ].some(
      (b) =>
        (b.right > right - 50 * units + eps && b.top < top + 50 * units - eps) ||
        (b.right > right - 60 * units + eps && b.bottom > bottom - 40 * units + eps)
    )
  );
};

describe('homeView: 600 random drawings and panes', () => {
  it('the sweep mixes drawings that fit and drawings that do not', () => {
    const zoomedOut = MEASURED.filter(({ home }) => home.scale < 100).length;
    expect(MEASURED.length, 'the sweep should measure most of its 600 cases').toBeGreaterThan(400);
    expect(
      zoomedOut,
      'the sweep should include over 50 drawings that need zooming out'
    ).toBeGreaterThan(50);
    expect(
      MEASURED.length - zoomedOut,
      'the sweep should include over 50 drawings that fit at 100%'
    ).toBeGreaterThan(50);
  });

  it('the scale is 25..100, and nothing is NaN or Infinity', () => {
    SWEEP.forEach(({ nodes, pane, home }) => {
      const context = describeDrawing(nodes, pane);
      expect(
        [home.scale, home.center.x, home.center.y].every(Number.isFinite),
        `${context}: the view ${JSON.stringify(home)} should be finite`
      ).toBe(true);
      expect(home.scale, `${context}: the scale should be at least 25%`).toBeGreaterThanOrEqual(25);
      expect(home.scale, `${context}: the scale should be at most 100%`).toBeLessThanOrEqual(100);
    });
  });

  it("above 25% every node's whole room is in view", () => {
    MEASURED.filter(({ home }) => home.scale > 25).forEach(({ nodes, pane, home }) => {
      const view = shownAt(pane, home.scale);
      const context = `${describeDrawing(nodes, pane)}, shown at ${home.scale}% round (${home.center.x}, ${home.center.y}) as ${view.width}x${view.height}`;
      nodes.forEach((drawn, i) => {
        const room = roomOf(drawn);
        const inside =
          room.left >= home.center.x - view.width / 2 - slack(view.width) &&
          room.right <= home.center.x + view.width / 2 + slack(view.width) &&
          room.top >= home.center.y - view.height / 2 - slack(view.height) &&
          room.bottom <= home.center.y + view.height / 2 + slack(view.height);
        expect(
          inside,
          `${context}: node ${i}'s room ${JSON.stringify(room)} should be wholly in view`
        ).toBe(true);
      });
    });
  });

  it('below 100% at least one axis of the available region is full', () => {
    const insetsList = [
      { right: 0, top: 0, bottom: 0 },
      { right: 60, top: 0, bottom: 0 },
      { right: 0, top: 50, bottom: 40 },
    ];
    MEASURED.filter(({ home }) => home.scale < 100).forEach(({ nodes, pane, home }) => {
      const view = shownAt(pane, home.scale);
      const units = view.width / pane.width;
      const bounds = boundsOf(nodes);
      const fillsOne = insetsList.some((insets) => {
        const w = Math.max(1, pane.width - insets.right) * units;
        const h = Math.max(1, pane.height - insets.top - insets.bottom) * units;
        const fill = Math.max((bounds.right - bounds.left) / w, (bounds.bottom - bounds.top) / h);
        return Math.abs(fill - 1) <= 1e-6 || (home.scale === 25 && fill >= 1 - 1e-6);
      });
      expect(
        fillsOne,
        `${describeDrawing(nodes, pane)} at ${home.scale}% (${view.width}x${view.height}): the room ${JSON.stringify(bounds)} should fill at least one axis of the pane or a control-clear region`
      ).toBe(true);
    });
  });

  it('a drawing that fits at 100% without hitting a control stays at 100%, on its mean when that shows it all', () => {
    MEASURED.forEach(({ nodes, pane, home }) => {
      const bounds = boundsOf(nodes);
      const { width, height } = shownAt(pane, 100);
      if (bounds.right - bounds.left > width || bounds.bottom - bounds.top > height) return;
      const mean = {
        x: nodes.reduce((s, n) => s + n.x, 0) / nodes.length,
        y: nodes.reduce((s, n) => s + n.y, 0) / nodes.length,
      };
      const center = {
        x: Math.min(Math.max(mean.x, bounds.right - width / 2), bounds.left + width / 2),
        y: Math.min(Math.max(mean.y, bounds.bottom - height / 2), bounds.top + height / 2),
      };
      if (isCovered(nodes, pane, { center, scale: 100 })) return;
      const context = describeDrawing(nodes, pane);
      expect(
        home.scale,
        `${context}: the room fits at 100% clear of the controls, so the scale should be 100`
      ).toBe(100);
      expect(home.center.x, `${context}: centre x should be ${center.x}`).toBeCloseTo(center.x, 9);
      expect(home.center.y, `${context}: centre y should be ${center.y}`).toBeCloseTo(center.y, 9);
    });
  });
});
