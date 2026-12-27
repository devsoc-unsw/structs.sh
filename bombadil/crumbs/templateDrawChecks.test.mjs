// templateDrawChecks.ts (3b): pure drawing geometry and tree-structure checks
// for the six array and tree Crumbs templates (bar heights, pointers, settled
// sorting order, BST/AVL exact preorder, and TargetTree SVG + caption). Inputs
// are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';

const {
  preorderOf,
  sortingStageDifference,
  targetTreeDifference,
  treeStageDifference,
} = await import('./templateDrawChecks.ts');

const barHeight = (v) => Math.sqrt(Math.abs(v) * 90) * 2.2;

function makeBar(value, index, over = {}) {
  const cx = 95 + index * 60;
  return {
    x: cx - 25,
    cx,
    bottom: 220,
    height: barHeight(value),
    opacity: 1,
    label: { kind: 'integer', value, cx, cy: 230, opacity: 1 },
    ...over,
  };
}

function sortStage(values, over = {}) {
  return deepFreeze({
    kind: 'sort',
    id: 'visualiser-canvas',
    fade: 'still',
    snapshot: {
      kind: 'drawn',
      bars: values.map((v, i) => makeBar(v, i)),
      shownPointers: [],
      ...over.snapshot,
    },
    ...over.stage,
  });
}

function makeEdge(parent, child) {
  const dx = child.cx - parent.cx;
  const dy = child.cy - parent.cy;
  const len = Math.hypot(dx, dy);
  const [ux, uy] = [dx / len, dy / len];
  return {
    x1: parent.cx + 26 * ux,
    y1: parent.cy + 26 * uy,
    x2: child.cx - 33.5 * ux,
    y2: child.cy - 33.5 * uy,
    opacity: 1,
  };
}

function treeFromPreorder(preorder, nodeRadius = 26) {
  const insert = (root, v) => {
    if (!root) return { value: v, left: null, right: null };
    if (v < root.value) return { ...root, left: insert(root.left, v) };
    return { ...root, right: insert(root.right, v) };
  };
  const root = preorder.reduce(insert, null);
  const nodes = [];
  const edges = [];
  const place = (node, depth) => {
    if (!node) return null;
    const left = place(node.left, depth + 1);
    const placed = { cx: 100 + nodes.length * 60, cy: 80 + depth * 75, value: node.value };
    nodes.push({
      cx: placed.cx,
      cy: placed.cy,
      radius: nodeRadius,
      opacity: 1,
      label: { kind: 'integer', value: placed.value, cx: placed.cx, cy: placed.cy, opacity: 1 },
    });
    const right = place(node.right, depth + 1);
    for (const child of [left, right]) if (child) edges.push(makeEdge(placed, child));
    return placed;
  };
  place(root, 0);
  return { nodes, edges };
}

function targetTreeFromPreorder(preorder) {
  const insert = (root, v) => {
    if (!root) return { value: v, left: null, right: null };
    if (v < root.value) return { ...root, left: insert(root.left, v) };
    return { ...root, right: insert(root.right, v) };
  };
  const root = preorder.reduce(insert, null);
  const nodes = [];
  const edges = [];
  const place = (node, depth) => {
    if (!node) return null;
    const left = place(node.left, depth + 1);
    const placed = { cx: 20 + nodes.length * 36, cy: 17 + depth * 46, value: node.value };
    nodes.push({ cx: placed.cx, cy: placed.cy, width: 28, height: 28, value: placed.value, labelCx: placed.cx, labelCy: placed.cy });
    const right = place(node.right, depth + 1);
    for (const child of [left, right]) {
      if (child) edges.push({ x1: placed.cx, y1: placed.cy, x2: child.cx, y2: child.cy });
    }
    return placed;
  };
  place(root, 0);
  return { kind: 'present', caption: `Preorder: ${preorder.join(', ')}`, nodes, edges };
}

