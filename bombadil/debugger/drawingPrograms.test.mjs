// drawingPrograms.ts: the trees the drawing must show at a line, for a
// generated program (from its heap) and for four unedited known programs (from
// tables worked out by hand from e2e/programs/*.c, with their first Next Node:
// left for bst.c, next for the others). Null for anything else.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { around, expectCall, isKnown, kitHeap, kitTrees, load, readProgram, runProgram, show } from './drawingTestKit.mjs';

const { DRAWING_FILE, KNOWN_PROGRAMS, leftoversIn, treesAt } = await load('./drawingPrograms.ts');
const { drawingSource } = await load('./drawingProgram.ts');

const sourceOf = (name) => readFileSync(new URL(`../../e2e/programs/${name}`, import.meta.url), 'utf8');
const trees = (name, text, line, field, expected, why) =>
  expectCall('treesAt', treesAt, [name, text, line, field], expected, `${why}:\n${around(text, Number.isInteger(line) ? line : 1)}\n`);

/**
 * Worked out from the sources: [name, field, { line: trees }]. Main's lines
 * from its first statement to its return, but loop_prepend.c only from line 18,
 * after its loop.
 */
const TABLES = [
  ['bst.c', 'left', {
    26: [], 27: [], 28: ['5<-tree'], 29: ['3(5<-tree)'],
    30: ['3(5<-tree)', '8'], 31: ['3(5<-tree)', '8'],
  }],
  ['delete.c', 'next', {
    33: [], 34: [], 35: ['3<-list'], 36: ['3(2<-list)'], 37: ['3(2(1<-list))'],
    38: ['1(2(3<-list))'], 39: ['1(2<-list)'], 40: ['1(2<-list)'],
  }],
  ['append.c', 'next', { 28: [], 29: [], 30: ['1<-list'], 31: ['2(1<-list)'], 32: ['3(2(1<-list))'] }],
  ['loop_prepend.c', 'next', { 18: ['1(2(3<-list))'], 19: ['1(2(3<-list))', '8(9<-other)'], 20: ['1(2(3<-list))', '8(9<-other)'] }],
];
const WHY = {
  'bst.c': 'tree = insert(...) adds 5, then 3 as its left, then 8 as its right; along left 5 -> 3, and 8 is a group of its own',
  'delete.c': 'prepend 3, 2, 1 gives 1 -> 2 -> 3; reverse gives 3 -> 2 -> 1; delete_first frees 3 and list is 2',
  'append.c': 'append 1, 2, 3 at the end: 1 -> 2 -> 3, list on 1',
  'loop_prepend.c': 'the loop prepends 1, 2, 3: 3 -> 2 -> 1; other = prepend(prepend(NULL, 8), 9) is 9 -> 8',
};

describe('DRAWING_FILE and KNOWN_PROGRAMS', () => {
  it('the generated programs\' file and the four known programs', () => {
    assert.equal(DRAWING_FILE, 'drawing.c', `DRAWING_FILE should be 'drawing.c'; got ${show(DRAWING_FILE)}`);
    const names = Array.isArray(KNOWN_PROGRAMS) ? [...KNOWN_PROGRAMS].sort() : KNOWN_PROGRAMS;
    const expected = ['append.c', 'bst.c', 'delete.c', 'loop_prepend.c'];
    assert.deepEqual(names, expected, `KNOWN_PROGRAMS should name ${show(expected)} (any order); got ${show(KNOWN_PROGRAMS)}`);
  });
});

