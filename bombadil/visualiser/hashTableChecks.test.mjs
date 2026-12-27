import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  areHashTableBucketsValid, canTrackHashStepFrom, decodeValidHashShareSlots, encodeHashShareSegment, isSettledHashTableValid,
  isValidHashOperationStep, isValidLinearProbingTable, parseHashOperationTitle, sameHashSlots,
} from './hashTableChecks.ts';

/** JSON for messages, with NaN/Infinity spelled out instead of collapsing to null. */
const finite = (_key, x) => (typeof x === 'number' && !Number.isFinite(x) ? String(x) : x);
const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value, finite));

/** Runs one table row: calls `fn(...args)` and asserts the result, naming inputs, rule and actual. */
const expectResult = (name, fn, args, expected, why, shownArgs = args) => {
  const actual = fn(...args);
  assert.deepEqual(
    actual,
    expected,
    `${name}(${shownArgs.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
  );
};

// ---------- Slot layouts: 11 buckets, linear probing from key % 11 ----------

const [E, D, BAD] = [{ kind: 'empty' }, { kind: 'tombstone' }, { kind: 'invalid' }];
const K = (key) => ({ kind: 'occupied', key });
/** 11 slots, empty except the `{ index: slot }` entries given (indices may reach past 10 to lengthen). */
const slots = (entries = {}, length = 11) => Array.from({ length }, (_, i) => entries[i] ?? E);
/** Compact layout for messages: `_` empty, `DEL` tombstone, `?` invalid, keys as numbers. */
const brief = (s) =>
  Array.isArray(s) ? s.map((x) => (x.kind === 'occupied' ? x.key : x.kind === 'tombstone' ? 'DEL' : x.kind === 'empty' ? '_' : '?')) : s;

const EMPTY = slots();
const ALL_DEL = Array.from({ length: 11 }, () => D);
const FULL = Array.from({ length: 11 }, (_, i) => K(i));
// 12 and 23 both hash to 1 (23 probes past 12), slot 3 is a tombstone, 10 sits at home.
const MIXED = slots({ 1: K(12), 2: K(23), 3: D, 10: K(10) });
const MIXED_SEGMENT = 's--1223xx------------10';
const SMALL = slots({ 0: K(0), 5: K(5) });
const SMALL_SEGMENT = 's00--------05----------';
const ALL_DEL_SEGMENT = `s${'xx'.repeat(11)}`;

describe('parseHashOperationTitle', () => {
  const name = 'parseHashOperationTitle';
  it('parses Insert, Search and Delete with one integer key, case- and whitespace-insensitively', () => {
    for (const [title, expected] of [
      ['Insert 42', { kind: 'insert', key: 42 }], ['  search   0 ', { kind: 'search', key: 0 }], ['DELETE 99', { kind: 'delete', key: 99 }],
      ['Insert -5', { kind: 'insert', key: -5 }], ['\tdelete\n7', { kind: 'delete', key: 7 }],
    ]) expectResult(name, parseHashOperationTitle, [title], expected, 'it is an operation name followed by one integer');
  });
  it('treats anything else as other', () => {
    for (const title of ['', 'Insert', 'Insert abc', 'Insert 1.5', 'Insert 1, 2', 'Bubble sort', 'Pick an operation', 'Rehash 3'])
      expectResult(name, parseHashOperationTitle, [title], { kind: 'other' }, 'it is not Insert/Search/Delete with one integer key');
  });
});

describe('isValidLinearProbingTable', () => {
  const name = 'isValidLinearProbingTable';
  const check = (s, expected, why) => expectResult(name, isValidLinearProbingTable, [s], expected, why, [brief(s)]);
  it('accepts tables where every key is reachable from key % 11 without crossing an empty bucket', () => {
    for (const [s, why] of [
      [EMPTY, 'an all-empty table holds no keys'], [ALL_DEL, 'an all-tombstone table holds no keys'],
      [slots({ 0: K(0), 3: K(14), 5: K(5), 10: K(21) }), 'every key sits at its home slot'],
      [MIXED, '23 probes from slot 1 past occupied 12'], [slots({ 1: D, 2: K(12) }), '12 probes from slot 1 past a DEL tombstone'],
      [slots({ 1: K(1), 2: K(12), 3: K(23) }), 'a three-key collision chain from slot 1'],
      [slots({ 10: K(10), 0: D, 1: K(21) }), '21 probes from slot 10 and wraps past DEL at slot 0'],
      [slots({ 10: K(10), 0: K(21), 1: K(32) }), '32 probes from slot 10 and wraps past occupied slot 0'],
      [FULL, 'a full table of 11 home-slot keys'],
    ]) check(s, true, why);
  });
  it('rejects wrong lengths, invalid slots, duplicates and keys an empty bucket cuts off from home', () => {
    for (const [s, why] of [
      [slots({}, 10), 'the table must have exactly 11 slots, not 10'], [slots({}, 12), 'the table must have exactly 11 slots, not 12'],
      [slots({ 4: BAD }), 'slot 4 could not be read'], [slots({ 4: K(NaN) }), 'slot 4 holds a non-integer key'],
      [slots({ 1: K(1.5) }), 'slot 1 holds a non-integer key'], [slots({ 1: K(12), 2: K(12) }), 'key 12 is stored twice'],
      [slots({ 1: K(0) }), 'key 0 is at slot 1 but its home slot 0 is empty'],
      [slots({ 1: K(1), 3: K(12) }), 'key 12 is at slot 3 but slot 2 between it and home slot 1 is empty'],
      [slots({ 10: K(10), 1: K(21) }), 'key 21 wraps from slot 10 to slot 1 but slot 0 is empty'],
    ]) check(s, false, why);
  });
});

describe('encodeHashShareSegment and decodeValidHashShareSlots', () => {
  it('encodes empty, mixed, zero-padded and all-tombstone tables', () => {
    for (const [s, expected, why] of [
      [EMPTY, 'empty', 'an all-empty table has the short form'],
      [MIXED, MIXED_SEGMENT, 'each slot is two characters: -- empty, xx tombstone, two digits for a key'],
      [SMALL, SMALL_SEGMENT, 'single-digit keys 0 and 5 are padded to 00 and 05'],
      [slots({ 0: K(99) }), `s99${'--'.repeat(10)}`, 'key 99 is the largest two-digit key'],
      [ALL_DEL, ALL_DEL_SEGMENT, 'tombstones are not empty, so an all-DEL table is not "empty"'],
    ]) expectResult('encodeHashShareSegment', encodeHashShareSegment, [s], expected, why, [brief(s)]);
  });
  it('refuses to encode tables that have no share segment', () => {
    for (const [s, why] of [
      [slots({}, 10), 'there must be 11 slots'], [slots({}, 12), 'there must be 11 slots'],
      [slots({ 2: BAD }), 'an invalid slot has no encoding'], [slots({ 0: K(-1) }), 'negative keys do not fit two digits'],
      [slots({ 1: K(100) }), 'key 100 does not fit two digits'], [slots({ 1: K(1.5) }), 'non-integer keys have no encoding'],
      [slots({ 1: K(NaN) }), 'NaN keys have no encoding'],
    ]) expectResult('encodeHashShareSegment', encodeHashShareSegment, [s], null, why, [brief(s)]);
  });
  it('decodes valid segments into exactly 11 slots', () => {
    for (const [segment, expected, why] of [
      ['empty', EMPTY, '"empty" is 11 empty slots'], [MIXED_SEGMENT, MIXED, 'it is a valid 11-slot layout'],
      [MIXED_SEGMENT.toUpperCase(), MIXED, 'the S prefix and XX tombstones are case-insensitive'],
      [SMALL_SEGMENT, SMALL, '00 and 05 decode to keys 0 and 5'], [ALL_DEL_SEGMENT, ALL_DEL, 'xx is a tombstone in every slot'],
    ]) expectResult('decodeValidHashShareSlots', decodeValidHashShareSlots, [segment], expected, why);
  });
  it('rejects missing, malformed and invalid-layout segments', () => {
    for (const [segment, why] of [
      [null, 'there is no segment'], [undefined, 'there is no segment'], ['', 'an empty segment is not a table'],
      ['s123', 'it is not 1 + 22 characters long'], [`${MIXED_SEGMENT}00`, 'it is 25 characters long'],
      [`sZZ${'--'.repeat(10)}`, 'ZZ is not a slot token'], [`s-1${'--'.repeat(10)}`, '-1 is not a slot token'],
      ['051627', 'the old key-list format is not a slot layout'], [`s0000${'--'.repeat(9)}`, 'key 0 appears in slots 0 and 1'],
      [`s----00${'--'.repeat(8)}`, 'key 0 sits at slot 2 past empty slots 0 and 1, so linear probing cannot reach it'],
    ]) expectResult('decodeValidHashShareSlots', decodeValidHashShareSlots, [segment], null, why);
  });
  it('round-trips every encodable fixture', () => {
    for (const s of [EMPTY, MIXED, SMALL, ALL_DEL, FULL])
      expectResult('decodeValidHashShareSlots', decodeValidHashShareSlots, [encodeHashShareSegment(s)], s, 'decode inverts encode');
  });
});

describe('sameHashSlots', () => {
  const name = 'sameHashSlots';
  const check = (a, b, expected, why) => expectResult(name, sameHashSlots, [a, b], expected, why, [brief(a), brief(b)]);
  it('compares slot kinds and keys position by position', () => {
    check(MIXED, slots({ 1: K(12), 2: K(23), 3: D, 10: K(10) }), true, 'both have the same kind and key in every slot');
    check(EMPTY, slots(), true, 'two empty tables match'); check(EMPTY, slots({}, 10), false, 'lengths 11 and 10 differ');
    check(slots({ 3: E }), slots({ 3: D }), false, 'slot 3 is empty in one and a tombstone in the other');
    check(slots({ 5: K(5) }), slots({ 5: K(6) }), false, 'slot 5 holds 5 in one and 6 in the other');
  });
});

// ---------- Drawn snapshots with the visualiser's geometry ----------

const [absent, loading, HIDDEN] = [{ kind: 'absent' }, { kind: 'loading' }, { kind: 'hidden' }];
const shown = (cx = 95, cy = 252.5) => ({ kind: 'shown', cx, cy });
const bucket = (slot, i) => ({
  slotAttr: i, indexLabel: i, cx: 95 + i * 60, bottom: 220, width: 50, height: 50,
  dashed: slot.kind === 'tombstone', valueOpacity: slot.kind === 'tombstone' ? 0.75 : 1, slot,
});
/** A drawn table; `tweak` patches buckets by index, `rest` overrides top-level fields. */
const table = (s = MIXED, { tweak = {}, ...rest } = {}) => ({
  kind: 'drawn', buckets: s.map((slot, i) => ({ ...bucket(slot, i), ...tweak[i] })),
  wrapCount: 1, wrapShown: false, pointerCount: 1, pointer: HIDDEN, ...rest,
});
const T = (i, overrides) => ({ tweak: { [i]: overrides } });
const VALID = table();

describe('areHashTableBucketsValid', () => {
  const name = 'areHashTableBucketsValid';
  it('accepts absent, loading and cleanly drawn 11-bucket tables', () => {
    for (const [snapshot, why] of [
      [absent, 'nothing is drawn'], [loading, 'the stage is still loading'],
      [VALID, 'buckets sit in order at 95 + 60i with dashed tombstones only'],
      [table(EMPTY), 'all buckets are empty and solid'], [table(ALL_DEL), 'all buckets are dashed tombstones'],
      [table(FULL), 'all buckets are occupied and solid'],
      ...[[95, 252.5], [83, 235], [707, 275]].map(([cx, cy]) => [table(MIXED, { pointer: shown(cx, cy) }), `pointer (${cx}, ${cy}) is in bounds`]),
      [table(MIXED, T(4, { cx: 95 + 240 + 6, bottom: 214, width: 54, height: 46 })), 'bucket 4 is off by exactly the tolerances'],
    ]) expectResult(name, areHashTableBucketsValid, [snapshot], true, why);
  });
  it('rejects malformed bucket structure, geometry and pointers', () => {
    for (const [snapshot, why] of [
      [{ ...VALID, buckets: VALID.buckets.slice(0, 10) }, 'there are 10 buckets'],
      [{ ...VALID, buckets: [...VALID.buckets, bucket(E, 11)] }, 'there are 12 buckets'],
      ...[0, 2].map((n) => [table(MIXED, { wrapCount: n }), `there are ${n} wrap arrows, not 1`]),
      ...[0, 2].map((n) => [table(MIXED, { pointerCount: n }), `there are ${n} probe pointers, not 1`]),
      [table(MIXED, T(1, { slotAttr: 2 })), 'bucket 1 claims slot 2'], [table(MIXED, T(0, { slotAttr: null })), 'bucket 0 has no slot attribute'],
      [table(MIXED, T(2, { indexLabel: 3 })), 'bucket 2 is labelled 3'], [table(MIXED, T(3, { cx: 282 })), 'bucket 3 is 7px right of 275'],
      [table(MIXED, T(3, { bottom: 227 })), 'bucket 3 bottom is 7px below 220'], [table(MIXED, T(3, { bottom: 213 })), 'bucket 3 bottom is 7px above 220'],
      [table(MIXED, T(3, { width: 55 })), 'bucket 3 is 5px too wide'], [table(MIXED, T(3, { height: 45 })), 'bucket 3 is 5px too short'],
      [table(MIXED, T(5, { slot: BAD })), 'bucket 5 could not be read'], [table(MIXED, T(5, { slot: K(1.5) })), 'bucket 5 holds a non-integer key'],
      [table(MIXED, T(3, { dashed: false })), 'tombstone bucket 3 has a solid border'],
      [table(MIXED, T(1, { dashed: true })), 'occupied bucket 1 has a dashed border'], [table(MIXED, T(0, { dashed: true })), 'empty bucket 0 has a dashed border'],
      ...[[82, 252.5], [708, 252.5], [95, 234], [95, 276], [95, NaN], [Infinity, 252.5]]
        .map(([cx, cy]) => [table(MIXED, { pointer: shown(cx, cy) }), `pointer (${cx}, ${cy}) is outside cx 83..707, cy 235..275`]),
      [table(MIXED, T(6, { cx: null })), 'bucket 6 cx is JSON null'], [table(MIXED, T(6, { bottom: Infinity })), 'bucket 6 bottom is Infinity'],
      [table(MIXED, T(6, { width: NaN })), 'bucket 6 width is NaN'], [table(MIXED, T(6, { height: -Infinity })), 'bucket 6 height is -Infinity'],
    ]) expectResult(name, areHashTableBucketsValid, [snapshot], false, why);
  });
});

const transport = (status, readout, off = status === 'idle') => ({
  kind: 'present', status, readout, allTransportButtonsDisabled: off, anyTransportButtonDisabled: off,
  sliderDisabled: off, hasSlider: true, sliderValue: off ? 0 : 100, speed: 1,
});
const [idle, complete] = [transport('idle', { kind: 'idle' }), transport('complete', { kind: 'steps', step: 3, total: 3 })];
const [playing, paused, unknown] = ['playing', 'paused', 'unknown'].map((status) => transport(status, { kind: 'steps', step: 1, total: 3 }));

const code = (narrationState, narrationTitle, loaded = narrationState !== 'idle') => ({
  kind: 'present', hasCode: loaded, lineCount: loaded ? 8 : 0, activeLines: [],
  narrationState, narrationTitle, narrationHasDoneBody: narrationState === 'done',
});
const idleCode = code('idle', '');

describe('isSettledHashTableValid', () => {
  const name = 'isSettledHashTableValid';
  const broken = [
    [table(MIXED, { wrapShown: true }), 'the wrap arrow is still shown'], [table(MIXED, T(1, { valueOpacity: 0.2 })), 'key 12 is faded to 0.2'],
    [table(slots({ 1: K(0) })), 'key 0 sits at slot 1 past empty home slot 0'], [table(slots({ 1: K(12), 2: K(12) })), 'key 12 is stored twice'],
    [{ ...VALID, buckets: VALID.buckets.slice(0, 10) }, 'only 10 buckets are drawn'], [table(MIXED, T(3, { dashed: false })), 'tombstone bucket 3 is solid'],
  ];
  it('skips undrawn stages and unsettled playback, even mid-probe', () => {
    for (const playback of [absent, playing, paused, unknown])
      for (const [snapshot, why] of [...broken, [table(MIXED, { pointer: shown(215) }), 'the pointer is shown']])
        expectResult(name, isSettledHashTableValid, [snapshot, playback, idleCode], true, `${why}, allowed while ${playback.status ?? 'absent'}`);
    for (const [snapshot, playback] of [[absent, idle], [absent, complete], [loading, idle]])
      expectResult(name, isSettledHashTableValid, [snapshot, playback, idleCode], true, `nothing is drawn yet (status ${playback.status})`);
  });
  it('accepts settled valid tables whose outcome agrees with any completed operation', () => {
    for (const [s, why] of [[EMPTY, 'empty'], [MIXED, 'a collision chain and a tombstone'], [ALL_DEL, 'all tombstones'], [FULL, 'full']]) {
      expectResult(name, isSettledHashTableValid, [table(s), idle, idleCode], true, `idle table is ${why}`);
      expectResult(name, isSettledHashTableValid, [table(s), complete, code('done', 'Search 12')], true, `completed search leaves ${why} valid`);
    }
    for (const [s, title, why] of [
      [MIXED, 'Insert 12', 'inserted key 12 is present'], [FULL, 'Insert 99', 'table is full (no free slot)'],
      [MIXED, 'Delete 99', 'deleted key 99 is absent'],
    ]) expectResult(name, isSettledHashTableValid, [table(s), complete, code('done', title)], true, why);
    for (const pointer of [shown(), shown(215, 252.5), shown(707, 275)])
      expectResult(name, isSettledHashTableValid, [table(MIXED, { pointer }), complete, code('done', 'Search 12')], true, 'a completed op leaves its pointer on the final bucket');
  });
  it('rejects malformed, blank-after-run, invalid-probing or no-op settled tables', () => {
    for (const [playback, cp] of [[idle, idleCode], [complete, code('done', 'Search 12')]])
      for (const [snapshot, why] of broken)
        expectResult(name, isSettledHashTableValid, [snapshot, playback, cp], false, `${why} (status ${playback.status})`);
    expectResult(name, isSettledHashTableValid, [table(MIXED, { pointer: shown() }), idle, idleCode], false, 'an idle table has no probe pointer');
    expectResult(name, isSettledHashTableValid, [loading, complete, code('done', 'Search 12')], false, 'a completed run must not leave the SVG blank');
    expectResult(name, isSettledHashTableValid, [table(MIXED), complete, code('done', 'Insert 34')], false, 'Insert 34 completed without placing 34 even though free buckets exist');
    expectResult(name, isSettledHashTableValid, [table(MIXED), complete, code('done', 'Delete 12')], false, 'Delete 12 completed with key 12 still in the table');
  });
});

describe('isValidHashOperationStep', () => {
  const name = 'isValidHashOperationStep';
  /** MIXED with `{ index: slot }` changes applied. */
  const edit = (changes, base = MIXED) => base.map((s, i) => changes[i] ?? s);
  const NO_DEL = edit({ 3: E });
  const check = (b, a, op, expected, why) => expectResult(name, isValidHashOperationStep, [b, a, op], expected, why, [brief(b), brief(a), op]);
  const [other, search, del, ins] = [{ kind: 'other' }, { kind: 'search', key: 12 }, { kind: 'delete', key: 23 }, { kind: 'insert', key: 34 }];
  const rows = (op, list) => list.forEach(([b, a, expected, why]) => check(b, a, op, expected, why));
  it('ignores other operations but still requires 11 slots', () => {
    check(MIXED, edit({ 0: K(5), 3: E }), other, true, 'non-hash operations are not checked');
    for (const op of [other, search, del, ins])
      rows(op, [[slots({}, 10), EMPTY, false, 'the before table has 10 slots'], [EMPTY, slots({}, 12), false, 'the after table has 12 slots']]);
  });
  it('lets search change nothing', () => rows(search, [
    [MIXED, edit({}), true, 'search only probes'], [MIXED, edit({ 3: E }), false, 'search must not clear tombstone 3'],
    [MIXED, edit({ 1: D }), false, 'search must not delete 12'], [MIXED, edit({ 4: K(12) }), false, 'search must not insert'],
  ]));
  it('lets delete(23) only turn 23 into a tombstone, or back while scrubbing', () => rows(del, [
    [MIXED, edit({}), true, 'probing or not-found leaves the table unchanged'], [MIXED, edit({ 2: D }), true, 'slot 2 goes from 23 to DEL'],
    [edit({ 2: D }), MIXED, true, 'scrubbing backward restores 23 from DEL'],
    [MIXED, edit({ 2: E }), false, 'deleting must leave a DEL tombstone, not an empty bucket'],
    [MIXED, edit({ 1: D }), false, 'delete(23) must not tombstone key 12'], [MIXED, edit({ 4: D }), false, 'an empty bucket cannot become a tombstone'],
    [MIXED, edit({ 2: D, 4: D }), false, 'two slots changed in one step'],
  ]));
  it('lets insert(34) only fill the first free slot in probe order, or undo that while scrubbing', () => rows(ins, [
    [MIXED, edit({}), true, 'probing, already-present or table-full leaves the table unchanged'],
    [MIXED, edit({ 3: K(34) }), true, 'tombstone slot 3 is the first free slot from home 1'],
    [edit({ 3: K(34) }), MIXED, true, 'scrubbing backward restores tombstone 3'],
    [NO_DEL, edit({ 3: K(34) }, NO_DEL), true, 'empty slot 3 is the first free slot when no tombstone precedes it'],
    [edit({ 3: K(34) }, NO_DEL), NO_DEL, true, 'scrubbing backward empties slot 3 again'],
    [MIXED, edit({ 4: K(34) }), false, 'insert(34) must reuse tombstone slot 3 rather than skipping to empty slot 4'],
    [edit({ 4: K(34) }), MIXED, false, 'reverse step from slot 4 still skipped tombstone slot 3'],
    [MIXED, edit({ 1: K(34) }), false, 'insert must not overwrite key 12'], [MIXED, edit({ 3: K(45) }), false, 'insert(34) must not place key 45'],
    [MIXED, edit({ 4: D }), false, 'insert must not create a tombstone'], [MIXED, edit({ 3: K(34), 4: K(34) }), false, 'two slots changed in one step'],
  ]));
});

describe('canTrackHashStepFrom', () => {
  const name = 'canTrackHashStepFrom';
  it('needs the next code panel to show a hash operation', () => {
    for (const [after, why] of [[absent, 'the code panel is absent'], [idleCode, 'no operation is loaded'], [code('playing', 'Bubble sort'), 'it is not a hash operation']])
      for (const before of [idle, complete, playing])
        expectResult(name, canTrackHashStepFrom, [before, code('playing', 'Insert 10'), after], false, `${why} (before ${before.status})`);
  });
  it('tracks any hash operation started from settled playback', () => {
    for (const [before, beforeCode] of [[idle, idleCode], [complete, code('done', 'Insert 5')]])
      for (const after of [code('playing', 'Insert 10'), code('paused', 'Search 10'), code('done', 'Delete 10')])
        expectResult(name, canTrackHashStepFrom, [before, beforeCode, after], true, `the previous table was settled (${before.status})`);
  });
  it('continues unsettled playback only within the same operation', () => {
    for (const before of [playing, paused, unknown]) {
      for (const [beforeCode, after] of [[code('playing', 'Delete 10'), code('paused', 'Delete 10')], [code('paused', ' Delete 10 '), code('done', 'Delete 10')]])
        expectResult(name, canTrackHashStepFrom, [before, beforeCode, after], true, `the same operation continues (${before.status})`);
      for (const [beforeCode, why] of [
        [code('playing', 'Insert 5'), 'Insert 5 was interrupted by Delete 10'], [idleCode, 'the previous code panel showed no operation'],
        [absent, 'the previous code panel was absent'],
      ]) expectResult(name, canTrackHashStepFrom, [before, beforeCode, code('playing', 'Delete 10')], false, `${why} (${before.status})`);
    }
  });
});