describe('preorderOf', () => {
  it('returns root, left, right values', () => {
    const tree = deepFreeze({
      index: 0, value: 5, cx: 0, cy: 0,
      left: { index: 1, value: 2, cx: -60, cy: 75, left: null, right: { index: 2, value: 3, cx: -30, cy: 150, left: null, right: null } },
      right: { index: 3, value: 8, cx: 60, cy: 75, left: null, right: null },
    });
    assert.deepEqual(preorderOf(tree), [5, 2, 3, 8]);
  });
});

describe('sortingStageDifference', () => {
  const VALS = deepFreeze([8, 1, 6, 3, 2, 7, 4, 5]);
  const SORTED = deepFreeze([1, 2, 3, 4, 5, 6, 7, 8]);

  it('accepts valid before, running and complete sorting drawings', () => {
    assert.equal(sortingStageDifference(sortStage(VALS), 'before', VALS), null);
    assert.equal(sortingStageDifference(sortStage(SORTED), 'complete', VALS), null);
    const mid = sortStage([1, 8, 6, 3, 2, 7, 4, 5], { snapshot: { shownPointers: [{ cx: 95, cy: 255 }] } });
    assert.equal(sortingStageDifference(mid, 'running', VALS), null);
  });

  it('rejects wrong bar heights (flat, inverted, linear-ratio, or NaN)', () => {
    const flat = deepFreeze({
      kind: 'sort', id: 'visualiser-canvas', fade: 'still',
      snapshot: { kind: 'drawn', bars: VALS.map((v, i) => makeBar(v, i, { height: 40 })), shownPointers: [] },
    });
    assert.ok(sortingStageDifference(flat, 'before', VALS) !== null, 'flat heights must fail');

    const inverted = deepFreeze({
      kind: 'sort', id: 'visualiser-canvas', fade: 'still',
      snapshot: { kind: 'drawn', bars: VALS.map((v, i) => makeBar(v, i, { height: barHeight(9 - v) })), shownPointers: [] },
    });
    assert.ok(sortingStageDifference(inverted, 'before', VALS) !== null, 'inverted heights must fail');

    const linear = deepFreeze({
      kind: 'sort', id: 'visualiser-canvas', fade: 'still',
      snapshot: { kind: 'drawn', bars: VALS.map((v, i) => makeBar(v, i, { height: v * 15 })), shownPointers: [] },
    });
    assert.ok(sortingStageDifference(linear, 'before', VALS) !== null, 'non-sqrt linear heights must fail');

    const nanHeight = deepFreeze({
      kind: 'sort', id: 'visualiser-canvas', fade: 'still',
      snapshot: { kind: 'drawn', bars: VALS.map((v, i) => makeBar(v, i, i === 0 ? { height: NaN } : {})), shownPointers: [] },
    });
    assert.ok(sortingStageDifference(nanHeight, 'running', VALS) !== null, 'NaN height must fail');
  });

  it('rejects stray pointers at rest, unsorted complete bars, missing mid-run labels, and lost multiset values', () => {
    const withPtr = sortStage(SORTED, { snapshot: { shownPointers: [{ cx: 95, cy: 255 }] } });
    assert.ok(sortingStageDifference(withPtr, 'complete', VALS) !== null);
    assert.ok(sortingStageDifference(sortStage(VALS), 'complete', VALS) !== null, 'unsorted at complete must fail');
    const badMulti = sortStage([1, 1, 6, 3, 2, 7, 4, 5]);
    assert.ok(sortingStageDifference(badMulti, 'running', VALS) !== null, 'duplicate/missing value mid-run must fail');
    const missingLabel = deepFreeze({
      kind: 'sort', id: 'visualiser-canvas', fade: 'still',
      snapshot: { kind: 'drawn', bars: VALS.map((v, i) => makeBar(v, i, i === 0 ? { label: { kind: 'missing' } } : {})), shownPointers: [] },
    });
    assert.ok(sortingStageDifference(missingLabel, 'running', VALS) !== null, 'missing bar label mid-run must fail');
  });

  it('defers settled check while fading within limit, and fails once fade is stuck', () => {
    const fading = deepFreeze({
      kind: 'sort', id: 'visualiser-canvas', fade: 'fading',
      snapshot: { kind: 'drawn', bars: VALS.map((v, i) => makeBar(v, i, { opacity: 0.4 })), shownPointers: [] },
    });
    assert.equal(sortingStageDifference(fading, 'before', VALS), null);
    const stuckDiff = sortingStageDifference(sortStage(VALS, { stage: { fade: 'stuck' } }), 'before', VALS);
    assert.match(stuckDiff ?? '', /fade/i, 'stuck sorting fade must fail even on otherwise valid bars');
  });
});

