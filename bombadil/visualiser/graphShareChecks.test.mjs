import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decodeGraphShareTarget,
  encodeGraphShareSegment,
  isGraphNarrationAligned,
  matchesCompletedGraphOutcome,
  matchesGraphModel,
  shareLoadStepVerdict,
  startedGraphOperation,
} from './graphShareChecks.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
const expectResult = (name, fn, args, expected, why) => {
  const actual = fn(...args);
  assert.deepEqual(
    actual,
    expected,
    `${name}(${args.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
  );
};

const model = (vertices, edges = []) => ({ vertices, edges });
const range = (length, f = (i) => i) => Array.from({ length }, (_, i) => f(i));
const PATH = model([2, 5, 9], ['2-5', '5-9']);
const V20 = range(20);
const RING20 = range(19, (i) => [i, i + 1]);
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

describe('encodeGraphShareSegment', () => {
  const name = 'encodeGraphShareSegment';
  it('encodes count, vertices, then edge endpoint pairs', () => {
    for (const [m, expected, why] of [
      [model([]), '0', 'empty graph is just its vertex count'],
      [model([0]), '1-0', 'single isolated vertex 0'],
      [PATH, '3-2-5-9-2-5-5-9', 'path 2-5-9: count, vertices, then each edge as lo-hi'],
      [model([123, 456], ['123-456']), '2-123-456-123-456', '3-digit sparse labels are not padded'],
    ]) expectResult(name, encodeGraphShareSegment, [m], expected, why);
  });
  it('rejects models the visualiser can never hold', () => {
    for (const [m, why] of [
      [model(range(21)), '21 vertices exceed capacity 20'],
      [model([2, 2]), 'duplicate vertex 2'],
      [model([2, 5], ['5-5']), 'self-loop 5-5'],
      [model([2, 5], ['2-99']), 'edge 2-99 references missing vertex 99'],
      [model([2, 5], ['2-5', '2-5']), 'duplicate edge 2-5'],
      [model([-1, 2]), 'negative vertex -1'],
    ]) expectResult(name, encodeGraphShareSegment, [m], null, why);
  });
});

describe('decodeGraphShareTarget', () => {
  const name = 'decodeGraphShareTarget';
  it('decodes and normalizes valid share segments', () => {
    const seg20 = ['20', ...V20, ...RING20.flat()].join('-');
    const expected20 = model(V20, RING20.map(([a, b]) => `${a}-${b}`));
    for (const [seg, expected, why] of [
      ['0', model([]), 'empty graph'],
      ['1-0', model([0]), 'single isolated vertex 0'],
      ['3-9-2-5-5-2-9-5', PATH, 'unsorted vertices and reversed edge endpoints normalize to ascending lo-hi keys'],
      [seg20, expected20, '20-vertex path is at capacity'],
    ]) expectResult(name, decodeGraphShareTarget, [seg], expected, why);
  });
  it('rejects malformed or impossible segments', () => {
    for (const [seg, why] of [
      ['', 'empty segment'], [null, 'null segment'], [undefined, 'missing segment'], ['abc', 'non-numeric'],
      ['1-2-3', 'odd number of edge endpoints'], ['2-1-1', 'duplicate vertex 1'],
      ['2-1-2-1-1', 'self-loop 1-1'], ['2-1-2-1-3', 'edge endpoint 3 is not a vertex'],
      ['2-1-2-1-2-2-1', 'duplicate undirected edge 1-2 / 2-1'],
      [['21', ...range(21)].join('-'), '21 vertices exceed capacity 20'],
      ['1-9007199254740992', 'vertex 2^53 is not a safe integer'], ['-1', 'negative count'],
    ]) expectResult(name, decodeGraphShareTarget, [seg], null, why);
  });
});

describe('matchesGraphModel', () => {
  const name = 'matchesGraphModel';
  it('matches identical models and rejects null or differing vertices/edges', () => {
    expectResult(name, matchesGraphModel, [model([2, 5, 9], ['2-5', '5-9']), PATH], true, 'identical models');
    expectResult(name, matchesGraphModel, [null, PATH], false, 'nothing reconstructed');
    expectResult(name, matchesGraphModel, [model([2, 5, 10], ['2-5']), model([2, 5, 9], ['2-5'])], false, 'vertex 10 differs from 9');
    expectResult(name, matchesGraphModel, [model([2, 5, 9], ['2-5', '2-9']), PATH], false, 'edge 2-9 differs from 5-9');
    expectResult(name, matchesGraphModel, [model([2, 5, 9], ['2-5']), PATH], false, 'edge 5-9 missing');
  });
});

describe('startedGraphOperation', () => {
  const name = 'startedGraphOperation';
  const t = (beforePlayback, beforeCode, afterPlayback, afterCode, explicitSubmit = false) => ({
    beforePlayback, beforeCode, afterPlayback, afterCode, explicitSubmit,
  });
  const fromIdle = (title, afterState = 'playing') => t(pb('idle', false), cp('idle', ''), pb(afterState, afterState !== 'idle'), cp(afterState === 'idle' ? 'idle' : 'playing', title));
  const fromDone = (before, after, afterStatus, explicitSubmit) => t(
    pb('complete'), cp('done', before), pb(afterStatus), cp(afterStatus === 'complete' ? 'done' : afterStatus, after), explicitSubmit,
  );

  it('detects every operation starting from idle and ignores non-operations', () => {
    for (const [tr, expected, why] of [
      [fromIdle('Insert vertex 5'), { kind: 'insert', vertex: 5 }, 'new insert from idle'],
      [fromIdle('Delete vertex 5'), { kind: 'delete', vertex: 5 }, 'new delete from idle'],
      [fromIdle('Add edge 5, 12'), { kind: 'addEdge', a: 5, b: 12 }, 'new add-edge from idle'],
      [fromIdle('Delete edge 12, 5'), { kind: 'deleteEdge', a: 12, b: 5 }, 'new delete-edge from idle'],
      [fromIdle('Pick an operation to run on the graph'), null, 'unparseable title is not an operation'],
      [fromIdle('', 'idle'), null, 'still idle with idle narration'],
    ]) expectResult(name, startedGraphOperation, [tr], expected, why);
  });

  it('detects new runs from complete while ignoring Replay, rejected submits and rewind', () => {
    for (const [tr, expected, why] of [
      [fromDone('Insert vertex 5', 'Add edge 5, 12', 'playing', false), { kind: 'addEdge', a: 5, b: 12 }, 'title changed after completed insert'],
      [fromDone('Add edge 5, 12', 'Delete vertex 5', 'playing', false), { kind: 'delete', vertex: 5 }, 'title changed after completed add-edge'],
      [fromDone('Delete vertex 5', 'Delete vertex 5', 'playing', true), { kind: 'delete', vertex: 5 }, 'same title via explicit submit starts a new run'],
      [fromDone('Add edge 5, 12', 'Add edge 5, 12', 'playing', true), { kind: 'addEdge', a: 5, b: 12 }, 'same add-edge via explicit submit'],
      [fromDone('Delete vertex 5', 'Delete vertex 5', 'playing', false), null, 'Replay (by click or Enter) of the same title is not a new run'],
      [fromDone('Add edge 5, 12', 'Add edge 5, 12', 'playing', false), null, 'Replay of add-edge is not a new run'],
      [fromDone('Delete vertex 5', 'Delete vertex 5', 'complete', true), null, 'rejected submit leaves playback complete under the same title'],
      [fromDone('Delete vertex 5', 'Delete vertex 5', 'paused', false), null, 'stepping backward from complete is not a new run'],
    ]) expectResult(name, startedGraphOperation, [tr], expected, why);
  });
});

describe('matchesCompletedGraphOutcome', () => {
  const name = 'matchesCompletedGraphOutcome';
  const check = (before, op, after, expected, why) => expectResult(name, matchesCompletedGraphOutcome, [before, op, after], expected, why);
  const base = model([2, 5, 9, 12], ['2-5', '5-9', '9-12']);

  it('insert adds a new vertex below capacity and preserves exact edges', () => {
    const op = { kind: 'insert', vertex: 17 };
    check(base, op, model([2, 5, 9, 12, 17], base.edges), true, 'vertex 17 added, edges unchanged');
    check(base, op, model([2, 5, 9, 12, 17], ['2-5', '2-9', '5-9', '9-12']), false, 'stale edge 2-9 restored');
    check(base, op, model([2, 5, 9, 12, 17], ['2-5', '5-9']), false, 'edge 9-12 lost');
    check(base, op, base, false, 'vertex 17 missing');
    check(base, { kind: 'insert', vertex: 5 }, base, false, 'inserting existing vertex 5 violates precondition');
    check(model(V20), { kind: 'insert', vertex: 99 }, model([...V20, 99]), false, 'inserting at 20-vertex capacity violates precondition');
  });

  it('delete removes an existing vertex and all incident edges only', () => {
    const op = { kind: 'delete', vertex: 5 };
    check(base, op, model([2, 9, 12], ['9-12']), true, 'vertex 5 and edges 2-5, 5-9 removed; 9-12 kept');
    check(base, op, model([2, 9, 12], ['2-5', '9-12']), false, 'dangling incident edge 2-5 survived');
    check(base, op, model([2, 9, 12], []), false, 'unrelated edge 9-12 vanished');
    check(base, op, model([2, 5, 9, 12], ['9-12']), false, 'vertex 5 still present');
    check(base, { kind: 'delete', vertex: 99 }, base, false, 'deleting missing vertex 99 violates precondition');
  });

  it('addEdge adds a new undirected edge between distinct existing vertices', () => {
    const after = model([2, 5, 9, 12], ['2-5', '5-9', '5-12', '9-12']);
    check(base, { kind: 'addEdge', a: 5, b: 12 }, after, true, 'edge 5-12 added');
    check(base, { kind: 'addEdge', a: 12, b: 5 }, after, true, 'typed (12, 5) canonicalizes to 5-12');
    check(base, { kind: 'addEdge', a: 5, b: 12 }, base, false, 'edge 5-12 missing');
    check(base, { kind: 'addEdge', a: 5, b: 12 }, model([2, 5, 9, 12, 17], after.edges), false, 'vertex set changed');
    check(base, { kind: 'addEdge', a: 5, b: 5 }, base, false, 'self-loop violates precondition');
    check(base, { kind: 'addEdge', a: 2, b: 5 }, base, false, 'already connected edge 2-5 violates precondition');
    check(base, { kind: 'addEdge', a: 2, b: 99 }, base, false, 'missing endpoint 99 violates precondition');
  });

  it('deleteEdge removes only an existing undirected edge', () => {
    const before = model([2, 5, 9, 12], ['2-5', '5-12', '9-12']);
    const op = { kind: 'deleteEdge', a: 12, b: 5 };
    check(before, op, model([2, 5, 9, 12], ['2-5', '9-12']), true, 'typed (12, 5) removes 5-12');
    check(before, op, before, false, 'edge 5-12 still present');
    check(before, op, model([2, 5, 9, 12], ['2-5']), false, 'unrelated edge 9-12 vanished');
    check(before, op, model([2, 5, 9], ['2-5']), false, 'vertex 12 vanished');
    check(before, { kind: 'deleteEdge', a: 2, b: 12 }, before, false, 'deleting unconnected edge 2-12 violates precondition');
  });

  it('other operations impose no outcome', () => {
    check(base, { kind: 'other' }, model([]), true, 'unrecognised titles are not checked');
  });
});

describe('isGraphNarrationAligned & shareLoadStepVerdict', () => {
  it('requires narration and step readout to be idle together', () => {
    const absent = { kind: 'absent' };
    for (const [args, expected, why] of [
      [[absent, cp('paused', 'Add edge 2, 1')], true, 'skips absent playback'],
      [[pb('idle', false), absent], true, 'skips absent code panel'],
      [[pb('idle', false), cp('idle', '')], true, 'both idle'],
      [[pb('playing'), cp('playing', 'Insert vertex 5')], true, 'both active'],
      [[pb('complete'), cp('done', 'Add edge 5, 12')], true, 'steps readout with done narration'],
      [[pb('idle', false), cp('paused', 'Add edge 2, 1')], false, '0-step unvalidated edit leaves idle readout with paused narration'],
      [[pb('playing'), cp('idle', '')], false, 'steps readout with idle narration'],
    ]) expectResult('isGraphNarrationAligned', isGraphNarrationAligned, args, expected, why);
  });

  it('passes on match/nav/reset, waits while absent or fading, and fails on a drawn mismatch', () => {
    const baseInput = { sameSegment: true, resetAction: false, matchesTarget: false, graphKind: 'drawn', selfAnimating: false };
    for (const [over, expected, why] of [
      [{ matchesTarget: true }, 'pass', 'drawn graph matches target'],
      [{ sameSegment: false }, 'pass', 'route moved on to another segment'],
      [{ resetAction: true }, 'pass', 'New graph or Clear legitimately replaced the graph'],
      [{ graphKind: 'absent' }, 'wait', 'graph has not drawn yet'],
      [{ selfAnimating: true }, 'wait', 'graph is still fading in'],
      [{}, 'fail', 'drawn settled graph does not match the share target'],
    ]) expectResult('shareLoadStepVerdict', shareLoadStepVerdict, [{ ...baseInput, ...over }], expected, why);
  });
});
