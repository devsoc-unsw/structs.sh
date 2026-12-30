import { describe, expect, it } from 'vitest';
import {
  CLANG_TIMEOUT,
  declarations,
  heapAt,
  outputOf,
  record,
  variablesAt,
} from './__tests__/recordingTestKit';
import type { Recording } from './recording';

// Variables declared `static` inside a function, which keep their value between calls. They're at a
// fixed address, not in the function's frame, and clang doesn't say which block declares them.

/** The variables' values at every step on `line`. */
const valuesAt = (recording: Recording, line: number) =>
  recording.steps
    .filter((step) => step.line === line)
    .map(({ variables }) =>
      Object.fromEntries(Object.entries(variables).map(([name, { value }]) => [name, value]))
    );

describe('recordRun: static variables inside a function', () => {
  it(
    'shows one after the function’s other variables, with the value it kept from the last call',
    async () => {
      const source = [
        '#include <stdio.h>', // 1
        'int count(int by) {', // 2
        '    static int calls;', // 3
        '    static double total = 0.5;', // 4
        '    int before = calls;', // 5
        '    calls++;', // 6
        '    total += by;', // 7
        '    if (before == 0) printf("0x%x", (unsigned)&total);', // 8
        '    return before;', // 9
        '}', // 10
        'int main(void) {', // 11
        '    count(10);', // 12
        '    count(20);', // 13
        '    return 0;', // 14
        '}', // 15
      ].join('\n');

      const recording = await record('count.c', source);

      expect(
        declarations(variablesAt(recording, 9)),
        'count.c line 9: the parameter, the ordinary variable, then the static ones'
      ).toEqual(['int by', 'int before', 'int calls', 'double total']);
      expect(
        [6, 9].map((line) => valuesAt(recording, line)),
        'count.c lines 6 and 9, in count(10) then count(20)'
      ).toEqual([
        [
          { by: 10, before: 0, calls: 0, total: 0.5 },
          { by: 20, before: 1, calls: 1, total: 10.5 },
        ],
        [
          { by: 10, before: 0, calls: 1, total: 10.5 },
          { by: 20, before: 1, calls: 2, total: 30.5 },
        ],
      ]);
      expect(
        variablesAt(recording, 9).total?.addr,
        'count.c line 9: total’s address, against the one it printed'
      ).toBe(outputOf(recording));
      expect(
        Object.keys(variablesAt(recording, 13)),
        'count.c line 13, in main: none of count’s variables'
      ).toEqual([]);
    },
    CLANG_TIMEOUT
  );

  it(
    'shows arrays, structs and text, and the heap that a static pointer reaches',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'int push(int value) {', // 3
        '    static struct node *head;', // 4
        '    static struct node ends[2] = {{1, 0}, {2, 0}};', // 5
        '    static char word[] = "hi";', // 6
        '    struct node *made = malloc(sizeof(struct node));', // 7
        '    *made = (struct node){value, head};', // 8
        '    head = made;', // 9
        '    made = 0;', // 10
        '    return ends[0].value + word[0];', // 11
        '}', // 12
        'int main(void) {', // 13
        '    push(5);', // 14
        '    return 0;', // 15
        '}', // 16
      ].join('\n');

      const recording = await record('push.c', source);

      const { head, ends, word } = variablesAt(recording, 11);
      expect({ head, ends, word }, 'push.c line 11, in push(5)').toMatchObject({
        head: { typeName: 'struct node *', value: expect.stringMatching(/^0x\w{2,}$/) },
        ends: {
          typeName: 'struct node [2]',
          value: [
            { value: 1, next: '0x0' },
            { value: 2, next: '0x0' },
          ],
        },
        word: { typeName: 'char [3]', value: '"hi"' },
      });
      expect(heapAt(recording, 11), 'push.c line 11: the node that only head points to').toEqual([
        'struct node {"value":5,"next":"0x0"}',
      ]);
      expect(
        Object.keys(recording.steps.find(({ line }) => line === 11)!.heap),
        'push.c line 11: that node’s address, which is head’s value'
      ).toEqual([head?.value]);
    },
    CLANG_TIMEOUT
  );

  it(
    'shows the variable that hides a static one of the same name',
    async () => {
      const source = [
        'int hide(void) {', // 1
        '    static int n = 1;', // 2
        '    n++;', // 3
        '    {', // 4
        '        int n = 50;', // 5
        '        n++;', // 6
        '    }', // 7
        '    return n;', // 8
        '}', // 9
        'int main(void) {', // 10
        '    return hide() - 2;', // 11
        '}', // 12
      ].join('\n');

      const recording = await record('hide.c', source);

      expect(
        [3, 6, 8].map((line) => variablesAt(recording, line).n?.value),
        'hide.c lines 3, 6 and 8: the static n, the n that hides it in the block, then the static n'
      ).toEqual([1, 50, 2]);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t show a block’s static variable in place of the function’s own variable',
    async () => {
      const source = [
        'int own(int n) {', // 1
        '    int kept = 7;', // 2
        '    if (n > 100) {', // 3
        '        static int n = 1, kept = 2;', // 4
        '        n += kept;', // 5
        '    }', // 6
        '    return n + kept;', // 7
        '}', // 8
        'int main(void) {', // 9
        '    return own(4) - 11;', // 10
        '}', // 11
      ].join('\n');

      const recording = await record('own.c', source);

      expect(
        valuesAt(recording, 7),
        'own.c line 7, in own(4): its parameter n and variable kept, not the static ones in the if'
      ).toEqual([{ n: 4, kept: 7 }]);
    },
    CLANG_TIMEOUT
  );

  it(
    'keeps a block static inside its block, even when another call skips it',
    async () => {
      const recording = await record(
        'block.c',
        [
          'int mode = 1;',
          'int f(int take) {',
          '    if (take) {',
          '        static int mode = 9;',
          '        mode++;',
          '    }',
          '    return mode;',
          '}',
          'int main(void) { f(1); return f(0); }',
        ].join('\n')
      );
      expect(valuesAt(recording, 5), 'block.c line 5: the block owns mode').toEqual([
        { take: 1, mode: 9 },
      ]);
      expect(
        valuesAt(recording, 7),
        'block.c line 7: neither call should show the hidden static for the global'
      ).toEqual([{ take: 1 }, { take: 0 }]);
    },
    CLANG_TIMEOUT
  );

  it(
    'shows an inner static over a struct parameter only inside the block',
    async () => {
      const recording = await record(
        'shadow.c',
        [
          'struct pair { int x, y; };',
          'int f(struct pair p) {',
          '    p.x++;',
          '    { static int p = 7;',
          '      p++;',
          '    }',
          '    return p.x;',
          '}',
          'int main(void) { return f((struct pair){3, 4}); }',
        ].join('\n')
      );
      expect(
        [5, 7].map((line) => variablesAt(recording, line).p?.value),
        'shadow.c: static int p on line 5, then the parameter again on line 7'
      ).toEqual([7, { x: 4, y: 4 }]);
    },
    CLANG_TIMEOUT
  );

  it(
    'leaves out static variables that share a name, as it can’t tell which one is meant',
    async () => {
      const source = [
        'int pick(int first) {', // 1
        '    static int seen;', // 2
        '    seen++;', // 3
        '    if (first) {', // 4
        '        static int calls = 10;', // 5
        '        return ++calls;', // 6
        '    } else {', // 7
        '        static int calls = 20;', // 8
        '        return ++calls;', // 9
        '    }', // 10
        '}', // 11
        'int main(void) {', // 12
        '    return pick(1) + pick(0) - 32;', // 13
        '}', // 14
      ].join('\n');

      const recording = await record('pick.c', source);

      expect(
        [6, 9].map((line) => valuesAt(recording, line)),
        'pick.c lines 6 and 9: two static variables called calls, so neither, but still seen'
      ).toEqual([[{ first: 1, seen: 1 }], [{ first: 0, seen: 2 }]]);
    },
    CLANG_TIMEOUT
  );

  it(
    'leaves out one the function never uses, which isn’t in the program',
    async () => {
      const source = [
        'int main(void) {', // 1
        '    static int never = 5;', // 2
        '    static int used = 6;', // 3
        '    return used - 6;', // 4
        '}', // 5
      ].join('\n');

      const recording = await record('never.c', source);

      expect(valuesAt(recording, 4), 'never.c line 4: used, and not never').toEqual([{ used: 6 }]);
    },
    CLANG_TIMEOUT
  );

  it(
    'stays fast with a large static array of structs that hold no pointers',
    async () => {
      const source = [
        'struct point { int x, y; };', // 1
        'int main(void) {', // 2
        '    static struct point grid[50000];', // 3
        '    for (int i = 0; i < 1000; i++) {', // 4
        '        grid[i].x = i;', // 5
        '    }', // 6
        '    return grid[7].x;', // 7
        '}', // 8
      ].join('\n');

      // Looking through the whole array for pointers at every step takes over 30 seconds.
      const { end, steps } = await record('grid.c', source, { timeLimitMs: 5_000 });

      expect(end, `grid.c: how it ended, after ${steps.length} steps in at most 5 seconds`).toEqual(
        {
          exitCode: 7,
        }
      );
    },
    CLANG_TIMEOUT
  );
});
