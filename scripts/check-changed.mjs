#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { inScope } from './check-file-sizes.mjs';
import { findTargetBranch } from './target-branch.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const bin = (dir, name) => join(root, dir, 'node_modules', '.bin', name);
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' });
const onPath = (cmd) => spawnSync('sh', ['-c', `command -v ${cmd}`]).status === 0;

// pnpm passes a `--` through to the script, so drop it.
const { values: args } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: { base: { type: 'string' }, fast: { type: 'boolean' }, explain: { type: 'boolean' } },
});
const target = findTargetBranch(args.base);
const base = git('merge-base', 'HEAD', target).trim();
// -z gives raw paths; git would otherwise quote names like client/src/é.ts.
// --no-renames lists both sides of a move, so moving a file out of an area
// still checks that area.
const changed = [
  ...git('diff', '-z', '--name-only', '--no-renames', base).split('\0'),
  ...git('ls-files', '-z', '--others', '--exclude-standard').split('\0'),
].filter(Boolean);
const present = (files) => files.filter((p) => existsSync(join(root, p)));

const under = (prefix) => changed.filter((p) => p.startsWith(prefix));
const client = under('client/');
const e2e = under('e2e/');
const instrumenter = changed.filter((p) => p.startsWith('instrumenter/') || p === 'rust-toolchain.toml');
const crumbs = changed.filter((p) => p.startsWith('game-server/') || p === 'rust-toolchain.toml');
const scripts = under('scripts/');
const workflows = changed.filter((p) => p.startsWith('.github/workflows/') || p === 'scripts/check-workflows.mjs');
const cssFiles = changed.filter((p) => p.endsWith('.css') || p === 'scripts/lint-css.mjs');
const codeFiles = changed.filter((p) => inScope(p));
const lintable = (files, prefix) => present(files).filter((p) => /\.(ts|tsx)$/.test(p)).map((p) => p.slice(prefix.length));

