import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyVisualiserInputKind,
  hasInvalidCssTransform,
  parseCopyLinkStatus,
  parseNarrationState,
  parsePlaybackStatus,
  parseSpeedValue,
  parseStepReadout,
  parseVisualiserRoute,
} from './parsers.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));

describe('parseStepReadout', () => {
  const valid = [
    ['No steps yet', { kind: 'idle' }],
    ['  No steps yet  ', { kind: 'idle' }],
    ['Step 0 of 5', { kind: 'steps', step: 0, total: 5 }],
    ['Step 3 of 12', { kind: 'steps', step: 3, total: 12 }],
    ['  Step 12 of 12  ', { kind: 'steps', step: 12, total: 12 }],
  ];

  for (const [text, expected] of valid) {
    it(`parses ${show(text)}`, () => {
      const actual = parseStepReadout(text);
      assert.deepEqual(
        actual,
        expected,
        `parseStepReadout(${show(text)}) should read the step readout as ${show(expected)}; got ${show(actual)}`,
      );
    });
  }

  const invalid = ['', 'Step x of y', 'Step -1 of 5', 'Step 1 of', 'Step 1 of 0.5', 'Loading...'];

  for (const text of invalid) {
    it(`rejects ${show(text)}`, () => {
      const actual = parseStepReadout(text);
      assert.deepEqual(
        actual,
        { kind: 'invalid', raw: text },
        `parseStepReadout(${show(text)}) should be invalid and keep the original input as raw; got ${show(actual)}`,
      );
    });
  }
});

describe('parsePlaybackStatus', () => {
  for (const label of ['Play', 'Pause', 'Replay', null, '']) {
    it(`is idle when disabled with label ${show(label)}`, () => {
      const actual = parsePlaybackStatus(label, true);
      assert.equal(
        actual,
        'idle',
        `parsePlaybackStatus(${show(label)}, true) should be "idle" because a disabled play button means nothing to play; got ${show(actual)}`,
      );
    });
  }

  const enabled = [
    ['Pause', 'playing'],
    ['Play', 'paused'],
    ['Replay', 'complete'],
    [' Pause ', 'playing'],
    [' Play ', 'paused'],
    ['  Replay  ', 'complete'],
    ['', 'unknown'],
    [null, 'unknown'],
    [undefined, 'unknown'],
    ['Stop', 'unknown'],
  ];

  for (const [label, expected] of enabled) {
    it(`maps enabled label ${show(label)} to ${expected}`, () => {
      const actual = parsePlaybackStatus(label, false);
      assert.equal(
        actual,
        expected,
        `parsePlaybackStatus(${show(label)}, false) should map the trimmed button label to "${expected}"; got ${show(actual)}`,
      );
    });
  }
});

describe('parseSpeedValue', () => {
  const valid = [
    ['1×', 1],
    ['0.25×', 0.25],
    ['5×', 5],
    ['1.75x', 1.75],
    [' 2× ', 2],
  ];

  for (const [text, expected] of valid) {
    it(`parses ${show(text)} as ${expected}`, () => {
      const actual = parseSpeedValue(text);
      assert.equal(
        actual,
        expected,
        `parseSpeedValue(${show(text)}) should read the speed multiplier as ${expected}; got ${show(actual)}`,
      );
    });
  }

  const invalid = ['', null, undefined, '0×', '-1×', 'fast', 'NaN×', 'Infinity×'];

  for (const text of invalid) {
    it(`rejects ${show(text)}`, () => {
      const actual = parseSpeedValue(text);
      assert.equal(
        actual,
        null,
        `parseSpeedValue(${show(text)}) should be null: speed must be a finite positive number followed by × or x; got ${show(actual)}`,
      );
    });
  }
});

describe('parseNarrationState', () => {
  const cases = [
    [null, 'idle'],
    [undefined, 'idle'],
    ['', 'idle'],
    ['idle', 'idle'],
    ['playing', 'playing'],
    ['paused', 'paused'],
    ['done', 'done'],
    ['running', 'unknown'],
    ['weird', 'unknown'],
  ];

  for (const [stateAttr, expected] of cases) {
    it(`maps ${show(stateAttr)} to ${expected}`, () => {
      const actual = parseNarrationState(stateAttr);
      assert.equal(
        actual,
        expected,
        `parseNarrationState(${show(stateAttr)}) should map the narration data-state attribute to "${expected}"; got ${show(actual)}`,
      );
    });
  }
});

