import { describe, expect, it } from 'vitest';
import {
  CLANG_TIMEOUT,
  declarations,
  heapAt,
  outputOf,
  record,
  stepsOf,
  variablesAt,
} from './__tests__/recordingTestKit';
import type { Recording } from './recording';

// Variable-length arrays, such as `int a[n]`. Their length is only known as the program runs, and
// they aren't at a fixed place in the frame.

/** "typeName name = value" for each variable at every step on `line`. */
const everyTimeAt = (recording: Recording, line: number) =>
  recording.steps
    .filter((step) => step.line === line)
    .map((step) =>
      Object.entries(step.variables).map(
        ([name, { typeName, value }]) => `${typeName} ${name} = ${JSON.stringify(value)}`
      )
    );

describe('recordRun: variable-length arrays', () => {
  it(
    'shows one from the statement after it’s declared, with its length and elements',
    async () => {
      const source = [
        'int fill(int n) {', // 1
        '    int before = 1;', // 2
        '    int a[n];', // 3
        '    for (int i = 0; i < n; i++) a[i] = 0;', // 4
        '    a[1] = 7;', // 5
        '    a[n - 1] = 9;', // 6
        '    return a[1];', // 7
        '}', // 8
        'int main(void) {', // 9
        '    return fill(4) - 7;', // 10
        '}', // 11
      ].join('\n');

      const recording = await record('fill.c', source);

      expect(
        [2, 3].map((line) => declarations(variablesAt(recording, line))),
        'fill.c lines 2 and 3, in fill(4): no a yet, as it’s only set aside on line 3'
      ).toEqual([
        ['int n', 'int before'],
        ['int n', 'int before'],
      ]);
      expect(
        [5, 6, 7].map((line) => everyTimeAt(recording, line)),
        `fill.c lines 5, 6 and 7, in fill(4) (steps: ${stepsOf(recording).join(', ')})`
      ).toEqual([
        [['int n = 4', 'int before = 1', 'int [4] a = [0,0,0,0]']],
        [['int n = 4', 'int before = 1', 'int [4] a = [0,7,0,0]']],
        [['int n = 4', 'int before = 1', 'int [4] a = [0,7,0,9]']],
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'gives its address as the program has it',
    async () => {
      const source = [
        '#include <stdio.h>', // 1
        'int main(void) {', // 2
        '    int n = 3;', // 3
        '    int first[n], second[n + 1];', // 4
        '    first[0] = second[0] = 0;', // 5
        '    printf("0x%x 0x%x", (unsigned)first, (unsigned)second);', // 6
        '    return 0;', // 7
        '}', // 8
      ].join('\n');

      const recording = await record('addresses.c', source);
      const { first, second } = variablesAt(recording, 7);

      expect(
        `${first?.addr} ${second?.addr}`,
        'addresses.c line 7: first and second’s addresses, against the ones it printed'
      ).toBe(outputOf(recording));
      expect(
        [first?.typeName, second?.typeName],
        'addresses.c line 7: first[n] and second[n + 1]’s types, with n = 3'
      ).toEqual(['int [3]', 'int [4]']);
    },
    CLANG_TIMEOUT
  );

  it(
    'keeps the length it was declared with, when the variable that gave it changes',
    async () => {
      const source = [
        'int main(void) {', // 1
        '    int n = 2;', // 2
        '    int a[n];', // 3
        '    a[0] = a[1] = 5;', // 4
        '    n = 10;', // 5
        '    return a[0] - 5;', // 6
        '}', // 7
      ].join('\n');

      const recording = await record('changed.c', source);

      expect(everyTimeAt(recording, 6), 'changed.c line 6: a[2], once n is 10').toEqual([
        ['int n = 10', 'int [2] a = [5,5]'],
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'gives each pass of a loop its own length, and none before it’s declared',
    async () => {
      const source = [
        'int main(void) {', // 1
        '    int total = 0;', // 2
        '    for (int i = 1; i <= 3; i++) {', // 3
        '        total++;', // 4
        '        int row[i];', // 5
        '        for (int j = 0; j < i; j++) row[j] = i;', // 6
        '        total += row[0];', // 7
        '    }', // 8
        '    return total - 9;', // 9
        '}', // 10
      ].join('\n');

      const recording = await record('rows.c', source);

      expect(
        everyTimeAt(recording, 7),
        'rows.c line 7, each time around: row[i], filled with i'
      ).toEqual([
        ['int [1] row = [1]', 'int i = 1', 'int total = 1'],
        ['int [2] row = [2,2]', 'int i = 2', 'int total = 3'],
        ['int [3] row = [3,3,3]', 'int i = 3', 'int total = 6'],
      ]);
      expect(
        everyTimeAt(recording, 4),
        'rows.c line 4, each time around: before row is declared, so without the last one’s'
      ).toEqual([
        ['int i = 1', 'int total = 0'],
        ['int i = 2', 'int total = 2'],
        ['int i = 3', 'int total = 5'],
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'shows every dimension, whichever ones vary',
    async () => {
      const source = [
        'int main(void) {', // 1
        '    int rows = 2, columns = 3;', // 2
        '    int both[rows][columns], first[rows][2], last[2][rows];', // 3
        '    for (int i = 0; i < 2; i++) {', // 4
        '        for (int j = 0; j < 3; j++) both[i][j] = 10 * i + j;', // 5
        '        for (int j = 0; j < 2; j++) first[i][j] = last[j][i] = 10 * i + j;', // 6
        '    }', // 7
        '    return both[0][0] + first[0][0] + last[0][0];', // 8
        '}', // 9
      ].join('\n');

      const recording = await record('grid.c', source);

      const { both, first, last } = variablesAt(recording, 8);
      expect(
        { both, first, last },
        'grid.c line 8: both[rows][columns], first[rows][2] and last[2][rows], with 2 rows and 3 columns'
      ).toMatchObject({
        both: {
          typeName: 'int [2][3]',
          value: [
            [0, 1, 2],
            [10, 11, 12],
          ],
        },
        first: {
          typeName: 'int [2][2]',
          value: [
            [0, 1],
            [10, 11],
          ],
        },
        last: {
          typeName: 'int [2][2]',
          value: [
            [0, 10],
            [1, 11],
          ],
        },
      });
    },
    CLANG_TIMEOUT
  );

  it(
    'shows text, and elements whose type is an array named by typedef',
    async () => {
      const source = [
        '#include <string.h>', // 1
        'typedef int pair[2];', // 2
        'int main(void) {', // 3
        '    int n = 3;', // 4
        '    char word[n + 1];', // 5
        '    pair pairs[n];', // 6
        '    const char *hi = "hi!";', // 7
        '    strcpy(word, hi);', // 8
        '    for (int i = 0; i < n; i++) pairs[i][0] = pairs[i][1] = i;', // 9
        '    return pairs[0][0];', // 10
        '}', // 11
      ].join('\n');

      const recording = await record('named.c', source);

      const { word, pairs } = variablesAt(recording, 10);
      expect(
        { word, pairs },
        'named.c line 10: word[n + 1] and pairs[n], with n = 3'
      ).toMatchObject({
        word: { typeName: 'char [4]', value: '"hi!"' },
        pairs: {
          typeName: 'pair [3]',
          value: [
            [0, 0],
            [1, 1],
            [2, 2],
          ],
        },
      });
    },
    CLANG_TIMEOUT
  );

  it(
    'lists them in the order they’re declared, among the other variables',
    async () => {
      const source = [
        'int sum(int n) {', // 1
        '    int a[n];', // 2
        '    int x = 3;', // 3
        '    int b[n + 1];', // 4
        '    int y = 4;', // 5
        '    a[0] = b[0] = x;', // 6
        '    return a[0] + b[0] + y;', // 7
        '}', // 8
        'int main(void) {', // 9
        '    return sum(2) - 10;', // 10
        '}', // 11
      ].join('\n');

      const recording = await record('order.c', source);

      expect(
        declarations(variablesAt(recording, 7)),
        'order.c line 7, in sum(2): in the order of lines 1 to 5'
      ).toEqual(['int n', 'int [2] a', 'int x', 'int [3] b', 'int y']);
    },
    CLANG_TIMEOUT
  );

  it(
    'leaves the order alone in a function without one, whatever #line says',
    async () => {
      const source = [
        'int main(void) {', // 1
        '    int first = 1;', // 2
        '    int second = 2;', // 3
        '#line 1',
        '    int third = 3;', // 1 again
        '    return first + second - third;', // 2 again
        '}',
      ].join('\n');

      const recording = await record('line.c', source);

      expect(
        declarations(recording.steps.at(-1)!.variables),
        'line.c’s last step: in the order they’re declared, though third is on “line 1”'
      ).toEqual(['int first', 'int second', 'int third']);
    },
    CLANG_TIMEOUT
  );

  it(
    'shows each call’s own while a function calls itself, and the heap that callers’ reach',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'int down(int n) {', // 3
        '    if (n == 0) return 0;', // 4
        '    struct node *made[n];', // 5
        '    for (int i = 0; i < n; i++) made[i] = 0;', // 6
        '    made[n - 1] = calloc(1, sizeof(struct node));', // 7
        '    made[n - 1]->value = n;', // 8
        '    int below = down(n - 1);', // 9
        '    free(made[n - 1]);', // 10
        '    return below + 1;', // 11
        '}', // 12
        'int main(void) {', // 13
        '    return down(3) - 3;', // 14
        '}', // 15
      ].join('\n');

      const recording = await record('down.c', source);

      expect(
        recording.steps.filter(({ line }) => line === 9).map(({ variables }) => variables.made),
        'down.c line 9, in down(3), down(2) and down(1): made[n]'
      ).toMatchObject([
        {
          typeName: 'struct node *[3]',
          value: ['0x0', '0x0', expect.stringMatching(/^0x\w{2,}$/)],
        },
        { typeName: 'struct node *[2]', value: ['0x0', expect.stringMatching(/^0x\w{2,}$/)] },
        { typeName: 'struct node *[1]', value: [expect.stringMatching(/^0x\w{2,}$/)] },
      ]);
      const deepest = recording.steps.find(({ line, depth }) => line === 4 && depth === 4);
      expect(
        Object.values(deepest?.heap ?? {}).map(({ value }) => value.value.value),
        'down.c line 4, in down(0): the values of the nodes that its three callers’ arrays point to'
      ).toEqual(expect.arrayContaining([1, 2, 3]));
    },
    CLANG_TIMEOUT
  );

  it(
    'shows what only a caller’s array points to, while a function it called runs',
    async () => {
      // store doesn't know it's given a node, so the first step where a
      // variable reaches it is in look, through main's array.
      const source = [
        '#include <stdlib.h>', // 1
        '#include <string.h>', // 2
        'struct node { int value; struct node *next; };', // 3
        'void store(void *slot, void *made) {', // 4
        '    memcpy(slot, &made, sizeof made);', // 5
        '}', // 6
        'int look(void) {', // 7
        '    return 0;', // 8
        '}', // 9
        'int main(void) {', // 10
        '    int n = 2;', // 11
        '    struct node *slots[n];', // 12
        '    memset(slots, 0, sizeof slots);', // 13
        '    return store(&slots[1], calloc(1, sizeof(struct node))), look();', // 14
        '}', // 15
      ].join('\n');

      const recording = await record('store.c', source);

      expect(
        heapAt(recording, 8),
        'store.c line 8, in look: the node that slots[1] in main points to'
      ).toEqual(['struct node {"value":0,"next":"0x0"}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'follows the pointers in an array of structs to the heap',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'int main(void) {', // 3
        '    int n = 2;', // 4
        '    struct node heads[n];', // 5
        '    for (int i = 0; i < n; i++) heads[i] = (struct node){i, 0};', // 6
        '    heads[1].next = calloc(1, sizeof(struct node));', // 7
        '    heads[1].next->value = 8;', // 8
        '    return heads[0].value;', // 9
        '}', // 10
      ].join('\n');

      const recording = await record('heads.c', source);

      expect(
        variablesAt(recording, 9).heads,
        'heads.c line 9: heads[2], the second one pointing to the heap'
      ).toMatchObject({
        typeName: 'struct node [2]',
        value: [
          { value: 0, next: '0x0' },
          { value: 1, next: expect.stringMatching(/^0x\w{2,}$/) },
        ],
      });
      expect(heapAt(recording, 9), 'heads.c line 9: the node heads[1].next points to').toEqual([
        'struct node {"value":8,"next":"0x0"}',
      ]);
    },
    CLANG_TIMEOUT
  );
});
