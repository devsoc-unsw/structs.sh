// annotatePrograms.ts: the programs the Configure spec opens (2c.3), with the
// types the Types section must list, in order. annotate.c is copied exactly
// from the contract's source; the other four are the e2e programs. A type can
// be a list when it has a value and a next field.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { ANNOTATE_TYPES, expectCall, ITEM, load, NODE, PAIR, show } from './configTestKit.mjs';

const { ANNOTATE_PROGRAMS, ANNOTATE_SOURCE, SETTLED_LINE, canBeList } = await load('./annotatePrograms.ts');

/** The contract's annotate.c: 52 lines and a final newline, this sha256. */
const ANNOTATE_SHA256 = '261beb472dc3514de626552f900354a6885125224ac0aee5538c137c12d90a71';
const e2eSource = (name) => readFileSync(new URL(`../../e2e/programs/${name}`, import.meta.url), 'utf8');
const LIST_NODE = { name: 'struct node', values: ['int value', 'struct node * next'], nexts: ['struct node * next'] };
const BST_NODE = { name: 'struct node', values: ['int value', 'struct node * left', 'struct node * right'], nexts: ['struct node * left', 'struct node * right'] };

describe('ANNOTATE_SOURCE', () => {
  const lines = ANNOTATE_SOURCE.split('\n');
  it('is annotate.c exactly as the contract gives it', () => {
    const hash = createHash('sha256').update(ANNOTATE_SOURCE).digest('hex');
    assert.equal(hash, ANNOTATE_SHA256, `ANNOTATE_SOURCE should be the contract's annotate.c byte for byte (sha256 ${ANNOTATE_SHA256}); got sha256 ${hash} for ${show(ANNOTATE_SOURCE.slice(0, 80))}...`);
  });
  it('has the lines the step facts name', () => {
    const at = (line) => lines[line - 1];
    const facts = [
      [3, 'struct item {'], [10, 'struct node {'], [15, 'struct pair {'], [21, '    struct item *n = malloc(sizeof(struct item));'],
      [30, '    int count = 3;'], [32, '    struct item *list = add(add(add(NULL, 30), 20), 10);'], [34, '    struct node *solo = malloc(sizeof(struct node));'],
      [36, '    int *num = &count;'], [37, '    count = 4;'], [41, '    count = 6;'], [51, '    return 0;'], [52, '}'],
    ];
    for (const [line, text] of facts) assert.equal(at(line), text, `annotate.c line ${line} should be ${show(text)}; got ${show(at(line))}`);
    assert.equal(lines.length, 53, `annotate.c should have 52 lines and a final newline (53 parts split at newlines); got ${lines.length}`);
  });
});

describe('SETTLED_LINE', () => {
  it('is 37: from there on the heap no longer changes', () => {
    assert.equal(SETTLED_LINE, 37, `SETTLED_LINE should be 37, as the contract sets it; got ${show(SETTLED_LINE)}`);
    assert.equal(ANNOTATE_SOURCE.split('\n')[SETTLED_LINE - 1], '    count = 4;', 'SETTLED_LINE should name `count = 4;` in annotate.c');
  });
});

describe('ANNOTATE_PROGRAMS', () => {
  it('holds exactly the five programs this spec opens', () => {
    const names = Object.keys(ANNOTATE_PROGRAMS).sort();
    const expected = ['annotate.c', 'bst.c', 'delete.c', 'functions.c', 'linked_list.c'];
    assert.deepEqual(names, expected, `ANNOTATE_PROGRAMS should name ${show(expected)}; got ${show(names)}`);
  });
  it('annotate.c: its source and the types item, pair, node in that order', () => {
    const program = ANNOTATE_PROGRAMS['annotate.c'];
    assert.equal(program.source, ANNOTATE_SOURCE, 'annotate.c should carry ANNOTATE_SOURCE');
    assert.deepEqual(program.types, ANNOTATE_TYPES, `annotate.c types should be ${show(ANNOTATE_TYPES)}: measured order; values are every basic, struct or pointer field, nexts the self pointers; pair has no list annotation so its selects are none; got ${show(program.types)}`);
  });
  it('the e2e programs: their source as in e2e/programs and their types', () => {
    const cases = [
      ['linked_list.c', [LIST_NODE], 'struct node { int value; struct node *next; }'],
      ['delete.c', [LIST_NODE], 'the same struct node as linked_list.c'],
      ['bst.c', [BST_NODE], 'struct node { int value; left; right }: both pointers are nexts'],
      ['functions.c', [], 'only ints: no struct to list'],
    ];
    for (const [name, types, why] of cases) {
      const program = ANNOTATE_PROGRAMS[name];
      assert.ok(program, `ANNOTATE_PROGRAMS should hold ${name}`);
      assert.equal(program.source, e2eSource(name), `${name} should carry the text of e2e/programs/${name}, as programs.ts seeds it`);
      assert.deepEqual(program.types, types, `${name} types should be ${show(types)} because ${why}; got ${show(program.types)}`);
    }
  });
});

describe('canBeList', () => {
  const can = (type, expected, why) => expectCall('canBeList', canBeList, [type], expected, why);
  it('true with a value and a next field', () => {
    can(ITEM, true, 'item has id and next');
    can(NODE, true, 'node has value and next');
    can(BST_NODE, true, 'two nexts are still a next');
    can({ name: 'struct one', values: ['struct one * next'], nexts: ['struct one * next'] }, true, 'the next pointer may also be the value');
  });
  it('false without a value or without a next field', () => {
    can(PAIR, false, 'pair has neither');
    can({ name: 'struct pair', values: ['int a', 'int b'], nexts: [] }, false, 'values but no self pointer');
    can({ name: 'struct odd', values: [], nexts: ['struct odd * next'] }, false, 'a next but no value');
  });
});
