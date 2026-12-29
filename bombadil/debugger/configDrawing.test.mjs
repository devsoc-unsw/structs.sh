// configDrawing.ts: what annotate.c must draw from SETTLED_LINE on, and the
// same shape read from the page (2c.3). Heap, from the contract: 0x1002d0 (id 10,
// weight 10.5, next 0x1002b0, prev 0x0), 0x1002b0 (20, 20.5, next 0x100290, prev
// 0x1002d0), 0x100290 (30, 30.5, next 0x0, prev 0x1002b0); list -> 0x1002d0, last
// -> 0x100290; solo -> one struct node (value 4, next NULL); num points at a
// stack int. Every heap node of a type set to a list is drawn; a stack pointer
// that is on labels the node it points at. A chain is a row of nodes (same y
// within 2px) ordered by x, a node written `text<-names`; a label belongs to the
// node at its x (within 2px) nearest above it, as the client draws labels below
// their node. Chains are sorted, and edges, in code-unit order (default sort).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ANNOTATE_ROWS, band, DEFAULT_DRAWING, DEFAULT_EXPECTED, drawing, expectCall, expectProblem, IMPOSSIBLE, listed, listNode, load, NOT_VISUALIZED,
  settingsWith, show,
} from './configTestKit.mjs';

const { drawingDifference, drawnAs, expectedDrawing, wrongLabels } = await load('./configDrawing.ts');

const expected = (watch, value, why) => expectCall('expectedDrawing', expectedDrawing, [watch], value, why);
const drawn = (shown, value, why) => expectCall('drawnAs', drawnAs, [shown], value, why);
const same = (exp, shown, why) => expectCall('drawingDifference', drawingDifference, [exp, shown], null, why);
const differs = (exp, shown, parts, why) => expectProblem('drawingDifference', drawingDifference, [exp, shown], parts, why);
const NV = 'notVisualized';
const LL = 'linkedList';
const NEXT_EDGES = ['0x1002b0-0x100290', '0x1002d0-0x1002b0'];
const PREV_EDGES = ['0x100290-0x1002b0', '0x1002b0-0x1002d0'];
/** listed annotate.c with item and node set as given. */
const withLists = (itemData, itemNext, nodeData, stack = {}) => listed({
  settings: settingsWith({ 'struct item': listNode(itemData, `struct item * ${itemNext}`), 'struct node': listNode(nodeData, 'struct node * next') }),
  stack, latest: 29,
});

describe('expectedDrawing: every Node Data and Next Node of annotate.c', () => {
  // [item Node Data, item Next Node, item chain, edges]; worked out from the heap above.
  const ITEM_CHAINS = [
    ['int id', 'next', ['10<-list', '20', '30<-last'], NEXT_EDGES],
    ['int id', 'prev', ['30<-last', '20', '10<-list'], PREV_EDGES],
    ['double weight', 'next', ['10.5<-list', '20.5', '30.5<-last'], NEXT_EDGES],
    ['double weight', 'prev', ['30.5<-last', '20.5', '10.5<-list'], PREV_EDGES],
    ['struct item * next', 'next', ['0x1002b0<-list', '0x100290', '0x0<-last'], NEXT_EDGES],
    ['struct item * next', 'prev', ['0x0<-last', '0x100290', '0x1002b0<-list'], PREV_EDGES],
    ['struct item * prev', 'next', ['0x0<-list', '0x1002d0', '0x1002b0<-last'], NEXT_EDGES],
    ['struct item * prev', 'prev', ['0x1002b0<-last', '0x1002d0', '0x0<-list'], PREV_EDGES],
  ];
  // '0x0<-solo' sorts before chains led by '1', '3' or '0x1' (third character '0' < '1') and after those led by
  // '0x0<-l' ('l' < 's'): the item chain comes first only when it starts with a NULL pointer and a label.
  const itemFirst = (itemChain) => itemChain[0].startsWith('0x0<-');
  for (const [data, next, itemChain, edges] of ITEM_CHAINS) {
    it(`item ${data} / ${next}, node value and node next`, () => {
      expected(withLists(data, next, 'int value'), { chains: [itemChain, ['4<-solo']], edges }, `item chain ${show(itemChain)} sorts before 4<-solo`);
      const nodeChain = ['0x0<-solo'];
      const chains = itemFirst(itemChain) ? [itemChain, nodeChain] : [nodeChain, itemChain];
      expected(withLists(data, next, 'struct node * next'), { chains, edges }, `solo's next is NULL, drawn 0x0; chains in code-unit order ${show(chains)}`);
    });
  }
  it('the defaults are the measured drawing', () => {
    expected(listed({ latest: 29 }), DEFAULT_EXPECTED, 'measured: 10 20 30 with list and last, 4 with solo');
  });
});

