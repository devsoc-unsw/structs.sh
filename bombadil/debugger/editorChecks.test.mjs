import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  areFilesKept,
  areViewSettingsKept,
  changedFiles,
  isEditorSaved,
  isOwnCode,
  isTabSelected,
} from './editorChecks.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
/** Frozen arguments: the checks must never mutate their inputs. */
const expectResult = (name, fn, args, expected, why) => {
  const frozen = args.map(deepFreeze);
  const actual = fn(...frozen);
  assert.deepEqual(actual, expected, `${name}(${frozen.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
};

const ACTIONS = ['none', 'seed', 'edit', 'type', 'undo', 'theme', 'tab', 'reload', 'other'];
const EDITING = ['edit', 'type', 'undo'];
const NOT_EDITING = ['none', 'theme', 'tab', 'reload', 'other'];

const A = 'int main(void) { return 0; }\n';
const B = 'int main(void) { int b = 2; return b; }\n';
const FILES = { 'a.c': A, 'b.c': B };
const with_ = (overrides) => ({ ...FILES, ...overrides });
const without = (name) => Object.fromEntries(Object.entries(FILES).filter(([key]) => key !== name));

const NO_FILE = { status: 'noFile' };
const open = (name, history = 'fresh') => ({ status: 'open', name, history });

describe('changedFiles', () => {
  const name = 'changedFiles';
  it('lists names added, removed or changed, sorted', () => {
    for (const [before, after, expected, why] of [
      [FILES, { 'b.c': B, 'a.c': A }, [], 'same files in another key order'],
      [{}, {}, [], 'nothing stored'],
      [FILES, with_({ 'a.c': `${A}// x\n` }), ['a.c'], 'a.c changed'],
      [FILES, with_({ 'c.c': '' }), ['c.c'], 'c.c added, even empty'],
      [FILES, without('a.c'), ['a.c'], 'a.c removed from storage'],
      [{ 'a.c': '' }, {}, ['a.c'], 'an empty file removed is still a change'],
      [{ 'z.c': 'z', 'm.c': 'm', 'a.c': 'a' }, { 'm.c': 'M', 'b.c': 'b', 'z.c': 'z' }, ['a.c', 'b.c', 'm.c'], 'removed, added and changed together, sorted'],
    ]) expectResult(name, changedFiles, [before, after], expected, why);
  });
});

describe('areFilesKept', () => {
  const name = 'areFilesKept';
  const fresh = open('a.c');
  const edited = open('a.c', 'edited');
  it('unchanged files are always kept', () => {
    for (const action of ACTIONS) {
      for (const editor of [NO_FILE, fresh, edited]) expectResult(name, areFilesKept, [FILES, FILES, action, editor], true, `nothing changed on ${action}`);
    }
  });
  it('seeding may change anything', () => {
    for (const [after, editor, why] of [
      [with_({ 'c.c': B }), NO_FILE, 'seeding adds files'],
      [{ 'a.c': B, 'b.c': A }, fresh, 'seeding restores every file, open or not'],
    ]) expectResult(name, areFilesKept, [FILES, after, 'seed', editor], true, why);
  });
  it('undo before the first edit must leave every file untouched, even when the source check passes', () => {
    const partial = B.trimEnd();
    expectResult('isOwnCode', isOwnCode, [fresh, partial, FILES], true, 'a fragment of b.c lacks its full source prefix');
    for (const [after, why] of [
      [with_({ 'a.c': partial }), 'a.c was overwritten with part of the previous file'],
      [with_({ 'a.c': `${A}// stale edit\n` }), 'a.c changed despite retaining its source prefix'],
      [with_({ 'b.c': A }), 'undo changed the previous file'],
      [without('a.c'), 'undo removed the open file'],
      [with_({ 'c.c': '' }), 'undo created a file'],
    ]) expectResult(name, areFilesKept, [FILES, after, 'undo', fresh], false, why);
  });
  it('edits and typing can change a freshly opened file', () => {
    for (const action of ['edit', 'type']) {
      expectResult(name, areFilesKept, [FILES, with_({ 'a.c': `${A}x` }), action, fresh], true, `first ${action} in a.c`);
    }
  });
  it('an edit, typing or undo after editing may change only the open file', () => {
    for (const action of EDITING) {
      for (const [after, editor, expected, why] of [
        [with_({ 'a.c': `${A}x` }), edited, true, 'the open a.c changed'],
        [with_({ 'a.c': '' }), edited, true, 'the open a.c was emptied (isOwnCode judges that)'],
        [with_({ 'b.c': A }), edited, false, 'b.c changed while a.c was open'],
        [with_({ 'a.c': `${A}x`, 'b.c': '' }), edited, false, 'b.c changed as well as the open a.c'],
        [without('a.c'), edited, false, 'the open file was removed from storage'],
        [without('b.c'), edited, false, 'b.c was removed from storage'],
        [with_({ 'c.c': A }), edited, false, 'a file was added'],
        [with_({ 'a.c': `${A}x` }), NO_FILE, false, 'no file was open'],
        [with_({ 'a.c': `${A}x` }), open('b.c', 'edited'), false, 'a.c changed though b.c was open'],
      ]) expectResult(name, areFilesKept, [FILES, after, action, editor], expected, `${action}: ${why}`);
    }
  });
  it('nothing else changes files', () => {
    for (const action of NOT_EDITING) {
      for (const [after, why] of [
        [with_({ 'a.c': `${A}x` }), 'the open a.c changed'],
        [without('a.c'), 'the open a.c was removed from storage'],
        [without('b.c'), 'b.c was removed from storage'],
        [with_({ 'c.c': '' }), 'a file was added'],
      ]) expectResult(name, areFilesKept, [FILES, after, action, edited], false, `${action}: ${why}`);
    }
  });
});

