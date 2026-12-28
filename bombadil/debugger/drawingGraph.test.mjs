// drawingGraph.ts: the expected trees of a heap along one field, the trees a
// drawn graph shows, and what is wrong with a drawing. Drawn graphs are built by
// the kit's layOut from the measured facts (the node pointed at 200 to the
// right, nodes pointing at one node stacked left of it with it at their mean,
// an edge's g at A + 64u and its line ending at B - 80u, labels 90 below), then
// broken one way at a time. SHARED is the base: 1 and 2 both point at 30, so
// their edges are sheared (u = (0.8, +-0.6)) and the unit vector matters.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addressOf, dn, edgeBack, edgeBetween, heapOf, hn, kitTrees, labelUnder, layOut } from './drawingLayoutKit.mjs';
import { around, deepFreeze, expectCall, expectProblem, kitHeap, load, readProgram, runProgram, show } from './drawingTestKit.mjs';

const { cutValues, expectedTrees, overlaps, readTrees, treesDifference } = await load('./drawingGraph.ts');
const { drawingSource } = await load('./drawingProgram.ts');

const next = (to) => ({ next: to });
const lr = (left, right) => ({ left, right });
/** 1 -> 30 <- 2, 30 -> 0 (unset), and 7 alone; a on 1, b on 30, c and d on 7. */
const SHARED_HEAP = deepFreeze(heapOf(
  [hn(1, 1, next(3)), hn(2, 2, next(3)), hn(3, 30, next(4)), hn(4, null, next(null)), hn(5, 7, next(null))],
  [['a', 1], ['b', 3], ['c', 5], ['d', 5]],
));
const SHARED_TREES = ['0(30<-b(1<-a 2))', '7<-c,d'];
// Laid out: 1 (100,100), 2 (100,400), 30 (300,250), 0 (500,250), 7 (100,700);
// edges [1->30 sheared down, 2->30 sheared up, 30->0 level]; labels [a, b, c d].
const SHARED = deepFreeze(layOut(SHARED_HEAP, 'next').graph);
/** A copy of SHARED changed by `change`. */
const changed = (change, base = SHARED) => {
  const graph = structuredClone(base);
  change(graph);
  return graph;
};
/** A graph of nodes [text, x, y], edges [from index, to index], labels [names, node index]. */
const graphOf = (nodes, edges = [], labels = []) => ({
  nodes: nodes.map(([text, x, y]) => dn(text, x, y)),
  edges: edges.map(([from, to, id]) => edgeBetween({ x: nodes[from][1], y: nodes[from][2] }, { x: nodes[to][1], y: nodes[to][2] }, id ?? `${addressOf(from + 1)}-${addressOf(to + 1)}`)),
  labels: labels.map(([names, at]) => labelUnder(names, { x: nodes[at][1], y: nodes[at][2] })),
  faded: [],
});

const settled = (graph, trees, why) => expectCall('readTrees', readTrees, [graph], { status: 'settled', trees }, why);
function unsettled(graph, why) {
  const frozen = deepFreeze(graph);
  const result = readTrees(frozen);
  assert.ok(result?.status === 'unsettled' && typeof result.why === 'string' && result.why.length > 0,
    `readTrees(${show(frozen)}) should be { status: 'unsettled', why } with a reason, because ${why}; got ${show(result)}`);
  return result;
}

