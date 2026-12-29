import { describe, expect, it } from 'vitest';
import { toProgramState } from '@/Services/debugger/formatRecording';
import { CLANG_TIMEOUT, record } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { DataStructureType, UserAnnotation } from '../../../Types/annotationType';
import { HeapValue, INITIAL_PROGRAM_STATE } from '../../../Types/programState';
import { LinkedListParser } from './linkedListParser';

/** Draws lists of `typeName`, which has an int called `value` and a pointer `next`. */
const drawing = (typeName: `struct ${string}`, value = 'value'): UserAnnotation => ({
  typeAnnotation: {
    [typeName]: {
      typeName,
      type: DataStructureType.LinkedList,
      value: { typeName: 'int', name: value },
      next: { typeName: `${typeName} *`, name: 'next' },
    },
  },
  stackAnnotation: {},
});

/** What the drawing labels its nodes at the first step on `line`. */
const labelsAt = async (
  name: string,
  source: string[],
  line: number,
  annotation: UserAnnotation
) => {
  const code = source.join('\n');
  const { steps } = await record(name, code);
  const step = steps.find((taken) => taken.line === line)!;
  const state = toProgramState({ name, code }, step);
  const drawn = new LinkedListParser().parseState(state, annotation);
  return drawn?.nodes.map(({ label }) => label).sort();
};