describe('isEditorSaved', () => {
  const name = 'isEditorSaved';
  it('the open file is stored exactly as the editor shows it', () => {
    for (const [watch, text, stored, expected, why] of [
      [NO_FILE, 'anything', FILES, true, 'no file open: Ace text is not saved anywhere'],
      [NO_FILE, '', {}, true, 'no file open, nothing stored'],
      [open('a.c', 'edited'), A, FILES, true, 'a.c stored as shown'],
      [open('a.c'), '', with_({ 'a.c': '' }), true, 'an empty file stored empty'],
      [open('a.c'), `${A}// x\n`, FILES, false, 'the edit was not saved'],
      [open('a.c'), A.trimEnd(), FILES, false, 'a trailing newline differs'],
      [open('a.c'), B, FILES, false, 'shows b.c\'s code while a.c holds its own'],
      [open('a.c'), A, without('a.c'), false, 'a.c is not stored'],
      [open('a.c'), '', without('a.c'), false, 'a.c is not stored, even with an empty editor'],
    ]) expectResult(name, isEditorSaved, [watch, text, stored], expected, why);
  });
});

describe('isOwnCode', () => {
  const name = 'isOwnCode';
  it('the open file shows its own code, edited or not', () => {
    for (const [watch, text, why] of [
      [NO_FILE, B, 'no file open'],
      [NO_FILE, '', 'no file open, empty editor'],
      [open('a.c'), A, 'a.c\'s own source'],
      [open('a.c'), `${A}// comment\n// comment\n`, 'its own source with repeated snippets'],
      [open('a.c'), 'int ma', 'hand-typed text that starts no other source'],
      [open('a.c'), ` ${B}`, 'b.c\'s code after a space does not start with it'],
    ]) expectResult(name, isOwnCode, [watch, text, FILES], true, why);
  });
  it('never another file\'s code, nor empty (B4)', () => {
    for (const [watch, text, why] of [
      [open('a.c'), B, 'b.c\'s source in a.c'],
      [open('a.c'), `${B}// comment\n`, 'b.c\'s source plus an edit in a.c'],
      [open('a.c', 'edited'), '', 'a.c became empty (undo past the file load)'],
    ]) expectResult(name, isOwnCode, [watch, text, FILES], false, why);
  });
  it('a source that is a prefix of another does not confuse them', () => {
    const SHORT = 'int main(void) {}\n';
    const LONG = `${SHORT}int helper(void) { return 1; }\n`;
    const sources = { 'short.c': SHORT, 'long.c': LONG };
    for (const [watch, text, expected, why] of [
      [open('long.c'), LONG, true, 'long.c\'s source starts with short.c\'s, but also with its own'],
      [open('long.c'), `${LONG}// x\n`, true, 'long.c edited'],
      [open('short.c'), SHORT, true, 'short.c\'s own source does not start with long.c\'s'],
      [open('short.c'), `${SHORT}// x\n`, true, 'short.c edited'],
      [open('short.c'), LONG, true, 'starts with long.c, but short.c\'s own source also starts it (the contract\'s exception)'],
      [open('long.c'), SHORT, false, 'short.c\'s code in long.c, which does not start with long.c\'s source'],
      [open('long.c'), `${SHORT}// x\n`, false, 'short.c\'s code plus an edit in long.c'],
    ]) expectResult(name, isOwnCode, [watch, text, sources], expected, why);
  });
});

const view = (theme, tab) => ({ theme, tab });

describe('isTabSelected', () => {
  const name = 'isTabSelected';
  it('is false only for no tab without a rejected compile (B5 gate)', () => {
    for (const theme of ['light', 'dark']) {
      for (const [tab, blanked, expected, why] of [
        ['Configure', false, true, 'Configure selected'],
        ['Inspect', false, true, 'Inspect selected'],
        ['Configure', true, true, 'a selected tab is fine whatever happened'],
        ['none', false, false, 'no tab selected and no compile error to blame'],
        ['none', true, true, 'gated: a compile error blanks the tabs (B5)'],
      ]) expectResult(name, isTabSelected, [view(theme, tab), blanked], expected, `${theme}: ${why}`);
    }
  });
});

