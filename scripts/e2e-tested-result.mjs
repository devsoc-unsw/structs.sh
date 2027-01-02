// usage: node scripts/e2e-tested-result.mjs <head sha> <PR number> <base sha>
//
// Editing a PR's title or description starts an E2E run that tests nothing. GitHub
// reads the required check `e2e` from the newest run, so without a result there the
// PR could not merge. This waits for the run that did test the commit and fails
// unless its `e2e` job passed.
import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const POLL_MS = 30_000;

/**
 * The `e2e` job's conclusion in the newest run that tested `sha` for this PR, once that run is over.
 * Retargeting can keep the same PR number and head. Require the tested base from the run name too.
 * @returns {Promise<{ url: string, conclusion: string | undefined } | undefined>} undefined when no run tested it
 */
export async function testedResult({ api, sleep }, sha, pr, base) {
  const query = new URLSearchParams({ event: 'pull_request', head_sha: sha, per_page: '100' });
  const { workflow_runs: runs } = await api(`actions/workflows/e2e.yml/runs?${query}`);
  const prefix = `E2E ${pr} ${base} - `;
  const [run] = runs.filter((each) => each.display_title.startsWith(prefix)).sort((a, b) => b.run_number - a.run_number);
  if (!run) return undefined;
  for (let { status } = run; status !== 'completed'; { status } = await api(`actions/runs/${run.id}`)) await sleep(POLL_MS);
  const { jobs } = await api(`actions/runs/${run.id}/jobs?per_page=100`);
  return { url: run.html_url, conclusion: jobs.find(({ name }) => name === 'e2e')?.conclusion };
}

async function api(path) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env;
  const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/${path}`, {
    headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${GITHUB_TOKEN}` },
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`);
  return response.json();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [sha, pr, base] = process.argv.slice(2);
  if (!sha || !pr || !base) throw new Error('usage: node scripts/e2e-tested-result.mjs <head sha> <PR number> <base sha>');
  const result = await testedResult({ api, sleep: setTimeout }, sha, pr, base);
  if (result?.conclusion === 'success') {
    console.log(`E2E passed for ${sha}: ${result.url}`);
  } else {
    console.error(result
      ? `E2E did not pass for ${sha} (${result.conclusion ?? 'no result'}): ${result.url}\nIf it passes when re-run, re-run this job too.`
      : `No E2E run has tested ${sha} against ${base}. Push a commit, or close and reopen the PR.`);
    process.exitCode = 1;
  }
}