describe('expectedTrees', () => {
  const expected = (heap, field, trees, why) => expectCall('expectedTrees', expectedTrees, [heap, field], trees, why);
  it('the contract\'s examples', () => {
    const chain = heapOf([hn(1, 1, next(2)), hn(2, 2, next(3)), hn(3, 3, next(null))], [['list', 1], ['last', 3]]);
    expected(chain, 'next', ['3<-last(2(1<-list))'], '1 -> 2 -> 3 with list on 1 and last on 3');
    expected(heapOf([hn(1, 1, next(3)), hn(2, 2, next(3)), hn(3, 3, next(null))]), 'next', ['3(1 2)'], '1 -> 3 <- 2');
  });
  it('an unset value is 0, names are sorted, trees are sorted', () => {
    expected(SHARED_HEAP, 'next', SHARED_TREES, '0 is the unset end node; 7 has c and d');
    expected(heapOf([hn(5, 7, next(null))], [['d', 5], ['c', 5]]), 'next', ['7<-c,d'], 'names sorted whatever the declaration order');
    expected(heapOf([hn(1, 9, next(null)), hn(2, 10, next(null)), hn(3, -5, next(null))]), 'next', ['-5', '10', '9'], 'three lone nodes, sorted as strings');
    expected(heapOf([]), 'next', [], 'an empty heap draws nothing');
  });
  it('the nodes pointing at one node are sorted by their whole text', () => {
    const heap = heapOf([hn(1, 100, next(3)), hn(2, 20, next(3)), hn(3, 5, next(null))], [['x', 2]]);
    expected(heap, 'next', ['5(100 20<-x)'], '"100" sorts before "20<-x"');
  });
  it('a circle, from whichever node gives the smallest string', () => {
    expected(heapOf([hn(1, 3, next(2)), hn(2, 1, next(3)), hn(3, 2, next(1))], [['list', 1]]), 'next', ['[1 2 3<-list]'], '3 -> 1 -> 2 -> 3');
    expected(heapOf([hn(1, 7, next(1))], [['a', 1]]), 'next', ['[7<-a]'], '7 points at itself');
    expected(heapOf([hn(1, 1, next(2)), hn(2, 2, next(3)), hn(3, 3, next(2)), hn(4, 4, next(3)), hn(5, 5, next(null))]), 'next', ['5', '[2(1) 3(4)]'], '1 leads to 2 and 4 to 3 of the circle 2 -> 3 -> 2, and 5 alone');
    expected(heapOf([hn(1, 1, next(2)), hn(2, 1, next(3)), hn(3, 2, next(1))]), 'next', ['[1 1 2]'], 'two nodes with the same value');
  });
  it('a tree, along either field', () => {
    const tree = heapOf([hn(1, 10, lr(2, 3)), hn(2, 5, lr(null, null)), hn(3, 20, lr(null, 2))], [['r', 1]]);
    expected(tree, 'left', ['20', '5(10<-r)'], 'along left only 10 -> 5; 20 has no left');
    expected(tree, 'right', ['5(20(10<-r))'], 'along right 10 -> 20 -> 5');
  });
});

describe('readTrees: settled drawings', () => {
  it('reads the laid-out drawings back', () => {
    settled(SHARED, SHARED_TREES, 'SHARED as the page lays it out, sheared edges included');
    const chain = heapOf([hn(1, 1, next(2)), hn(2, 2, next(3)), hn(3, 3, next(null))], [['list', 1], ['last', 3]]);
    settled(layOut(chain, 'next').graph, ['3<-last(2(1<-list))'], 'the contract\'s example, drawn');
    settled(layOut(heapOf([hn(1, 1, next(3)), hn(2, 2, next(3)), hn(3, 3, next(null))]), 'next').graph, ['3(1 2)'], '1 -> 3 <- 2, drawn');
    settled({ nodes: [], edges: [], labels: [], faded: [] }, [], 'an empty graph is settled with no trees');
  });
  it('a drawn 0 and a drawn ?? are read as they are', () => {
    settled(changed((g) => { g.nodes[4].text = '0'; }), ['0(30<-b(1<-a 2))', '0<-c,d'], 'node 7 drawn as 0');
    settled(changed((g) => { g.nodes[0].text = '??'; }), ['0(30<-b(2 ??<-a))', '7<-c,d'], 'node 1 drawn as ??, which no heap expects');
  });
  it('label names are sorted, and the order of nodes, edges and labels does not matter', () => {
    settled(changed((g) => { g.labels[2].names = ['d', 'c']; }), SHARED_TREES, 'the label `d,` `c`');
    settled(changed((g) => { g.nodes.reverse(); g.edges.reverse(); g.labels.reverse(); }), SHARED_TREES, 'arrays reversed');
  });
});

