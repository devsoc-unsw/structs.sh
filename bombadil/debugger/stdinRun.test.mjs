// stdinRun.ts: what sum_input.c and list_length_recursive.c do with the input
// that reached them, as measured on the real page (2b.3). Each input line
// reaches the program followed by a newline; `eof` is Ctrl+D after them.
// scanf("%d") skips whitespace, takes an optional sign and digits; a mismatch
// leaves the rest unread. `ends.output` is the console lines, blank ones
// dropped, without the end line.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { expectedRun, pathOf } from './stdinRun.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

const SUM = 'sum_input.c';
const LIST = 'list_length_recursive.c';
const WAITS = { status: 'waits' };
const UNKNOWN = { status: 'unknown' };
const ends = (output, exitCode = 0) => ({ status: 'ends', output, exitCode });
const total = (n) => ends([`total ${n}`]);
/** The list program's lines after reading a size of at least 1 and these values. */
const listOf = (values) =>
  ends([`Enter list size: Enter list values: List: ${values.map((v) => `${v} -> `).join('')}X`, `Length of linked list: ${values.length}`]);
const EMPTY_LIST = ends(['Enter list size: List: X', 'Length of linked list: 0']);
const BAD_SIZE = ends(['error: invalid list size', 'Enter list size: '], 1);
const UNREAD_SIZE = ends(['error: failed to read list size', 'Enter list size: '], 1);

