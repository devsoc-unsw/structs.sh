import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { buildBombadilArgs, classifyExitCode, parseArgs, resolveBombadilBinary } from './run.mjs';

const ORIGIN = 'http://127.0.0.1:4173';

const DEFAULTS = {
  path: '/visualiser/linked-lists',
  spec: 'bombadil/specs/smoke.ts',
  timeLimit: '20s',
  viewport: 'desktop',
  exitOnViolation: true,
  allowPaths: [],
  allowUrls: [],
  noSandbox: false,
  skipBuild: false,
  output: undefined,
  baseUrl: undefined,
  port: undefined,
  chromeVariant: undefined,
  crumbsApi: false,
};

const options = (overrides = {}) => ({ ...DEFAULTS, ...overrides });

/** Index of `flag` immediately followed by `value`, or -1. */
const pairIndex = (args, flag, value) =>
  args.findIndex((arg, i) => arg === flag && args[i + 1] === value);

describe('parseArgs', () => {
  it('returns the defaults for no arguments', () => {
    const parsed = parseArgs([]);
    for (const [key, value] of Object.entries(DEFAULTS)) {
      assert.deepEqual(parsed[key], value, `parseArgs([]).${key} should default to ${JSON.stringify(value)}`);
    }
  });

  it('parses every flag', () => {
    const argv = [
      '--path', '/visualiser/bst',
      '--spec', 'bombadil/specs/other.ts',
      '--time-limit', '45s',
      '--viewport', 'phone',
      '--output', 'out/run',
      '--base-url', 'http://localhost:5173',
      '--allow-path', '/a',
      '--allow-path', '/b',
      '--allow-url', 'https://x.test/1',
      '--allow-url', 'https://x.test/2',
      '--no-sandbox',
      '--skip-build',
      '--no-exit-on-violation',
      '--port', '4188',
      '--chrome-variant', 'headless-shell',
    ];
    const expected = {
      path: '/visualiser/bst',
      spec: 'bombadil/specs/other.ts',
      timeLimit: '45s',
      viewport: 'phone',
      output: 'out/run',
      baseUrl: 'http://localhost:5173',
      allowPaths: ['/a', '/b'],
      allowUrls: ['https://x.test/1', 'https://x.test/2'],
      noSandbox: true,
      skipBuild: true,
      exitOnViolation: false,
      port: 4188,
      chromeVariant: 'headless-shell',
    };
    const parsed = parseArgs(argv);
    for (const [key, value] of Object.entries(expected)) {
      assert.deepEqual(parsed[key], value, `parseArgs(${JSON.stringify(argv)}).${key} should be ${JSON.stringify(value)}`);
    }
  });

  const invalid = [
    { argv: ['--viewport', 'tablet'], mentions: /viewport/i, why: 'unknown viewport' },
    { argv: ['--chrome-variant', 'firefox'], mentions: /chrome-variant|variant/i, why: 'unknown chrome variant' },
    { argv: ['--port', '0'], mentions: /port/i, why: 'port 0 is out of range' },
    { argv: ['--port', '-1'], mentions: /port/i, why: 'negative port' },
    { argv: ['--port', 'abc'], mentions: /port/i, why: 'non-numeric port' },
    { argv: ['--port', '70000'], mentions: /port/i, why: 'port above 65535' },
    { argv: ['--path'], mentions: /--path/, why: 'value flag with no value' },
    { argv: ['--bogus'], mentions: /--bogus/, why: 'unknown flag' },
  ];

  for (const { argv, mentions, why } of invalid) {
    it(`throws for ${JSON.stringify(argv)} (${why})`, () => {
      assert.throws(
        () => parseArgs(argv),
        (error) => error instanceof Error && mentions.test(error.message),
        `parseArgs(${JSON.stringify(argv)}) should throw an Error whose message matches ${mentions} (${why})`,
      );
    });
  }
});

