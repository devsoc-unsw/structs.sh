import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BREAKING_EDITS, EDIT_SNIPPETS, programOfText } from './programEdits.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

const KINDS = ['comment', 'unusedVariable', 'syntaxError', 'undeclaredName', 'strayBrace'];
const KEEPING = ['comment', 'unusedVariable'];
const BREAKING = ['syntaxError', 'undeclaredName', 'strayBrace'];

const COUNTER = deepFreeze({ name: 'counter.c', source: 'int main(void) {\n  return 0;\n}\n', expected: 'starts' });
const BROKEN = deepFreeze({ name: 'compile_error.c', source: 'int main(void) {\n  int x = undeclared_variable;\n  return x;\n}\n', expected: 'compileError' });
const TYPED = deepFreeze({ name: 'typed.c', source: 'int main(void) { retur', expected: 'either' });

const plus = (original, ...kinds) => original.source + kinds.map((kind) => EDIT_SNIPPETS[kind]).join('');
/** `label` describes the text, so a failure names the input without dumping whole sources. */
const expectProgram = (original, text, label, expected, why) => {
  const actual = programOfText(original, text);
  const want = { name: original.name, expected };
  assert.deepEqual(actual, want, `programOfText(${original.name} [${original.expected}], ${label}) should be ${show(want)} because ${why}; got ${show(actual)}`);
};

describe('EDIT_SNIPPETS and BREAKING_EDITS', () => {
  it('has one non-empty snippet per edit kind', () => {
    assert.deepEqual(Object.keys(EDIT_SNIPPETS).sort(), [...KINDS].sort(), `EDIT_SNIPPETS keys should be ${show(KINDS)}; got ${show(Object.keys(EDIT_SNIPPETS))}`);
    for (const kind of KINDS) {
      const snippet = EDIT_SNIPPETS[kind];
      assert.ok(typeof snippet === 'string' && snippet.length > 0, `EDIT_SNIPPETS.${kind} should be a non-empty string; got ${show(snippet)}`);
    }
  });
  it('lists exactly the three kinds that always break compilation', () => {
    const actual = [...BREAKING_EDITS].sort();
    assert.deepEqual(actual, [...BREAKING].sort(), `BREAKING_EDITS should hold ${show(BREAKING)} once each; got ${show(BREAKING_EDITS)}`);
  });
});

describe('programOfText', () => {
  it('keeps the original outcome for the unchanged source', () => {
    for (const original of [COUNTER, BROKEN, TYPED]) {
      expectProgram(original, original.source, 'its own source', original.expected, 'nothing was edited');
    }
  });
  it('whole snippets keep the outcome unless one breaks it', () => {
    for (const [original, kinds, expected, why] of [
      [COUNTER, ['comment'], 'starts', 'a comment keeps a valid program valid'],
      [COUNTER, ['unusedVariable'], 'starts', 'an unused variable keeps it valid'],
      [COUNTER, ['comment', 'unusedVariable', 'comment'], 'starts', 'repeated and mixed keeping snippets'],
      [COUNTER, ['comment', 'comment', 'comment'], 'starts', 'the same snippet three times'],
      ...BREAKING.map((kind) => [COUNTER, [kind], 'compileError', `${kind} always breaks compilation`]),
      [COUNTER, ['comment', 'strayBrace'], 'compileError', 'a breaking snippet after a keeping one'],
      [COUNTER, ['undeclaredName', 'comment'], 'compileError', 'a breaking snippet before a keeping one'],
      [COUNTER, ['syntaxError', 'syntaxError'], 'compileError', 'a repeated breaking snippet'],
      ...KEEPING.map((kind) => [BROKEN, [kind], 'compileError', `${kind} cannot fix compile_error.c`]),
      [BROKEN, ['strayBrace', 'comment'], 'compileError', 'a broken program stays broken'],
      [TYPED, ['comment'], 'either', 'a keeping snippet keeps the unknown outcome'],
      [TYPED, ['comment', 'syntaxError'], 'compileError', 'a breaking snippet decides even unknown code'],
    ]) expectProgram(original, plus(original, ...kinds), `source + ${kinds.join(' + ')}`, expected, why);
  });
  it('anything else is either', () => {
    const comment = EDIT_SNIPPETS.comment;
    const syntax = EDIT_SNIPPETS.syntaxError;
    for (const [original, text, label, why] of [
      [COUNTER, COUNTER.source + comment.slice(0, -1), 'source + comment minus its last character', 'a partial snippet is hand-typed code'],
      [COUNTER, COUNTER.source + syntax.slice(0, -1), 'source + syntaxError minus its last character', 'even a partial breaking snippet is unknown'],
      [COUNTER, plus(COUNTER, 'comment') + syntax.slice(0, 1), 'source + comment + start of syntaxError', 'a whole snippet then a partial one'],
      [BROKEN, BROKEN.source + comment.slice(1), 'compile_error.c source + comment minus its first character', 'a partial snippet, even after a broken source'],
      [COUNTER, comment + COUNTER.source, 'comment + source', 'text before the source'],
      [COUNTER, `x${COUNTER.source}`, '"x" + source', 'text before the source'],
      [COUNTER, '', 'empty text', 'an emptied file'],
      [COUNTER, COUNTER.source.slice(0, -1), 'source minus its last character', 'part of the source was deleted'],
      [COUNTER, `${COUNTER.source} `, 'source + a space', 'a space is not a snippet'],
      [COUNTER, BROKEN.source, "compile_error.c's source", 'another file\'s code typed into counter.c'],
      [BROKEN, '', 'empty text', 'an emptied broken file'],
    ]) expectProgram(original, text, label, 'either', why);
  });
  it('does not mutate the frozen original', () => {
    assert.doesNotThrow(() => programOfText(COUNTER, plus(COUNTER, 'comment')), 'programOfText(frozen counter.c, source + comment) should not write to its input');
  });
});
