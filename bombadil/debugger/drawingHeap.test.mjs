// drawingHeap.ts: the heap just before a line of main of a straight-line
// program of the contract's statements runs. Ids count allocations from 1; a
// fresh node (malloc or calloc) has value null and every field null; nodes are
// the live ones by id; pointers are the variables on a live node, in the order
// declared. Hand-written programs with heaps worked out by hand first, then the
// generated programs compared at every line with the kit's own reader of the C
// text (drawingTestKit.mjs), which does not use drawingHeap.ts.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  around, expectCall, handWritten, isKnown, kitHeap, LIST_FIELDS, load, readProgram, runProgram, show, TREE_FIELDS,
} from './drawingTestKit.mjs';
import { heapOf, hn } from './drawingLayoutKit.mjs';

const { heapAt } = await load('./drawingHeap.ts');
const { drawingSource } = await load('./drawingProgram.ts');

const EMPTY = heapOf([]);
const next = (to) => ({ next: to });
const lr = (left, right) => ({ left, right });

/**
 * Checks heapAt on the hand-written program of `body` at each statement in
 * `heaps`: [statement index (body.length = the return), heap, why].
 */
function expectHeaps(fields, body, heaps) {
  const { text, first } = handWritten(fields, body);
  for (const [index, heap, why] of heaps) {
    const line = first + index;
    expectCall('heapAt', heapAt, [text, line], heap, `the heap before line ${line} is ${why}:\n${around(text, line, 12)}\n`);
  }
  return text;
}