describe('buildBombadilArgs', () => {
  it('builds the exact default command line', () => {
    assert.deepEqual(
      buildBombadilArgs(options(), ORIGIN),
      [
        'browser', 'test', '--headless',
        '--width', '1280', '--height', '800',
        '--time-limit', '20s',
        '--exit-on-violation',
        'http://127.0.0.1:4173/visualiser/linked-lists',
        'bombadil/specs/smoke.ts',
      ],
      `buildBombadilArgs(defaults, "${ORIGIN}") should match the default command line`,
    );
  });

  it('uses phone dimensions for viewport "phone"', () => {
    const args = buildBombadilArgs(options({ viewport: 'phone' }), ORIGIN);
    assert.ok(pairIndex(args, '--width', '390') !== -1, `phone viewport should pass --width 390; got ${JSON.stringify(args)}`);
    assert.ok(pairIndex(args, '--height', '844') !== -1, `phone viewport should pass --height 844; got ${JSON.stringify(args)}`);
  });

  const startUrls = [
    { path: '/', origin: ORIGIN, expected: 'http://127.0.0.1:4173/' },
    { path: 'visualiser/linked-lists', origin: ORIGIN, expected: 'http://127.0.0.1:4173/visualiser/linked-lists' },
    { path: '/visualiser/linked-lists', origin: `${ORIGIN}/`, expected: 'http://127.0.0.1:4173/visualiser/linked-lists' },
  ];

  for (const { path, origin, expected } of startUrls) {
    it(`joins origin "${origin}" and path "${path}" into ${expected}`, () => {
      const args = buildBombadilArgs(options({ path }), origin);
      assert.equal(
        args.at(-2),
        expected,
        `buildBombadilArgs({ path: "${path}" }, "${origin}") start URL; got ${JSON.stringify(args)}`,
      );
    });
  }

  it('expands allowPaths against origin and appends allowUrls', () => {
    const opts = options({ allowPaths: ['/a', 'b'], allowUrls: ['https://cdn.test/x'] });
    const args = buildBombadilArgs(opts, `${ORIGIN}/`);
    const allowed = args.flatMap((arg, i) => (arg === '--allow-url' ? [args[i + 1]] : []));
    assert.deepEqual(
      allowed,
      ['http://127.0.0.1:4173/a', 'http://127.0.0.1:4173/b', 'https://cdn.test/x'],
      `allowPaths ["/a","b"] + allowUrls ["https://cdn.test/x"] with origin "${ORIGIN}/"; got ${JSON.stringify(args)}`,
    );
  });

  it('adds --output-path and --output-path-overwrite when output is set', () => {
    const args = buildBombadilArgs(options({ output: 'out/run' }), ORIGIN);
    assert.ok(pairIndex(args, '--output-path', 'out/run') !== -1, `output "out/run" should pass --output-path out/run; got ${JSON.stringify(args)}`);
    assert.ok(args.includes('--output-path-overwrite'), `output set should pass --output-path-overwrite; got ${JSON.stringify(args)}`);
  });

  it('omits output flags when output is undefined', () => {
    const args = buildBombadilArgs(options(), ORIGIN);
    assert.ok(!args.includes('--output-path'), `no output should omit --output-path; got ${JSON.stringify(args)}`);
    assert.ok(!args.includes('--output-path-overwrite'), `no output should omit --output-path-overwrite; got ${JSON.stringify(args)}`);
  });

  it('passes --no-sandbox, --chrome-variant and drops --exit-on-violation when asked', () => {
    const opts = options({ noSandbox: true, chromeVariant: 'headless-shell', exitOnViolation: false });
    const args = buildBombadilArgs(opts, ORIGIN);
    assert.ok(args.includes('--no-sandbox'), `noSandbox: true should pass --no-sandbox; got ${JSON.stringify(args)}`);
    assert.ok(
      pairIndex(args, '--chrome-variant', 'headless-shell') !== -1,
      `chromeVariant "headless-shell" should pass --chrome-variant headless-shell; got ${JSON.stringify(args)}`,
    );
    assert.ok(!args.includes('--exit-on-violation'), `exitOnViolation: false should omit --exit-on-violation; got ${JSON.stringify(args)}`);
  });

  it('omits --no-sandbox and --chrome-variant by default', () => {
    const args = buildBombadilArgs(options(), ORIGIN);
    assert.ok(!args.includes('--no-sandbox'), `defaults should omit --no-sandbox; got ${JSON.stringify(args)}`);
    assert.ok(!args.includes('--chrome-variant'), `defaults should omit --chrome-variant; got ${JSON.stringify(args)}`);
  });

  it('keeps the start URL and spec as the last two arguments with every option set', () => {
    const opts = options({
      spec: 'bombadil/specs/other.ts',
      output: 'out/run',
      allowPaths: ['/a'],
      allowUrls: ['https://cdn.test/x'],
      noSandbox: true,
      chromeVariant: 'headless-shell',
    });
    const args = buildBombadilArgs(opts, ORIGIN);
    assert.deepEqual(
      args.slice(-2),
      ['http://127.0.0.1:4173/visualiser/linked-lists', 'bombadil/specs/other.ts'],
      `positional <startUrl> <spec> should come last; got ${JSON.stringify(args)}`,
    );
  });
});

