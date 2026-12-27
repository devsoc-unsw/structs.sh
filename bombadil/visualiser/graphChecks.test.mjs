import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GRAPH_CAPACITY,
  canonicalEdgeKey,
  expectedCircularPositions,
  isGraphCapacityConsistent,
  isGraphCountBounded,
  isSettledGraphValid,
  parseGraphOperationTitle,
  reconstructSettledGraph,
  undirectedEdgeJoins,
} from './graphChecks.ts';

const replacer = (_key, x) => {
  if (x instanceof Map) return [...x];
  return typeof x === 'number' && !Number.isFinite(x) ? String(x) : x;
};
const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value, replacer));

const expectResult = (name, fn, args, expected, why, shownArgs = args) => {
  const actual = fn(...args);
  assert.deepEqual(
    actual,
    expected,
    `${name}(${shownArgs.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
  );
};

// ---------- Fixtures (matching circularPositions & getPointerStartEndCoordinates(..., false)) ----------

const RIM = 26;
const SPACING = 102;
const absent = { kind: 'absent' };
const range = (length, f = (i) => i) => Array.from({ length }, (_, i) => f(i));

/** Independent copy of `circularPositions` (MIN_NODE_SPACING 102, first vertex at 12 o'clock). */
const layout = (sorted) => {
  const n = sorted.length;
  if (n < 2) return new Map(sorted.map((k) => [k, { x: 0, y: 0 }]));
  const radius = SPACING / (2 * Math.sin(Math.PI / n));
  return new Map(sorted.map((k, i) => {
    const angle = (2 * Math.PI * i) / n - Math.PI / 2;
    return [k, { x: radius * Math.cos(angle), y: radius * Math.sin(angle) }];
  }));
};
const int = (value, cx, cy, opacity = 1) => ({ kind: 'integer', value, cx, cy, opacity });
const vertex = (key, { cx, cy }) => ({ cx, cy, radius: RIM, opacity: 1, label: int(key, cx, cy) });

/** Undirected rim-to-rim edge: both ends exactly 26 units from their centres, no arrow marker. */
const edgeBetween = (a, b, opacity = 1) => {
  const len = Math.hypot(b.cx - a.cx, b.cy - a.cy) || 1;
  const [ux, uy] = [(b.cx - a.cx) / len, (b.cy - a.cy) / len];
  return { x1: a.cx + RIM * ux, y1: a.cy + RIM * uy, x2: b.cx - RIM * ux, y2: b.cy - RIM * uy, opacity, hasMarker: false };
};
const flip = (e) => ({ ...e, x1: e.x2, y1: e.y2, x2: e.x1, y2: e.y1 });

const graph = (labels, pairs = [], place = layout, orphanLabelCount = 0) => {
  const sorted = [...labels].sort((a, b) => a - b);
  const p = place(sorted);
  const c = (k) => ({ cx: p.get(k).x, cy: p.get(k).y });
  return {
    kind: 'drawn',
    vertices: sorted.map((k) => vertex(k, c(k))),
    edges: pairs.map(([a, b]) => edgeBetween(c(a), c(b))),
    orphanLabelCount,
  };
};
const keys = (pairs) => pairs
  .map(([a, b]) => [Math.min(a, b), Math.max(a, b)])
  .sort((p, q) => p[0] - q[0] || p[1] - q[1])
  .map(([lo, hi]) => `${lo}-${hi}`);
const at = (list, i, overrides) => list.map((x, j) => (j === i ? { ...x, ...overrides } : x));
const brief = (s) => (s?.kind !== 'drawn' ? s : { v: s.vertices.map((x) => x.label.value ?? x.label.kind), e: s.edges.length });
const shift = (label, dx) => (sorted) => {
  const m = layout(sorted);
  m.set(label, { x: m.get(label).x + dx, y: m.get(label).y });
  return m;
};
const swap = (p, q) => (sorted) => {
  const m = layout(sorted);
  const [mp, mq] = [m.get(p), m.get(q)];
  return m.set(p, mq).set(q, mp);
};

const CYCLE_V = [2, 5, 9, 12, 17];
const CYCLE_P = [[2, 5], [5, 9], [5, 12], [9, 12], [12, 17]];
const CYCLE_K = ['2-5', '5-9', '5-12', '9-12', '12-17'];
const RING20 = [...range(19, (i) => [i, i + 1]), [19, 0], [0, 10], [5, 15]];
const COMPLETE20 = range(20).flatMap((a) => range(20 - a - 1, (j) => [a, a + j + 1]));

const transport = (status, readout, off = status === 'idle') => ({
  kind: 'present', status, readout, allTransportButtonsDisabled: off, anyTransportButtonDisabled: off,
  sliderDisabled: off, hasSlider: true, sliderValue: off ? 0 : 100, speed: 1,
});
const idle = transport('idle', { kind: 'idle' });
const complete = transport('complete', { kind: 'steps', step: 4, total: 4 });
const playing = transport('playing', { kind: 'steps', step: 1, total: 4 });
const paused = transport('paused', { kind: 'steps', step: 2, total: 4 });
const controls = (insertDisabled, otherOpsDisabled = false) => ({ kind: 'present', insertDisabled, otherOpsDisabled });

describe('GRAPH_CAPACITY, canonicalEdgeKey & expectedCircularPositions', () => {
  it('exposes capacity 20 and orders edge keys low-high', () => {
    assert.equal(GRAPH_CAPACITY, 20, `GRAPH_CAPACITY should be 20 because the client caps graphs at 20 vertices; got ${show(GRAPH_CAPACITY)}`);
    expectResult('canonicalEdgeKey', canonicalEdgeKey, [5, 12], '5-12', 'already low-high');
    expectResult('canonicalEdgeKey', canonicalEdgeKey, [12, 5], '5-12', 'undirected edge keys put the smaller label first');
    expectResult('canonicalEdgeKey', canonicalEdgeKey, [123, 45], '45-123', 'ordering is numeric, not lexicographic');
  });
  it('matches circularPositions for 0, 1, 2, 5 and 20 sorted labels', () => {
    const name = 'expectedCircularPositions';
    expectResult(name, expectedCircularPositions, [[]], new Map(), 'no vertices means no positions');
    expectResult(name, expectedCircularPositions, [[7]], new Map([[7, { x: 0, y: 0 }]]), 'a lone vertex sits at the origin');
    for (const labels of [[3, 8], CYCLE_V, range(20)]) {
      expectResult(name, expectedCircularPositions, [labels], layout(labels), `${labels.length} labels lie on a circle with 102-unit chords starting at 12 o'clock`);
    }
  });
});

