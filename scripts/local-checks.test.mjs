import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';

const checker = fileURLToPath(new URL('./check-pr.mjs', import.meta.url));
function checkout(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'local-checks-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'feat/graph');
  copyFileSync(new URL('../.gitignore', import.meta.url), join(cwd, '.gitignore'));
  git('add', '.gitignore');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'initial');
  return { cwd, git };
}

it('keeps root Playwright traces and reports out of the local diff', (t) => {
  const { git } = checkout(t);
  for (const path of ['test-results/.playwright-artifacts-1/traces/screen.jpeg', 'playwright-report/index.html']) {
    assert.equal(git('check-ignore', path), path);
  }
});

it('checks names of binary files and reports debug tags only in text, with their line number', (t) => {
  const { cwd } = checkout(t);
  mkdirSync(join(cwd, 'client'));
  writeFileSync(join(cwd, 'client/image.png'), '\0[DEBUG-binary]');
  writeFileSync(join(cwd, 'client/example.ts'), 'line one\n// [DEBUG-text]');
  const result = spawnSync(process.execPath, [checker, '--local', '--base', 'HEAD'], { cwd, encoding: 'utf8' });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /forbidden-files +client\/image.png/);
  assert.match(result.stdout, /debug-tags +client\/example.ts:2/);
  assert.doesNotMatch(result.stdout, /debug-tags +client\/image.png/);
});

it('uses the saved parent only on the branch it was recorded for before a PR exists', (t) => {
  const { git, cwd } = checkout(t);
  const module = new URL('./target-branch.mjs', import.meta.url).href;
  const target = () => execFileSync(process.execPath, ['--input-type=module', '-e',
    `import { findTargetBranch } from '${module}'; console.log(findTargetBranch())`], { cwd, encoding: 'utf8' }).trim();
  git('config', '--local', 'branch.feat/graph.structsBase', 'origin/structs-compiler');
  assert.equal(target(), 'origin/structs-compiler');
  git('switch', '-q', '-c', 'other');
  assert.equal(target(), 'origin/dev');
});

it('explains affected tests without running checks and uses the full suite on deletion', (t) => {
  const { cwd, git } = checkout(t);
  mkdirSync(join(cwd, 'scripts'));
  for (const file of ['check-changed', 'target-branch', 'check-file-sizes']) {
    copyFileSync(new URL(`./${file}.mjs`, import.meta.url), join(cwd, 'scripts', file + '.mjs'));
  }
  const explain = (...flags) => execFileSync(process.execPath, ['scripts/check-changed.mjs', '--base', 'HEAD', '--explain', ...flags], { cwd, encoding: 'utf8' });
  for (const path of ['debugger/wasm/generated/instrumenter.wasm', 'crumbs/generated/crumbs.wasm']) {
    const file = join(cwd, 'client/src/Services', path);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, '');
  }
  const file = join(cwd, 'client/src/thing.ts');
  writeFileSync(file, 'export const thing = 1;');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'source');
  writeFileSync(file, 'export const thing = 2;');
  writeFileSync(join(cwd, 'scripts/example.test.mjs'), '');
  assert.match(explain(), /--test --test-reporter=dot/);
  const fast = explain('--fast');
  assert.match(fast, /client: related unit tests: vitest related --run src\/thing.ts/);
  assert.match(fast, /Would skip: knip \(--fast\)/);
  assert.match(explain(), /vitest run/);
  rmSync(file);
  assert.match(explain('--fast'), /vitest run/);
});
