// A separate simple reference for the crumb scores (3a.3), for the crumbs unit
// tests. It counts each crumb's numbers from the rules written in
// e2e/support/crumbs-fixtures.ts, crumbs-sorting-fixtures.ts and
// crumbs-tree-fixtures.ts, never from bombadil/crumbs or client/. The goals,
// target passes and target tree are copied by hand from those fixtures.
// crumbScores.test.mjs checks this reference against a table made with the real
// evaluator, so the random walks can trust it for arrangements the table lacks.

/** Quicksort's comparisons, as the C code beside the animation counts them. */
export function quicksortComparisons(start) {
  const a = [...start];
  let count = 0;
  const partition = (lo, hi) => {
    const v = a[lo];
    let i = lo + 1;
    let j = hi;
    for (;;) {
      while ((count += 1, a[i] <= v) && i < j) i += 1;
      while ((count += 1, v < a[j]) && j > i) j -= 1;
      if (i === j) break;
      [a[i], a[j]] = [a[j], a[i]];
    }
    count += 1;
    const place = a[i] < v ? i : i - 1;
    [a[lo], a[place]] = [a[place], a[lo]];
    return place;
  };
  const sort = (lo, hi) => {
    if (hi <= lo) return;
    const place = partition(lo, hi);
    sort(lo, place - 1);
    sort(place + 1, hi);
  };
  sort(0, a.length - 1);
  return count;
}

/** Bubble sort's passes (outer loops, at most n - 1, the last one swapping nothing unless all n - 1 swap) and swaps. */
export function bubbleCounts(start) {
  const a = [...start];
  let passes = 0;
  let swaps = 0;
  for (let i = 0; i < a.length - 1; i += 1) {
    passes += 1;
    let swapped = 0;
    for (let j = 1; j < a.length - i; j += 1) {
      if (a[j] < a[j - 1]) {
        [a[j], a[j - 1]] = [a[j - 1], a[j]];
        swapped += 1;
      }
    }
    swaps += swapped;
    if (swapped === 0) break;
  }
  return { passes, swaps };
}

/** Insertion sort's comparisons: each value costs one per value it moves past, plus one unless it reaches slot 0. */
export function insertionComparisons(start) {
  const a = [...start];
  let count = 0;
  for (let i = 1; i < a.length; i += 1) {
    const value = a[i];
    let j = i;
    while (j > 0) {
      count += 1;
      if (value >= a[j - 1]) break;
      a[j] = a[j - 1];
      j -= 1;
    }
    a[j] = value;
  }
  return count;
}

/** Merge sort's comparisons: split at floor((lo + hi) / 2), one comparison per pick while both halves hold values. */
export function mergeComparisons(start) {
  let count = 0;
  const sort = (list) => {
    if (list.length < 2) return list;
    const middle = Math.floor((list.length - 1) / 2) + 1;
    const left = sort(list.slice(0, middle));
    const right = sort(list.slice(middle));
    const out = [];
    let l = 0;
    let r = 0;
    while (l < left.length && r < right.length) {
      count += 1;
      out.push(left[l] <= right[r] ? left[l++] : right[r++]);
    }
    return [...out, ...left.slice(l), ...right.slice(r)];
  };
  sort([...start]);
  return count;
}

/** Pairs i < j with the larger value first. */
export function outOfOrderPairs(values) {
  let count = 0;
  for (let i = 0; i < values.length; i += 1) for (let j = i + 1; j < values.length; j += 1) if (values[i] > values[j]) count += 1;
  return count;
}

/** The longest run of neighbours that increase. */
export function longestIncreasingRun(values) {
  let longest = 0;
  let run = 0;
  values.forEach((v, i) => { run = i > 0 && values[i - 1] < v ? run + 1 : 1; longest = Math.max(longest, run); });
  return longest;
}

/** A plain BST built by inserting `keys` in order: its preorder and the nodes the inserts passed. */
export function bstBuild(keys) {
  let root = null;
  let passed = 0;
  for (const key of keys) {
    const node = { key, left: null, right: null };
    if (root === null) { root = node; continue; }
    let at = root;
    for (;;) {
      passed += 1;
      const side = key < at.key ? 'left' : 'right';
      if (at[side] === null) { at[side] = node; break; }
      at = at[side];
    }
  }
  const preorder = [];
  const walk = (node) => { if (node) { preorder.push(node.key); walk(node.left); walk(node.right); } };
  walk(root);
  return { preorder, passed };
}

