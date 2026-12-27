import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { withPreservedEngineQuery } from './shellChecks.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));

/** Runs one table row: asserts `withPreservedEngineQuery(path, search)`, naming inputs, rule and actual. */
const expectPath = (path, search, expected, why) => {
  const actual = withPreservedEngineQuery(path, search);
  assert.equal(
    actual,
    expected,
    `withPreservedEngineQuery(${show(path)}, ${show(search)}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
  );
};

describe('withPreservedEngineQuery', () => {
  const unchanged = [
    { search: '', why: 'there is no current query to preserve' },
    { search: '?foo=bar', why: 'only the engine param is carried across navigations' },
    { search: '?engine=', why: 'an empty engine value selects nothing' },
    { search: '?engine=%20', why: 'a whitespace-only engine value selects nothing' },
  ];
  for (const { search, why } of unchanged) {
    it(`returns the path unchanged for search ${show(search)}`, () => {
      expectPath('/visualiser/linked-lists', search, '/visualiser/linked-lists', why);
    });
  }

  it('appends the current engine to a bare path', () => {
    expectPath(
      '/visualiser/sorting-algorithms/0102',
      '?engine=wasm',
      '/visualiser/sorting-algorithms/0102?engine=wasm',
      'the fuzzed engine must survive in-app navigation',
    );
  });

  it('carries only engine across, dropping unrelated current params', () => {
    expectPath(
      '/visualiser/linked-lists',
      '?foo=1&engine=ts&bar=2',
      '/visualiser/linked-lists?engine=ts',
      'only engine is preserved; foo and bar belong to the old page',
    );
  });

  it('keeps the path’s own query params and hash', () => {
    expectPath(
      '/visualiser/linked-lists/0102?debug=1#sec',
      '?engine=wasm',
      '/visualiser/linked-lists/0102?debug=1&engine=wasm#sec',
      'engine is appended after existing params and before the hash',
    );
  });

  it('does not overwrite an explicit engine already on the path', () => {
    expectPath(
      '/visualiser/linked-lists?engine=ts',
      '?engine=wasm',
      '/visualiser/linked-lists?engine=ts',
      'an engine chosen explicitly in the target path wins over the current one',
    );
  });

  it('trims whitespace around the engine value', () => {
    expectPath(
      '/visualiser/linked-lists',
      '?engine=%20wasm%20',
      '/visualiser/linked-lists?engine=wasm',
      'surrounding whitespace is not part of the engine name',
    );
  });
});