describe('heapAt: hand-written lists', () => {
  it('aliases, a node no variable points at, and a reused name', () => {
    const body = [
      'struct node *a = malloc(sizeof(struct node));', // 0
      'a->value = 7;', // 1
      'struct node *b = calloc(1, sizeof(struct node));', // 2
      'b->value = -3;', // 3
      'a->next = b;', // 4
      'struct node *c = calloc(1, sizeof(struct node));', // 5
      'c = a;', // 6
      'a = NULL;', // 7
      'a = calloc(1, sizeof(struct node));', // 8
      'a->value = 999;', // 9
    ];
    const n1 = hn(1, 7, next(2));
    const n2 = hn(2, -3, next(null));
    expectHeaps(LIST_FIELDS, body, [
      [0, EMPTY, 'empty: nothing has run'],
      [1, heapOf([hn(1, null, next(null))], [['a', 1]]), 'node 1 from malloc: value never set, next NULL'],
      [2, heapOf([hn(1, 7, next(null))], [['a', 1]]), 'node 1 with value 7'],
      [3, heapOf([hn(1, 7, next(null)), hn(2, null, next(null))], [['a', 1], ['b', 2]]), 'node 2 from calloc, b on it'],
      [5, heapOf([n1, n2], [['a', 1], ['b', 2]]), '1 -> 2'],
      [6, heapOf([n1, n2, hn(3, null, next(null))], [['a', 1], ['b', 2], ['c', 3]]), 'c on a third node'],
      [7, heapOf([n1, n2, hn(3, null, next(null))], [['a', 1], ['b', 2], ['c', 1]]), 'c and a both on node 1; node 3 is live with no variable on it'],
      [8, heapOf([n1, n2, hn(3, null, next(null))], [['b', 2], ['c', 1]]), 'a is NULL, so not listed'],
      [9, heapOf([n1, n2, hn(3, null, next(null)), hn(4, null, next(null))], [['a', 4], ['b', 2], ['c', 1]]), 'a on node 4, still listed first as it was declared first'],
      [10, heapOf([n1, n2, hn(3, null, next(null)), hn(4, 999, next(null))], [['a', 4], ['b', 2], ['c', 1]]), 'at the return: node 4 has value 999'],
    ]);
  });
  it('a freed node and its variables', () => {
    const body = [
      'struct node *a = calloc(1, sizeof(struct node));', // 0: node 1
      'struct node *b = malloc(sizeof(struct node));', // 1: node 2
      'b->value = 4;', // 2
      'a->next = b;', // 3
      'struct node *c = calloc(1, sizeof(struct node));', // 4: node 3
      'c = b;', // 5
      'a->next = NULL;', // 6
      'free(b);', // 7
      'b = NULL;', // 8
      'c = NULL;', // 9
      'b = calloc(1, sizeof(struct node));', // 10: node 4
      'b->next = a;', // 11
    ];
    const n3 = hn(3, null, next(null));
    expectHeaps(LIST_FIELDS, body, [
      [7, heapOf([hn(1, null, next(null)), hn(2, 4, next(null)), n3], [['a', 1], ['b', 2], ['c', 2]]), 'a->next set back to NULL; b and c on node 2'],
      [8, heapOf([hn(1, null, next(null)), n3], [['a', 1]]), 'node 2 freed: gone, and b and c, which point at it, not listed'],
      [10, heapOf([hn(1, null, next(null)), n3], [['a', 1]]), 'b and c NULL'],
      [11, heapOf([hn(1, null, next(null)), n3, hn(4, null, next(null))], [['a', 1], ['b', 4]]), 'ids count allocations, so the new node is 4 even after a free'],
      [12, heapOf([hn(1, null, next(null)), n3, hn(4, null, next(1))], [['a', 1], ['b', 4]]), 'at the return: 4 -> 1'],
    ]);
  });
  it('a live node still pointing at a freed one', () => {
    const body = [
      'struct node *a = malloc(sizeof(struct node));', // 0: node 1
      'struct node *b = malloc(sizeof(struct node));', // 1: node 2
      'a->next = b;', // 2
      'free(b);', // 3
      'b = NULL;', // 4
      'a->value = 6;', // 5
      'a->next = NULL;', // 6
    ];
    expectHeaps(LIST_FIELDS, body, [
      [4, heapOf([hn(1, null, next(2))], [['a', 1]]), 'node 2 is gone, and a->next is still its id'],
      [6, heapOf([hn(1, 6, next(2))], [['a', 1]]), 'node 1 has value 6, its next as it was'],
      [7, heapOf([hn(1, 6, next(null))], [['a', 1]]), 'a->next set to NULL'],
    ]);
  });
  it('malloc after a free: not known until the value and every field are set, as it may hold leftovers', () => {
    const free = ['struct node *a = malloc(sizeof(struct node));', 'free(a);', 'a = NULL;'];
    const list = [...free, 'a = malloc(sizeof(struct node));', 'a->value = 5;', 'a->next = NULL;'];
    expectHeaps(LIST_FIELDS, list, [
      [3, EMPTY, 'empty: node 1 is freed'],
      [4, null, 'not known: value and next may be leftovers'],
      [5, null, 'not known: next may be a leftover'],
      [6, heapOf([hn(2, 5, next(null))], [['a', 2]]), 'node 2, all of it set'],
    ]);
    const tree = [...free, 'struct node *b = malloc(sizeof(struct node));', 'b->right = NULL;', 'b->value = 5;', 'b->left = NULL;'];
    expectHeaps(TREE_FIELDS, tree, [
      [6, null, 'not known: left may be a leftover'],
      [7, heapOf([hn(2, 5, lr(null, null))], [['b', 2]]), 'node 2, all of it set, in any order'],
    ]);
    expectHeaps(LIST_FIELDS, [...free, 'a = calloc(1, sizeof(struct node));'], [
      [4, heapOf([hn(2, null, next(null))], [['a', 2]]), 'known at once: calloc clears the memory'],
    ]);
    expectHeaps(LIST_FIELDS, [...free, 'a = malloc(sizeof(struct node));', 'free(a);'], [
      [5, EMPTY, 'empty: the node with leftovers is freed too'],
    ]);
  });
  it('an allocation while something points at a freed node: not known from there on, as it may take that address', () => {
    const start = ['struct node *a = malloc(sizeof(struct node));', 'struct node *b = malloc(sizeof(struct node));', 'a->next = b;', 'free(b);'];
    expectHeaps(LIST_FIELDS, [...start, 'b = calloc(1, sizeof(struct node));', 'a->next = NULL;'], [
      [4, heapOf([hn(1, null, next(2))], [['a', 1]]), 'node 1 alone'],
      [5, null, 'not known: a->next may point at the new node'],
      [6, null, 'not known after it either'],
    ]);
    expectHeaps(LIST_FIELDS, ['struct node *a = malloc(sizeof(struct node));', 'free(a);', 'struct node *b = calloc(1, sizeof(struct node));'], [
      [3, null, 'not known: a may point at the new node'],
    ]);
  });
  it('any whole number is a value, and setting a field to NULL again changes nothing', () => {
    const body = ['struct node *f = malloc(sizeof(struct node));', 'f->value = 0;', 'f->next = NULL;', 'f->value = 1234;', 'f->value = -500;'];
    expectHeaps(LIST_FIELDS, body, [
      [2, heapOf([hn(1, 0, next(null))], [['f', 1]]), 'value 0 is set, not null'],
      [3, heapOf([hn(1, 0, next(null))], [['f', 1]]), 'next was NULL already'],
      [4, heapOf([hn(1, 1234, next(null))], [['f', 1]]), 'value 1234: heapAt reads any program of this form, not only generated values'],
      [5, heapOf([hn(1, -500, next(null))], [['f', 1]]), 'value -500'],
    ]);
  });
});