describe('readTrees: unsettled, one break at a time', () => {
  it('a node, edge or label not fully visible', () => {
    for (const what of ['node 7', 'label c,d']) {
      unsettled(changed((g) => { g.faded.push(what); }), `${what} is still faded, though everything is in its place`);
    }
  });
  it('a coordinate that is not finite', () => {
    const breaks = [
      ['node 7 x NaN', (g) => { g.nodes[4].x = Number.NaN; }], ['node 0 y Infinity', (g) => { g.nodes[3].y = Infinity; }],
      ['edge 30->0 dx NaN', (g) => { g.edges[2].dx = Number.NaN; }], ['edge 1->30 y -Infinity', (g) => { g.edges[0].y = -Infinity; }],
      ['label c,d y NaN', (g) => { g.labels[2].y = Number.NaN; }],
      ['an extra node 9 at x NaN, with no edge or label', (g) => { g.nodes.push(dn('9', Number.NaN, 1000)); }],
      ['an extra node 9 at y Infinity, with no edge or label', (g) => { g.nodes.push(dn('9', 900, Infinity)); }],
    ];
    for (const [what, change] of breaks) unsettled(changed(change), `SHARED with ${what} (JSON shows it as null)`);
  });
  it('a level edge that starts or ends more than 2px off', () => {
    const edge = (change) => changed((g) => change(g.edges[2]));
    unsettled(edge((e) => { e.x += 2.5; e.dx -= 2.5; }), 'edge 30->0 starts 66.5 from 30 (its end unmoved)');
    settled(edge((e) => { e.x += 1.5; e.dx -= 1.5; }), SHARED_TREES, 'edge 30->0 starts 65.5 from 30: within 2px');
    unsettled(edge((e) => { e.dx += 2.5; }), 'edge 30->0 ends 77.5 from 0');
    settled(edge((e) => { e.dx += 1.5; }), SHARED_TREES, 'edge 30->0 ends 78.5 from 0: within 2px');
    unsettled(edge((e) => { e.y += 2.5; e.dy -= 2.5; }), 'edge 30->0 starts 2.5 below the line between the nodes');
    settled(edge((e) => { e.y += 1.5; e.dy -= 1.5; }), SHARED_TREES, 'edge 30->0 starts 1.5 below the line: within 2px');
  });
  it('a sheared edge: the unit vector matters', () => {
    const edge = (change) => changed((g) => change(g.edges[0]));
    unsettled(edge((e) => { e.x += 3.5; e.dx -= 3.5; }), 'edge 1->30 starts 3.5 right of 1 + 64u, u = (0.8, 0.6)');
    settled(edge((e) => { e.x += 1; e.dx -= 1; }), SHARED_TREES, 'edge 1->30 starts 1 right of 1 + 64u: within 2px');
    unsettled(edge((e) => { e.dx += 3.5; }), 'edge 1->30 ends 3.5 right of 30 - 80u');
    settled(edge((e) => { e.dx -= 1; }), SHARED_TREES, 'edge 1->30 ends 1 left of 30 - 80u: within 2px');
    const level = { id: SHARED.edges[0].id, x: 164, y: 100, dx: 220 - 164, dy: 150, top: null };
    unsettled(changed((g) => { g.edges[0] = level; }), 'edge 1->30 drawn as if u were (1, 0): it starts at (164, 100) and ends at (220, 250), not at 1 + 64u = (151.2, 138.4) and 30 - 80u = (236, 202)');
  });
  it('an edge at no node', () => {
    unsettled(changed((g) => { g.edges.push({ id: '0x10fe0-0x10fc0', x: 1000, y: 1000, dx: 56, dy: 0, top: null }); }), 'an extra edge far from every node');
  });
  it('the node an edge ends at is not 200 right of the one it starts at', () => {
    settled(graphOf([['1', 100, 100], ['2', 300, 100]], [[0, 1]]), ['2(1)'], '2 is 200 right of 1');
    unsettled(graphOf([['1', 100, 100], ['2', 302.5, 100]], [[0, 1]]), '2 is 202.5 right of 1 (the edge drawn 64 and 80 from them)');
    settled(graphOf([['1', 100, 100], ['2', 301.5, 100]], [[0, 1]]), ['2(1)'], '2 is 201.5 right of 1: within 2px');
    unsettled(graphOf([['1', 300, 100], ['2', 100, 100]], [[0, 1]]), '2 is 200 left of 1');
    unsettled(graphOf([['1', 100, 100], ['2', 100, 300]], [[0, 1]]), '2 is right below 1');
  });
  it('a node with two edges going out', () => {
    settled(graphOf([['1', 300, 250], ['2', 100, 100], ['3', 100, 400]], [[1, 0], [2, 0]]), ['1(2 3)'], 'control: two edges coming in');
    unsettled(graphOf([['1', 100, 250], ['2', 300, 100], ['3', 300, 400]], [[0, 1], [0, 2]]), '1 has edges to 2 and to 3');
  });
  it('an address standing for two nodes, or two addresses for one', () => {
    unsettled(changed((g) => { g.edges[2].id = `${addressOf(9)}-${addressOf(4)}`; }), 'node 30 is 0x10060 where edges end and 0x10120 where one starts');
    unsettled(changed((g) => { g.edges[1].id = `${addressOf(1)}-${addressOf(3)}`; }), '0x10020 stands for node 1 and node 2');
    unsettled(changed((g) => { g.edges[2].id = `${addressOf(3)}-${addressOf(1)}`; }), '0x10020 stands for node 1 and node 0');
  });
  it('a label not 90 below a node with its x', () => {
    const label = (change) => changed((g) => change(g.labels[2]));
    unsettled(label((l) => { l.x += 2.5; }), 'c,d 2.5 right of 7');
    settled(label((l) => { l.x += 1.5; }), SHARED_TREES, 'c,d 1.5 right of 7: within 2px');
    unsettled(label((l) => { l.y += 2.5; }), 'c,d 92.5 below 7');
    settled(label((l) => { l.y += 1.5; }), SHARED_TREES, 'c,d 91.5 below 7: within 2px');
    unsettled(label((l) => { l.y -= 2.5; }), 'c,d 87.5 below 7');
    unsettled(label((l) => { l.y -= 180; }), 'c,d 90 above 7');
    unsettled(changed((g) => { g.labels.push({ names: ['e'], x: 900, y: 900 }); }), 'a label e at no node');
  });
  it('two labels on one node', () => {
    unsettled(changed((g) => { g.labels.splice(2, 1, labelUnder(['c'], g.nodes[4]), labelUnder(['d'], g.nodes[4])); }), 'c and d drawn as two labels under 7');
  });
  it('two nodes in the same place', () => {
    unsettled(changed((g) => { g.nodes.push(dn('9', 101.5, 700)); }), 'a node 9 1.5 right of 7');
    unsettled(changed((g) => { g.nodes.push(dn('9', 100, 700)); }), 'a node 9 exactly on 7');
    settled(changed((g) => { g.nodes.push(dn('9', 102.5, 700)); }), ['0(30<-b(1<-a 2))', '7<-c,d', '9'], 'a node 9 2.5 right of 7 is another place (overlaps reports it, not readTrees)');
  });
  const LOOP = heapOf([hn(1, 1, next(2)), hn(2, 2, next(3)), hn(3, 3, next(1)), hn(4, 4, next(2))], [['a', 1]]);
  it('a circle settles with one edge going back, whichever node it starts at', () => {
    settled(layOut(LOOP, 'next').graph, ['[1<-a 2(4) 3]'], '1 -> 2 -> 3 -> 1 with 4 on 2, drawn from 1');
    const from2 = graphOf([['2', 100, 100], ['3', 300, 100], ['1', 500, 100]], [[0, 1], [1, 2]]);
    from2.edges.push(edgeBack({ x: 500, y: 100 }, { x: 100, y: 100 }, `${addressOf(3)}-${addressOf(1)}`));
    settled(from2, ['[1 2 3]'], '1 -> 2 -> 3 -> 1, drawn from 2');
    settled(layOut(heapOf([hn(1, 7, next(1))]), 'next').graph, ['[7]'], '7 points at itself');
  });
  it('a circle without an edge going back, or with one at the wrong place', () => {
    unsettled(graphOf([['1', 100, 100], ['2', 300, 100]], [[0, 1], [1, 0]]), '1 -> 2 -> 1, the second edge straight back through the list');
    for (const [axis, by] of [['x', 2.5], ['y', 2.5], ['dx', 2.5], ['dy', -2.5], ['top', 2.5]]) {
      const graph = layOut(LOOP, 'next').graph;
      graph.edges[2][axis] += by;
      unsettled(graph, `the edge back has its ${axis} ${by} off`);
    }
  });
  it('a line where an edge must go over the list, or a path where it must go straight', () => {
    const line = layOut(LOOP, 'next').graph;
    line.edges[2].top = null;
    unsettled(line, 'the edge back from 3 to 1 is a straight line between the same ends, across 2');
    const path = layOut(LOOP, 'next').graph;
    path.edges[0].top = -30;
    unsettled(path, 'the edge from 1 to 2 is a path');
  });
  it('an edge going back that closes no circle, or two in one circle', () => {
    const at = [{ x: 100, y: 100 }, { x: 300, y: 100 }];
    const lone = graphOf([['1', 300, 100], ['2', 100, 100]]);
    lone.edges.push(edgeBack(at[1], at[0], `${addressOf(1)}-${addressOf(2)}`));
    unsettled(lone, '1 -> 2, though 2 has no next: it belongs right of 1');
    const twice = graphOf([['1', 100, 100], ['2', 100, 500]]);
    twice.edges.push(edgeBack({ x: 100, y: 100 }, { x: 100, y: 500 }, `${addressOf(1)}-${addressOf(2)}`), edgeBack({ x: 100, y: 500 }, { x: 100, y: 100 }, `${addressOf(2)}-${addressOf(1)}`));
    unsettled(twice, '1 -> 2 -> 1 with both edges going back');
  });
});