describe('undirectedEdgeJoins', () => {
  const name = 'undirectedEdgeJoins';
  const [a, b] = [{ cx: 0, cy: 0 }, { cx: 200, cy: 0 }];
  const e = (x1, x2, over = {}) => ({ x1, y1: 0, x2, y2: 0, opacity: 1, hasMarker: false, ...over });
  it('accepts exact rim-to-rim edges in either orientation and within the 8-unit tolerance', () => {
    expectResult(name, undirectedEdgeJoins, [e(26, 174), a, b], true, 'ends sit exactly on both rims (a->b)');
    expectResult(name, undirectedEdgeJoins, [e(174, 26), a, b], true, 'undirected edges may be drawn b->a');
    expectResult(name, undirectedEdgeJoins, [e(26, 168), a, b], true, 'end 6 units off the rim is within the 8-unit tolerance');
  });
  it('rejects markers, non-finite coords, zero-length lines, stubs and shifted endpoints', () => {
    const touching = { cx: 52, cy: 0 };
    for (const [args, why] of [
      [[e(26, 174, { hasMarker: true }), a, b], 'an arrow marker makes the edge directed'],
      [[e(NaN, 174), a, b], 'NaN x1 is not a drawn line'],
      [[e(26, Infinity), a, b], 'Infinity x2 is not a drawn line'],
      [[e(26, 26), a, touching], 'identical endpoints form a zero-length line even where two rims touch'],
      [[e(26, 100), a, b], 'dangling stub ends 74 units short of b\'s rim'],
      [[e(26, 162), a, b], 'end 12 units off b\'s rim exceeds the 8-unit tolerance'],
    ]) expectResult(name, undirectedEdgeJoins, args, false, why);
  });
});