describe('heapAt: hand-written trees', () => {
  it('both fields, a node pointed at by two fields, and a circle through both', () => {
    const body = [
      'struct node *a = malloc(sizeof(struct node));', // 0: 1
      'struct node *b = calloc(1, sizeof(struct node));', // 1: 2
      'struct node *c = calloc(1, sizeof(struct node));', // 2: 3
      'a->value = 10;', // 3
      'a->left = b;', // 4
      'a->right = c;', // 5
      'b->value = 5;', // 6
      'c->right = b;', // 7
      'a->left = NULL;', // 8
      'c->left = a;', // 9
      'b = NULL;', // 10
    ];
    expectHeaps(TREE_FIELDS, body, [
      [1, heapOf([hn(1, null, lr(null, null))], [['a', 1]]), 'a fresh tree node has both fields NULL'],
      [6, heapOf([hn(1, 10, lr(2, 3)), hn(2, null, lr(null, null)), hn(3, null, lr(null, null))], [['a', 1], ['b', 2], ['c', 3]]), 'a->left is b, a->right is c'],
      [8, heapOf([hn(1, 10, lr(2, 3)), hn(2, 5, lr(null, null)), hn(3, null, lr(null, 2))], [['a', 1], ['b', 2], ['c', 3]]), 'node 2 is a->left and c->right'],
      [10, heapOf([hn(1, 10, lr(null, 3)), hn(2, 5, lr(null, null)), hn(3, null, lr(1, 2))], [['a', 1], ['b', 2], ['c', 3]]), 'a->right is c and c->left is a: a circle through both fields'],
      [11, heapOf([hn(1, 10, lr(null, 3)), hn(2, 5, lr(null, null)), hn(3, null, lr(1, 2))], [['a', 1], ['c', 3]]), 'at the return: b NULL, node 2 still live through c->right'],
    ]);
  });
});

describe('heapAt: null', () => {
  const body = ['struct node *a = malloc(sizeof(struct node));', 'a->value = 1;', 'struct node *b = calloc(1, sizeof(struct node));'];
  const { text, first, returnLine } = handWritten(LIST_FIELDS, body);
  const none = (source, line, why) => expectCall('heapAt', heapAt, [source, line], null, `${why}:\n${around(source, Number.isInteger(line) ? line : 1, 20)}\n`);
  it('for a line that is not a statement line of main', () => {
    for (let line = 1; line < first; line += 1) none(text, line, `line ${line} is before main's first statement`);
    none(text, returnLine + 1, `line ${returnLine + 1} is main's closing brace`);
    for (const line of [0, -1, returnLine + 2, returnLine + 10, first + 0.5, Number.NaN]) none(text, line, `${line} is no line of main`);
  });
  it('but not for main\'s statements and its return', () => {
    expectCall('heapAt', heapAt, [text, first], EMPTY, `line ${first} is the first statement: the heap is empty\n${text}`);
    expectCall('heapAt', heapAt, [text, returnLine], heapOf([hn(1, 1, next(null)), hn(2, null, next(null))], [['a', 1], ['b', 2]]), `the return (line ${returnLine}) is a statement line\n${text}`);
  });
  it('for a line after a statement it does not know, but not before it', () => {
    const unknown = [
      'int k = 3;', 'a->next->value = 3;', 'a->value++;', 'free(a->next);',
      'a->left = NULL;', 'printf("%d\\n", a->value);', 'struct node *b = a;', 'a->value = b;',
    ];
    for (const statement of unknown) {
      const program = handWritten(LIST_FIELDS, ['struct node *a = calloc(1, sizeof(struct node));', 'a->value = 1;', statement, 'a->value = 2;']);
      const known = heapOf([hn(1, 1, next(null))], [['a', 1]]);
      expectCall('heapAt', heapAt, [program.text, program.first + 2], known, `the statements before line ${program.first + 2} are all known (the unknown ${show(statement)} is at that line):\n${program.text}`);
      none(program.text, program.first + 3, `${show(statement)} comes before line ${program.first + 3} and is not one of the contract's statements (a list has no left)`);
      none(program.text, program.returnLine, `${show(statement)} comes before the return`);
    }
  });
});

describe('heapAt: generated programs, at every line, against the kit\'s reader', () => {
  it('seeds 0 to 299: every statement line and the return', () => {
    for (let seed = 0; seed < 300; seed += 1) {
      const text = drawingSource(seed);
      const read = readProgram(text);
      assert.deepEqual(read.problems, [], `test setup: the kit should read drawingSource(${seed}) (drawingProgram.test.mjs checks its form); problems ${show(read.problems)}`);
      const { states } = runProgram(read.statements, read.fields);
      const lines = [...read.statements.map((s) => s.line), read.returnLine];
      lines.forEach((line, k) => {
        const expected = isKnown(states[k]) ? JSON.parse(JSON.stringify(kitHeap(states[k]))) : null;
        const actual = JSON.parse(JSON.stringify(heapAt(text, line) ?? null));
        assert.deepEqual(actual, expected, `heapAt(drawingSource(${seed}), ${line}) should be the heap the kit reads before that line (null while a node holds leftovers), ${show(expected)}; got ${show(actual)}\n${around(text, line)}`);
      });
      for (const line of [1, read.mainLine, read.returnLine + 1]) {
        assert.equal(heapAt(text, line), null, `heapAt(drawingSource(${seed}), ${line}) should be null: line ${line} is not a statement line of main\n${around(text, line)}`);
      }
    }
  });
});