/** An AVL tree built by inserting `keys` in order: rotations (LL, RR 1; LR, RL 2) and the nodes the inserts passed. */
export function avlBuild(keys) {
  let rotations = 0;
  let passed = 0;
  const height = (node) => (node ? node.height : 0);
  const fix = (node) => { node.height = 1 + Math.max(height(node.left), height(node.right)); return node; };
  const turnRight = (node) => { const top = node.left; node.left = top.right; top.right = fix(node); return fix(top); };
  const turnLeft = (node) => { const top = node.right; node.right = top.left; top.left = fix(node); return fix(top); };
  const insert = (node, key) => {
    if (node === null) return { key, left: null, right: null, height: 1 };
    passed += 1;
    if (key < node.key) node.left = insert(node.left, key);
    else node.right = insert(node.right, key);
    fix(node);
    const balance = height(node.left) - height(node.right);
    if (balance > 1) {
      if (key > node.left.key) { node.left = turnLeft(node.left); rotations += 1; }
      rotations += 1;
      return turnRight(node);
    }
    if (balance < -1) {
      if (key < node.right.key) { node.right = turnRight(node.right); rotations += 1; }
      rotations += 1;
      return turnLeft(node);
    }
    return node;
  };
  let root = null;
  for (const key of keys) root = insert(root, key);
  return { rotations, passed };
}

/** What each array reply's crumb needs beyond its values, by hand from the e2e fixtures. */
export const RULES_OF = {
  quicksort: { kind: 'quicksort', goal: 34 },
  undated: { kind: 'quicksort', goal: 34 },
  bubble: { kind: 'bubble', goal: 11, targetPasses: 4 },
  insertion: { kind: 'insertion', goal: 10 },
  avl: { kind: 'avl', goal: 6 },
  'forced-order': { kind: 'forced-order', goal: 5, targetTree: [6, 3, 1, 2, 5, 4, 9, 7, 8, 10] },
  upset: { kind: 'upset', goal: 4 },
};
const plain = (reply) => reply.replace(/^slow-/, '');
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const readout = (label, value) => ({ label, value: String(value) });
const solved = (score, goal) => ({ kind: 'solved', score, goal: score >= goal });
const missed = (reason) => ({ kind: 'missed', reason });

/** The readouts after a run of `values` and what the try comes to, by this reference. */
export function scoredByHand(reply, values) {
  const rules = RULES_OF[plain(reply)];
  switch (rules.kind) {
    case 'quicksort': {
      const comparisons = quicksortComparisons(values);
      return { readouts: [readout('Comparisons', comparisons)], tried: solved(comparisons, rules.goal) };
    }
    case 'bubble': {
      const { passes, swaps } = bubbleCounts(values);
      return {
        readouts: [readout('Swaps', swaps), readout('Passes', passes), readout('Target passes', rules.targetPasses)],
        tried: passes === rules.targetPasses ? solved(swaps, rules.goal) : missed(`Took ${count(passes, 'pass', 'passes')} — needed ${rules.targetPasses}`),
      };
    }
    case 'insertion': {
      const [pairs, insertion, merge] = [outOfOrderPairs(values), insertionComparisons(values), mergeComparisons(values)];
      return {
        readouts: [readout('Out-of-order pairs', pairs), readout('Insertion comparisons', insertion), readout('Merge comparisons', merge)],
        tried: insertion < merge ? solved(pairs, rules.goal) : missed(`Insertion made ${count(insertion, 'comparison', 'comparisons')} — merge made ${merge}`),
      };
    }
    case 'avl': {
      const { rotations } = avlBuild(values);
      return { readouts: [readout('Rotations', rotations)], tried: solved(rotations, rules.goal) };
    }
    case 'forced-order': {
      const run = longestIncreasingRun(values);
      const same = bstBuild(values).preorder.join() === rules.targetTree.join();
      return { readouts: [readout('Increasing run', run)], tried: same ? solved(run, rules.goal) : missed('That order builds a different tree from the target.') };
    }
    case 'upset': {
      const [bst, avl] = [bstBuild(values).passed, avlBuild(values).passed];
      return {
        readouts: [readout('Margin', avl - bst), readout('BST nodes passed', bst), readout('AVL nodes passed', avl)],
        tried: bst < avl ? solved(avl - bst, rules.goal) : missed(`BST passed ${count(bst, 'node', 'nodes')} — AVL passed ${avl}`),
      };
    }
    default:
      throw new Error(`No rules for ${reply}`);
  }
}

/** The chip a try shows: its score (with a star at the goal), or a cross when it missed. */
export const chipOf = (tried) => (tried.kind === 'missed' ? '✗' : `${tried.score}${tried.goal ? ' ⭐' : ''}`);