describe('expectedDrawing: the stack labels', () => {
  it('a pointer turned off loses its label; its node stays', () => {
    expected(withLists('int id', 'next', 'int value', { list: NV }), { chains: [['10', '20', '30<-last'], ['4<-solo']], edges: NEXT_EDGES }, 'list off');
    expected(withLists('int id', 'prev', 'int value', { last: NV }), { chains: [['30', '20', '10<-list'], ['4<-solo']], edges: PREV_EDGES }, 'last off, Next Node prev');
    expected(withLists('int id', 'next', 'int value', { solo: NV }), { chains: [['10<-list', '20', '30<-last'], ['4']], edges: NEXT_EDGES }, 'solo off');
    expected(withLists('int id', 'next', 'int value', { list: NV, last: NV, solo: NV }), { chains: [['10', '20', '30'], ['4']], edges: NEXT_EDGES }, 'all off: the nodes are drawn without labels');
  });
  it('variables that point at no drawn node, and non-pointers turned on, draw nothing', () => {
    expected(withLists('int id', 'next', 'int value', { num: LL }), DEFAULT_EXPECTED, 'num points at a stack int');
    expected(withLists('int id', 'next', 'int value', { num: NV }), DEFAULT_EXPECTED, 'num off: nothing to remove');
    expected(withLists('int id', 'next', 'int value', { count: LL, p: LL }), DEFAULT_EXPECTED, 'measured: a non-pointer on shows an error and draws nothing');
    expected(withLists('int id', 'next', 'int value', { head: NV, n: LL }), DEFAULT_EXPECTED, 'choices for names not in main at line 37');
  });
  it('names of Object.prototype in the stack choices change nothing', () => {
    const stack = JSON.parse('{"__proto__":"notVisualized","constructor":"notVisualized","toString":"linkedList"}');
    expected(withLists('int id', 'next', 'int value', stack), DEFAULT_EXPECTED, 'no such variables in main');
  });
});

describe('expectedDrawing: Not Visualized and impossible types', () => {
  it('omits any type set to Not Visualized', () => {
    expected(listed({ settings: settingsWith({ 'struct item': NOT_VISUALIZED }) }), { chains: [['4<-solo']], edges: [] }, 'item off: only solo is drawn');
    expected(listed({ settings: settingsWith({ 'struct node': NOT_VISUALIZED }) }), { chains: [['10<-list', '20', '30<-last']], edges: NEXT_EDGES }, 'node off: only item is drawn');
    expected(listed({ settings: settingsWith({ 'struct item': NOT_VISUALIZED, 'struct node': NOT_VISUALIZED }) }), { chains: [], edges: [] }, 'both off: nothing is drawn');
  });
  it('pair, which cannot be drawn, does not count; impossible draws nothing', () => {
    expected(listed({ settings: settingsWith({ 'struct pair': IMPOSSIBLE }), latest: 29 }), DEFAULT_EXPECTED, 'the error shows, the drawing is unchanged');
  });
});