describe('treesAt: the known programs', () => {
  for (const [name, field, table] of TABLES) {
    it(`${name} along ${field}, by its table`, () => {
      const text = sourceOf(name);
      for (const [line, expected] of Object.entries(table)) {
        trees(name, text, Number(line), field, expected, `${name} at line ${line}, before it runs: ${WHY[name]}; a NULL or unset pointer has no label`);
      }
    });
  }
  it('null outside the table: lines outside main, main\'s first line, a loop line, and bst.c\'s closing brace', () => {
    const outside = [
      ['bst.c', 'left', [0, 1, 11, 18, 25, 32, 33]], ['delete.c', 'next', [1, 9, 24, 32]],
      ['append.c', 'next', [1, 10, 20, 27]], ['loop_prepend.c', 'next', [1, 10, 15, 17]],
    ];
    for (const [name, field, lines] of outside) {
      for (const line of lines) trees(name, sourceOf(name), line, field, null, `${name} line ${line} is not in its table (not a line of main with one picture, or the loop line shown several times)`);
    }
  });
  it('null with another field than the first Next Node', () => {
    trees('bst.c', sourceOf('bst.c'), 30, 'right', null, 'bst.c\'s table is for its first Next Node, left');
    trees('bst.c', sourceOf('bst.c'), 30, null, null, 'no field known');
    trees('delete.c', sourceOf('delete.c'), 36, 'left', null, 'delete.c has only next');
    trees('append.c', sourceOf('append.c'), 31, null, null, 'no field known');
  });
  it('null for an edited known program, a mismatched name, or another program', () => {
    trees('append.c', sourceOf('append.c').replace('append(list, 2)', 'append(list, 7)'), 31, 'next', null, 'append.c edited');
    trees('delete.c', `${sourceOf('delete.c')}\n`, 36, 'next', null, 'delete.c with a newline added');
    trees('delete.c', sourceOf('loop_prepend.c'), 19, 'next', null, 'the text of loop_prepend.c in a file named delete.c');
    trees('linked_list.c', sourceOf('linked_list.c'), 20, 'next', null, 'linked_list.c is not one of the four');
    trees('hello.c', sourceOf('hello.c'), 3, 'next', null, 'hello.c is not one of the four');
    trees(DRAWING_FILE, sourceOf('append.c'), 30, 'next', null, 'append.c\'s text in drawing.c is not generated');
  });
});

describe('treesAt: generated programs', () => {
  it('seeds 0 to 59: the trees of the heap at every statement line and the return, along each field', () => {
    for (let seed = 0; seed < 60; seed += 1) {
      const text = drawingSource(seed);
      const read = readProgram(text);
      const { states } = runProgram(read.statements, read.fields);
      [...read.statements.map((s) => s.line), read.returnLine].forEach((line, k) => {
        const heap = kitHeap(states[k]);
        for (const field of read.fields) {
          trees(DRAWING_FILE, text, line, field, isKnown(states[k]) ? kitTrees(heap, field) : null, `drawingSource(${seed}) at line ${line} along ${field}: the trees of the heap the kit reads (null while a node holds leftovers), ${show(heap)}`);
        }
        trees(DRAWING_FILE, text, line, null, null, `drawingSource(${seed}) with no field known`);
      });
      for (const line of [1, read.mainLine, read.returnLine + 1]) {
        trees(DRAWING_FILE, text, line, read.fields[0], null, `drawingSource(${seed}) line ${line} is not a statement line of main, so heapAt is null`);
      }
    }
  });
  it('null for an edited generated program', () => {
    const text = drawingSource(2);
    const read = readProgram(text);
    const line = read.statements[3].line;
    trees(DRAWING_FILE, text.replace('    return 0;', '    return 0; '), line, 'next', null, 'drawingSource(2) with a space added is not generated');
    trees(DRAWING_FILE, `// drawing 4\n${text.split('\n').slice(1).join('\n')}`, line, 'next', null, 'the body of seed 2 under the line of seed 4');
  });
});

describe('leftoversIn: the drawn texts that only malloc can have left in a node of a generated program', () => {
  const left = (text, drawn, expected, why) => expectCall('leftoversIn', leftoversIn, [text, drawn], expected, why);
  const text = drawingSource(2);
  it('whole numbers outside -99 to 999, the values the programs set', () => {
    left(text, ['65716', '-70000', '1000', '-100'], ['65716', '-70000', '1000', '-100'], 'no generated program sets these');
    left(text, ['999', '-99', '0', '12'], [], 'a program may set these, so one that is cut off is a bug');
    left(text, [], [], 'nothing drawn');
  });
  it('no other text', () => {
    left(text, ['??', '', 'abc', '65716x'], [], 'not whole numbers: malloc leaves an int, which is drawn as one');
  });
  it('none for any other program, whose values the spec does not know', () => {
    left(sourceOf('append.c'), ['65716'], [], 'append.c is not generated');
    left(`${text}\n`, ['65716'], [], 'an edited program is not generated');
    left('', ['65716'], [], 'no program');
  });
});
