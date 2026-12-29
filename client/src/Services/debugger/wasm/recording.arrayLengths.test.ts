import { describe, expect, it } from 'vitest';
import {
  CLANG_TIMEOUT,
  outputOf,
  record,
  stepsOf,
  variablesAt,
} from './__tests__/recordingTestKit';

// Variable-length arrays whose length clang doesn't give, gives from the wrong place, or that the
// program got wrong. recording.arrays.test.ts has the others.

describe('recordRun: variable-length arrays without a length it can use', () => {
  it(
    'leaves out arrays whose length clang doesn’t give, rather than show them as empty',
    async () => {
      const source = [
        'int main(void) {', // 1
        '    int n = 3;', // 2
        '    typedef int row[n];', // 3
        '    row one;', // 4
        '    const row two[2] = {};', // 5
        '    one[0] = two[1][0];', // 6
        '    row *same = &one;', // 7
        '    return (*same)[0];', // 8
        '}', // 9
      ].join('\n');

      const recording = await record('unknown.c', source);

      expect(
        Object.keys(variablesAt(recording, 8)),
        'unknown.c line 8: not one (int [n]) or two (2 of them), but still the pointer to one'
      ).toEqual(['n', 'same']);
    },
    CLANG_TIMEOUT
  );

  it(
    'leaves out arrays named by typedef when clang gives them another array’s length',
    async () => {
      // clang says that second's length is wherever first keeps its own, which
      // skip(1) never sets.
      const source = [
        'int skip(int skipped) {', // 1
        '    int n = 3;', // 2
        '    typedef int grid[2][n];', // 3
        '    if (!skipped) {', // 4
        '        grid first;', // 5
        '        first[0][0] = 1;', // 6
        '    }', // 7
        '    grid second;', // 8
        '    second[1][0] = 6;', // 9
        '    return second[1][0];', // 10
        '}', // 11
        'int main(void) {', // 12
        '    return skip(1) - 6;', // 13
        '}', // 14
      ].join('\n');

      const recording = await record('skip.c', source);

      expect(
        Object.keys(variablesAt(recording, 10)),
        'skip.c line 10, in skip(1), which doesn’t declare first: not second, a grid of int [2][n]'
      ).toEqual(['skipped', 'n']);
    },
    CLANG_TIMEOUT
  );

  it(
    'leaves out an array made with typeof when its length is another block’s',
    async () => {
      // clang says that second's length is wherever first keeps its own, which
      // is never set.
      const source = [
        'int main(void) {', // 1
        '    int n = 3;', // 2
        '    int a[2][2][n];', // 3
        '    a[0][0][0] = 1;', // 4
        '    if (n == 1) {', // 5
        '        __typeof__(a[0]) first;', // 6
        '        first[0][0] = 2;', // 7
        '    }', // 8
        '    __typeof__(a[0]) second;', // 9
        '    second[0][0] = 3;', // 10
        '    {', // 11
        '        __typeof__(a) third;', // 12
        '        third[1][0][0] = 4;', // 13
        '        n = third[1][0][0];', // 14
        '    }', // 15
        '    return n - 4;', // 16
        '}', // 17
      ].join('\n');

      const recording = await record('typeof.c', source);
      const variables = variablesAt(recording, 14);

      expect(
        [variables.a, variables.third].map((variable) => variable?.typeName),
        'typeof.c line 14: a[2][2][n], and third, in a block inside a’s, whose type is a’s, with n = 3'
      ).toEqual(['int [2][2][3]', 'int [2][2][3]']);
      expect(
        variables.second === undefined || variables.second.typeName === 'int [2][3]',
        `typeof.c line 14: second is left out, or has its real length, [2][3]; got ${JSON.stringify(variables.second)}`
      ).toBe(true);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t show an outer variable under the name of an array it leaves out',
    async () => {
      const source = [
        'int main(void) {', // 1
        '    int n = 3;', // 2
        '    int a = 7;', // 3
        '    {', // 4
        '        n++;', // 5
        '        typedef int row[n];', // 6
        '        row a;', // 7
        '        a[0] = 10;', // 8
        '        n = a[0];', // 9
        '    }', // 10
        '    return a - 7;', // 11
        '}', // 12
      ].join('\n');

      const recording = await record('hidden.c', source);

      expect(
        [5, 9, 11].map((line) => variablesAt(recording, line).a?.value),
        'hidden.c lines 5, 9 and 11: the int a, nothing while row a hides it, then the int a again'
      ).toEqual([7, undefined, 7]);
    },
    CLANG_TIMEOUT
  );

  it(
    'isn’t held up by a length the program got wrong',
    async () => {
      // -1 becomes 4294967295 nodes, which would take far too long to look through.
      const source = [
        '#include <stdio.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'int main(void) {', // 3
        '    int n = -1;', // 4
        '    struct node nodes[n], *none[n][0];', // 5
        '    printf("%d", (nodes == 0) + (none == 0));', // 6
        '    n = 5;', // 7
        '    return n - 5;', // 8
        '}', // 9
      ].join('\n');

      const recording = await record('wrong.c', source);

      expect(
        { end: recording.end, output: outputOf(recording), steps: stepsOf(recording) },
        'wrong.c: declares nodes[-1] and none[-1][0] on line 5, then runs to the end'
      ).toEqual({
        end: { exitCode: 0 },
        output: '0',
        // clang puts a statement on the closing } of a function that has one of these arrays.
        steps: ['main:4', 'main:5', 'main:6', 'main:7', 'main:8', 'main:9'],
      });
      const { n, nodes } = variablesAt(recording, 7);
      expect(n?.value, 'wrong.c line 7: n, which is still shown').toBe(-1);
      expect(
        nodes?.value,
        'wrong.c line 7: nodes, which doesn’t fit in memory, so can’t be read'
      ).toBe(null);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t build a list for each empty row of an array that takes up no memory',
    async () => {
      const source = [
        'int main(void) {', // 1
        '    int n = 32;', // 2
        '    int none[n][n][n][n][0], some[n][0], zero[n - n];', // 3
        '    return (none == 0) + (some == 0) + (zero == 0);', // 4
        '}', // 5
      ].join('\n');

      const recording = await record('none.c', source);

      const { none, some, zero } = variablesAt(recording, 4);
      expect(
        [none, some, zero].map((variable) => variable?.value),
        'none.c line 4: none and some have rows, with nothing in them to read; zero has no elements'
      ).toEqual([null, null, []]);
    },
    CLANG_TIMEOUT
  );
});