describe('treeStageDifference', () => {
  const AVL_VALS = deepFreeze([5, 1, 3, 8, 6, 7, 2, 4]);
  const AVL_PRE = [6, 3, 1, 2, 5, 4, 8, 7];
  const BST_VALS = deepFreeze([6, 3, 9, 5, 1, 2, 4, 7, 8, 10]);
  const BST_PRE = [6, 3, 1, 2, 5, 4, 9, 7, 8, 10];

  it('requires empty tree before a run and exact BST/AVL preorder at complete (and rejects stuck fades)', () => {
    const empty = deepFreeze({ kind: 'tree', id: 'visualiser-canvas', treeKind: 'avl', fade: 'still', snapshot: { kind: 'drawn', nodes: [], edges: [] } });
    assert.equal(treeStageDifference(empty, 'before', AVL_VALS), null);
    const nonEmpty = deepFreeze({ kind: 'tree', id: 'visualiser-canvas', treeKind: 'avl', fade: 'still', snapshot: { kind: 'drawn', ...treeFromPreorder([5]) } });
    assert.ok(treeStageDifference(nonEmpty, 'before', AVL_VALS) !== null);

    const okAvl = deepFreeze({ kind: 'tree', id: 'visualiser-canvas', treeKind: 'avl', fade: 'still', snapshot: { kind: 'drawn', ...treeFromPreorder(AVL_PRE) } });
    assert.equal(treeStageDifference(okAvl, 'complete', AVL_VALS), null);
    assert.ok(treeStageDifference(deepFreeze({ ...okAvl, fade: 'stuck' }), 'complete', AVL_VALS) !== null, 'stuck tree fade must fail');

    const unbalancedAvl = deepFreeze({ kind: 'tree', id: 'visualiser-canvas', treeKind: 'avl', fade: 'still', snapshot: { kind: 'drawn', ...treeFromPreorder([5, 1, 2, 3, 4, 8, 6, 7]) } });
    assert.ok(treeStageDifference(unbalancedAvl, 'complete', AVL_VALS) !== null, 'unbalanced AVL must fail');

    // Valid height-balanced strict BST over {1..8}, but wrong preorder for AVL_VALS.
    const balancedWrongPre = deepFreeze({ kind: 'tree', id: 'visualiser-canvas', treeKind: 'avl', fade: 'still', snapshot: { kind: 'drawn', ...treeFromPreorder([4, 2, 1, 3, 6, 5, 7, 8]) } });
    assert.ok(treeStageDifference(balancedWrongPre, 'complete', AVL_VALS) !== null, 'balanced AVL with wrong preorder must fail');

    const okBst = deepFreeze({ kind: 'tree', id: 'visualiser-canvas', treeKind: 'bst', fade: 'still', snapshot: { kind: 'drawn', ...treeFromPreorder(BST_PRE) } });
    assert.equal(treeStageDifference(okBst, 'complete', BST_VALS), null);
  });

  it('checks mid-run subset and rejects foreign or duplicate nodes and NaN geometry', () => {
    const partial = deepFreeze({ kind: 'tree', id: 'visualiser-canvas', treeKind: 'bst', fade: 'still', snapshot: { kind: 'drawn', ...treeFromPreorder([6, 3, 9]) } });
    assert.equal(treeStageDifference(partial, 'running', BST_VALS), null);

    const foreign = deepFreeze({ kind: 'tree', id: 'visualiser-canvas', treeKind: 'bst', fade: 'still', snapshot: { kind: 'drawn', ...treeFromPreorder([6, 99]) } });
    assert.ok(treeStageDifference(foreign, 'running', BST_VALS) !== null);

    const dup = deepFreeze({
      kind: 'tree', id: 'visualiser-canvas', treeKind: 'bst', fade: 'still',
      snapshot: {
        kind: 'drawn',
        nodes: [
          { cx: 100, cy: 80, radius: 26, opacity: 1, label: { kind: 'integer', value: 6, cx: 100, cy: 80, opacity: 1 } },
          { cx: 160, cy: 155, radius: 26, opacity: 1, label: { kind: 'integer', value: 6, cx: 160, cy: 155, opacity: 1 } },
        ],
        edges: [],
      },
    });
    assert.ok(treeStageDifference(dup, 'running', BST_VALS) !== null, 'duplicate node key mid-run must fail');

    const badNode = deepFreeze({
      kind: 'tree', id: 'visualiser-canvas', treeKind: 'bst', fade: 'still',
      snapshot: { kind: 'drawn', nodes: [{ cx: NaN, cy: 80, radius: 26, opacity: 1, label: { kind: 'integer', value: 6, cx: 100, cy: 80, opacity: 1 } }], edges: [] },
    });
    assert.ok(treeStageDifference(badNode, 'running', BST_VALS) !== null);
  });
});