describe('isGraphCountBounded', () => {
  const name = 'isGraphCountBounded';
  const check = (s, expected, why) => expectResult(name, isGraphCountBounded, [s], expected, why, [brief(s)]);
  it('accepts absent, empty and complete 20-vertex graphs and rejects overflow', () => {
    const full = graph(range(20), COMPLETE20);
    check(absent, true, 'absent off the graphs topic');
    check(graph([]), true, '0 vertices and 0 edges');
    check(full, true, '20 vertices and 190 = 20*19/2 edges is the maximum simple graph');
    check(graph(range(21)), false, '21 vertices exceed GRAPH_CAPACITY 20');
    check({ ...full, edges: [...full.edges, full.edges[0]] }, false, '191 edges exceed 190');
  });
});

describe('isGraphCapacityConsistent', () => {
  const name = 'isGraphCapacityConsistent';
  const [g5, g20] = [graph(range(5)), graph(range(20))];
  const check = (args, expected, why) => expectResult(name, isGraphCapacityConsistent, args, expected, why, [brief(args[0]), ...args.slice(1)]);
  it('skips absent snapshots, absent controls and unsettled playback', () => {
    check([absent, controls(true, true), idle], true, 'no graph drawn');
    check([g20, absent, idle], true, 'no operation controls rendered');
    check([g20, controls(false, true), playing], true, 'playing is unsettled');
    check([g5, controls(true, true), paused], true, 'paused is unsettled');
  });
  it('requires Insert disabled exactly at capacity and other operations always enabled', () => {
    for (const p of [idle, complete]) {
      check([g5, controls(false), p], true, `5 < 20 vertices leaves Insert enabled (${p.status})`);
      check([g20, controls(true), p], true, `20 vertices disables only Insert (${p.status})`);
      check([g5, controls(true), p], false, `Insert must not be disabled below capacity (${p.status})`);
      check([g20, controls(false), p], false, `Insert must be disabled at capacity (${p.status})`);
      check([g5, controls(false, true), p], false, `other operations must stay enabled at 5 vertices (${p.status})`);
      check([g20, controls(true, true), p], false, `other operations must stay enabled at 20 vertices (${p.status})`);
      check([g5, { kind: 'invalid' }, p], false, `missing expected graph operation radio labels (${p.status})`);
    }
  });
});

describe('reconstructSettledGraph', () => {
  const name = 'reconstructSettledGraph';
  const check = (s, expected, why) => expectResult(name, reconstructSettledGraph, [s], expected, why, [brief(s)]);
  const cycle = graph(CYCLE_V, CYCLE_P);
  it('reconstructs empty, isolated, sparse, scrambled-cycle and full graphs', () => {
    check(graph([]), { vertices: [], edges: [] }, 'empty graph');
    check(graph([0]), { vertices: [0], edges: [] }, 'single isolated vertex at the origin');
    check(graph([123, 456], [[123, 456]]), { vertices: [123, 456], edges: ['123-456'] }, '3-digit sparse labels with one edge');
    check(cycle, { vertices: CYCLE_V, edges: CYCLE_K }, '5-vertex cycle with a chord');
    const scrambled = { kind: 'drawn', vertices: [...cycle.vertices].reverse(), edges: [...cycle.edges].reverse().map(flip), orphanLabelCount: 0 };
    check(scrambled, { vertices: CYCLE_V, edges: CYCLE_K }, 'DOM order and b->a edge orientation must not matter');
    check(graph(range(20), RING20), { vertices: range(20), edges: keys(RING20) }, 'full 20-vertex ring with chords');
  });
  it('rejects absent, overflow, duplicate and out-of-range labels', () => {
    const g3 = graph([2, 5, 9]);
    check(absent, null, 'nothing drawn');
    check(graph(range(21)), null, '21 vertices exceed capacity');
    check({ ...g3, vertices: at(g3.vertices, 2, { label: int(5, g3.vertices[2].cx, g3.vertices[2].cy) }) }, null, 'two vertices labelled 5');
    check(graph([-1, 3]), null, 'vertex label -1 is negative');
    check(graph([1, Number.MAX_SAFE_INTEGER + 1]), null, 'label 2^53 is not a safe integer');
  });
  it('rejects broken labels and circles', () => {
    const v0 = cycle.vertices[0];
    for (const [over, why] of [
      [{ label: { kind: 'missing' } }, 'vertex label is missing'],
      [{ label: { kind: 'invalid' } }, 'vertex label is not an integer'],
      [{ label: int(2, v0.cx + 20, v0.cy) }, 'label is 20 units off its circle centre'],
      [{ label: int(2, v0.cx, v0.cy, 0.5) }, 'label is faded (opacity 0.5)'],
      [{ radius: 0 }, 'circle collapsed to radius 0'],
      [{ radius: NaN }, 'circle radius is NaN'],
      [{ opacity: 0.5 }, 'circle is faded (opacity 0.5)'],
    ]) check({ ...cycle, vertices: at(cycle.vertices, 0, over) }, null, why);
    check({ ...cycle, orphanLabelCount: 1 }, null, 'orphaned vertex label left visible without a shown circle');
  });
  it('rejects wrong circular layout', () => {
    check(graph(CYCLE_V, CYCLE_P, shift(9, 20)), null, 'vertex 9 is 20 units off its circularPositions slot');
    check(graph(CYCLE_V, CYCLE_P, swap(2, 17)), null, 'vertices 2 and 17 swapped slots, breaking ascending circle order');
  });
  it('rejects dangling, directed, faded, duplicate and self-loop edges', () => {
    const e0 = cycle.edges[0];
    const v = cycle.vertices[2];
    const selfLoop = { x1: v.cx - RIM, y1: v.cy, x2: v.cx + RIM, y2: v.cy, opacity: 1, hasMarker: false };
    for (const [edges, why] of [
      [at(cycle.edges, 0, { x2: (e0.x1 + e0.x2) / 2, y2: (e0.y1 + e0.y2) / 2 }), 'edge 2-5 ends mid-air, not on a vertex rim'],
      [at(cycle.edges, 0, { hasMarker: true }), 'graph edges are undirected and carry no arrow marker'],
      [at(cycle.edges, 0, { opacity: 0.5 }), 'edge 2-5 is faded (opacity 0.5)'],
      [[...cycle.edges, flip(e0)], 'edge 2-5 drawn twice (once reversed)'],
      [[...cycle.edges, selfLoop], 'self-loop joins vertex 9 to itself'],
    ]) check({ ...cycle, edges }, null, why);
  });
});