describe('treesDifference', () => {
  it('null when settled and equal', () => {
    expectCall('treesDifference', treesDifference, [SHARED_TREES, SHARED], null, 'SHARED shows its trees');
    expectCall('treesDifference', treesDifference, [[], { nodes: [], edges: [], labels: [], faded: [] }], null, 'nothing expected, nothing drawn');
  });
  it('names what was expected and what is drawn', () => {
    expectProblem('treesDifference', treesDifference, [['0(30<-b(1<-a 2))', '7<-d'], SHARED], ['7<-d', '7<-c,d'], 'c is drawn on 7 too');
    expectProblem('treesDifference', treesDifference, [[], SHARED], ['0(30<-b(1<-a 2))', '7<-c,d'], 'nothing is expected');
    expectProblem('treesDifference', treesDifference, [SHARED_TREES, { nodes: [], edges: [], labels: [], faded: [] }], ['0(30<-b(1<-a 2))', '7<-c,d'], 'nothing is drawn');
  });
  it('says why the drawing is unsettled', () => {
    const moving = changed((g) => { g.edges[2].x += 2.5; g.edges[2].dx -= 2.5; });
    const { why } = unsettled(structuredClone(moving), 'edge 30->0 starts 66.5 from 30');
    expectProblem('treesDifference', treesDifference, [SHARED_TREES, moving], [why], 'the drawing is unsettled even though its trees would be the expected ones');
  });
});

