import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  SVG_GEOMETRY_ATTRIBUTES,
  VIEWPORTS,
  findInvalidSvgAttributes,
  hasHorizontalOverflow,
  stagePanDestinations,
} from './geometry.ts';

describe('VIEWPORTS', () => {
  it('desktop is 1280x800', () => {
    assert.deepEqual(
      VIEWPORTS.desktop,
      { width: 1280, height: 800 },
      'VIEWPORTS.desktop should be { width: 1280, height: 800 }',
    );
  });

  it('phone is 390x844', () => {
    assert.deepEqual(
      VIEWPORTS.phone,
      { width: 390, height: 844 },
      'VIEWPORTS.phone should be { width: 390, height: 844 }',
    );
  });
});

describe('SVG_GEOMETRY_ATTRIBUTES', () => {
  const expected = [
    'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
    'width', 'height', 'd', 'points', 'transform', 'viewBox',
  ];

  for (const attr of expected) {
    it(`includes ${attr}`, () => {
      assert.ok(
        [...SVG_GEOMETRY_ATTRIBUTES].includes(attr),
        `SVG_GEOMETRY_ATTRIBUTES should include "${attr}"; got ${JSON.stringify([...SVG_GEOMETRY_ATTRIBUTES])}`,
      );
    });
  }
});

describe('findInvalidSvgAttributes', () => {
  it('returns [] for clean numeric geometry', () => {
    const attributes = {
      x: '0',
      y: '-12.5',
      transform: 'translate(10, 20)',
      d: 'M 0 0 L 10 20',
      viewBox: '0 0 800 600',
    };
    assert.deepEqual(
      findInvalidSvgAttributes(attributes),
      [],
      `findInvalidSvgAttributes(${JSON.stringify(attributes)}) should find nothing in clean values`,
    );
  });

  it('ignores null, undefined and empty values', () => {
    const attributes = { x: null, y: undefined, width: '' };
    assert.deepEqual(
      findInvalidSvgAttributes(attributes),
      [],
      'findInvalidSvgAttributes({ x: null, y: undefined, width: "" }) should skip missing values',
    );
  });

  it('ignores non-geometry attributes even when they contain NaN or Infinity', () => {
    const attributes = { id: 'NaN-node', class: 'infinity', 'data-label': 'NaN' };
    assert.deepEqual(
      findInvalidSvgAttributes(attributes),
      [],
      `findInvalidSvgAttributes(${JSON.stringify(attributes)}) should only check geometry attributes`,
    );
  });

  const invalid = [
    ['x', 'NaN'],
    ['y', 'nan'],
    ['width', 'Infinity'],
    ['height', '-Infinity'],
    ['r', '+Infinity'],
    ['transform', 'translate(NaN, 0)'],
    ['d', 'M 0 NaN L 10 Infinity'],
    ['d', 'MNaN 0'],
    ['d', 'M0 0L-Infinity,5'],
    ['d', 'M0 0LNaNZ'],
    ['viewBox', '0 0 NaN 100'],
  ];

  for (const [attr, value] of invalid) {
    it(`catches ${attr}="${value}"`, () => {
      assert.deepEqual(
        findInvalidSvgAttributes({ [attr]: value }),
        [{ attr, value }],
        `findInvalidSvgAttributes({ ${attr}: "${value}" }) should report the non-finite value`,
      );
    });
  }

  it('reports every offending attribute and only those', () => {
    const attributes = { x: 'NaN', y: '4', cx: 'Infinity', id: 'NaN' };
    const found = findInvalidSvgAttributes(attributes);
    const sorted = [...found].sort((a, b) => a.attr.localeCompare(b.attr));
    assert.deepEqual(
      sorted,
      [
        { attr: 'cx', value: 'Infinity' },
        { attr: 'x', value: 'NaN' },
      ],
      `findInvalidSvgAttributes(${JSON.stringify(attributes)}) should report x and cx only; got ${JSON.stringify(found)}`,
    );
  });

  const lookalikes = [
    ['transform', 'none'],
    ['d', 'M 0 0'],
    ['points', '0,0 10,10'],
  ];

  for (const [attr, value] of lookalikes) {
    it(`does not flag ${attr}="${value}"`, () => {
      assert.deepEqual(
        findInvalidSvgAttributes({ [attr]: value }),
        [],
        `findInvalidSvgAttributes({ ${attr}: "${value}" }) should not match "nan" inside an ordinary word or finite numbers`,
      );
    });
  }

  const unitSuffixedInvalid = [
    ['width', 'NaNpx'],
    ['height', '-Infinityrem'],
    ['r', 'Infinity%'],
    ['x', 'NaNem'],
    ['transform', 'rotate(NaNdeg)'],
    ['transform', 'translate(10px, Infinitypx)'],
  ];

  for (const [attr, value] of unitSuffixedInvalid) {
    it(`catches unit-suffixed ${attr}="${value}"`, () => {
      const found = findInvalidSvgAttributes({ [attr]: value });
      assert.deepEqual(
        found,
        [{ attr, value }],
        `findInvalidSvgAttributes({ ${attr}: "${value}" }) should report a NaN/Infinity followed directly by a CSS unit; got ${JSON.stringify(found)}`,
      );
    });
  }

  const unitLookalikes = [
    ['x', 'nanometer'],
    ['width', 'financial'],
    ['transform', 'translate(10px, 20px)'],
  ];

  for (const [attr, value] of unitLookalikes) {
    it(`does not flag unit lookalike ${attr}="${value}"`, () => {
      const found = findInvalidSvgAttributes({ [attr]: value });
      assert.deepEqual(
        found,
        [],
        `findInvalidSvgAttributes({ ${attr}: "${value}" }) should not treat words starting with or containing "nan"/"in" or finite unit lengths as non-finite; got ${JSON.stringify(found)}`,
      );
    });
  }
});