describe('drawnAs', () => {
  it('reads the measured default drawing', () => {
    drawn(DEFAULT_DRAWING, DEFAULT_EXPECTED, 'rows by y, nodes by x; solo at x 200 belongs to 4, the nearest node above it, not to 10');
  });
  it('orders nodes by x and sorts chains and edges, whatever the page order', () => {
    const top = band(100, ['4', 'solo']);
    const bottom = band(700, ['10', 'list'], ['20'], ['30', 'last']);
    const shuffled = { nodes: [bottom.nodes[2], top.nodes[0], bottom.nodes[0], bottom.nodes[1]], edges: ['0x1002b0-0x100290', '0x1002d0-0x1002b0'].reverse(), labels: [...bottom.labels, ...top.labels].reverse() };
    drawn(shuffled, DEFAULT_EXPECTED, 'the node band above the item band changes nothing');
  });
  it('allows 2px of jitter in y and in a label x', () => {
    const jitter = {
      nodes: [{ text: '10', x: 200, y: 100 }, { text: '20', x: 400, y: 101.5 }, { text: '30', x: 600, y: 99.5 }, { text: '4', x: 200, y: 700 }],
      edges: NEXT_EDGES,
      labels: [{ names: ['list'], x: 201.5, y: 190 }, { names: ['last'], x: 598.5, y: 191 }, { names: ['solo'], x: 200, y: 790 }],
    };
    drawn(jitter, DEFAULT_EXPECTED, 'within 2px counts as the same row and the same x');
  });
  it('several names on one node, in the order drawn', () => {
    drawn(drawing([band(100, ['4', 'a', 'b'])], []), { chains: [['4<-a,b']], edges: [] }, 'the label `a,` `b`');
    drawn(drawing([band(100, ['4', 'b', 'a'])], []), { chains: [['4<-b,a']], edges: [] }, 'the order of the variables');
  });
  it('an empty drawing has no chains', () => {
    drawn({ nodes: [], edges: [], labels: [] }, { chains: [], edges: [] }, 'nothing drawn');
  });
  it('null while the nodes are not in level rows (still moving)', () => {
    const moving = drawing([{ nodes: [{ text: '10', x: 200, y: 100 }, { text: '20', x: 400, y: 101.5 }, { text: '30', x: 600, y: 103 }], labels: [] }], NEXT_EDGES);
    drawn(moving, null, 'neighbours are within 2px but 10 and 30 are 3px apart: the row is not level');
  });
});

describe('drawingDifference', () => {
  const ITEM_BAND = (...entries) => band(100, ...entries);
  const SOLO = band(700, ['4', 'solo']);
  it('null when the drawing is the expected one', () => {
    same(DEFAULT_EXPECTED, DEFAULT_DRAWING, 'measured default');
    same(DEFAULT_EXPECTED, drawing([band(100, ['4', 'solo']), band(700, ['10', 'list'], ['20'], ['30', 'last'])], [...NEXT_EDGES].reverse()), 'band and edge order do not matter');
    same({ chains: [['4<-a,b']], edges: [] }, drawing([band(100, ['4', 'a', 'b'])], []), 'several names');
  });
  it('a missing, extra or swapped node', () => {
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['10', 'list'], ['30', 'last']), SOLO], ['0x1002d0-0x1002b0', '0x1002b0-0x100290']), ['20'], '20 is missing');
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['10', 'list'], ['20'], ['30', 'last'], ['40']), SOLO], NEXT_EDGES), ['40'], '40 is extra');
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['20', 'list'], ['10'], ['30', 'last']), SOLO], NEXT_EDGES), ['10<-list', '20<-list'], '10 and 20 swapped');
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['10', 'list'], ['20'], ['30', 'last'])], NEXT_EDGES), ['4<-solo'], 'the node chain is missing');
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['10', 'list'], ['20'], ['30', 'last'], ['4', 'solo'])], NEXT_EDGES), ['4<-solo'], 'all in one row: one chain instead of two');
  });
  it('a missing, extra or swapped edge', () => {
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['10', 'list'], ['20'], ['30', 'last']), SOLO], ['0x1002d0-0x1002b0']), ['0x1002b0-0x100290'], 'an edge is missing');
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['10', 'list'], ['20'], ['30', 'last']), SOLO], [...NEXT_EDGES, '0x100290-0x1002b0']), ['0x100290-0x1002b0'], 'an extra edge');
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['10', 'list'], ['20'], ['30', 'last']), SOLO], ['0x1002b0-0x100290', '0x1002b0-0x1002d0']), ['0x1002d0-0x1002b0', '0x1002b0-0x1002d0'], 'an edge the wrong way round');
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['10', 'list'], ['20'], ['30', 'last']), SOLO], []), ['0x1002b0-0x100290'], 'no edges at all');
  });
  it('a missing, extra or swapped label', () => {
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['10', 'list'], ['20'], ['30']), SOLO], NEXT_EDGES), ['30<-last'], 'last is missing');
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['10', 'list'], ['20', 'num'], ['30', 'last']), SOLO], NEXT_EDGES), ['20<-num'], 'an extra label');
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['10', 'last'], ['20'], ['30', 'list']), SOLO], NEXT_EDGES), ['10<-list', '10<-last'], 'list and last swapped');
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['10', 'list', 'last'], ['20'], ['30']), SOLO], NEXT_EDGES), ['10<-list,last'], 'two names on the wrong node');
  });
  it('a label at no node is a difference', () => {
    differs(DEFAULT_EXPECTED, drawing([ITEM_BAND(['10', 'list'], ['20'], ['30', 'last']), SOLO], NEXT_EDGES, [{ names: ['ghost'], x: 300, y: 190 }]), ['ghost'], 'x 300 is between nodes');
    const above = { nodes: DEFAULT_DRAWING.nodes, edges: NEXT_EDGES, labels: [{ names: ['list'], x: 200, y: 50 }, ...DEFAULT_DRAWING.labels.slice(1)] };
    differs(DEFAULT_EXPECTED, above, ['list'], 'no node above y 50 at x 200');
    differs({ chains: [], edges: [] }, { nodes: [], edges: [], labels: [{ names: ['head'], x: 200, y: 190 }] }, ['head'], 'nothing drawn but a label');
  });
  it('nodes still moving are a difference, whatever they show', () => {
    const moving = drawing([{ nodes: [{ text: '10', x: 200, y: 100 }, { text: '20', x: 400, y: 101.5 }, { text: '30', x: 600, y: 103 }], labels: [] }], NEXT_EDGES);
    const result = drawingDifference(DEFAULT_EXPECTED, moving);
    assert.ok(typeof result === 'string' && result.length > 0, `drawingDifference(DEFAULT, moving) should be a reason: drawnAs is null, the eventually waits it out; got ${show(result)}`);
  });
});

