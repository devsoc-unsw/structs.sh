import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function audit(reports) {
  const tests = new Map();
  for (const { testResults } of reports) {
    const failures = testResults.reduce((sum, suite) => {
      const failed = suite.assertionResults.filter(test => test.status === 'failed').length;
      return sum + (failed || Number(suite.status === 'failed'));
    }, 0);
    for (const suite of testResults) {
      const path = suite.name.replaceAll('\\', '/').split('/client/').at(-1);
      const seen = new Map();
      for (const { fullName, status, duration } of suite.assertionResults) {
        const occurrence = (seen.get(fullName) ?? 0) + 1;
        seen.set(fullName, occurrence);
        if (status !== 'passed' && status !== 'failed') continue;
        const name = path + ' · ' + fullName + (occurrence === 1 ? '' : ` [case ${occurrence}]`);
        const row = tests.get(name) ?? { name, runs: 0, failed: 0, alone: 0, ms: 0 };
        row.runs++;
        row.ms += duration ?? 0;
        if (status === 'failed') {
          row.failed++;
          if (failures === 1) row.alone++;
        }
        tests.set(name, row);
      }
    }
  }
  return [...tests.values()].sort((a, b) => b.alone - a.alone || b.failed - a.failed || b.ms - a.ms);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const paths = process.argv.slice(2);
  if (!paths.length) throw new Error('Usage: pnpm test:audit <vitest.json> [...]');
  const rows = audit(paths.map(path => JSON.parse(readFileSync(path, 'utf8'))));
  console.log(`${rows.length} test names across ${paths.length} reports. A sole failure is a lead, not proof of a regression.`);
  console.log('Sole failures | Failures | Runs | Total ms | Test');
  for (const row of rows.slice(0, 20)) {
    console.log([row.alone, row.failed, row.runs, Math.round(row.ms), row.name].join(' | '));
  }
}
