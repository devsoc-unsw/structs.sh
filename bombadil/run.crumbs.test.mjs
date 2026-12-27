// run.mjs --crumbs-api (3a.1): the runner starts the crumbs fixture API before
// the preview server, hands its URL to the preview as VITE_CRUMBS_SERVER_URL
// (keeping the rest of the environment), and closes it at the end, also after a
// failure or a signal. The whole runner is driven here with a fake `pnpm` first
// on PATH (it records its environment, asks the API once, then serves the
// preview port) and a fake bombadil. The runner runs in a child process whose
// entry does not exit by itself: if anything (the API above all) is left open,
// that child never ends and the test fails.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { spawnGroup } from './processGroup.mjs';
import { buildBombadilArgs, parseArgs } from './run.mjs';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** `promise`'s value, or `late` if it takes over `ms`; its timer is cleared either way. */
function within(promise, ms, late) {
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(late), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

describe('parseArgs --crumbs-api', () => {
  it('is off by default and a switch with no value', () => {
    assert.equal(parseArgs([]).crumbsApi, false, 'without the flag no fixture API is started, so nothing changes');
    assert.equal(parseArgs(['--crumbs-api']).crumbsApi, true, 'the flag alone turns it on');
    const both = parseArgs(['--crumbs-api', '--path', '/crumbs', '--skip-build']);
    assert.deepEqual([both.crumbsApi, both.path, both.skipBuild], [true, '/crumbs', true], 'it takes no value, so the next flag is parsed as usual');
    assert.equal(parseArgs(['--path', '/crumbs', '--crumbs-api']).crumbsApi, true, 'last on the line too');
  });
  for (const argv of [['--crumbs-api', '--base-url', 'http://127.0.0.1:5173'], ['--base-url', 'http://127.0.0.1:5173', '--crumbs-api']]) {
    it(`rejects ${show(argv)}, naming both flags`, () => {
      assert.throws(
        () => parseArgs(argv),
        (error) => error instanceof Error && error.message.includes('--crumbs-api') && error.message.includes('--base-url'),
        `parseArgs(${show(argv)}) should throw naming --crumbs-api and --base-url: a server we did not start is not ours to point at the fixture API`,
      );
    });
  }
});

describe('buildBombadilArgs ignores crumbsApi', () => {
  it('builds the same command line with and without it', () => {
    for (const argv of [[], ['--path', '/crumbs', '--allow-path', '/crumbs', '--allow-path', '/', '--no-sandbox', '--time-limit', '60s']]) {
      const off = parseArgs(argv);
      const on = parseArgs([...argv, '--crumbs-api']);
      assert.deepEqual(buildBombadilArgs(on, 'http://127.0.0.1:4173'), buildBombadilArgs(off, 'http://127.0.0.1:4173'), `the API is the preview's business, not bombadil's (${show(argv)})`);
    }
  });
});

/** Runs `node -e <print the variable>` through spawnGroup with `options`; resolves with what it printed. */
async function printed(variable, options) {
  const proc = spawnGroup(process.execPath, ['-e', `process.stdout.write(process.env.${variable} ?? '<unset>')`], { stdio: ['ignore', 'pipe', 'inherit'], ...options });
  let output = '';
  proc.child.stdout.on('data', (chunk) => { output += chunk; });
  const exit = await proc.exited;
  assert.equal(exit.code, 0, 'the child ran');
  return output;
}

describe('spawnGroup env', () => {
  it('gives the child the environment passed', async () => {
    const got = await printed('B3A1_GIVEN', { env: { ...process.env, B3A1_GIVEN: 'from env' } });
    assert.equal(got, 'from env', 'the child must see a variable set only in `env`');
  });
  it('without env, the child has the parent\'s environment', async () => {
    process.env.B3A1_PARENT = 'from parent';
    try {
      assert.equal(await printed('B3A1_PARENT', {}), 'from parent', 'no env means the parent\'s, untouched');
      assert.equal(await printed('B3A1_GIVEN', {}), '<unset>', 'and nothing extra');
    } finally {
      delete process.env.B3A1_PARENT;
    }
  });
});

// The runner end to end, with fakes ------------------------------------------------
const FAKE_PNPM = (record) => `#!/usr/bin/env node
const http = require('node:http');
const { writeFileSync } = require('node:fs');
const args = process.argv.slice(2);
const port = Number(args[args.indexOf('--port') + 1]);
const api = process.env.VITE_CRUMBS_SERVER_URL;
(async () => {
  let probe = null;
  if (api !== undefined) {
    try {
      const res = await fetch(api + '/api/crumbs', { headers: { cookie: 'bombadil-crumbs=status-404' } });
      probe = { status: res.status, timing: res.headers.get('server-timing') };
    } catch (error) { probe = { error: String(error) }; }
  }
  writeFileSync(${JSON.stringify(record)}, JSON.stringify({ args, api: api ?? null, mark: process.env.B3A1_MARK ?? null, probe }));
  const server = http.createServer((req, res) => res.end('ok'));
  server.listen(port, '127.0.0.1', () => console.log('  Local:   http://127.0.0.1:' + server.address().port + '/'));
  process.on('SIGTERM', () => process.exit(0));
})();
`;
const FAKE_BOMBADIL = (started) => `#!/usr/bin/env node
require('node:fs').writeFileSync(${JSON.stringify(started)}, 'started');
const mode = process.env.B3A1_BOMBADIL;
if (mode === 'wait') { process.on('SIGINT', () => process.exit(0)); setInterval(() => {}, 1000); }
else process.exit(Number(mode));
`;
const ENTRY = (runUrl, bombadil, record, result, argv) => `import { readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { main } from ${JSON.stringify(runUrl)};
const code = await main(${JSON.stringify(argv)}, { resolveBinary: () => ${JSON.stringify(bombadil)} });
let api = null;
try { api = JSON.parse(readFileSync(${JSON.stringify(record)}, 'utf8')).api; } catch {}
const closed = api === null ? null : await new Promise((resolve) => {
  const req = request(api + '/api/crumbs', { agent: false }, (res) => { res.resume(); resolve(false); });
  req.on('error', (error) => resolve(error.code === 'ECONNREFUSED'));
  req.end();
});
writeFileSync(${JSON.stringify(result)}, JSON.stringify({ code, closed }));
`;

/** Runs main(argv) in a child with the fakes; `mode` is the fake bombadil's exit code, or 'wait' for a signal. */
async function runRunner(argv, mode, { signalWhenStarted } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'bombadil-crumbs-run-'));
  const [record, result, started, bombadil, entry] = ['preview.json', 'result.json', 'started', 'fake-bombadil', 'entry.mjs'].map((f) => join(dir, f));
  writeFileSync(join(dir, 'pnpm'), FAKE_PNPM(record));
  writeFileSync(bombadil, FAKE_BOMBADIL(started));
  chmodSync(join(dir, 'pnpm'), 0o755);
  chmodSync(bombadil, 0o755);
  writeFileSync(entry, ENTRY(pathToFileURL(join(import.meta.dirname, 'run.mjs')).href, bombadil, record, result, argv));
  const env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, B3A1_MARK: 'kept', B3A1_BOMBADIL: String(mode) };
  delete env.VITE_CRUMBS_SERVER_URL;
  const child = spawn(process.execPath, [entry], { cwd: join(import.meta.dirname, '..'), env, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  try {
    if (signalWhenStarted) {
      const deadline = Date.now() + 8000;
      while (!existsSync(started) && child.exitCode === null && Date.now() < deadline) await pause(25);
      assert.ok(existsSync(started), `bombadil should have started; stderr ${show(stderr)}`);
      child.kill(signalWhenStarted);
    }
    const end = await within(exited, 10_000, 'hung');
    assert.notEqual(end, 'hung', `the runner must end by itself once main returns; something it started is still open. stderr ${show(stderr)}`);
    const preview = existsSync(record) ? JSON.parse(readFileSync(record, 'utf8')) : null;
    const outcome = existsSync(result) ? JSON.parse(readFileSync(result, 'utf8')) : null;
    return { preview, outcome, stderr };
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('main --crumbs-api', { concurrency: true }, () => {
  it('serves the API to the preview, keeps the environment, and closes it when bombadil passes', async () => {
    const { preview, outcome, stderr } = await runRunner(['--skip-build', '--crumbs-api', '--path', '/crumbs'], 0);
    assert.ok(preview, `the fake preview server should have run; stderr ${show(stderr)}`);
    assert.match(preview.api ?? '', /^http:\/\/127\.0\.0\.1:\d+$/, 'the preview gets the API\'s URL in VITE_CRUMBS_SERVER_URL');
    assert.deepEqual(preview.probe, { status: 404, timing: 'reply;desc="status-404"' }, 'the API is already answering when the preview starts');
    assert.equal(preview.mark, 'kept', 'the rest of the environment reaches the preview');
    assert.deepEqual(preview.args.slice(0, 4), ['--dir', 'client', 'run', 'preview'], 'still `pnpm --dir client run preview ...`');
    assert.deepEqual(outcome, { code: 0, closed: true }, 'main passes on bombadil\'s 0 and the API is closed when it returns');
  });
  it('closes the API when bombadil finds a violation', async () => {
    const { outcome } = await runRunner(['--skip-build', '--crumbs-api'], 2);
    assert.deepEqual(outcome, { code: 2, closed: true }, 'a failed run still closes the API');
  });
  it('closes the API when the runner is stopped by a signal', async () => {
    const { outcome, preview } = await runRunner(['--skip-build', '--crumbs-api'], 'wait', { signalWhenStarted: 'SIGTERM' });
    assert.ok(preview?.api, 'the API was started');
    assert.deepEqual(outcome, { code: 143, closed: true }, 'SIGTERM ends the run with 143 and the API closed');
  });
  it('without the flag, starts no API and leaves the preview\'s environment alone', async () => {
    const { preview, outcome } = await runRunner(['--skip-build'], 0);
    assert.equal(preview?.api, null, 'no VITE_CRUMBS_SERVER_URL without --crumbs-api');
    assert.equal(preview?.mark, 'kept', 'the environment is passed through as before');
    assert.deepEqual(outcome, { code: 0, closed: null }, 'the run passes as before');
  });
  it('with --base-url, fails to parse and starts nothing', async () => {
    const { preview, outcome, stderr } = await runRunner(['--crumbs-api', '--base-url', 'http://127.0.0.1:1'], 0);
    assert.equal(preview, null, 'no preview is started');
    assert.deepEqual(outcome, { code: 1, closed: null }, 'a parse error exits 1');
    assert.match(stderr, /--crumbs-api/, 'and says why');
  });
});
