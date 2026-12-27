import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isAvlBalanced, isSettledAvlValid } from './avlChecks.ts';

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

// ---------- Tree shapes: [value, left, right], with null for a missing child ----------

const S = (value, l = null, r = null) => [value, l, r];
/** Compact shape for messages: `[v, l, r]` with leaves as bare numbers. */
const brief = (s) => (s === null ? null : s[1] === null && s[2] === null ? s[0] : [s[0], brief(s[1]), brief(s[2])]);
/** The ReconstructedTreeNode `isAvlBalanced` receives for a shape. */
const toNode = (s, cx = 0, cy = 0) =>
  s === null ? null : { index: 0, value: s[0], cx, cy, left: toNode(s[1], cx - 1, cy + 1), right: toNode(s[2], cx + 1, cy + 1) };

const SINGLE = S(7);
const LEFT_PAIR = S(20, S(10));
const RIGHT_PAIR = S(20, null, S(30));
const COMPLETE3 = S(20, S(10), S(30));
const COMPLETE7 = S(40, S(20, S(10), S(30)), S(60, S(50), S(70)));
// Minimal (Fibonacci) height-4 AVL tree: left height 3, right height 2, every node leans by at most 1.
const FIB4 = S(40, S(20, S(10, S(5)), S(30)), S(60, S(50)));
const FIB4_MIRROR = S(20, S(10, null, S(15)), S(40, S(30), S(50, null, S(60))));
const LL = S(30, S(20, S(10)));
const RR = S(10, null, S(20, null, S(30)));
const LR = S(30, S(10, null, S(20)));
const RL = S(10, null, S(30, S(20)));
// Root 50 has two height-3 subtrees (balance 0) but its left child 30 leans +2.
const DEEP_LEFT = S(50, S(30, S(20, S(10))), S(70, S(60), S(80, null, S(90))));
// Mirror: root balance 0, balanced height-3 left subtree, right child 70 leans -2.
const DEEP_RIGHT = S(50, S(30, S(20, S(10)), S(40)), S(70, null, S(80, null, S(90))));
// Root leans +1 and its children lean 0 and +1, but grandchild 30 (depth 2) leans +2.
const GRANDCHILD = S(100, S(50, S(30, S(20, S(10))), S(70, S(60), S(80, null, S(90)))), S(150, S(125, S(110)), S(175)));

describe('isAvlBalanced', () => {
  const name = 'isAvlBalanced';
  const check = (shape, expected, why) => expectResult(name, isAvlBalanced, [toNode(shape)], expected, why, [brief(shape)]);
  it('accepts trees where every node has |height(left) - height(right)| <= 1', () => {
    for (const [shape, why] of [
      [SINGLE, 'a lone node has balance 0'],
      [LEFT_PAIR, 'a root with only a left leaf has balance +1'],
      [RIGHT_PAIR, 'a root with only a right leaf has balance -1'],
      [COMPLETE3, 'a complete 3-node tree has balance 0 everywhere'],
      [COMPLETE7, 'a complete 7-node tree has balance 0 everywhere'],
      [FIB4, 'the minimal height-4 AVL tree leans +1 at 40, 20, 10 and 60 but never by 2'],
      [FIB4_MIRROR, 'the mirrored minimal height-4 AVL tree leans -1 at most'],
      [S(20, S(30), S(10)), 'balance depends on shape only, not on value ordering'],
    ]) check(shape, true, why);
  });
  it('rejects the four single-rotation imbalances at the root', () => {
    for (const [shape, why] of [
      [LL, 'LL chain 30 -> 20 -> 10 gives the root balance +2'],
      [RR, 'RR chain 10 -> 20 -> 30 gives the root balance -2'],
      [LR, 'LR zig-zag 30 -> 10 -> 20 gives the root balance +2'],
      [RL, 'RL zig-zag 10 -> 30 -> 20 gives the root balance -2'],
    ]) check(shape, false, why);
  });
  it('rejects imbalances below a root whose own balance is fine', () => {
    for (const [shape, why] of [
      [DEEP_LEFT, 'root 50 has balance 0 but left child 30 has balance +2'],
      [DEEP_RIGHT, 'root 50 has balance 0 but right child 70 has balance -2'],
      [GRANDCHILD, 'root 100 leans +1 and child 50 leans 0, but grandchild 30 has balance +2'],
      [S(10, S(5), S(30, S(20), S(50, null, S(60, null, S(70))))), 'node 50 has balance -2 deep in the right subtree'],
    ]) check(shape, false, why);
  });
});

// ---------- Drawn snapshots with the visualiser's geometry ----------