describe('overlaps', () => {
  /** overlaps(graph) as sorted "text text distance" triples, whatever order the texts are in and however N is written. */
  const triples = (graph) => {
    const result = overlaps(deepFreeze(graph));
    assert.ok(Array.isArray(result), `overlaps(${show(graph)}) should be an array of strings; got ${show(result)}`);
    return result.map((text) => {
      const m = /^(.+) and (.+) are (\S+) apart$/.exec(text);
      assert.ok(m, `overlaps(${show(graph)}) should give strings "text and text are N apart"; got ${show(text)}`);
      return [...[m[1], m[2]].sort(), Number(m[3])].join(' ');
    }).sort();
  };
  const expectOverlaps = (graph, expected, why) => {
    assert.deepEqual(triples(graph), [...expected].sort(), `overlaps(${show(graph)}) should be pairs (sorted texts, distance) ${show(expected)} because ${why}; got the strings ${show(overlaps(graph))}`);
  };
  it('none when every node is 100 or more from every other', () => {
    expectOverlaps(SHARED, [], 'the page\'s layout of SHARED');
    expectOverlaps(graphOf([['5', 100, 100], ['6', 160, 180]]), [], '5 and 6 are exactly 100 apart: less than 100 counts');
  });
  it('each pair less than 100 apart, with its distance', () => {
    expectOverlaps(graphOf([['5', 100, 100], ['6', 130, 140]]), ['5 6 50'], '5 and 6 are 50 apart');
    expectOverlaps(graphOf([['5', 100, 100], ['6', 199, 100]]), ['5 6 99'], '5 and 6 are 99 apart');
    expectOverlaps(graphOf([['1', 100, 100], ['2', 130, 140], ['3', 100, 180]]), ['1 2 50', '2 3 50', '1 3 80'], 'three nodes, each pair close');
  });
  it('also while several nodes point at one', () => {
    const crowded = changed((g) => { g.nodes.push(dn('9', 130, 740)); });
    expectOverlaps(crowded, ['7 9 50'], '30 has edges from 1 and 2, and 9 is 50 from 7');
  });
});

