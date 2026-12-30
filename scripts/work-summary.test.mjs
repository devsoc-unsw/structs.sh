import assert from 'node:assert/strict';
import { it } from 'node:test';
import { openFindings, summary } from './work-summary.mjs';

it('returns the current status with its location, leaving old decisions out', () => {
  const doc = '# Topic\n## Decisions\nOld decision\n## Status (today)\nNext is BFS.\n## Archive\nOld tasks.';
  assert.equal(summary(doc), '4: ## Status (today)\nNext is BFS.');
  assert.match(summary('# Graphs\n## Where things stand\nStaging'), /Staging/);
  assert.match(summary('# Plan\n## Steps\nLong text'), /2: ## Steps/);
});

it('shows unresolved headings and can retrieve one complete finding by exact ID', () => {
  const doc = '- **B1. Broken.** (Fixed in #1.)\n  - proof\n- **B10. Open.** (Minor.)\n  - repro\n- **B11. Another.**\n- **B12. [Fixed in #2] Gone.**';
  assert.equal(openFindings(doc), '3: - **B10. Open.** (Minor.)\n5: - **B11. Another.**');
  assert.equal(openFindings(doc, 'B1'), '1: - **B1. Broken.** (Fixed in #1.)\n  - proof');
  assert.throws(() => openFindings(doc, 'B3'), /B3/);
});