const [NODE_RADIUS, ARROW_END_OFFSET, LEVEL_DY] = [26, 33.5, 75];
const absent = { kind: 'absent' };
const node = (value, cx, cy) => ({ cx, cy, radius: NODE_RADIUS, opacity: 1, label: { kind: 'integer', value, cx, cy, opacity: 1 } });
/** An arrow from `parent` to `child` with the visualiser's endpoint offsets (26 out, 33.5 in). */
const edge = (parent, child) => {
  const [dx, dy] = [child.cx - parent.cx, child.cy - parent.cy];
  const [ux, uy] = [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)];
  return {
    x1: parent.cx + NODE_RADIUS * ux, y1: parent.cy + NODE_RADIUS * uy,
    x2: child.cx - ARROW_END_OFFSET * ux, y2: child.cy - ARROW_END_OFFSET * uy, opacity: 1,
  };
};
const drawn = (nodes, edges = []) => ({ kind: 'drawn', nodes, edges });
const at = (list, i, overrides) => list.map((x, j) => (j === i ? { ...x, ...overrides } : x));
/**
 * Draws a shape level by level (LEVEL_DY apart), halving the sideways offset `dx` per level,
 * then reverses node order and rotates edge order so nothing relies on DOM order.
 */
const drawTree = (shape, dx = 320) => {
  const [nodes, edges] = [[], []];
  const place = (s, cx, cy, offset, parent) => {
    if (s === null) return;
    const n = node(s[0], cx, cy);
    nodes.push(n);
    if (parent !== null) edges.push(edge(parent, n));
    place(s[1], cx - offset, cy + LEVEL_DY, offset / 2, n);
    place(s[2], cx + offset, cy + LEVEL_DY, offset / 2, n);
  };
  place(shape, 800, 50, dx, null);
  return drawn(nodes.reverse(), [...edges.slice(1), ...edges.slice(0, 1)]);
};

const transport = (status, readout, off = status === 'idle') => ({
  kind: 'present', status, readout, allTransportButtonsDisabled: off, anyTransportButtonDisabled: off,
  sliderDisabled: off, hasSlider: true, sliderValue: off ? 0 : 100, speed: 1,
});
const idle = transport('idle', { kind: 'idle' });
const complete = transport('complete', { kind: 'steps', step: 3, total: 3 });
const playing = transport('playing', { kind: 'steps', step: 1, total: 3 });
const paused = transport('paused', { kind: 'steps', step: 1, total: 3 });
const unknown = transport('unknown', { kind: 'steps', step: 2, total: 3 });

describe('isSettledAvlValid', () => {
  const name = 'isSettledAvlValid';
  const FIVE_AVL = S(20, S(10, S(5), S(15)), S(30));
  const llChain = drawTree(LL);
  const deepLeft = drawTree(DEEP_LEFT);
  const valid = drawTree(FIVE_AVL);
  const dangling = { ...valid, edges: at(valid.edges, 0, { x2: 1500, y2: 600 }) };
  // Offset 40 puts level-2 cousins 40px apart, under the 50px box separation.
  const overlapping = drawTree(COMPLETE7, 40);
  const unordered = drawTree(S(20, S(30), S(10)));

  it('skips absent stages and unsettled playback, even mid-insert before a rotation', () => {
    for (const playback of [absent, playing, paused, unknown])
      for (const [snapshot, why] of [
        [llChain, 'an unrotated LL chain 30 -> 20 -> 10'],
        [deepLeft, 'a deep subtree imbalance'],
        [dangling, 'a dangling edge'],
        [overlapping, 'overlapping nodes'],
        [unordered, 'broken BST ordering'],
      ]) expectResult(name, isSettledAvlValid, [snapshot, playback], true, `${why} is allowed while ${playback.status ?? 'absent'}`);
    for (const playback of [idle, complete])
      expectResult(name, isSettledAvlValid, [absent, playback], true, `nothing is drawn (status ${playback.status})`);
  });

  it('accepts settled empty, single-node and AVL-balanced strict BSTs', () => {
    for (const playback of [idle, complete])
      for (const [snapshot, why] of [
        [drawn([]), 'an empty tree is balanced'],
        [drawTree(SINGLE), 'a lone node is balanced'],
        [valid, 'a five-node strict BST with every balance in [-1, 1]'],
        [drawTree(COMPLETE7), 'a complete seven-node strict BST'],
        [drawTree(FIB4), 'the minimal height-4 AVL tree is a strict BST and balanced'],
      ]) expectResult(name, isSettledAvlValid, [snapshot, playback], true, `${why} (status ${playback.status})`);
  });

  it('rejects settled trees that are malformed, unordered or unbalanced', () => {
    for (const playback of [idle, complete])
      for (const [snapshot, why] of [
        [dangling, 'an edge ends where no node is'],
        [overlapping, 'settled nodes overlap'],
        [unordered, 'a balanced tree has 30 left of 20 and 10 right of it'],
        [llChain, 'a strict BST chain 30 -> 20 -> 10 has root balance +2'],
        [drawTree(RL), 'a strict BST zig-zag 10 -> 30 -> 20 has root balance -2'],
        [deepLeft, 'root 50 has balance 0 but its left child 30 has balance +2'],
        [drawTree(DEEP_RIGHT), 'root 50 has balance 0 but its right child 70 has balance -2'],
      ]) expectResult(name, isSettledAvlValid, [snapshot, playback], false, `${why} (status ${playback.status})`);
  });
});