const dependencies = changed.some((p) => ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'].includes(p));
const e2eLintConfig = changed.includes('eslint.config.mjs');
const knipConfig = changed.includes('knip.jsonc');
const valeConfig = changed.some((p) => p === '.vale.ini' || p.startsWith('.vale/'));

const clientFiles = lintable(client, 'client/');
const related = args.fast && !dependencies && !instrumenter.length && !crumbs.length &&
  clientFiles.length === client.length && clientFiles.every((p) => p.startsWith('src/') && !p.endsWith('.d.ts'));
const checkClient = client.length > 0 || dependencies;
const checkE2e = e2e.length > 0 || dependencies || e2eLintConfig;
const ALL_PROSE = ['docs/docs', 'README.md', 'client/README.md', 'e2e/README.md'];
const prose = valeConfig ? ALL_PROSE : present(changed).filter((p) => p.endsWith('.md') && (p.startsWith('docs/') || p.endsWith('README.md')));

const checks = [];
const add = (name, cmd, args, cwd = root) => checks.push({ name, cmd, args, cwd });
const skipped = [];

add('PR rules', process.execPath, [join(root, 'scripts/check-pr.mjs'), '--local', '--base', base]);
if (codeFiles.length) {
  add('file sizes', process.execPath, [join(root, 'scripts/check-file-sizes.mjs')]);
}
if (cssFiles.length) {
  add('css lint', process.execPath, [join(root, 'scripts/lint-css.mjs')]);
}
if (workflows.length) {
  add('workflow checks', process.execPath, [join(root, 'scripts/check-workflows.mjs')]);
}
if (scripts.length) {
  const tests = readdirSync(join(root, 'scripts')).filter((f) => f.endsWith('.test.mjs'));
  add('script tests', process.execPath, ['--test', '--test-reporter=dot', ...tests.map((f) => join(root, 'scripts', f))]);
}

if (checkClient) {
  add('client: tsc', bin('client', 'tsc'), [], join(root, 'client'));
  const onlySource = !dependencies && client.every((p) => p.startsWith('client/src/') && existsSync(join(root, p)));
  const files = onlySource ? clientFiles : ['./src/**/*.{tsx,ts}'];
  if (files.length) add('client: eslint', bin('client', 'eslint'), files, join(root, 'client'));
}
if (checkE2e || checkClient) add('e2e: tsc', bin('.', 'tsc'), ['-p', 'e2e']);
if (checkE2e) {
  const onlyTests = !dependencies && !e2eLintConfig && e2e.every((p) => p.endsWith('.ts') && existsSync(join(root, p)));
  const files = onlyTests ? present(e2e) : ['e2e'];
  if (files.length) add('e2e: eslint', bin('.', 'eslint'), files);
  add('e2e: known failures', process.execPath, [join(root, 'scripts/check-known-failures.mjs')]);
}
if (checkClient || checkE2e || scripts.length || knipConfig) {
  if (args.fast) skipped.push('knip (--fast)');
  else add('knip', bin('.', 'knip'), ['--no-progress', '--include', 'files,unlisted,unresolved,binaries']);
}
const cargo = onPath('cargo');
if (instrumenter.length) {
  if (cargo) {
    const cwd = join(root, 'instrumenter');
    add('instrumenter: fmt', 'cargo', ['fmt', '--check'], cwd);
    add('instrumenter: clippy', 'cargo', ['clippy', '--all-targets', '--', '-D', 'warnings'], cwd);
    add('instrumenter: tests', 'cargo', ['test'], cwd);
  } else skipped.push('instrumenter: fmt, clippy and tests (cargo is not installed)');
}
if (crumbs.length) {
  if (cargo) {
    const cwd = join(root, 'game-server');
    add('game-server: fmt', 'cargo', ['fmt', '--check'], cwd);
    add('game-server: clippy', 'cargo', ['clippy', '--workspace', '--all-targets', '--', '-D', 'warnings'], cwd);
    add('game-server: tests', 'cargo', ['test', '--workspace'], cwd);
  } else skipped.push('game-server: fmt, clippy and tests (cargo is not installed)');
}
if (checkClient || instrumenter.length || crumbs.length) {
  const generated = 'client/src/Services';
  const built = {
    instrumenter: existsSync(join(root, generated, 'debugger/wasm/generated/instrumenter.wasm')),
    crumbs: existsSync(join(root, generated, 'crumbs/generated/crumbs.wasm')),
  };
  const stale = {
    instrumenter: instrumenter.length > 0 || !built.instrumenter,
    crumbs: crumbs.length > 0 || !built.crumbs,
  };
  const toBuild = Object.keys(stale).filter((name) => stale[name]);
  const missing = toBuild.filter((name) => !built[name]);
  if (toBuild.length && cargo) {
    const { scripts: rootScripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    const script = toBuild.length === 2 ? 'wasm' : toBuild[0];
    add(`${toBuild.join(' and ')}: build`, 'sh', ['-c', rootScripts[script]]);
  }
  if (!cargo && missing.length) {
    skipped.push(`client: unit tests (they need the ${missing.join(' and ')} built, and cargo is not installed)`);
  } else {
    if (toBuild.length && !cargo) skipped.push(`${toBuild.join(' and ')}: build (cargo is not installed; the unit tests use the old build)`);
    const tests = related ? ['related', '--run', ...clientFiles] : ['run'];
    add(related ? 'client: related unit tests' : 'client: unit tests', bin('client', 'vitest'), tests, join(root, 'client'));
  }
}
if (prose.length) {
  if (onPath('vale')) add('docs: vale', 'vale', prose);
  else skipped.push('docs: vale (vale is not installed; brew install vale)');
}

console.log(`${changed.length} changed files since ${base.slice(0, 8)} (${target})\n`);
if (args.explain) {
  const groups = { client, e2e, instrumenter, crumbs, scripts, workflows, cssFiles, codeFiles, prose,
    config: changed.filter((p) => !p.includes('/') || p.startsWith('.vale/')) };
  for (const [area, files] of Object.entries(groups)) {
    if (files.length) console.log(`${area}: ${files.slice(0, 3).join(', ')}${files.length > 3 ? ' and ' + (files.length - 3) + ' more' : ''}`);
  }
  for (const { name, cmd, args } of checks) {
    const command = [cmd, ...args].map((arg) => arg.replace(root, '').replace(/^.*node_modules\/\.bin\//, ''));
    console.log(`${name}: ${command.slice(0, 5).join(' ')}${command.length > 5 ? ' …' : ''}`);
  }
  for (const reason of skipped) console.log(`Would skip: ${reason}`);
  process.exit(0);
}
const failed = [];
for (const { name, cmd, args, cwd } of checks) {
  if (cmd.includes('node_modules') && !existsSync(cmd)) {
    skipped.push(`${name} (run pnpm install first)`);
    continue;
  }
  console.log(`▶ ${name}`);
  const { status } = spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (status !== 0) failed.push(name);
}

console.log('');
for (const s of skipped) console.log(`- skipped ${s}`);
if (failed.length) {
  console.log(`✗ failed: ${failed.join(', ')}`);
  process.exit(1);
}
console.log(`✓ ${checks.length - skipped.filter((s) => s.includes('pnpm install')).length} checks passed. CI also runs the client build and the e2e suite.`);
