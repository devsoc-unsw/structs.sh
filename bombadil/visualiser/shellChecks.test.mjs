import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseVisualiserRoute } from './parsers.ts';
import {
  SHARE_LINK_SEGMENTS,
  buildSharePath,
  hasCopyFeedbackSettled,
  isDataActionsConsistent,
  isOperationsConsistent,
  isVisualiserWorkspaceReady,
} from './shellChecks.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));

/**
 * Runs one table row: calls `fn(...args)` and asserts the boolean verdict,
 * naming the inputs, the rule being checked, and the actual result.
 */
const expectVerdict = (name, fn, args, expected, why) => {
  const actual = fn(...args);
  assert.equal(
    actual,
    expected,
    `${name}(${args.map(show).join(', ')}) should be ${expected} because ${why}; got ${show(actual)}`,
  );
};

// ---------- Fixtures (JSON-safe snapshots of the shell panels) ----------

const absent = { kind: 'absent' };

const input = (label, kind, value, invalid = false) => ({ label, kind, value, invalid, focused: false });

const ops = (overrides) => ({
  kind: 'present',
  selectedOp: 'Insert',
  operationCount: 5,
  inputs: [input('Values', 'values', '4 8')],
  errorText: '',
  ...overrides,
});

const zeroArgOps = ops({ selectedOp: 'Bubble sort', inputs: [], errorText: '' });
const valueAndIndex = (valueInvalid, indexInvalid) => [
  input('Value', 'value', '7', valueInvalid),
  input('Index', 'index', '9', indexInvalid),
];

const dataActions = (overrides) => ({
  kind: 'present',
  buttonCount: 3,
  hasNewButton: true,
  hasClearButton: true,
  copyStatus: 'idle',
  anyDisabled: false,
  ...overrides,
});

// ---------- isOperationsConsistent ----------

describe('isOperationsConsistent', () => {
  const check = (operations, expected, why) => () =>
    expectVerdict('isOperationsConsistent', isOperationsConsistent, [operations], expected, why);

  const loadingOps = ops({ operationCount: 0, selectedOp: null, inputs: [], errorText: '' });
  const accepted = [
    [absent, 'without an operations panel there is nothing to check'],
    [loadingOps, 'the pre-attach loading frame has 0 operations, no selection, no inputs and no error'],
    [zeroArgOps, 'a 0-arg operation has no inputs and no error'],
    [ops({}), 'filled inputs with no error and nothing marked invalid are consistent'],
    [
      ops({ inputs: [input('Values', 'values', '120', true)], errorText: 'Values need to be between 0 and 99.' }),
      'a friendly error is shown alongside the invalid input it describes',
    ],
    [
      ops({ inputs: valueAndIndex(false, true), errorText: 'Index needs to be between 0 and 4.' }),
      'only the index input is marked invalid, matching the friendly index error',
    ],
    [
      ops({ inputs: valueAndIndex(true, true), errorText: 'Fill in every box first.' }),
      'every empty input is marked invalid with a friendly fill-in error',
    ],
  ];
  for (const [operations, why] of accepted) it(`accepts: ${why}`, check(operations, true, why));

  const rejected = [
    [ops({ operationCount: 0 }), 'a 0-operation loading frame must not have a selected op or inputs'],
    [{ ...loadingOps, errorText: 'Something failed' }, 'a 0-operation loading frame must not show an error'],
    [ops({ operationCount: -1 }), 'operationCount cannot be negative'],
    [ops({ selectedOp: null }), 'an operation must be selected once operations have loaded'],
    [ops({ selectedOp: '' }), 'the selected operation must have a name'],
    [ops({ selectedOp: '   ' }), 'the selected operation name must not be whitespace only'],
    [{ ...zeroArgOps, errorText: 'Fill in every box first.' }, 'a 0-arg operation has no inputs to be in error'],
    [
      ops({ errorText: 'Values need to be between 0 and 99.' }),
      'an error message must be backed by at least one input marked invalid',
    ],
    [
      ops({ inputs: valueAndIndex(false, true), errorText: '' }),
      'an input marked invalid must be explained by an error message',
    ],
  ];
  const leakedEngineErrors = [
    'Argument(s) missing',
    'Invalid arguments. Please provide value',
    'Argument(s) must be a positive integer',
    'Values must be between 0 and 99',
    'Invalid data structure',
    'Value was NaN',
    'Got undefined',
  ];
  for (const errorText of leakedEngineErrors) {
    rejected.push([
      ops({ inputs: [input('Values', 'values', '', true)], errorText }),
      `raw engine error ${show(errorText)} must never leak to the user, even with an invalid input`,
    ]);
  }
  for (const [operations, why] of rejected) it(`rejects when ${why}`, check(operations, false, why));
});

