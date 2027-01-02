// Editing a PR's title or description starts an E2E run that tests nothing. It is then the
// newest run, the one GitHub reads the required check from, so it repeats the real result.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { testedResult } from './e2e-tested-result.mjs';

const SHA = 'abc123';
const PR = 7;
const BASE = 'def456';
const run = (id, over = {}) => ({ id, run_number: id, status: 'completed', display_title: `E2E ${PR} ${BASE} - fix: a bug`, html_url: `https://runs/${id}`, ...over });
const textEdit = (id) => run(id, { display_title: 'E2E (text edit)' });
const jobs = (conclusion) => [{ name: 'e2e (1/5)', conclusion: 'success' }, { name: 'e2e', conclusion }, { name: 'changes', conclusion: 'success' }];

/** GitHub's API with these runs. `later` holds the statuses a run goes through each time it is asked for again. */
function github({ runs, jobsOf = {}, later = [] }) {
  const calls = [];
  const sleeps = [];
  const api = async (path) => {
    calls.push(path);
    if (path.startsWith('actions/workflows/e2e.yml/runs?')) return { workflow_runs: runs };
    const [, id, rest] = /^actions\/runs\/(\d+)(\/jobs\?.*)?$/.exec(path) ?? assert.fail(`unexpected API path ${path}`);
    return rest ? { jobs: jobsOf[id] ?? [] } : { status: later.shift() ?? assert.fail(`run ${id} was asked for again after it completed`) };
  };
  return { api, calls, sleeps, sleep: async (ms) => sleeps.push(ms) };
}

const cases = [
  ['the run that tested the commit passed', { runs: [textEdit(2), run(1)], jobsOf: { 1: jobs('success') } }, 1, 'success'],
  ['it failed', { runs: [textEdit(2), run(1)], jobsOf: { 1: jobs('failure') } }, 1, 'failure'],
  ['several text edits came after it', { runs: [textEdit(4), textEdit(3), run(2)], jobsOf: { 2: jobs('success'), 3: jobs('success') } }, 2, 'success'],
  ['a newer run on the same base failed', { runs: [run(1), textEdit(3), run(2)], jobsOf: { 1: jobs('success'), 2: jobs('failure') } }, 2, 'failure'],
  ['the PR was titled like a text edit, then retargeted', { runs: [textEdit(3), run(2, { display_title: `E2E ${PR} ${BASE} - E2E (text edit)` }), run(1, { display_title: `E2E ${PR} old - original` })], jobsOf: { 1: jobs('success'), 2: jobs('failure') } }, 2, 'failure'],
  ['another PR of the same commit passed later', { runs: [run(3, { display_title: `E2E 70 ${BASE} - docs` }), run(2, { display_title: `E2E 8 ${BASE} - E2E ${PR} ${BASE} - x` }), run(1)], jobsOf: { 1: jobs('failure'), 2: jobs('success'), 3: jobs('success') } }, 1, 'failure'],
  ['it was cancelled before its last job', { runs: [textEdit(2), run(1, { conclusion: 'cancelled' })] }, 1, undefined],
];

describe('testedResult', () => {
  for (const [name, state, id, conclusion] of cases) {
    it(`${name} -> run ${id}, ${conclusion}`, async () => {
      const actual = await testedResult(github(state), SHA, PR, BASE);
      assert.deepEqual(actual, { url: `https://runs/${id}`, conclusion }, `${name}: received ${JSON.stringify(actual)}`);
    });
  }

  it('asks only for pull request runs of the commit', async () => {
    const fake = github({ runs: [run(1)], jobsOf: { 1: jobs('success') } });
    await testedResult(fake, SHA, PR, BASE);
    const query = new URLSearchParams(fake.calls[0].split('?')[1]);
    assert.deepEqual([query.get('head_sha'), query.get('event')], [SHA, 'pull_request'], `first request was ${fake.calls[0]}`);
  });

  it('waits for a run that is still going', async () => {
    const fake = github({ runs: [textEdit(2), run(1, { status: 'queued' })], later: ['in_progress', 'in_progress', 'completed'], jobsOf: { 1: jobs('success') } });
    const actual = await testedResult(fake, SHA, PR, BASE);
    assert.equal(actual.conclusion, 'success', 'queued, in progress twice, then completed: expected the final result');
    assert.equal(fake.sleeps.length, 3, `expected one wait before each of the 3 status requests, received ${fake.sleeps.length}`);
  });

  it('cannot repeat a green run from the old base while the retargeted run is missing', async () => {
    const previous = run(1, { display_title: `E2E ${PR} old - fix: old target` });
    const fake = github({ runs: [textEdit(2), previous], jobsOf: { 1: jobs('success') } });
    assert.equal(await testedResult(fake, SHA, PR, BASE), undefined, 'the PR and head match but the base changed');
  });

  it('finds no result when only text edits ran', async () => {
    assert.equal(await testedResult(github({ runs: [textEdit(2), textEdit(1)] }), SHA, PR, BASE), undefined, 'text edits test nothing, so they give no result');
  });
});

describe('node scripts/e2e-tested-result.mjs <head sha> <PR number> <base sha>', () => {
  for (const [name, runs, conclusion, expected] of [
    ['legacy result has no base identity', [run(1, { display_title: `E2E ${PR} - fix: old target` })], 'success', 1],
    ['E2E passed', [run(1)], 'success', 0], ['E2E failed', [run(1)], 'failure', 1], ['E2E was skipped', [run(1)], 'skipped', 1], ['nothing tested the commit', [textEdit(1)], 'success', 1],
  ]) {
    it(`${name} -> exit ${expected}`, async () => {
      const { api } = github({ runs, jobsOf: { 1: jobs(conclusion) } });
      const server = createServer(async ({ url }, response) => response.end(JSON.stringify(await api(url.replace('/repos/o/r/', '')))));
      await new Promise((done) => server.listen(0, '127.0.0.1', done));
      const env = { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`, GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't' };
      const script = fileURLToPath(new URL('e2e-tested-result.mjs', import.meta.url));
      const [code, output] = await new Promise((done) => execFile(process.execPath, [script, SHA, String(PR), BASE], { env }, (error, stdout, stderr) => done([error?.code ?? 0, stdout + stderr])));
      server.close();
      assert.equal(code, expected, `${name}: expected exit ${expected}, received ${code}, output ${JSON.stringify(output)}`);
    });
  }
});