describe('hasHorizontalOverflow', () => {
  const cases = [
    { args: [400, 400], expected: false, why: 'equal widths do not overflow' },
    { args: [300, 400], expected: false, why: 'narrower content does not overflow' },
    { args: [401, 400], expected: false, why: 'the default 1px tolerance absorbs rounding' },
    { args: [402, 400], expected: true, why: '2px past the default 1px tolerance overflows' },
    { args: [402, 400, 3], expected: false, why: 'within a custom 3px tolerance' },
    { args: [404, 400, 3], expected: true, why: 'past a custom 3px tolerance' },
    { args: [401, 400, 0], expected: true, why: 'zero tolerance flags any overflow' },
  ];

  for (const { args, expected, why } of cases) {
    it(`hasHorizontalOverflow(${args.join(', ')}) is ${expected}`, () => {
      assert.equal(
        hasHorizontalOverflow(...args),
        expected,
        `hasHorizontalOverflow(${args.join(', ')}) should be ${expected}: ${why}`,
      );
    });
  }
});

describe('stagePanDestinations', () => {
  const vectors = [[60, 0], [-60, 0], [0, 45], [0, -45]];
  const phone = { width: 390, height: 844 };

  it('keeps all four pan destinations when well inside the viewport', () => {
    const got = stagePanDestinations({ x: 195, y: 300 }, phone, vectors);
    assert.deepEqual(
      got,
      [{ x: 255, y: 300 }, { x: 135, y: 300 }, { x: 195, y: 345 }, { x: 195, y: 255 }],
      `stagePanDestinations({195,300}, 390x844) should keep all 4 vectors; got ${JSON.stringify(got)}`,
    );
  });

  it('drops destinations that go negative or past the viewport edge on a scrolled phone', () => {
    const got = stagePanDestinations({ x: 195, y: 20 }, phone, vectors);
    assert.deepEqual(
      got,
      [{ x: 255, y: 20 }, { x: 135, y: 20 }, { x: 195, y: 65 }],
      `stagePanDestinations({195,20}, 390x844) should drop y=-25 so drags never go negative; got ${JSON.stringify(got)}`,
    );
    const corner = stagePanDestinations({ x: 350, y: 820 }, phone, vectors);
    assert.deepEqual(
      corner,
      [{ x: 290, y: 820 }, { x: 350, y: 775 }],
      `stagePanDestinations({350,820}, 390x844) should drop x>=390 and y>=844; got ${JSON.stringify(corner)}`,
    );
  });

  it('returns [] when no direction stays in bounds or geometry is invalid', () => {
    for (const [origin, viewport, why] of [
      [{ x: 10, y: 10 }, { width: 30, height: 30 }, 'every vector leaves the tiny viewport'],
      [{ x: NaN, y: 100 }, phone, 'origin x is NaN'],
      [{ x: 100, y: 100 }, { width: 0, height: 844 }, 'viewport width is zero'],
    ]) {
      const got = stagePanDestinations(origin, viewport, vectors);
      assert.deepEqual(
        got,
        [],
        `stagePanDestinations(${JSON.stringify(origin)}, ${JSON.stringify(viewport)}) should be [] because ${why}; got ${JSON.stringify(got)}`,
      );
    }
  });
});
