import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  areVisibleTreeShapesValid,
  classifyTreeNarration,
  isSettledBstValid,
  isStrictBst,
  reconstructTree,
  sameTreeValues,
  shouldPreserveTreeValues,
  sortedTreeValuesOf,
} from './treeChecks.ts';

/** JSON for messages, with NaN/Infinity spelled out instead of collapsing to null. */
const finite = (_key, x) => (typeof x === 'number' && !Number.isFinite(x) ? String(x) : x);
const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value, finite));

/** Runs one table row: calls `fn(...args)` and asserts the result, naming inputs, rule and actual. */
const expectResult = (name, fn, args, expected, why) => {
  const actual = fn(...args);
  assert.deepEqual(
    actual,
    expected,
    `${name}(${args.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
  );
};

// ---------- Fixtures (JSON-safe snapshots of the binary search tree stage) ----------

const absent = { kind: 'absent' };
const TRAVERSALS = ['In-order', 'Pre-order', 'Post-order', 'Rotate left 20', 'Rotate right 10'];

const label = (value, cx, cy, overrides) => ({ kind: 'integer', value, cx, cy, opacity: 1, ...overrides });
const node = (value, cx, cy, overrides, labelOv) => ({ cx, cy, radius: 26, opacity: 1, label: label(value, cx, cy, labelOv), ...overrides });
/** An arrow from `parent` to `child` with the visualiser's endpoint offsets (26 out, 33.5 in). */
const edge = (parent, child, overrides) => {
  const [dx, dy] = [child.cx - parent.cx, child.cy - parent.cy];
  const [ux, uy] = [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)];
  const ends = { x1: parent.cx + 26 * ux, y1: parent.cy + 26 * uy, x2: child.cx - 33.5 * ux, y2: child.cy - 33.5 * uy };
  return { ...ends, opacity: 1, ...overrides };
};
const drawn = (nodes, edges = []) => ({ kind: 'drawn', nodes, edges });
const at = (list, i, overrides) => list.map((x, j) => (j === i ? { ...x, ...overrides } : x));
// Canonical five-node layout: root, left, right, left.left, left.right (levels 75px apart).
const [POS, PARENT] = [[[400, 50], [300, 125], [500, 125], [250, 200], [350, 200]], [null, 0, 0, 1, 1]];
const BST = [20, 10, 30, 5, 15];
const BST_SHAPE = [20, [10, [5, null, null], [15, null, null]], [30, null, null]];
/** Five-node tree in shuffled DOM order; `tweak.nodes`/`tweak.edges` patch canonical-order lists. */
const fiveTree = (values = BST, tweak = {}) => {
  const ns = values.map((v, i) => node(v, ...POS[i]));
  const es = PARENT.flatMap((p, i) => (p === null ? [] : [edge(ns[p], ns[i])]));
  const [tn, te] = [(tweak.nodes ?? ((x) => x))(ns), (tweak.edges ?? ((x) => x))(es)];
  return drawn([tn[4], tn[2], tn[0], tn[3], tn[1]], [...te.slice(2), ...te.slice(0, 2)]);
};
const nodeTweak = (i, overrides) => ({ nodes: (ns) => at(ns, i, overrides) });
const labelTweak = (i, overrides) => ({ nodes: (ns) => at(ns, i, { label: { ...ns[i].label, ...overrides } }) });
const edgeTweak = (i, overrides) => ({ edges: (es) => at(es, i, overrides) });

const [root, left, right] = [node(20, 400, 50), node(10, 300, 125), node(30, 500, 125)];
const single = drawn([root]);
/** Root plus one child at (cx, cy), joined by an arrow. */
const pair = (cx, cy, value = 10, child = node(value, cx, cy)) => drawn([root, child], [edge(root, child)]);
/** Cousins C (360,190) and D at (dCx,220) — dCx 400 puts their 50px boxes 40×30 apart. */
const cousins = (dCx, [p, a, b] = [node(50, 400, 50), node(25, 300, 125), node(75, 500, 137)]) => {
  const [c, d] = [node(30, 360, 190), node(60, dCx, 220)];
  return drawn([p, a, b, c, d], [edge(p, a), edge(p, b), edge(a, c), edge(b, d)]);
};
const shape = (n) => (n === null ? null : [n.value, shape(n.left), shape(n.right)]);
/** Reduces a reconstruction to its kind plus value shape (valid) or whether a reason is given (invalid). */
const reconstructed = (snapshot, r = reconstructTree(snapshot)) =>
  r.kind === 'valid' ? { kind: 'valid', nodeCount: r.nodeCount, tree: shape(r.root) }
    : r.kind === 'invalid' ? { kind: 'invalid', hasReason: typeof r.reason === 'string' && r.reason.length > 0 } : r;
const INVALID = { kind: 'invalid', hasReason: true };
const transport = (status, readout, off = status === 'idle') => ({
  kind: 'present', status, readout, allTransportButtonsDisabled: off, anyTransportButtonDisabled: off,
  sliderDisabled: off, hasSlider: true, sliderValue: off ? 0 : 100, speed: 1,
});
const idle = transport('idle', { kind: 'idle' });
const complete = transport('complete', { kind: 'steps', step: 3, total: 3 });
const playing = transport('playing', { kind: 'steps', step: 1, total: 3 });
const paused = transport('paused', { kind: 'steps', step: 1, total: 3 });
const unknown = transport('unknown', { kind: 'steps', step: 2, total: 3 });
const code = (narrationState, narrationTitle, loaded = narrationState !== 'idle') => ({
  kind: 'present', hasCode: loaded, lineCount: loaded ? 8 : 0, activeLines: [],
  narrationState, narrationTitle, narrationHasDoneBody: narrationState === 'done',
});

describe('classifyTreeNarration', () => {
  const name = 'classifyTreeNarration';
  it('classifies traversals and rotations as value-preserving', () => {
    for (const title of [...TRAVERSALS, 'Rotate right 5', 'IN-ORDER', '  rotate   left  ', '\tPre-order\n'])
      expectResult(name, classifyTreeNarration, [title], 'preserving', 'traversals and rotations keep the value set');
  });
  it('classifies Insert and Delete as mutating', () => {
    for (const title of ['Insert 42', 'Delete 10', 'insert 0', 'Delete', '  DELETE   7 '])
      expectResult(name, classifyTreeNarration, [title], 'mutating', 'insert/delete change the value set');
  });
  it('classifies everything else as other', () => {
    for (const [title, why] of [
      ['', 'blank title'],
      ['   ', 'whitespace-only title'],
      ['Pick an operation to run on the binary search tree', 'idle prompt'],
      ['Rotate up 5', 'rotations are only left or right'],
      ['Insertion sort', 'a sorting title merely starts with "Insert"'],
      ['In-order 5', 'traversals take no argument'],
    ]) expectResult(name, classifyTreeNarration, [title], 'other', why);
  });
});

describe('sortedTreeValuesOf and sameTreeValues', () => {
  it('lists drawn values in ascending numeric order', () => {
    const scattered = drawn([node(20, 400, 50), node(3, 300, 125), node(-5, 250, 200), node(10, 350, 200)]);
    for (const [snapshot, expected, why] of [
      [absent, null, 'nothing is drawn'],
      [drawn([]), [], 'an empty tree has no values'],
      [scattered, [-5, 3, 10, 20], 'sorted numerically, not lexically or by DOM order'],
      [fiveTree(), [5, 10, 15, 20, 30], 'all five node values are listed'],
      [fiveTree(BST, nodeTweak(3, { label: { kind: 'missing' } })), null, 'a node has no label'],
      [fiveTree(BST, nodeTweak(3, { label: { kind: 'invalid' } })), null, 'a node label is not a number'],
      [fiveTree([20, 10, 30, 2.5, 15]), null, 'a node value is fractional'],
      [fiveTree([20, 10, 30, Number.NaN, 15]), null, 'a node value is NaN'],
    ]) expectResult('sortedTreeValuesOf', sortedTreeValuesOf, [snapshot], expected, why);
  });
  it('compares value lists ignoring order but counting duplicates', () => {
    for (const [a, b, expected, why] of [
      [[], [], true, 'two empty lists match'],
      [[1, 2, 3], [3, 1, 2], true, 'same values in a different order'],
      [[-5, 0, 7], [7, -5, 0], true, 'negatives and zero compare by value'],
      [[1, 1, 2], [1, 2, 2], false, 'duplicate counts differ'],
      [[1, 2], [1, 2, 3], false, 'different lengths'],
      [[1, 2, 3], [1, 2, 4], false, 'a value differs'],
    ]) expectResult('sameTreeValues', sameTreeValues, [a, b], expected, why);
  });
});

describe('reconstructTree', () => {
  const name = 'reconstructTree (summarised)';
  it('rebuilds empty, single-node and multi-level trees from arbitrary DOM order', () => {
    const leaf = (v) => [v, null, null];
    for (const [snapshot, expected, why] of [
      [drawn([]), { kind: 'empty' }, 'no nodes and no edges'],
      [single, { kind: 'valid', nodeCount: 1, tree: leaf(20) }, 'a lone root has no children'],
      [fiveTree(), { kind: 'valid', nodeCount: 5, tree: BST_SHAPE }, 'children are found by geometry, not DOM order'],
      [pair(395, 125), { kind: 'valid', nodeCount: 2, tree: [20, leaf(10), null] }, 'cx 5px left of the parent is a left child'],
      [pair(405, 125, 30), { kind: 'valid', nodeCount: 2, tree: [20, null, leaf(30)] }, 'cx 5px right is a right child'],
      [pair(300, 113), { kind: 'valid', nodeCount: 2, tree: [20, leaf(10), null] }, 'a 63px level gap is within tolerance'],
      [pair(300, 137), { kind: 'valid', nodeCount: 2, tree: [20, leaf(10), null] }, 'an 87px level gap is within tolerance'],
      [cousins(420), { kind: 'valid', nodeCount: 5, tree: [50, [25, null, leaf(30)], [75, leaf(60), null]] }, 'cousin boxes 60px apart do not overlap'],
      [fiveTree(BST, labelTweak(1, { cx: 307, cy: 118 })), { kind: 'valid', nodeCount: 5, tree: BST_SHAPE }, 'label 7px off-centre is within tolerance'],
      [fiveTree(BST, { edges: (es) => es.map((e) => ({ ...e, x1: e.x1 + 6, y2: e.y2 - 6 })) }), { kind: 'valid', nodeCount: 5, tree: BST_SHAPE }, 'endpoints 6px off still match their nodes'],
      [fiveTree(BST, nodeTweak(0, { opacity: 0.95 })), { kind: 'valid', nodeCount: 5, tree: BST_SHAPE }, 'opacity 0.95 counts as settled'],
    ]) expectResult(name, reconstructed, [snapshot], expected, why);
  });

  it('returns the root with its own coordinates and index into snapshot.nodes', () => {
    const rootInfo = (s, r = reconstructTree(s)) =>
      r.kind !== 'valid' ? r.kind : { cx: r.root.cx, cy: r.root.cy, indexed: [s.nodes[r.root.index]?.cx, s.nodes[r.root.index]?.cy] };
    expectResult('reconstructTree root', rootInfo, [fiveTree()], { cx: 400, cy: 50, indexed: [400, 50] }, 'the root is the top node at (400, 50), DOM index 2');
  });

  it('rejects broken structure', () => {
    const [lr, fake, shared, loner] = [node(15, 350, 200), node(0, 450, 200), node(25, 400, 200), node(1, 100, 200)];
    const loop = { x1: 300, y1: 151, x2: 333.5, y2: 125, opacity: 1 };
    for (const [snapshot, why] of [
      [absent, 'nothing is drawn'],
      [drawn([], [edge(root, left)]), 'an edge exists with no nodes'],
      [fiveTree(BST, { edges: (es) => at(es, 3, edge(left, fake)) }), 'an edge ends where no node is'],
      [fiveTree(BST, { edges: (es) => at(es, 3, edge(node(0, 200, 125), lr)) }), 'an edge starts where no node is'],
      [drawn([root, left, right], [edge(root, left)]), 'missing edge leaves a forest'],
      [drawn([root, left, right], [edge(root, left), edge(root, right), edge(root, left)]), 'extra edge (3 edges for 3 nodes)'],
      [drawn([root, left, right], [edge(root, left), loop]), 'a node points to itself'],
      [drawn([root, left, loner], [edge(root, left), edge(left, root)]), 'two nodes point at each other'],
      [drawn([root, left, right, shared, loner], [edge(root, left), edge(root, right), edge(left, shared), edge(right, shared)]), 'a child has two parents while another node is unreachable'],
      [drawn([root, node(5, 300, 125), node(15, 350, 125)], [edge(root, node(5, 300, 125)), edge(root, node(15, 350, 125))]), 'a parent has two left children'],
      [drawn([root, node(25, 450, 125), node(35, 500, 125)], [edge(root, node(25, 450, 125)), edge(root, node(35, 500, 125))]), 'a parent has two right children'],
      [pair(402, 125), 'child is directly below its parent (|dx| <= 4)'],
      [pair(300, 200), 'child sits two levels below (dy 150)'],
      [pair(300, 100), 'child sits too close below (dy 50)'],
      [drawn([node(20, 400, 125), node(10, 300, 50)], [edge(node(20, 400, 125), node(10, 300, 50))]), 'edge points upward'],
      [drawn([root, left], [{ x1: 380, y1: 70, x2: 380, y2: 70, opacity: 1 }]), 'zero-length edge'],
      [cousins(400), 'cousin boxes overlap (|dx| 40, |dy| 30)'],
      [fiveTree(BST, nodeTweak(4, { label: { kind: 'missing' } })), 'a node is unlabelled'],
      [fiveTree(BST, nodeTweak(4, { label: { kind: 'invalid' } })), 'a node label is not an integer'],
      [fiveTree(BST, labelTweak(4, { cx: 359 })), 'a label sits 9px off-centre'],
      [fiveTree(BST, nodeTweak(2, { opacity: 0.5 })), 'a node is dimmed'],
      [fiveTree(BST, labelTweak(2, { opacity: 0.5 })), 'a label is dimmed'],
      [fiveTree(BST, edgeTweak(1, { opacity: 0.5 })), 'an edge is dimmed'],
      [fiveTree(BST, nodeTweak(3, { radius: 0 })), 'a node has zero radius'],
      [fiveTree(BST, nodeTweak(3, { cx: null })), 'a node has JSON-null cx (serialised NaN)'],
      [fiveTree(BST, edgeTweak(0, { x1: Number.NaN })), 'an edge has NaN x1'],
    ]) expectResult(name, reconstructed, [snapshot], INVALID, why);
  });
});

describe('isStrictBst', () => {
  const t = (value, l = null, r = null) => ({ index: 0, value, cx: 0, cy: 0, left: l, right: r });
  it('accepts strictly ordered trees', () => {
    for (const [tree, why] of [
      [t(7), 'a single node'],
      [t(20, t(10, t(5), t(15)), t(30, t(25), t(40))), 'every subtree respects its ancestors'],
      [t(0, t(-10, t(-20), t(-5)), t(10)), 'negative values order correctly'],
    ]) expectResult('isStrictBst', isStrictBst, [tree], true, why);
  });
  it('rejects local, deep-ancestor and duplicate violations', () => {
    for (const [tree, why] of [
      [t(20, t(25)), 'left child is greater than its parent'],
      [t(20, null, t(15)), 'right child is less than its parent'],
      [t(20, t(10, null, t(25)), t(30)), '25 is right of 10 but inside 20\'s left subtree'],
      [t(20, t(10), t(30, t(15))), '15 is left of 30 but inside 20\'s right subtree'],
      [t(20, t(20)), 'left child duplicates its parent'],
      [t(20, null, t(20)), 'right child duplicates its parent'],
      [t(20, t(10, null, t(20)), t(30)), 'left.right duplicates the root'],
    ]) expectResult('isStrictBst', isStrictBst, [tree], false, why);
  });
});

describe('isSettledBstValid', () => {
  const name = 'isSettledBstValid';
  const dangling = fiveTree(BST, edgeTweak(3, { x2: 600, y2: 300 }));
  const unordered = fiveTree([20, 10, 30, 5, 25]);
  it('skips absent stages and unsettled playback', () => {
    for (const playback of [absent, playing, paused, unknown])
      for (const [snapshot, why] of [[dangling, 'dangling edge'], [cousins(400), 'overlapping nodes'], [unordered, 'broken ordering']])
        expectResult(name, isSettledBstValid, [snapshot, playback], true, `${why} is allowed while ${playback.status ?? 'absent'}`);
    expectResult(name, isSettledBstValid, [absent, idle], true, 'nothing is drawn');
  });
  it('checks settled trees for structure and strict ordering', () => {
    for (const playback of [idle, complete]) {
      const s = playback.status;
      for (const [snapshot, expected, why] of [
        [drawn([]), true, 'an empty tree is valid'],
        [single, true, 'a lone node is valid'],
        [fiveTree(), true, 'a well-formed strict BST'],
        [dangling, false, 'a settled tree has a dangling edge'],
        [cousins(400), false, 'settled nodes overlap'],
        [fiveTree([20, 30, 10, 5, 15]), false, 'children are on the wrong sides'],
        [unordered, false, '25 sits in 20\'s left subtree'],
      ]) expectResult(name, isSettledBstValid, [snapshot, playback], expected, `${why} (status ${s})`);
    }
  });
});

describe('areVisibleTreeShapesValid', () => {
  const name = 'areVisibleTreeShapesValid';
  const fading = node(15, 350, 200, { opacity: 0.4 }, { opacity: 0.4 });
  it('accepts clean and mid-animation trees', () => {
    for (const [snapshot, why] of [
      [absent, 'nothing is drawn'],
      [drawn([]), 'an empty tree'],
      [fiveTree(), 'a settled five-node tree'],
      [drawn([root, left, fading], [edge(root, left), edge(left, fading), edge(root, fading)]), 'mid-insert edges may equal node count while a node fades'],
      [drawn([root, node(10, 300, 125, { label: { kind: 'missing' } })], [edge(root, left)]), 'a label may be missing during fade-in'],
    ]) expectResult(name, areVisibleTreeShapesValid, [snapshot], true, why);
  });
  it('rejects impossible shapes and malformed numbers', () => {
    for (const [snapshot, why] of [
      [drawn([], [edge(root, left)]), 'edges with no nodes'],
      [drawn([root], [edge(root, left), edge(root, right), edge(left, right)]), 'more than two edges per node'],
      [fiveTree(BST, nodeTweak(1, { label: { kind: 'invalid' } })), 'a label is not a number'],
      [fiveTree([20, 10, 30, 5, 1.5]), 'a label value is fractional'],
      [fiveTree(BST, nodeTweak(0, { radius: 0 })), 'zero radius'],
      [fiveTree(BST, nodeTweak(0, { radius: -3 })), 'negative radius'],
      [fiveTree(BST, nodeTweak(2, { cx: null })), 'node cx is JSON null'],
      [fiveTree(BST, nodeTweak(2, { cy: Number.NaN })), 'node cy is NaN'],
      [fiveTree(BST, labelTweak(2, { cx: Number.POSITIVE_INFINITY })), 'label cx is Infinity'],
      [fiveTree(BST, edgeTweak(2, { y2: null })), 'edge y2 is JSON null'],
    ]) expectResult(name, areVisibleTreeShapesValid, [snapshot], false, why);
  });
});

describe('shouldPreserveTreeValues', () => {
  const name = 'shouldPreserveTreeValues';
  it('preserves values only while a traversal or rotation is loaded', () => {
    for (const [state, title] of ['playing', 'paused', 'done'].flatMap((s) => TRAVERSALS.map((t) => [s, t])))
      expectResult(name, shouldPreserveTreeValues, [code(state, title)], true, `a ${state} ${title} keeps the value set`);
    for (const [codePanel, why] of [
      [absent, 'the code panel is still loading'],
      [code('idle', 'In-order'), 'idle narration means nothing is loaded'],
      [code('playing', 'Insert 10'), 'insert adds a value'],
      [code('done', 'Delete 10'), 'delete removes a value'],
      [code('paused', ''), 'a blank title is not a traversal'],
    ]) expectResult(name, shouldPreserveTreeValues, [codePanel], false, why);
  });
});