describe('classifyExitCode', () => {
  const cases = [
    [0, 'pass'],
    [2, 'violation'],
    [1, 'error'],
    [null, 'error'],
    [130, 'error'],
  ];

  for (const [code, expected] of cases) {
    it(`classifies ${code} as ${expected}`, () => {
      assert.equal(classifyExitCode(code), expected, `classifyExitCode(${code}) should be "${expected}"`);
    });
  }
});

describe('resolveBombadilBinary', () => {
  it('resolves an existing native binary on this platform', () => {
    const binPath = resolveBombadilBinary();
    assert.ok(existsSync(binPath), `resolveBombadilBinary() should point to an existing binary; got ${binPath}`);
  });

  it('throws on an unsupported platform', () => {
    assert.throws(
      () => resolveBombadilBinary('win32', 'x64'),
      /unsupported.*win32-x64/i,
      'resolveBombadilBinary("win32", "x64") should throw a descriptive error naming the platform',
    );
  });
});

describe('cancellation with a separately grouped browser descendant', () => {
  it('delivers SIGINT to native bombadil so it cleans up its detached browser before exit', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bombadil-cancel-test-'));
    const pidFile = join(dir, 'browser.pid');
    const sigFile = join(dir, 'signals.log');
    const fakeBombadil = join(dir, 'fake-bombadil.mjs');
    const runnerEntry = join(dir, 'invoke-main.mjs');
    let browserPid;

    writeFileSync(
      fakeBombadil,
      `#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
const browser = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
writeFileSync(${JSON.stringify(pidFile)}, String(browser.pid));
process.on('SIGINT', () => {
  appendFileSync(${JSON.stringify(sigFile)}, 'SIGINT\\n');
  setTimeout(() => {
    browser.once('exit', () => process.exit(0));
    browser.kill('SIGTERM');
  }, 150);
});
setInterval(() => {}, 1000);
`,
    );
    chmodSync(fakeBombadil, 0o755);

    const runModuleUrl = pathToFileURL(join(process.cwd(), 'bombadil/run.mjs')).href;
    writeFileSync(
      runnerEntry,
      `import { main } from ${JSON.stringify(runModuleUrl)};
process.exitCode = await main(['--base-url', 'http://127.0.0.1:1', '--time-limit', '30s'], {
  resolveBinary: () => ${JSON.stringify(fakeBombadil)},
});
`,
    );

    let runner;
    try {
      runner = spawn(process.execPath, [runnerEntry], { stdio: 'ignore' });
      const exitPromise = new Promise((resolve) => runner.once('exit', (code) => resolve(code)));
      const deadline = Date.now() + 5_000;
      while (!existsSync(pidFile) && runner.exitCode === null && runner.signalCode === null && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 25));
      }
      assert.ok(existsSync(pidFile), 'fake bombadil should spawn its detached browser and record its PID');
      browserPid = Number(readFileSync(pidFile, 'utf8').trim());

      runner.kill('SIGTERM');
      const exitCode = await exitPromise;
      assert.equal(exitCode, 143, `runner cancelled by SIGTERM should exit 143; got ${exitCode}`);

      const signals = existsSync(sigFile) ? readFileSync(sigFile, 'utf8').trim().split('\n') : [];
      assert.deepEqual(signals, ['SIGINT'], `runner should deliver SIGINT once; got ${JSON.stringify(signals)}`);

      let browserAlive = false;
      try { process.kill(browserPid, 0); browserAlive = true; } catch { browserAlive = false; }
      assert.equal(browserAlive, false, `detached browser PID ${browserPid} should be terminated during SIGINT cleanup`);
    } finally {
      if (runner && runner.exitCode === null && runner.signalCode === null) runner.kill('SIGKILL');
      if (browserPid) { try { process.kill(-browserPid, 'SIGKILL'); } catch {} }
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
