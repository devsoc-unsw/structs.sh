import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildBombadilArgs, parseArgs } from './run.mjs';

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
  engine: undefined,
  crumbsApi: false,
};

const options = (overrides = {}) => ({ ...DEFAULTS, ...overrides });
const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));

describe('parseArgs --engine', () => {
  const accepted = [
    { argv: [], expected: undefined, why: 'no --engine flag leaves the app default engine in charge' },
    { argv: ['--engine', 'wasm'], expected: 'wasm', why: '"wasm" selects the Rust engine' },
    { argv: ['--engine', 'ts'], expected: 'ts', why: '"ts" selects the TypeScript engine' },
  ];

  for (const { argv, expected, why } of accepted) {
    it(`parses ${show(argv)} to engine ${show(expected)}`, () => {
      const actual = parseArgs(argv).engine;
      assert.equal(actual, expected, `parseArgs(${show(argv)}).engine should be ${show(expected)} because ${why}; got ${show(actual)}`);
    });
  }

  const invalid = [['--engine', 'rust'], ['--engine', 'WASM'], ['--engine', '']];
  for (const argv of invalid) {
    it(`rejects invalid engine ${show(argv)}`, () => {
      assert.throws(
        () => parseArgs(argv),
        (error) => error instanceof Error && /engine/i.test(error.message) && !/Unknown flag/.test(error.message),
        `parseArgs(${show(argv)}) should throw an Error mentioning "engine" because only "wasm" or "ts" (exact case) are valid (not an "Unknown flag" error); it did not`,
      );
    });
  }

  const missing = [['--engine'], ['--engine', '--path', '/']];
  for (const argv of missing) {
    it(`rejects a missing engine value ${show(argv)}`, () => {
      assert.throws(
        () => parseArgs(argv),
        (error) => error instanceof Error && /--engine/.test(error.message) && !/Unknown flag/.test(error.message),
        `parseArgs(${show(argv)}) should throw an Error naming "--engine" because the flag has no value (not an "Unknown flag" error); it did not`,
      );
    });
  }
});

describe('buildBombadilArgs engine query', () => {
  const startUrls = [
    {
      overrides: {},
      expected: 'http://127.0.0.1:4173/visualiser/linked-lists',
      why: 'no engine means no query string is added',
    },
    {
      overrides: { engine: 'wasm' },
      expected: 'http://127.0.0.1:4173/visualiser/linked-lists?engine=wasm',
      why: 'engine "wasm" is passed to the app as ?engine=wasm',
    },
    {
      overrides: { path: '/visualiser/sorting-algorithms', engine: 'ts' },
      expected: 'http://127.0.0.1:4173/visualiser/sorting-algorithms?engine=ts',
      why: 'engine "ts" is passed to the app as ?engine=ts',
    },
    {
      overrides: { path: '/visualiser/linked-lists?foo=1#top', engine: 'wasm' },
      expected: 'http://127.0.0.1:4173/visualiser/linked-lists?foo=1&engine=wasm#top',
      why: 'existing query params and the hash must survive adding engine',
    },
    {
      overrides: { path: '/visualiser/linked-lists?engine=ts&foo=1', engine: 'wasm' },
      expected: 'http://127.0.0.1:4173/visualiser/linked-lists?engine=wasm&foo=1',
      why: 'the --engine flag replaces an engine already in --path instead of duplicating it',
    },
  ];

  for (const { overrides, expected, why } of startUrls) {
    it(`builds start URL ${expected}`, () => {
      const args = buildBombadilArgs(options(overrides), ORIGIN);
      assert.equal(
        args.at(-2),
        expected,
        `buildBombadilArgs(${show(overrides)}, "${ORIGIN}") start URL should be ${expected} because ${why}; got ${show(args)}`,
      );
    });
  }

  it('leaves --allow-url entries untouched and keeps start URL and spec last', () => {
    const opts = options({ engine: 'wasm', allowPaths: ['/a'], allowUrls: ['https://cdn.test/x'] });
    const args = buildBombadilArgs(opts, ORIGIN);
    const allowed = args.flatMap((arg, i) => (arg === '--allow-url' ? [args[i + 1]] : []));
    const expectedAllowed = [`${ORIGIN}/a`, 'https://cdn.test/x'];
    assert.deepEqual(
      allowed,
      expectedAllowed,
      `buildBombadilArgs(${show(opts)}) --allow-url values should be ${show(expectedAllowed)} because engine only applies to the start URL; got ${show(allowed)}`,
    );
    const tail = args.slice(-2);
    const expectedTail = [`${ORIGIN}/visualiser/linked-lists?engine=wasm`, 'bombadil/specs/smoke.ts'];
    assert.deepEqual(
      tail,
      expectedTail,
      `buildBombadilArgs(${show(opts)}) should end with ${show(expectedTail)} because bombadil takes <startUrl> <spec> last; got ${show(args)}`,
    );
  });
});
