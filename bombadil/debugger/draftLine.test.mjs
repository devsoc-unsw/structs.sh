// draftLine.ts: the line half-typed in the console and its caret, as a pure
// function of the keys pressed, and whether the console's input and its drawn
// cursor are where they should be (B12). `▮` marks the caret in these tests.
import { describe, it } from 'node:test';
import { caretProblem, editLine, EMPTY_LINE } from './draftLine.ts';
import { DELETED, ERASED, expectCall, expectProblem, expectSameFirst, MOVED_LEFT, MOVED_RIGHT, typed } from './shellTestKit.mjs';

/** 'ab▮c' as a line: the draft 'abc' with the caret after 'ab'. */
const line = (text) => ({ draft: text.replace('▮', ''), caret: text.indexOf('▮') });
const edits = (before, event, after, why) => expectCall('editLine', editLine, [line(before), event], line(after), why);
const keeps = (before, event, why) => expectSameFirst('editLine', editLine, [line(before), event], why);

describe('editLine', () => {
  it('EMPTY_LINE is an empty draft with the caret at its start', () => {
    expectCall('EMPTY_LINE', () => EMPTY_LINE, [], line('▮'), 'nothing is typed yet');
  });
  it('typed text goes in at the caret, which ends up after it', () => {
    edits('▮', typed('12'), '12▮', 'into an empty line');
    edits('12▮', typed('3'), '123▮', 'at the end');
    edits('1▮3', typed('2'), '12▮3', 'in the middle');
    edits('▮3', typed('1 2 '), '1 2 ▮3', 'at the start');
    keeps('1▮3', typed(''), 'nothing was typed');
  });
  it('Backspace takes the character before the caret, Delete the one after', () => {
    edits('12▮3', ERASED, '1▮3', 'Backspace in the middle');
    edits('123▮', ERASED, '12▮', 'Backspace at the end');
    edits('1▮23', DELETED, '1▮3', 'Delete in the middle');
    edits('▮1', DELETED, '▮', 'Delete of the only character');
    keeps('▮12', ERASED, 'nothing is before the caret');
    keeps('12▮', DELETED, 'nothing is after the caret');
  });
  it('ArrowLeft and ArrowRight move the caret by one and stop at the ends', () => {
    edits('12▮', MOVED_LEFT, '1▮2', 'ArrowLeft');
    edits('1▮2', MOVED_RIGHT, '12▮', 'ArrowRight');
    keeps('▮12', MOVED_LEFT, 'the caret is at the start');
    keeps('12▮', MOVED_RIGHT, 'the caret is at the end');
  });
  it('a character of two UTF-16 units is one key', () => {
    edits('a🙂▮b', ERASED, 'a▮b', 'Backspace');
    edits('a▮🙂b', DELETED, 'a▮b', 'Delete');
    edits('a🙂▮b', MOVED_LEFT, 'a▮🙂b', 'ArrowLeft');
    edits('a▮🙂b', MOVED_RIGHT, 'a🙂▮b', 'ArrowRight');
    edits('é▮', MOVED_LEFT, '▮é', 'one unit stays one');
  });
});

describe('caretProblem', () => {
  /** The console's input holding `held`, and its mirror drawn as `drawn`. */
  const shown = (held, drawn = held) => {
    const { draft: value, caret } = line(held);
    const { draft: mirror, caret: at } = line(drawn);
    return { value, start: caret, end: caret, mirror, drawn: at };
  };
  const expected = (text) => ({ value: line(text).draft, caret: line(text).caret });
  const none = (input, wanted, why) => expectCall('caretProblem', caretProblem, [input, wanted], null, why);
  const problem = (input, wanted, parts, why) => expectProblem('caretProblem', caretProblem, [input, wanted], parts, why);

  it('is null when the cursor is drawn at the caret and the caret is where expected', () => {
    none(shown('▮'), expected('▮'), 'an empty line');
    none(shown('12▮3'), expected('12▮3'), 'in the middle');
    none(shown('12▮3'), null, 'no caret is expected, so only the drawn cursor counts');
  });
  it('names the caret and the drawn cursor when they differ (B12)', () => {
    problem(shown('5▮', '▮5'), expected('5▮'), ['5▮', '▮5'], 'the caret offset outlived Enter');
    problem(shown('1▮2', '12▮'), null, ['1▮2', '12▮'], 'also with no caret expected');
  });
  it('is a problem when no cursor is drawn', () => {
    problem({ ...shown('12▮'), drawn: null }, expected('12▮'), ['12▮', 'no cursor'], 'the mirror has no cursor');
  });
  it('names the expected caret when the input has it elsewhere', () => {
    problem(shown('1▮2'), expected('12▮'), ['12▮', '1▮2'], 'drawn at the caret, but the caret did not go to the end');
  });
  it('is a problem when text is selected: no key pressed selects any', () => {
    problem({ ...shown('▮12'), end: 2 }, null, ['▮12▮'], 'both characters are selected');
  });
  it('compares the caret only once the input holds the expected line', () => {
    none(shown('12▮'), expected('▮'), 'the page empties the input a moment later, which consoleInputKept and consoleShown judge');
  });
});
