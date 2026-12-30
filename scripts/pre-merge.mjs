import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// A text edit must never turn a failed, cancelled or pending run green.
export function canReuse(runs, pr, base, head) {
  const title = `Checks ${pr} ${base} ${head}`;
  const latest = runs.filter(run => run.display_title === title).sort((a, b) => b.run_number - a.run_number)[0];
  return latest?.conclusion === 'success';
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { workflow_runs: runs } = JSON.parse(readFileSync(0, 'utf8'));
  const { PR, BASE_SHA, HEAD_SHA } = process.env;
  console.log(`reuse=${canReuse(runs, PR, BASE_SHA, HEAD_SHA)}`);
}