describe('wrongLabels', () => {
  const wrong = (watch, rows, shown, value, why) => expectCall('wrongLabels', wrongLabels, [watch, rows, shown], value, why);
  it('none when every label is a row that is on', () => {
    wrong(listed(), ANNOTATE_ROWS, DEFAULT_DRAWING, [], 'list, last and solo are pointers, on by default');
    wrong(listed({ stack: { list: NV } }), ANNOTATE_ROWS, drawing([band(100, ['10'], ['20'], ['30', 'last'])], NEXT_EDGES), [], 'list off and not drawn');
    wrong(listed(), [], { nodes: [], edges: [], labels: [] }, [], 'nothing drawn');
  });
  it('labels of variables that are off', () => {
    wrong(listed({ stack: { list: NV } }), ANNOTATE_ROWS, DEFAULT_DRAWING, ['list'], 'list was turned off');
    wrong(listed({ stack: { list: NV, solo: NV } }), ANNOTATE_ROWS, DEFAULT_DRAWING, ['list', 'solo'], 'both off, in drawing order');
    wrong(listed(), ANNOTATE_ROWS, drawing([band(100, ['3', 'count'])], []), ['count'], 'a non-pointer is off by default');
    wrong(listed({ stack: { head: NV } }), ['struct node * head'], drawing([band(100, ['1', 'head'])], []), ['head'], 'off by name (B38)');
  });
  it('labels of variables not shown as rows', () => {
    wrong(listed(), ANNOTATE_ROWS, drawing([band(100, ['1', 'head'])], []), ['head'], 'no head in main');
    wrong(listed(), ['struct node * a'], drawing([band(100, ['4', 'a', 'b'])], []), ['b'], 'one name of two has no row');
    for (const name of ['constructor', '__proto__', 'toString']) wrong(listed(), ANNOTATE_ROWS, drawing([band(100, ['1', name])], []), [name], `${show(name)} is not a row`);
  });
  it('several names on one node: only the wrong ones', () => {
    wrong(listed({ stack: { b: NV } }), ['struct node * a', 'struct node * b'], drawing([band(100, ['4', 'a', 'b'])], []), ['b'], 'b off');
  });
});