describe('LinkedListParser: a struct at the start of another', () => {
  it(
    'draws the nodes that other structs start with, whichever a variable points to',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct item { struct node node; int count; };', // 3
        'int main(void) {', // 4
        '    struct item *last = calloc(1, sizeof(struct item));', // 5
        '    last->node.value = 2;', // 6
        '    struct item *first = calloc(1, sizeof(struct item));', // 7
        '    first->node = (struct node){1, &last->node};', // 8
        '    last = NULL;', // 9
        '    struct node *now = first->node.next;', // 10
        '    return now->value - 2;', // 11
        '}', // 12
      ];

      expect(
        await labelsAt('items.c', source, 11, drawing('struct node')),
        'items.c line 11: the nodes of both items, though first points to an item and now to a node'
      ).toEqual(['1', '2']);
    },
    CLANG_TIMEOUT
  );

  it(
    'keeps drawing a node while a variable points to the struct it starts with',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int first, second; };', // 2
        'struct node { struct pair pair; int value; struct node *next; };', // 3
        'int main(void) {', // 4
        '    struct node *last = calloc(1, sizeof(struct node));', // 5
        '    last->value = 2;', // 6
        '    struct node *first = calloc(1, sizeof(struct node));', // 7
        '    *first = (struct node){{8, 9}, 1, last};', // 8
        '    struct pair *pair = &first->pair;', // 9
        '    return pair->first - 8;', // 10
        '}', // 11
      ];

      expect(
        await labelsAt('pairs.c', source, 10, drawing('struct node')),
        'pairs.c line 10: both nodes, though pair points to the start of the first'
      ).toEqual(['1', '2']);
    },
    CLANG_TIMEOUT
  );

  it(
    'draws a node at the start of arrays and structs inside a struct',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct row { struct node nodes[1][2]; };', // 3
        'struct grid { struct row rows[2]; int size; };', // 4
        'int main(void) {', // 5
        '    struct grid *grid = calloc(1, sizeof(struct grid));', // 6
        '    struct node *nodes = grid->rows[0].nodes[0];', // 7
        '    nodes[0] = (struct node){1, &nodes[1]};', // 8
        '    nodes[1].value = 2;', // 9
        '    nodes = NULL;', // 10
        '    return grid->size;', // 11
        '}', // 12
      ];

      expect(
        await labelsAt('nested.c', source, 11, drawing('struct node')),
        'nested.c line 11: the first node, which starts the grid, and those with addresses of their own'
      ).toEqual(['0', '0', '1', '2']);
    },
    CLANG_TIMEOUT
  );

  it(
    'skips a different struct with the same name as the nodes',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'int main(void) {', // 3
        '    struct node *node = calloc(1, sizeof(struct node));', // 4
        '    node->value = 12;', // 5
        '    {', // 6
        '        struct node { int other; };', // 7
        '        struct box { struct node node; int count; };', // 8
        '        struct box *box = calloc(1, sizeof(struct box));', // 9
        '        return box->count;', // 10
        '    }', // 11
        '}', // 12
      ];

      expect(
        await labelsAt('shadow.c', source, 10, drawing('struct node')),
        'shadow.c line 10: only the node that has a value and a next'
      ).toEqual(['12']);
    },
    CLANG_TIMEOUT
  );

  it('reads nothing from a heap entry that isn’t a node and starts with no other struct', () => {
    let read = 0;
    const point = {
      addr: '0x2000',
      typeName: 'struct point',
      get value() {
        read += 1;
        return { x: { typeName: 'int', value: 1 }, y: { typeName: 'int', value: 2 } };
      },
    };
    const node = {
      addr: '0x1000',
      typeName: 'struct node',
      value: {
        value: { typeName: 'int', value: 12 },
        next: { typeName: 'struct node *', value: '0x0' },
      },
    } as unknown as HeapValue;

    const drawn = new LinkedListParser().parseState(
      { ...INITIAL_PROGRAM_STATE, heap: { '0x1000': node, '0x2000': point as HeapValue } },
      drawing('struct node')
    );

    expect(
      drawn?.nodes.map(({ label }) => label),
      'a node and a point on the heap: only the node is drawn'
    ).toEqual(['12']);
    expect(read, 'times the fields of the point were read, which is slow for a large array').toBe(
      0
    );
  });

  it(
    'draws the nodes at the start of every struct in a table of pointers',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct item { struct node node; int count; };', // 3
        'int main(void) {', // 4
        '    struct item **table = calloc(3, sizeof(struct item *));', // 5
        '    for (int i = 0; i < 3; i++) {', // 6
        '        table[i] = calloc(1, sizeof(struct item));', // 7
        '        table[i]->node.value = i;', // 8
        '    }', // 9
        '    return table[0]->count;', // 10
        '}', // 11
      ];

      expect(
        await labelsAt('table.c', source, 10, drawing('struct node')),
        'table.c line 10: the node of every item, not only the first in the table'
      ).toEqual(['0', '1', '2']);
    },
    CLANG_TIMEOUT
  );

  it(
    'skips a struct with the same fields as the nodes, but another name',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct ends { int value; struct node *next; };', // 3
        'struct box { struct ends ends; int count; };', // 4
        'int main(void) {', // 5
        '    struct node *node = calloc(1, sizeof(struct node));', // 6
        '    node->value = 12;', // 7
        '    struct box *box = calloc(1, sizeof(struct box));', // 8
        '    return box->count;', // 9
        '}', // 10
      ];

      expect(
        await labelsAt('ends.c', source, 9, drawing('struct node')),
        'ends.c line 9: only the node, not the ends of the box, though they have a value and a next'
      ).toEqual(['12']);
    },
    CLANG_TIMEOUT
  );

  it(
    'draws the outer list when its nodes start with a node of another list',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct cell { int value; struct cell *next; };', // 2
        'struct row { struct cell first; int id; struct row *next; };', // 3
        'int main(void) {', // 4
        '    struct row *top = calloc(1, sizeof(struct row));', // 5
        '    top->first.value = 10;', // 6
        '    top->next = calloc(1, sizeof(struct row));', // 7
        '    top->next->id = 1;', // 8
        '    top->next->first.value = 20;', // 9
        '    return 0;', // 10
        '}', // 11
      ];
      const both = {
        typeAnnotation: {
          ...drawing('struct row', 'id').typeAnnotation,
          ...drawing('struct cell').typeAnnotation,
        },
        stackAnnotation: {},
      };

      expect(
        await labelsAt('rows.c', source, 10, both),
        'rows.c line 10, with both drawn as lists: each row’s id, not its first cell’s value'
      ).toEqual(['0', '1']);
      expect(
        await labelsAt('rows.c', source, 10, drawing('struct cell')),
        'rows.c line 10, with only the cells drawn as a list: each row’s first cell'
      ).toEqual(['10', '20']);
    },
    CLANG_TIMEOUT
  );
});