describe('areViewSettingsKept', () => {
  const name = 'areViewSettingsKept';
  const LC = view('light', 'Configure');
  it('the theme changes exactly when the theme button is clicked', () => {
    for (const [before, after, action, expected, why] of [
      [LC, view('dark', 'Configure'), 'theme', true, 'light -> dark on a click'],
      [view('dark', 'Inspect'), view('light', 'Inspect'), 'theme', true, 'dark -> light on a click'],
      [LC, LC, 'theme', false, 'the click did not change the theme'],
      [LC, view('dark', 'Inspect'), 'theme', false, 'a theme click must not change the tab'],
      [LC, view('dark', 'none'), 'theme', false, 'a theme click must not blank the tab'],
      ...ACTIONS.filter((a) => a !== 'theme').map((action) => [LC, view('dark', 'Configure'), action, false, `${action} changed the theme`]),
    ]) expectResult(name, areViewSettingsKept, [before, after, action, false], expected, why);
  });
  it('a theme click that a toast may have caught can leave the theme alone, but nothing else changes', () => {
    for (const [before, after, expected, why] of [
      [LC, LC, true, 'the toast caught the click'],
      [LC, view('dark', 'Configure'), true, 'the button got the click before the toast covered it'],
      [LC, view('dark', 'Inspect'), false, 'the tab must not change'],
      [LC, view('light', 'none'), false, 'the tab must not go blank'],
    ]) expectResult(name, areViewSettingsKept, [before, after, 'themeOrToast', false], expected, why);
  });
  it('a tab click changes the tab but must leave one selected', () => {
    for (const [before, after, expected, why] of [
      [LC, view('light', 'Inspect'), true, 'Configure -> Inspect'],
      [view('light', 'Inspect'), LC, true, 'Inspect -> Configure'],
      [LC, LC, true, 'clicking the selected tab'],
      [view('light', 'none'), view('light', 'Inspect'), true, 'a click after B5 selects a tab again'],
      [LC, view('light', 'none'), false, 'a tab click that leaves no tab'],
      [view('light', 'none'), view('light', 'none'), false, 'a tab click after B5 that still leaves no tab'],
    ]) expectResult(name, areViewSettingsKept, [before, after, 'tab', false], expected, why);
  });
  it('a reload ends on Configure and keeps the theme', () => {
    for (const [before, after, expected, why] of [
      [view('dark', 'Inspect'), view('dark', 'Configure'), true, 'Inspect resets to Configure'],
      [view('dark', 'none'), view('dark', 'Configure'), true, 'a blank inspector resets to Configure'],
      [LC, LC, true, 'already Configure'],
      [view('dark', 'Configure'), view('dark', 'Inspect'), false, 'a reload must end on Configure'],
      [view('dark', 'Inspect'), view('dark', 'Inspect'), false, 'Inspect survived the reload'],
      [LC, view('light', 'none'), false, 'a reload that leaves no tab'],
      [view('dark', 'Inspect'), view('light', 'Configure'), false, 'a reload that changes the theme'],
    ]) expectResult(name, areViewSettingsKept, [before, after, 'reload', false], expected, why);
  });
  it('anything else keeps the tab, except a compile error may blank it (B5)', () => {
    for (const action of ['none', 'seed', 'edit', 'type', 'undo', 'other']) {
      for (const [before, after, blanked, expected, why] of [
        [view('dark', 'Inspect'), view('dark', 'Inspect'), false, true, 'nothing changed'],
        [view('dark', 'none'), view('dark', 'none'), true, true, 'still blank after B5'],
        [LC, view('light', 'none'), true, true, 'gated: a rejected compile blanked the tab'],
        [view('light', 'Inspect'), view('light', 'none'), true, true, 'gated: blanked from Inspect'],
        [LC, view('light', 'none'), false, false, 'no tab without a rejected compile'],
        [LC, view('light', 'Inspect'), false, false, 'the tab changed without a click'],
        [LC, view('light', 'Inspect'), true, false, 'a rejected compile may only blank the tab'],
        [view('light', 'none'), LC, false, false, 'a tab came back without a click or reload'],
      ]) expectResult(name, areViewSettingsKept, [before, after, action, blanked], expected, `${action}: ${why}`);
    }
  });
  it('a theme click during a rejected compile may change the theme and blank the tab together', () => {
    expectResult(name, areViewSettingsKept, [LC, view('dark', 'none'), 'theme', true], true, 'theme clicked and the tab blanked by B5');
  });
});