// ---------- isDataActionsConsistent ----------

describe('isDataActionsConsistent', () => {
  const check = (actions, expected, why) => () =>
    expectVerdict('isDataActionsConsistent', isDataActionsConsistent, [actions], expected, why);

  it('accepts: without a data actions bar there is nothing to check', check(absent, true, 'absent is vacuously consistent'));
  for (const copyStatus of ['idle', 'copied', 'failed']) {
    const why = `New, Clear and Copy link are all present and enabled with a recognised copy status "${copyStatus}"`;
    it(`accepts copy status ${copyStatus}`, check(dataActions({ copyStatus }), true, why));
  }

  const rejected = [
    [dataActions({ buttonCount: 2 }), 'the bar must hold exactly 3 buttons (New, Clear, Copy link)'],
    [dataActions({ buttonCount: 4 }), 'the bar must hold exactly 3 buttons (New, Clear, Copy link)'],
    [dataActions({ hasNewButton: false }), 'the New button must be present'],
    [dataActions({ hasClearButton: false }), 'the Clear button must be present'],
    [dataActions({ copyStatus: 'unknown' }), 'the copy link label must be a recognised state'],
    [dataActions({ anyDisabled: true }), 'no data action button may be disabled'],
  ];
  for (const [actions, why] of rejected) it(`rejects when ${why}`, check(actions, false, why));
});

// ---------- hasCopyFeedbackSettled ----------

describe('hasCopyFeedbackSettled', () => {
  const check = (actions, expected, why) => () =>
    expectVerdict('hasCopyFeedbackSettled', hasCopyFeedbackSettled, [actions], expected, why);

  const cases = [
    [absent, true, 'without a data actions bar there is no feedback left to settle'],
    [dataActions({ copyStatus: 'idle' }), true, 'the copy button is back to its idle label'],
    [dataActions({ copyStatus: 'copied' }), false, 'the "Link copied" feedback is still showing'],
    [dataActions({ copyStatus: 'failed' }), false, 'the "Couldn\u2019t copy" feedback is still showing'],
    [dataActions({ copyStatus: 'unknown' }), false, 'an unrecognised label has not settled back to idle'],
  ];
  for (const [actions, expected, why] of cases) it(`${expected} when ${why}`, check(actions, expected, why));
});

// ---------- isVisualiserWorkspaceReady ----------

describe('isVisualiserWorkspaceReady', () => {
  const check = (route, health, expected, why) => () =>
    expectVerdict('isVisualiserWorkspaceReady', isVisualiserWorkspaceReady, [route, health], expected, why);

  const healthy = {
    operations: ops({}),
    playback: { kind: 'present' },
    dataActions: dataActions({}),
    hasSvg: true,
    hasVisibleShapes: true,
    cameraTransform: 'translate(20px, 10px) scale(1)',
    hasInvalidCameraTransform: false,
  };
  const broken = {
    operations: absent,
    playback: absent,
    dataActions: absent,
    hasSvg: false,
    hasVisibleShapes: false,
    cameraTransform: '',
    hasInvalidCameraTransform: true,
  };
  const linkedLists = { kind: 'visualiser', topic: 'linked-lists', dataSegment: null };
  const malformedLink = { kind: 'visualiser', topic: 'linked-lists', dataSegment: 'not-numbers' };
  const otherRoute = { kind: 'other', pathname: '/debugger' };

  const accepted = [
    [otherRoute, broken, 'routes outside /visualiser/<topic> are not checked'],
    [linkedLists, healthy, 'every panel is mounted, operations loaded, SVG fitted and finite'],
    [malformedLink, healthy, 'a malformed share link must still recover to a fully working workspace'],
    [
      { kind: 'visualiser', topic: 'avl-trees', dataSegment: 'empty' },
      { ...healthy, hasVisibleShapes: false, cameraTransform: '' },
      'an empty or hidden-shapes-only stage may remain unfitted',
    ],
  ];
  for (const [route, health, why] of accepted) it(`accepts: ${why}`, check(route, health, true, why));

  const rejected = [
    [{ operations: absent }, 'the operations panel must be mounted'],
    [{ operations: ops({ operationCount: 0, selectedOp: null }) }, 'operations must finish loading'],
    [{ operations: ops({ selectedOp: null }) }, 'an operation must be selected'],
    [{ playback: absent }, 'the playback transport must be mounted'],
    [{ dataActions: absent }, 'the data actions bar must be mounted'],
    [{ hasSvg: false }, 'the visualiser SVG must be rendered'],
    [{ hasVisibleShapes: true, cameraTransform: '' }, 'visible shapes must have a fitted camera transform'],
    [{ hasInvalidCameraTransform: true }, 'the camera transform must not contain NaN or Infinity'],
  ];
  for (const [route, label] of [
    [linkedLists, 'plain link'],
    [malformedLink, 'malformed link'],
  ]) {
    for (const [override, why] of rejected) {
      it(`rejects (${label}) when ${why}`, check(route, { ...healthy, ...override }, false, why));
    }
  }
});

