import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';
import { canReuse } from './pre-merge.mjs';

const workflow = name => readFileSync(new URL('../.github/workflows/' + name + '.yml', import.meta.url), 'utf8');

it('only reuses the most recent successful full run for this PR and both commits', () => {
  const passed = { run_number: 1, display_title: 'Checks 7 base head', conclusion: 'success' };
  const reuse = (...runs) => canReuse(runs, '7', 'base', 'head');
  assert.equal(reuse(passed, { ...passed, run_number: 2, display_title: 'Text edit' }), true);
  for (const title of ['Checks 70 base head', 'Checks 7 old head', 'Checks 7 base older', 'Text edit']) {
    assert.equal(reuse({ ...passed, display_title: title }), false, title);
  }
  for (const conclusion of [null, 'cancelled', 'failure', 'skipped']) {
    assert.equal(reuse(passed, { ...passed, run_number: 2, conclusion }), false, String(conclusion));
  }
});

it('warms compiler builds and uses the same WASM inputs and output paths as E2E', () => {
  const warm = workflow('wasm-cache');
  assert.match(warm, /- structs-compiler/);
  const key = text => text.match(/path: \|\n +client\/src\/Services\/debugger[^]+?key: wasm-.+/)?.[0];
  assert.ok(key(warm));
  for (const name of ['pre-merge', 'e2e', 'bombadil']) assert.equal(key(workflow(name)), key(warm), name);
});
