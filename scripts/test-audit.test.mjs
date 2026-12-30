import { it } from 'node:test';
import assert from 'node:assert/strict';
import { audit } from './test-audit.mjs';

it('separates isolated failures from shared failures and excludes pending cases', () => {
  const report = (root, ...statuses) => ({ testResults: [{
    name: root + '/client/src/cart.test.ts',
    assertionResults: statuses.map((status, i) => ({ status, fullName: 'case ' + i, duration: 10 + i })),
  }] });
  const rows = audit([
    report('/runner', 'passed', 'failed', 'pending'),
    report('/local', 'failed', 'failed', 'pending'),
  ]);
  assert.deepEqual(rows, [
    { name: 'src/cart.test.ts · case 1', runs: 2, failed: 2, alone: 1, ms: 22 },
    { name: 'src/cart.test.ts · case 0', runs: 2, failed: 1, alone: 0, ms: 20 },
  ]);
});

it('distinguishes parameter cases with identical titles in one file', () => {
  const test = { fullName: 'array [Array]', status: 'passed' };
  const report = { testResults: [{ name: 'a.ts', assertionResults: [test, test] }] };
  assert.deepEqual(audit([report, report]).map(row => row.runs), [2, 2]);
});

it('does not call a failed assertion isolated when another suite failed to load', () => {
  const rows = audit([{ testResults: [
    { name: 'broken.ts', status: 'failed', assertionResults: [] },
    { name: 'loaded.ts', status: 'failed', assertionResults: [{ fullName: 'bad input', status: 'failed' }] },
  ] }]);
  assert.equal(rows[0].alone, 0, 'an import failure and a failed assertion are two failures');
});
