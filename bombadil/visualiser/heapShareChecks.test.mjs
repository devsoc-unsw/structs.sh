import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decodeHeapShareTarget,
  encodeHeapShareSegment,
  matchesCompletedHeapOutcome,
  matchesHeapShareTarget,
  startedHeapOperation,
} from './heapShareChecks.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
const expectResult = (name, fn, args, expected, why) => {
  const actual = fn(...args);
  assert.deepEqual(
    actual,
    expected,
    `${name}(${args.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
  );
};

const MAX6 = [50, 30, 40, 10, 20, 35];
const MIN6 = [10, 30, 20, 40, 35, 25];
const MAX15 = Array.from({ length: 15 }, (_, i) => 99 - i);
const picker = (order) => ({
  kind: 'present', optionCount: 2, hasMax: true, hasMin: true, checkedOrders: [order], anyDisabled: false,
});
const drawn = (keys) => ({
  kind: 'drawn',
  nodes: keys.map((k, i) => ({ cx: i * 60, cy: 80, opacity: 1, label: { kind: 'integer', value: k, cx: i * 60, cy: 80, opacity: 1 } })),
  edges: [],
  bars: keys.map((k, i) => ({ cx: i * 50, opacity: 1, label: { kind: 'integer', value: k, cx: i * 50, cy: 230, opacity: 1 } })),
  indexLabels: [],
});
const pb = (status, steps = true) => ({
  kind: 'present',
  status,
  readout: steps ? { kind: 'steps', step: 1, total: 4 } : { kind: 'idle' },
  allTransportButtonsDisabled: status === 'idle',
  anyTransportButtonDisabled: status === 'idle',
  sliderDisabled: status === 'idle',
  hasSlider: true,
  sliderValue: 0,
  speed: 1,
});
const cp = (narrationState, narrationTitle) => ({
  kind: 'present', hasCode: narrationState !== 'idle', lineCount: 8, activeLines: [],
  narrationState, narrationTitle, narrationHasDoneBody: narrationState === 'done',
});

describe('encodeHeapShareSegment & decodeHeapShareTarget', () => {
  it('encodes valid heaps with zero-padded two-digit keys and rejects invalid ones', () => {
    expectResult('encodeHeapShareSegment', encodeHeapShareSegment, ['max', []], 'max', 'empty max-heap');
    expectResult('encodeHeapShareSegment', encodeHeapShareSegment, ['min', []], 'min', 'empty min-heap');
    expectResult('encodeHeapShareSegment', encodeHeapShareSegment, ['max', [50, 30, 5]], 'max-503005', 'zero-pads 5');
    expectResult('encodeHeapShareSegment', encodeHeapShareSegment, ['min', [0, 9, 10]], 'min-000910', 'zero-pads 0 and 9');
    expectResult('encodeHeapShareSegment', encodeHeapShareSegment, ['max', [10, 50]], null, 'invalid max-heap');
    expectResult('encodeHeapShareSegment', encodeHeapShareSegment, ['min', [50, 10]], null, 'invalid min-heap');
  });

  it('decodes exact, multiset-insertInOrder and invalid segments', () => {
    for (const [seg, expected, why] of [
      ['max', { kind: 'exact', order: 'max', items: [] }, 'empty max'],
      ['MIN', { kind: 'exact', order: 'min', items: [] }, 'case-insensitive min'],
      ['max-503040102035', { kind: 'exact', order: 'max', items: MAX6 }, 'valid max-heap'],
      ['min-503040102035', { kind: 'multiset', order: 'min', keys: MAX6 }, 'max keys under min order rebuild'],
      ['102030', { kind: 'multiset', order: 'max', keys: [10, 20, 30] }, 'bare keys default to max insertInOrder'],
      ['', null, 'empty'], [null, null, 'null'], ['max-', null, 'trailing dash'], ['max-1', null, 'odd digits'],
      ['max-abc', null, 'non-digits'], [`max-${'10'.repeat(16)}`, null, '16 keys exceeds capacity'],
    ]) expectResult('decodeHeapShareTarget', decodeHeapShareTarget, [seg], expected, why);
  });

  it('matches exact and multiset share targets', () => {
    expectResult('matchesHeapShareTarget', matchesHeapShareTarget, [drawn(MAX6), picker('max'), { kind: 'exact', order: 'max', items: MAX6 }], true, 'exact match');
    expectResult('matchesHeapShareTarget', matchesHeapShareTarget, [drawn(MAX6), picker('min'), { kind: 'exact', order: 'max', items: MAX6 }], false, 'wrong order');
    expectResult('matchesHeapShareTarget', matchesHeapShareTarget, [drawn([10, 20, 35, 50, 30, 40]), picker('min'), { kind: 'multiset', order: 'min', keys: MAX6 }], true, 'valid min-heap with same multiset');
    expectResult('matchesHeapShareTarget', matchesHeapShareTarget, [drawn(MAX6), picker('min'), { kind: 'multiset', order: 'min', keys: MAX6 }], false, 'keys do not satisfy min order');
  });
});

describe('startedHeapOperation & matchesCompletedHeapOutcome', () => {
  const transition = (beforePlayback, beforeCode, beforeOrder, afterPlayback, afterCode, afterOrder, explicitSubmit = false) => ({
    beforePlayback, beforeCode, beforeOrder, afterPlayback, afterCode, afterOrder, explicitSubmit,
  });

  it('detects new runs from idle and complete while ignoring Replay, rewind and rejected submits', () => {
    const idleCp = cp('idle', '');
    for (const [t, expected, why] of [
      [transition(pb('idle', false), idleCp, 'max', pb('playing'), cp('playing', 'Insert 45'), 'max'), { kind: 'insert', key: 45 }, 'new insert from idle'],
      [transition(pb('idle', false), idleCp, 'max', pb('playing'), cp('playing', 'Pop'), 'max'), { kind: 'pop' }, 'new pop from idle'],
      [transition(pb('complete'), cp('done', 'Insert 45'), 'max', pb('playing'), cp('playing', 'Switch to min-heap'), 'min'), { kind: 'switchToMin' }, 'order flipped from complete'],
      [transition(pb('complete'), cp('done', 'Insert 45'), 'max', pb('playing'), cp('playing', 'Pop'), 'max'), { kind: 'pop' }, 'changed title Pop after completed Insert'],
      [transition(pb('complete'), cp('done', 'Pop'), 'max', pb('playing'), cp('playing', 'Insert 7'), 'max'), { kind: 'insert', key: 7 }, 'changed title Insert after completed Pop'],
      [transition(pb('complete'), cp('done', 'Pop'), 'max', pb('playing'), cp('playing', 'Pop'), 'max', true), { kind: 'pop' }, 'Pop after Pop via explicit submit click'],
      [transition(pb('complete'), cp('done', 'Insert 45'), 'max', pb('playing'), cp('playing', 'Insert 45'), 'max', true), { kind: 'insert', key: 45 }, 'same-key Insert after Insert via explicit submit'],
      [transition(pb('complete'), cp('done', 'Pop'), 'max', pb('playing'), cp('playing', 'Pop'), 'max', false), null, 'Replay of Pop (by click or Enter) is ignored'],
      [transition(pb('complete'), cp('done', 'Insert 45'), 'max', pb('playing'), cp('playing', 'Insert 45'), 'max', false), null, 'Replay of Insert is ignored'],
      [transition(pb('complete'), cp('done', 'Switch to min-heap'), 'min', pb('playing'), cp('playing', 'Switch to min-heap'), 'min', false), null, 'Replay of switch does not flip order'],
      [transition(pb('complete'), cp('done', 'Pop'), 'max', pb('complete'), cp('done', 'Pop'), 'max', true), null, 'rejected submit leaves playback complete under same title'],
      [transition(pb('complete'), cp('done', 'Pop'), 'max', pb('paused'), cp('paused', 'Pop'), 'max', false), null, 'stepping backward from complete is not a new Pop'],
    ]) {
      expectResult('startedHeapOperation', startedHeapOperation, [t], expected, why);
    }
  });

  it('checks exact completed multiset for Insert, Pop and Switch', () => {
    expectResult('matchesCompletedHeapOutcome', matchesCompletedHeapOutcome, [MAX6, { kind: 'insert', key: 45 }, [50, 30, 45, 10, 20, 35, 40], 'max'], true, 'insert appends 45');
    expectResult('matchesCompletedHeapOutcome', matchesCompletedHeapOutcome, [MAX6, { kind: 'insert', key: 45 }, MAX6, 'max'], false, 'no-op insert on non-full heap');
    expectResult('matchesCompletedHeapOutcome', matchesCompletedHeapOutcome, [MAX15, { kind: 'insert', key: 45 }, MAX15, 'max'], true, 'full heap rejects insert');
    expectResult('matchesCompletedHeapOutcome', matchesCompletedHeapOutcome, [MAX6, { kind: 'pop' }, [40, 30, 35, 10, 20], 'max'], true, 'pop removes root 50');
    expectResult('matchesCompletedHeapOutcome', matchesCompletedHeapOutcome, [MAX6, { kind: 'pop' }, MAX6, 'max'], false, 'no-op pop leaves root 50');
    expectResult('matchesCompletedHeapOutcome', matchesCompletedHeapOutcome, [[], { kind: 'pop' }, [], 'max'], true, 'empty pop stays empty');
    expectResult('matchesCompletedHeapOutcome', matchesCompletedHeapOutcome, [MAX6, { kind: 'switchToMin' }, [10, 20, 35, 50, 30, 40], 'min'], true, 'switch preserves multiset');
    expectResult('matchesCompletedHeapOutcome', matchesCompletedHeapOutcome, [MAX6, { kind: 'switchToMin' }, MIN6, 'min'], false, 'switch dropped/changed keys');
  });
});