// ---------- buildSharePath and SHARE_LINK_SEGMENTS ----------

describe('buildSharePath', () => {
  const cases = [
    ['linked-lists', null, '/visualiser/linked-lists', 'a null segment links to the bare topic'],
    ['linked-lists', 'empty', '/visualiser/linked-lists/empty', 'a segment is appended after the topic'],
    [
      'hash-tables',
      's0011xx22--------------',
      '/visualiser/hash-tables/s0011xx22--------------',
      'the segment is appended verbatim',
    ],
  ];
  for (const [topic, segment, expected, why] of cases) {
    it(`builds ${expected}`, () => {
      const actual = buildSharePath(topic, segment);
      assert.equal(
        actual,
        expected,
        `buildSharePath(${show(topic)}, ${show(segment)}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
      );
    });
  }
});

describe('SHARE_LINK_SEGMENTS', () => {
  const list = show(SHARE_LINK_SEGMENTS);

  it('is a non-empty list covering the bare topic, "empty" and a malformed segment', () => {
    assert.ok(
      Array.isArray(SHARE_LINK_SEGMENTS) && SHARE_LINK_SEGMENTS.length > 0,
      `SHARE_LINK_SEGMENTS should be a non-empty array of share-link segments to fuzz with; got ${list}`,
    );
    for (const required of [null, 'empty']) {
      assert.ok(
        SHARE_LINK_SEGMENTS.includes(required),
        `SHARE_LINK_SEGMENTS should include ${show(required)} so that case is always explored; got ${list}`,
      );
    }
    const malformed = SHARE_LINK_SEGMENTS.filter((seg) => seg !== null && seg !== 'empty' && !/^\d+$/.test(seg));
    assert.ok(
      malformed.length > 0,
      `SHARE_LINK_SEGMENTS should include at least one negative/malformed segment (not null, not "empty", not all digits) to test recovery; got ${list}`,
    );
  });

  it('has no duplicates', () => {
    const unique = new Set(SHARE_LINK_SEGMENTS);
    assert.equal(
      unique.size,
      SHARE_LINK_SEGMENTS.length,
      `SHARE_LINK_SEGMENTS should have no duplicate entries (${SHARE_LINK_SEGMENTS.length} entries, ${unique.size} unique); got ${list}`,
    );
  });

  for (const seg of Array.isArray(SHARE_LINK_SEGMENTS) ? SHARE_LINK_SEGMENTS : []) {
    it(`segment ${show(seg)} is a single safe path segment`, () => {
      if (seg === null) return;
      const safe = typeof seg === 'string' && seg !== '' && !/[/?#\s]/.test(seg) && seg !== '.' && seg !== '..';
      assert.ok(
        safe,
        `SHARE_LINK_SEGMENTS entry ${show(seg)} should be null or a non-empty string without "/", "?", "#" or whitespace and not "." or ".." so it stays one path segment; got ${show(seg)}`,
      );
    });

    it(`segment ${show(seg)} round-trips through parseVisualiserRoute`, () => {
      const path = buildSharePath('linked-lists', seg);
      const actual = parseVisualiserRoute(path);
      const expected = { kind: 'visualiser', topic: 'linked-lists', dataSegment: seg };
      assert.deepEqual(
        actual,
        expected,
        `parseVisualiserRoute(buildSharePath("linked-lists", ${show(seg)}) = ${show(path)}) should be ${show(expected)} so the share link round-trips; got ${show(actual)}`,
      );
    });
  }
});