/** Rows of [name, lines, eof, expected, why]. The input is frozen: expectedRun must not change it. */
const table = (rows) => {
  for (const [name, lines, eof, expected, why] of rows) {
    const input = deepFreeze({ lines, eof });
    const actual = expectedRun(name, input);
    assert.deepEqual(actual, expected, `expectedRun(${show(name)}, ${show(input)}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
  }
};

describe('expectedRun for sum_input.c (adds numbers until scanf fails, prints `total N`, exit code 0)', () => {
  it('waits while every line read so far is numbers or blank and no end of input came', () => {
    table([
      [SUM, [], false, WAITS, 'no input yet: it waits at its first scanf'],
      [SUM, ['2'], false, WAITS, 'one number, then it asks again'],
      [SUM, ['3 4'], false, WAITS, 'two numbers on one line, then it asks again'],
      [SUM, ['1', '2', '3'], false, WAITS, 'three numbers, then it asks again'],
      [SUM, [''], false, WAITS, 'a blank line is only whitespace'],
      [SUM, ['  ', '\t', '5  '], false, WAITS, 'whitespace around numbers is skipped'],
      [SUM, ['-3', '+4'], false, WAITS, 'signed numbers'],
    ]);
  });
  it('ends at end of input with the total so far', () => {
    table([
      [SUM, [], true, total(0), 'Ctrl+D before any number'],
      [SUM, ['2'], true, total(2), '2, then Ctrl+D'],
      [SUM, ['3 4'], true, total(7), '"3 4" on one line is two numbers'],
      [SUM, ['1', '2 3', ''], true, total(6), 'numbers over several lines, a blank one too'],
      [SUM, ['-3', '+4'], true, total(1), '-3 + 4'],
      [SUM, ['007'], true, total(7), 'leading zeros'],
      [SUM, ['4\t5'], true, total(9), 'a tab between numbers'],
    ]);
  });
  it('ends at the first text that is not a number, leaving the rest unread', () => {
    table([
      [SUM, ['7', 'x'], false, total(7), 'measured: "7" then "x" gives total 7'],
      [SUM, ['x'], false, total(0), 'junk first'],
      [SUM, ['x'], true, total(0), 'junk first, end of input after it'],
      [SUM, ['1', '2', 'x', '3'], false, total(3), 'the 3 after the junk is never read'],
      [SUM, ['12abc'], false, total(12), '12 is read, then "abc" fails'],
      [SUM, ['5 x 6'], false, total(5), 'junk in the middle of a line'],
      [SUM, ['-'], false, total(0), 'a sign followed by the newline is no number'],
      [SUM, ['5', '+ 3'], false, total(5), 'a sign followed by a space is no number'],
      [SUM, ['--5'], false, total(0), 'two signs'],
    ]);
  });
});

describe('expectedRun for list_length_recursive.c (a size, then that many values)', () => {
  it('waits for the size, then for each value', () => {
    table([
      [LIST, [], false, WAITS, 'no size yet'],
      [LIST, ['', ' '], false, WAITS, 'blank lines only'],
      [LIST, ['2'], false, WAITS, 'size 2, no value yet'],
      [LIST, ['2', '5'], false, WAITS, 'size 2, one value so far'],
      [LIST, ['2 5'], false, WAITS, 'size and one value on one line'],
      [LIST, ['3', '1 2'], false, WAITS, 'size 3, two values so far'],
    ]);
  });
  it('ends with the list once it has read size values, however the lines are split', () => {
    table([
      [LIST, ['2', '5', '6'], false, listOf([5, 6]), 'measured: size 2, values 5 and 6, one by one'],
      [LIST, ['2 5 6'], false, listOf([5, 6]), 'all on one line'],
      [LIST, ['2 5', '6'], false, listOf([5, 6]), 'split another way'],
      [LIST, ['2', '5 6 7'], false, listOf([5, 6]), 'the 7 is never read'],
      [LIST, ['2', '5', '6'], true, listOf([5, 6]), 'end of input after it changes nothing'],
      [LIST, ['1', '-7'], false, listOf([-7]), 'a negative value'],
      [LIST, ['1', '+08'], false, listOf([8]), 'printed with %d: +08 is 8'],
      [LIST, ['3', '1', '2', '3'], false, listOf([1, 2, 3]), 'size 3'],
    ]);
  });
  it('ends with the list so far at end of input or junk among the values', () => {
    table([
      [LIST, ['3', '5'], true, listOf([5]), 'Ctrl+D after one of three values'],
      [LIST, ['3', '5 x 6'], false, listOf([5]), 'junk after one value'],
      [LIST, ['2', 'x'], false, ends(['Enter list size: Enter list values: List: X', 'Length of linked list: 0']), 'junk as the first value'],
      [LIST, ['2'], true, ends(['Enter list size: Enter list values: List: X', 'Length of linked list: 0']), 'Ctrl+D before any value'],
    ]);
  });
  it('size 0, or end of input before any size: the empty list, exit code 0', () => {
    table([
      [LIST, ['0'], false, EMPTY_LIST, 'measured: size 0 asks for no values'],
      [LIST, ['0', '5'], false, EMPTY_LIST, 'the 5 is never read'],
      [LIST, ['-0'], false, EMPTY_LIST, '-0 is 0'],
      [LIST, [], true, EMPTY_LIST, 'measured: Ctrl+D before any size (scanf returns EOF, size stays 0)'],
      [LIST, [''], true, EMPTY_LIST, 'a blank line, then Ctrl+D'],
    ]);
  });
  it('a negative or unreadable size: the error on stderr first, then the pending prompt, exit code 1', () => {
    table([
      [LIST, ['-1'], false, BAD_SIZE, 'measured: size -1'],
      [LIST, ['-3', '5'], false, BAD_SIZE, 'size -3; the 5 is never read'],
      [LIST, ['x'], false, UNREAD_SIZE, 'measured: junk as size'],
      [LIST, ['', 'abc'], false, UNREAD_SIZE, 'a blank line, then junk'],
      [LIST, ['-'], false, UNREAD_SIZE, 'a sign with no digits'],
      [LIST, ['x'], true, UNREAD_SIZE, 'junk, then Ctrl+D'],
    ]);
  });
});

describe('pathOf', () => {
  /** Rows of [name, input a, input b, same, why]; an input is [lines, eof]. */
  const compare = (rows) => {
    for (const [name, [aLines, aEof], [bLines, bEof], same, why] of rows) {
      const [a, b] = [deepFreeze({ lines: aLines, eof: aEof }), deepFreeze({ lines: bLines, eof: bEof })];
      const [pathA, pathB] = [pathOf(name, a), pathOf(name, b)];
      assert.equal(typeof pathA, 'string', `pathOf(${show(name)}, ${show(a)}) should be a string; got ${show(pathA)}`);
      assert.equal(pathA === pathB, same, `pathOf(${show(name)}, …) of ${show(a)} and ${show(b)} should ${same ? 'be equal' : 'differ'} because ${why}; got ${show(pathA)} and ${show(pathB)}`);
    }
  };
  it('sum: only how many numbers were read and how reading stopped count', () => {
    compare([
      [SUM, [['2'], false], [['-31'], false], true, 'one number each, then waiting'],
      [SUM, [['3 4'], false], [['3', '', '9'], false], true, 'two numbers, on one line or two, with a blank line'],
      [SUM, [['2'], false], [['2 5'], false], false, 'a second number takes two more steps'],
      [SUM, [['2'], false], [['2'], true], false, 'Ctrl+D ends what would wait'],
      [SUM, [['2', 'x'], false], [['8', 'y', '7'], false], true, 'text after the mismatch is never read'],
    ]);
  });
  it('list: the size counts, the values only by their number', () => {
    compare([
      [LIST, [['2 5 6'], false], [['2', '7', '-1'], false], true, 'size 2 and two values each'],
      [LIST, [['2 5 6'], false], [['2 5 6 9'], false], true, 'the third value is never read'],
      [LIST, [['1 5'], false], [['2 5'], false], false, 'size 1 ends where size 2 waits'],
      [LIST, [['0'], false], [['-1'], false], false, 'size -1 takes the error exit'],
      [LIST, [['2'], false], [['2 5'], false], false, 'a value read takes more steps'],
      [LIST, [[], false], [['x'], false], false, 'junk as size takes the error exit'],
    ]);
  });
  it('is null for any other program', () => {
    for (const name of ['hello.c', 'sum_input', '', 'toString']) {
      const actual = pathOf(name, deepFreeze({ lines: ['2'], eof: false }));
      assert.equal(actual, null, `pathOf(${show(name)}, …) should be null because the program is not modelled; got ${show(actual)}`);
    }
  });
});

describe('expectedRun for any other program', () => {
  it('is unknown, whatever the input', () => {
    for (const name of ['hello.c', 'counter.c', 'Sum_input.c', 'sum_input', 'e2e/sum_input.c', '']) {
      table([
        [name, [], false, UNKNOWN, `${show(name)} is not one of the two modelled programs`],
        [name, ['2', '5', '6'], true, UNKNOWN, `${show(name)} is not one of the two modelled programs`],
      ]);
    }
  });
});
