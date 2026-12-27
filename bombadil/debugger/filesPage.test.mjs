import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { it } from 'node:test';
import { isNameReady, nameFieldEnd, readDialog, readRows } from './filesPage.ts';

const clientRequire = createRequire(new URL('../../client/package.json', import.meta.url));
const { JSDOM } = clientRequire('jsdom');

it('reads folder paragraphs and file button labels in order, ignoring icon ripple spans', (t) => {
  const { window } = new JSDOM(`
    <div class="Onboarding-rootContent">
      <div>
        <div>
          <button aria-label="root" aria-expanded="true">
            <svg data-testid="ExpandMoreIcon"></svg><span class="MuiTouchRipple-root"></span>
          </button>
          <p>root</p>
        </div>
        <div>
          <button type="button" style="margin-left:22px">
            <svg data-testid="InsertDriveFileIcon"></svg><span>main.c</span>
          </button>
        </div>
      </div>
    </div>`);
  t.after(() => window.close());
  const rows = readRows(window.document, window);
  assert.deepEqual(rows?.map(({ kind, name, path }) => ({ kind, name, path })), [
    { kind: 'folder', name: 'root', path: 'root' },
    { kind: 'file', name: 'main.c', path: 'root/main.c' },
  ], 'an expanded root with one file button should expose exactly the folder and its named file');
});

const nameFieldPage = (t) => {
  const { window } = new JSDOM('<div role="dialog"><input id="name" value="emptpad.c worka/b"><button>Create</button></div>');
  t.after(() => window.close());
  const { document } = window;
  return { document, input: document.querySelector('#name'), button: document.querySelector('button') };
};

it('is ready to type only with the caret after the name typed so far', (t) => {
  const { document, input, button } = nameFieldPage(t);
  input.focus();
  input.setSelectionRange(17, 17);
  assert.equal(isNameReady(document), true, 'caret after all 17 characters: typing appends');
  input.setSelectionRange(14, 14);
  assert.equal(isNameReady(document), false, 'caret after 14 of 17 characters: typing would insert before "a/b"');
  input.setSelectionRange(0, 17);
  assert.equal(isNameReady(document), false, 'the whole name selected: typing would replace it');
  input.setSelectionRange(17, 17);
  button.focus();
  assert.equal(isNameReady(document), false, 'Create has the focus: typing goes nowhere');
});

it('aims at the right end of the name field, on its middle line', (t) => {
  const { input } = nameFieldPage(t);
  input.getBoundingClientRect = () => ({ left: 56, right: 334, top: 420.5, bottom: 467 });
  assert.deepEqual(nameFieldEnd(input), { x: 328, y: 443.75 }, 'a field from x=56 to 334 and y=420.5 to 467');
});

it('reads the exact title of the active Delete dialog while a previous one fades out', (t) => {
  const { window } = new JSDOM(`
    <div role="dialog"><h2>Create New File</h2><button>Create</button></div>
    <div role="dialog"><h2></h2><button>Cancel</button><button>Delete</button></div>`);
  t.after(() => window.close());
  const { document } = window;
  const heading = document.querySelector('div:last-child h2');
  for (const title of [
    'Nothing selected to delete',
    'Are you sure you want to delete file " pad.c "?',
    'Are you sure you want to delete folder "work"?',
    'Unexpected title',
  ]) {
    heading.textContent = title;
    assert.deepEqual(readDialog(document), { status: 'delete', title }, `Delete must expose ${JSON.stringify(title)} unchanged for target checks`);
  }
});