describe('classifyVisualiserInputKind', () => {
  const cases = [
    { inputMode: 'text', label: 'Value', expected: 'values', why: 'text input mode accepts a list' },
    { inputMode: 'text', label: null, expected: 'values', why: 'text input mode accepts a list' },
    { inputMode: 'numeric', label: 'Values', expected: 'values', why: 'label mentions values' },
    { inputMode: null, label: 'values to add', expected: 'values', why: 'label mentions values' },
    { inputMode: 'numeric', label: 'Index', expected: 'index', why: 'label mentions index' },
    { inputMode: null, label: 'Target index', expected: 'index', why: 'label mentions index' },
    { inputMode: 'numeric', label: 'Value', expected: 'value', why: 'a plain numeric value field' },
    { inputMode: null, label: null, expected: 'value', why: 'no hints default to a single value' },
    { inputMode: undefined, label: undefined, expected: 'value', why: 'no hints default to a single value' },
  ];

  for (const { inputMode, label, expected, why } of cases) {
    it(`classifies inputMode ${show(inputMode)}, label ${show(label)} as ${expected}`, () => {
      const actual = classifyVisualiserInputKind(inputMode, label);
      assert.equal(
        actual,
        expected,
        `classifyVisualiserInputKind(${show(inputMode)}, ${show(label)}) should be "${expected}" (${why}); got ${show(actual)}`,
      );
    });
  }
});

describe('hasInvalidCssTransform', () => {
  const clean = [
    '',
    null,
    undefined,
    'none',
    'translate(10px, -20.5px) scale(1.2)',
    'matrix(1, 0, 0, 1, 0, 0)',
  ];

  for (const transform of clean) {
    it(`accepts ${show(transform)}`, () => {
      const actual = hasInvalidCssTransform(transform);
      assert.equal(
        actual,
        false,
        `hasInvalidCssTransform(${show(transform)}) should be false for a missing or finite transform; got ${show(actual)}`,
      );
    });
  }

  const nonFinite = [
    'translate(NaNpx, 0px) scale(1)',
    'translate(10px, 20px) scale(Infinity)',
    'translate(-Infinitypx, 0px) scale(1)',
    'rotate(NaNdeg)',
  ];

  for (const transform of nonFinite) {
    it(`flags ${show(transform)}`, () => {
      const actual = hasInvalidCssTransform(transform);
      assert.equal(
        actual,
        true,
        `hasInvalidCssTransform(${show(transform)}) should be true because it contains NaN or Infinity (possibly unit-suffixed); got ${show(actual)}`,
      );
    });
  }
});

describe('parseCopyLinkStatus', () => {
  const cases = [
    ['Copy link', 'idle'],
    ['  Copy   link  ', 'idle'],
    ['Copy', 'idle'],
    ['copy link', 'idle'],
    ['Link copied', 'copied'],
    ['  Link copied  ', 'copied'],
    ['Couldn\u2019t copy', 'failed'],
    ["Couldn't copy", 'failed'],
    [' Couldn\u2019t copy ', 'failed'],
    ['', 'unknown'],
    [null, 'unknown'],
    [undefined, 'unknown'],
    ['Copying...', 'unknown'],
    ['Share', 'unknown'],
    ['undefined', 'unknown'],
  ];

  for (const [text, expected] of cases) {
    it(`maps ${show(text)} to ${expected}`, () => {
      const actual = parseCopyLinkStatus(text);
      assert.equal(
        actual,
        expected,
        `parseCopyLinkStatus(${show(text)}) should be "${expected}" after trimming and collapsing whitespace (Copy/Copy link -> idle, Link copied -> copied, Couldn't copy with either apostrophe -> failed, anything else -> unknown); got ${show(actual)}`,
      );
    });
  }
});

describe('parseVisualiserRoute', () => {
  const visualiser = (topic, dataSegment) => ({ kind: 'visualiser', topic, dataSegment });
  const cases = [
    ['/visualiser/linked-lists', visualiser('linked-lists', null), 'a topic with no data segment'],
    ['/visualiser/linked-lists/', visualiser('linked-lists', null), 'a trailing slash is not a data segment'],
    ['/visualiser/LINKED-LISTS/010203', visualiser('linked-lists', '010203'), 'the topic is lowercased'],
    ['/visualiser/Linked-Lists/AbC', visualiser('linked-lists', 'AbC'), 'the data segment keeps its case'],
    [
      '/visualiser/hash-tables/s0011xx22--------------',
      visualiser('hash-tables', 's0011xx22--------------'),
      'the data segment is passed through verbatim',
    ],
    ['/visualiser/sorting-algorithms/empty', visualiser('sorting-algorithms', 'empty'), 'the "empty" segment is kept'],
    ['/visualiser/avl-trees/NaN', visualiser('avl-trees', 'NaN'), 'malformed segments are kept, not dropped'],
  ];
  for (const pathname of ['/', '/visualiser', '/visualiser/', '/debugger', '/crumbs', '/visualiser/linked-lists/01/extra']) {
    cases.push([pathname, { kind: 'other', pathname }, 'it is not /visualiser/<topic>[/<segment>]']);
  }

  for (const [pathname, expected, why] of cases) {
    it(`parses ${show(pathname)} as ${expected.kind}`, () => {
      const actual = parseVisualiserRoute(pathname);
      assert.deepEqual(
        actual,
        expected,
        `parseVisualiserRoute(${show(pathname)}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
      );
    });
  }
});
