import { describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT, heapAt, outputOf, record, variablesAt } from './__tests__/recordingTestKit';

// A JavaScript number can't hold every whole number past 2 ** 53, so these are given as text.

describe('recordRun: whole numbers too large for a JavaScript number', () => {
  it(
    'gives every digit of one, as the program prints it',
    async () => {
      const source = [
        '#include <limits.h>', // 1
        '#include <stdio.h>', // 2
        'int main(void) {', // 3
        '    long long above = 9007199254740993, below = -9007199254740993;', // 4
        '    long long most = LLONG_MAX, least = LLONG_MIN;', // 5
        '    unsigned long long largest = ULLONG_MAX;', // 6
        '    printf("%lld %lld %lld %lld %llu", above, below, most, least, largest);', // 7
        '    return 0;', // 8
        '}', // 9
      ].join('\n');

      const recording = await record('large.c', source);

      const { above, below, most, least, largest } = variablesAt(recording, 8);
      const values = [above, below, most, least, largest].map((variable) => variable?.value);
      expect(
        values,
        'large.c line 8: 2 ** 53 + 1, minus that, and the ends of long long and unsigned long long'
      ).toEqual(outputOf(recording).split(' '));
    },
    CLANG_TIMEOUT
  );

  it(
    'still gives a number for one that fits, up to 2 ** 53 - 1',
    async () => {
      const source = [
        'int main(void) {', // 1
        '    long long most = 9007199254740991, least = -9007199254740991, small = -1;', // 2
        '    unsigned long long next = 9007199254740992;', // 3
        '    double decimal = 9007199254740993.0 * 1024;', // 4
        '    return most + least + small + next + decimal > 0;', // 5
        '}', // 6
      ].join('\n');

      const recording = await record('fits.c', source);

      const { most, least, small, next, decimal } = variablesAt(recording, 5);
      expect(
        [most, least, small, next, decimal].map((variable) => variable?.value),
        'fits.c line 5: numbers up to 2 ** 53 - 1, 2 ** 53 as text, and a double as a number'
      ).toEqual([
        9007199254740991,
        -9007199254740991,
        -1,
        '9007199254740992',
        9007199254740992 * 1024,
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'gives every digit in arrays, structs, bit-fields and enums, and on the heap',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'enum far { NEAR = 1, FAR = 9007199254740995 };', // 2
        'struct big { long long value; unsigned long long bits : 60; long long low : 60; };', // 3
        'int main(void) {', // 4
        '    long long list[2] = {5, 9007199254740997};', // 5
        '    enum far place = FAR;', // 6
        '    struct big *made = malloc(sizeof(struct big));', // 7
        '    *made = (struct big){-9007199254740999, 9007199254741001, -9007199254741003};', // 8
        '    return list[0] + place + made->value > 0;', // 9
        '}', // 10
      ].join('\n');

      const recording = await record('places.c', source);

      const { list, place } = variablesAt(recording, 9);
      expect(
        { list: list?.value, place: place?.value },
        'places.c line 9: an array with a small and a large number, and a large enum'
      ).toEqual({ list: [5, '9007199254740997'], place: '9007199254740995' });
      expect(heapAt(recording, 9), 'places.c line 9: the struct that made points to').toEqual([
        'struct big {"value":"-9007199254740999","bits":"9007199254741001","low":"-9007199254741003"}',
      ]);
    },
    CLANG_TIMEOUT
  );
});