describe('isSettledGraphValid', () => {
  const name = 'isSettledGraphValid';
  const check = (args, expected, why) => expectResult(name, isSettledGraphValid, args, expected, why, [brief(args[0]), args[1].status]);
  const good = graph(CYCLE_V, CYCLE_P);
  const broken = { ...good, edges: at(good.edges, 0, { hasMarker: true }) };
  it('skips absent snapshots and unsettled playback', () => {
    check([absent, idle], true, 'nothing drawn');
    check([broken, playing], true, 'mid-animation frames are unsettled while playing');
    check([broken, paused], true, 'mid-animation frames are unsettled while paused');
  });
  it('validates the settled graph at idle and complete', () => {
    for (const p of [idle, complete]) {
      check([good, p], true, `valid 5-vertex cycle is settled (${p.status})`);
      check([graph(range(20), RING20), p], true, `valid 20-vertex graph is settled (${p.status})`);
      check([broken, p], false, `directed edge in a settled graph (${p.status})`);
      check([graph(CYCLE_V, CYCLE_P, shift(9, 20)), p], false, `vertex 9 off its circle slot (${p.status})`);
    }
  });
});

describe('parseGraphOperationTitle', () => {
  it('parses vertex and edge operations and maps everything else to other', () => {
    for (const [title, expected, why] of [
      ['Insert vertex 5', { kind: 'insert', vertex: 5 }, 'insert title'],
      ['  insert vertex   123  ', { kind: 'insert', vertex: 123 }, 'case-insensitive with extra whitespace'],
      ['Delete vertex 0', { kind: 'delete', vertex: 0 }, 'delete title with vertex 0'],
      ['Add edge 5, 12', { kind: 'addEdge', a: 5, b: 12 }, 'add-edge title'],
      ['Delete edge 12, 5', { kind: 'deleteEdge', a: 12, b: 5 }, 'delete-edge title keeps typed order'],
      ['Insert vertex -1', { kind: 'other' }, 'negative vertex'],
      ['Insert vertex 9007199254740992', { kind: 'other' }, 'unsafe integer vertex'],
      ['Pick an operation to run on the graph', { kind: 'other' }, 'idle narration'],
      ['', { kind: 'other' }, 'empty title'],
    ]) expectResult('parseGraphOperationTitle', parseGraphOperationTitle, [title], expected, why);
  });
});