describe('targetTreeDifference', () => {
  const FORCED_PRE = [6, 3, 1, 2, 5, 4, 9, 7, 8, 10];

  it('requires absent TargetTree on non-forced-order templates and exact SVG + caption on forced-order', () => {
    const valid = deepFreeze(targetTreeFromPreorder(FORCED_PRE));
    assert.equal(targetTreeDifference('forced-order', valid), null, `expected valid target tree, got ${show(targetTreeDifference('forced-order', valid))}`);
    assert.equal(targetTreeDifference('quicksort', deepFreeze({ kind: 'absent' })), null);
    assert.ok(targetTreeDifference('quicksort', valid) !== null, 'stray TargetTree on quicksort must fail');
    assert.ok(targetTreeDifference('forced-order', deepFreeze({ kind: 'absent' })) !== null, 'missing TargetTree must fail');
  });

  it('rejects wrong caption, missing edge, wrong preorder, off-centre/hidden labels, or NaN geometry', () => {
    const valid = targetTreeFromPreorder(FORCED_PRE);
    assert.ok(targetTreeDifference('forced-order', deepFreeze({ ...valid, caption: 'Preorder: 1, 2, 3' })) !== null);
    assert.ok(targetTreeDifference('forced-order', deepFreeze({ ...valid, edges: valid.edges.slice(1) })) !== null);
    const wrongShape = targetTreeFromPreorder([6, 3, 1, 2, 4, 5, 9, 7, 8, 10]);
    assert.ok(targetTreeDifference('forced-order', deepFreeze({ ...wrongShape, caption: valid.caption })) !== null);
    const nanNodes = valid.nodes.map((n, i) => (i === 0 ? { ...n, cx: NaN } : n));
    assert.ok(targetTreeDifference('forced-order', deepFreeze({ ...valid, nodes: nanNodes })) !== null);
    const shiftedLabels = valid.nodes.map((n) => ({ ...n, labelCx: 0, labelCy: 0 }));
    assert.ok(targetTreeDifference('forced-order', deepFreeze({ ...valid, nodes: shiftedLabels })) !== null, 'labels at (0,0) must fail');
    const hiddenLabel = valid.nodes.map((n, i) => (i === 0 ? { ...n, labelCx: NaN, labelCy: NaN, value: null } : n));
    assert.ok(targetTreeDifference('forced-order', deepFreeze({ ...valid, nodes: hiddenLabel })) !== null, 'hidden label must fail');
  });
});