describe('cutValues', () => {
  const cut = (graph, expected, why) => {
    const result = cutValues(deepFreeze(graph));
    assert.deepEqual(Array.isArray(result) ? [...result].sort() : result, [...expected].sort(), `cutValues(${show(graph)}) should be ${show(expected)} (in any order) because ${why}; got ${show(result)}`);
  };
  it('texts wider than the circle (100)', () => {
    cut(SHARED, [], 'every text is narrow');
    cut(graphOf([['999', 100, 100], ['1000', 300, 100]]), ['1000'], '999 is 79 wide, 1000 at the same size 102');
    cut({ nodes: [{ text: 'w', x: 1, y: 1, textWidth: 100 }, { text: 'v', x: 300, y: 1, textWidth: 100.5 }], edges: [], labels: [], faded: [] }, ['v'], 'exactly 100 fits');
    cut({ nodes: [{ text: '??', x: 1, y: 1, textWidth: Number.NaN }], edges: [], labels: [], faded: ['node ??'] }, [], 'a node still growing in is not measured');
    cut(graphOf([['-1000', 100, 100], ['1000', 100, 400], ['5', 100, 700]]), ['-1000', '1000'], 'every cut value');
  });
});

describe('on the generated programs: every line, every field', () => {
  it('seeds 0 to 79: expectedTrees is the kit\'s; the page\'s layout reads back settled, without overlaps', () => {
    for (let seed = 0; seed < 80; seed += 1) {
      const text = drawingSource(seed);
      const read = readProgram(text);
      const { states } = runProgram(read.statements, read.fields);
      states.forEach((world, k) => {
        const line = k < read.statements.length ? read.statements[k].line : read.returnLine;
        const heap = deepFreeze(kitHeap(world));
        for (const field of read.fields) {
          const where = `drawingSource(${seed}) at line ${line}, along ${field}; heap ${show(heap)}\n${around(text, line)}\n`;
          const trees = kitTrees(heap, field);
          const graph = layOut(heap, field).graph;
          expectCall('expectedTrees', expectedTrees, [heap, field], trees, `the heap's trees, as the kit writes them: ${where}`);
          expectCall('readTrees', readTrees, [graph], { status: 'settled', trees }, `the page's layout of this heap: ${where}graph ${show(graph)}`);
          expectCall('overlaps', overlaps, [graph], [], `the layout keeps nodes 200 apart: ${where}`);
        }
      });
    }
  });
});
