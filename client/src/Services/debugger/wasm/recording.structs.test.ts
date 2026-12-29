import { describe, expect, it } from 'vitest';
import {
  CLANG_TIMEOUT,
  heapAt,
  outputOf,
  record,
  stepsOf,
  UNINITIALISED_INT,
  variablesAt,
} from './__tests__/recordingTestKit';

// Structs a function is passed by value, or builds and returns. A caller sets aside
// the memory for these, so they aren't in the function's own frame by default.

const NODE = 'struct node { int value; struct node *next; };'; // line 1 of each program

describe('recordRun: structs passed and returned by value', () => {
  it(
    'shows a struct passed by value, as the call changes its own copy',
    async () => {
      const source = [
        NODE, // 1
        'int bump(int by, struct node n, int times) {', // 2
        '    n.value += by * times;', // 3
        '    return n.value;', // 4
        '}', // 5
        'int main(void) {', // 6
        '    struct node first = {5, 0};', // 7
        '    int bumped = bump(2, first, 10);', // 8
        '    return bumped - first.value;', // 9
        '}', // 10
      ].join('\n');

      const recording = await record('bump.c', source);
      const [before, after] = [variablesAt(recording, 3), variablesAt(recording, 4)];

      expect(
        Object.entries(before).map(([name, { typeName }]) => `${typeName} ${name}`),
        'bump.c line 3, in bump(2, first, 10): every parameter, in order'
      ).toEqual(['int by', 'struct node n', 'int times']);
      expect(before.n.value, 'bump.c line 3: n, a copy of first').toEqual({
        value: 5,
        next: '0x0',
      });
      expect(after.n.value, 'bump.c line 4: n once n.value += 2 * 10').toEqual({
        value: 25,
        next: '0x0',
      });
      expect(after.n.addr, 'bump.c line 4: n’s address, the same as on line 3').toBe(before.n.addr);
      const { first } = variablesAt(recording, 9);
      expect(first.value, 'bump.c line 9: first, which bump’s copy leaves alone').toEqual({
        value: 5,
        next: '0x0',
      });
      expect(before.n.addr, 'bump.c line 3: n’s address, not first’s').not.toBe(first.addr);
    },
    CLANG_TIMEOUT
  );

  it(
    'shows a struct a function builds and returns, as it fills in',
    async () => {
      const source = [
        NODE, // 1
        'struct node make(int value) {', // 2
        '    struct node made;', // 3
        '    made.value = value;', // 4
        '    made.next = 0;', // 5
        '    return made;', // 6
        '}', // 7
        'int main(void) {', // 8
        '    struct node n = make(7);', // 9
        '    return n.value;', // 10
        '}', // 11
      ].join('\n');

      const recording = await record('make.c', source);

      expect(
        [4, 5, 6].map((line) => variablesAt(recording, line).made?.value),
        `make.c: made on lines 4, 5 and 6 of make(7), uninitialised to start with (steps: ${stepsOf(recording).join(', ')})`
      ).toEqual([
        { value: UNINITIALISED_INT, next: '0xaaaaaaaa' },
        { value: 7, next: '0xaaaaaaaa' },
        { value: 7, next: '0x0' },
      ]);
      expect(variablesAt(recording, 6).made?.typeName, 'make.c line 6: made’s type').toBe(
        'struct node'
      );
    },
    CLANG_TIMEOUT
  );

  it(
    'shows a struct a function returns, when it’s declared after a loop',
    async () => {
      const source = [
        NODE, // 1
        'struct node total(int count) {', // 2
        '    int sum = 0;', // 3
        '    for (int i = 1; i <= count; i++) sum += i;', // 4
        '    struct node made;', // 5
        '    made.value = sum;', // 6
        '    if (sum > 5) made.next = 0;', // 7
        '    return made;', // 8
        '}', // 9
        'int main(void) {', // 10
        '    return total(3).value;', // 11
        '}', // 12
      ].join('\n');

      const { made } = variablesAt(await record('total.c', source), 8);

      expect(made?.value, 'total.c line 8: made, in total(3)').toEqual({ value: 6, next: '0x0' });
    },
    CLANG_TIMEOUT
  );

  it(
    'keeps each call’s struct apart in recursion',
    async () => {
      const source = [
        NODE, // 1
        'int count(struct node n) {', // 2
        '    if (n.value == 0) return 0;', // 3
        '    struct node less = {n.value - 1, 0};', // 4
        '    int rest = count(less);', // 5
        '    return rest + n.value;', // 6
        '}', // 7
        'int main(void) {', // 8
        '    struct node n = {3, 0};', // 9
        '    return count(n);', // 10
        '}', // 11
      ].join('\n');

      const recording = await record('count.c', source);
      const valuesOn = (line: number) =>
        recording.steps
          .filter((step) => step.line === line)
          .map(({ depth, variables }) => ({
            depth,
            n: (variables.n?.value as { value: number } | undefined)?.value,
          }));

      expect(valuesOn(3), 'count.c line 3: n.value as each call to count starts').toEqual([
        { depth: 1, n: 3 },
        { depth: 2, n: 2 },
        { depth: 3, n: 1 },
        { depth: 4, n: 0 },
      ]);
      expect(
        valuesOn(6),
        'count.c line 6: n.value once the call count made returned, innermost first'
      ).toEqual([
        { depth: 3, n: 1 },
        { depth: 2, n: 2 },
        { depth: 1, n: 3 },
      ]);
      expect(recording.end, 'count.c: how it ended, returning 3 + 2 + 1').toEqual({ exitCode: 6 });
    },
    CLANG_TIMEOUT
  );

  it(
    'shows the heap that a struct passed by value points to',
    async () => {
      // No other variable points to the node, before or after.
      const source = [
        '#include <stdlib.h>', // 1
        NODE, // 2
        'int second(struct node n) {', // 3
        '    return n.next->value;', // 4
        '}', // 5
        'int main(void) {', // 6
        '    return second((struct node) {1, calloc(1, sizeof(struct node))});', // 7
        '}', // 8
      ].join('\n');

      expect(
        heapAt(await record('second.c', source), 4),
        'second.c line 4: the zeroed node that only n.next points to'
      ).toEqual(['struct node {"value":0,"next":"0x0"}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'still shows a struct passed by value when the program waits after a call returns',
    async () => {
      const source = [
        '#include <stdio.h>', // 1
        NODE, // 2
        'int slot(void) {', // 3
        '    return 0;', // 4
        '}', // 5
        'int add(struct node n) {', // 6
        '    int typed[1];', // 7
        '    scanf("%d", &typed[slot()]);', // 8
        '    return typed[0] + n.value;', // 9
        '}', // 10
        'int main(void) {', // 11
        '    return add((struct node) {5, 0});', // 12
        '}', // 13
      ].join('\n');

      const { end } = await record('add.c', source, { input: { text: '', eof: false } });
      const at = 'waitingForInput' in end ? end.at : undefined;

      expect(
        [at?.function, at?.line, at?.variables.n?.value],
        `add.c, waiting for input on line 8 once slot returned: where it is, and n (it ended with ${JSON.stringify(end)})`
      ).toEqual(['add', 8, { value: 5, next: '0x0' }]);
    },
    CLANG_TIMEOUT
  );

  it(
    'has room for a large struct in the function that returns it and in its caller',
    async () => {
      const source = [
        '#include <stdio.h>', // 1
        'struct board { char cells[40000]; };', // 2
        'struct board make(void) {', // 3
        '    struct board made = {0};', // 4
        "    made.cells[0] = 'x';", // 5
        '    return made;', // 6
        '}', // 7
        'int main(void) {', // 8
        '    struct board board = make();', // 9
        '    putchar(board.cells[0]);', // 10
        '    return 0;', // 11
        '}', // 12
      ].join('\n');

      const recording = await record('board.c', source);

      expect(
        [outputOf(recording), recording.end],
        'board.c, with a 40,000-byte struct: what it printed, and how it ended'
      ).toEqual(['x', { exitCode: 0 }]);
    },
    CLANG_TIMEOUT
  );

  it(
    'shows unions, typedefs and one-field structs passed by value',
    async () => {
      const source = [
        'typedef struct { int x, y; } Point;', // 1
        'union number { long long whole; double real; };', // 2
        'struct one { int only; };', // 3
        'int all(Point p, union number u, struct one o, const Point c) {', // 4
        '    return p.x + u.whole + o.only + c.y;', // 5
        '}', // 6
        'int main(void) {', // 7
        '    return all((Point) {1, 2}, (union number) {3}, (struct one) {4}, (Point) {5, 6});', // 8
        '}', // 9
      ].join('\n');

      const { p, u, o, c } = variablesAt(await record('all.c', source), 5);

      expect([p?.typeName, p?.value], 'all.c line 5: p').toEqual(['Point', { x: 1, y: 2 }]);
      expect([u?.typeName, u?.value], 'all.c line 5: u, set to the whole number 3').toEqual([
        'union number',
        { whole: 3, real: expect.any(Number) },
      ]);
      expect([o?.typeName, o?.value], 'all.c line 5: o').toEqual(['struct one', { only: 4 }]);
      expect([c?.typeName, c?.value], 'all.c line 5: c').toEqual(['const Point', { x: 5, y: 6 }]);
    },
    CLANG_TIMEOUT
  );
});
