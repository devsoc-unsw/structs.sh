// PRs that cannot affect the app skip the E2E jobs, and the required check `e2e`
// still passes for them. The real shell steps of .github/workflows/e2e.yml are run
// here, because a mistake there could turn that check green without E2E.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { needsE2e } from './e2e-needed.mjs';

const scriptsDir = fileURLToPath(new URL('.', import.meta.url));
const fmt = (value) => JSON.stringify(value);

describe('needsE2e', () => {
  const SKIP = [
    'bombadil/src/spec.ts', 'docs/roadmap.md', 'docs/deep/image.png', '.claude/rules/testing.md',
    '.agents/x/run.mjs', '.vale/a.yml', 'README.md', 'AGENTS.md', 'skills-lock.json', '.vale.ini',
    '.github/workflows/bombadil.yml',
  ];
  const RUN = [
    'client/src/App.tsx', 'e2e/tests/a.spec.ts', 'instrumenter/src/lib.rs', 'game-server/crumbs/src/lib.rs',
    'docker/nginx.conf', 'docker-compose.yml', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml',
    'rust-toolchain.toml', 'scripts/a.mjs', '.github/workflows/e2e.yml', '.github/workflows/bombadil-old.yml',
    'brand-new-folder/a.md', 'client/docs/x.ts', 'docs-old/x.md', '.claude-old/x.md', 'bombadil.ts', 'README.mdx',
    'client/README.md', 'client/skills-lock.json', 'client/.vale.ini', 'client/.github/workflows/bombadil.yml',
  ];
  const MIXED = [[], ['docs/a.md', 'client/a.ts'], ['client/a.ts', 'docs/a.md']];
  const one = (path) => [path];
  for (const [expected, lists] of [[false, [...SKIP.map(one), SKIP]], [true, [...RUN.map(one), ...MIXED]]]) {
    it(`is ${expected} for each of ${lists.length} lists of paths`, () => {
      const wrong = lists.filter((paths) => needsE2e(paths) !== expected);
      assert.deepEqual(wrong, [], `needsE2e: expected ${expected}, received something else for each of ${fmt(wrong)}`);
    });
  }
});

const scratch = mkdtempSync(join(tmpdir(), 'e2e-needed-'));
after(() => rmSync(scratch, { recursive: true, force: true }));
const repo = join(scratch, 'repo');
// Git hooks set GIT_DIR and friends, which would point the test repo at ours.
// Without config files, no hooks path or signing applies either.
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT'))),
  PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH}`,
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com',
};
const git = (...args) => execFileSync('git', args, { cwd: repo, env, encoding: 'utf8', stdio: 'pipe' }).trim();
const reset = (commitish) => git('reset', '-q', '--hard', commitish);

/** Commits new files at `paths`, after an optional git command such as `['rm', 'client/a.ts']`. */
function commit(paths, command) {
  if (command) git(...command);
  for (const path of paths) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), `contents of ${path}\n`.repeat(20));
  }
  git('add', '-A');
  git('commit', '-q', '--allow-empty', '-m', 'change');
}

before(() => {
  mkdirSync(repo);
  git('init', '-q', '-b', 'main', '--template=');
  symlinkSync(scriptsDir, join(repo, 'scripts'), 'junction'); // Windows lets any user make a junction.
  commit(['client/a.ts', 'docs/b.md']);
  git('tag', 'start');
});

describe('node scripts/e2e-needed.mjs <base> <head>', () => {
  const PARENT = ['HEAD^1', 'HEAD'];
  const cases = [
    ['a docs-only change', PARENT, 'needed=false', ['docs/new.md']],
    ['a client change', PARENT, 'needed=true', ['client/new.ts']],
    ['a deleted client file', PARENT, 'needed=true', [], ['rm', 'client/a.ts']],
    ['client/a.ts moved to docs/a.ts', PARENT, 'needed=true', [], ['mv', 'client/a.ts', 'docs/a.ts']],
    ['docs/b.md moved to docs/c.md', PARENT, 'needed=false', [], ['mv', 'docs/b.md', 'docs/c.md']],
    ['unusual names in docs', PARENT, 'needed=false', ['docs/é.md', 'docs/a b.md', 'docs/say "hi".md', 'é notes.md']],
    ['no changed files', PARENT, 'needed=true', []],
    ['an unknown base', ['no-such-ref', 'HEAD'], 'failure'],
    ['an unknown head', ['HEAD', 'no-such-ref'], 'failure'],
    ['no head', ['HEAD'], 'failure'],
    ['no arguments', [], 'failure'],
    ['an empty base', ['', 'HEAD'], 'failure'],
  ];
  for (const [name, args, expected, paths, gitCommand] of cases) {
    it(`${name} -> ${expected}`, () => {
      reset('start');
      if (paths) commit(paths, gitCommand);
      const command = ['scripts/e2e-needed.mjs', ...args];
      const { status, stdout, stderr } = spawnSync(process.execPath, command, { cwd: repo, env, encoding: 'utf8' });
      const failed = status !== 0 && !stdout.includes('needed=');
      assert.ok(expected === 'failure' ? failed : status === 0 && stdout === `${expected}\n`,
        `${name}, arguments ${fmt(args)}: expected ${expected} (a failure exits non-zero without a needed= line, ` +
          `anything else exits 0 with only that line), received exit ${status}, stdout ${fmt(stdout)}, stderr ${fmt(stderr)}`);
    });
  }
});

/** Reads an unindented `key` from YAML text: its inline value, or the lines nested under it, unindented. */
function read(yaml = '', key) {
  const [, rest, nested] = new RegExp(`^${key}:(.*)\\n((?:(?: .*)?\\n)*)`, 'm').exec(`${yaml}\n`) ?? [];
  const inline = rest?.replace(/(^|\s)#.*$/, '').trim();
  if (inline === undefined || (inline && !/^\|[-+]?$/.test(inline))) return inline;
  const indent = /^ +(?=\S)/m.exec(nested)?.[0] ?? '';
  return nested.replaceAll(new RegExp(`^${indent}`, 'gm'), '').trimEnd();
}

const workflow = readFileSync(join(scriptsDir, '../.github/workflows/e2e.yml'), 'utf8');
const job = (name) => read(read(workflow, 'jobs'), name);
const stepsOf = (name) => (read(job(name), 'steps') ?? '').split(/^- /m).slice(1).map((step) => step.replace(/^ {2}/gm, ''));

function onlyRunStep(name, condition) {
  const [step, ...others] = stepsOf(name).filter((each) => read(each, 'run') && read(each, 'if') === condition);
  const script = read(step, 'run');
  assert.ok(script && !others.length && !script.includes('${{'),
    `job ${name}: expected one step with run:, its script free of \${{ }}, received ${fmt(script)} and ${others.length} more`);
  return { step, script };
}

function assertText(what, actual, expected) {
  const received = actual?.replace(/\s+/g, ' ');
  assert.equal(received, expected, `e2e.yml, ${what}:\n  expected ${expected ?? 'not set'}\n  received ${received ?? 'not set'}`);
}

function assertEnv(name, step, expected) {
  for (const [key, value] of Object.entries(expected)) {
    assertText(`${name}, env ${key}`, read(read(step, 'env'), key), `\${{ ${value} }}`);
  }
}

function assertNeeds(name, expected) {
  const needs = (read(job(name), 'needs')?.match(/[\w-]+/g) ?? []).sort();
  assert.deepEqual(needs, expected, `job ${name}, needs: expected ${fmt(expected)}, received ${fmt(needs)}`);
}

const TEXT_EDIT = "github.event.action == 'edited' && !github.event.changes.base";

const TESTED = `\${{ !(${TEXT_EDIT}) }}`;

describe('e2e.yml: triggers', () => {
  it('runs when a PR is opened, reopened, pushed to or edited', () => {
    const types = read(read(read(workflow, 'on'), 'pull_request'), 'types')?.match(/\w+/g) ?? [];
    const expected = ['edited', 'opened', 'reopened', 'synchronize'];
    assert.deepEqual(types.sort(), expected, `on.pull_request.types: expected ${fmt(expected)}, received ${fmt(types)}`);
  });

  it('a title or description edit does not cancel a running suite', () => {
    const concurrency = read(workflow, 'concurrency');
    assertText('concurrency.group', read(concurrency, 'group'),
      `e2e-\${{ github.event.pull_request.number || github.run_id }}\${{ ${TEXT_EDIT} && '-text-edit' || '' }}`);
    assertText('concurrency.cancel-in-progress', read(concurrency, 'cancel-in-progress'), 'true');
  });
});

describe('e2e.yml: job changes', () => {
  it('passes the event to the script and its answer to the other jobs', () => {
    const { step } = onlyRunStep('changes');
    assertEnv('changes', step, { ACTION: 'github.event.action', OLD_BASE: 'github.event.changes.base.ref.from' });
    assertText('changes, output needed', read(read(job('changes'), 'outputs'), 'needed'),
      `\${{ steps.${read(step, 'id')}.outputs.needed }}`);
  });

  it('checks out the merge commit with its parents', () => {
    const inputs = read(stepsOf('changes').find((step) => read(step, 'uses')?.startsWith('actions/checkout@')), 'with');
    const depth = read(inputs, 'fetch-depth');
    assert.ok(depth === '0' || Number(depth) >= 2,
      `changes, checkout fetch-depth: expected 0 or at least 2 so HEAD^1 exists, received ${depth ?? 'the default of 1'}`);
    assertText('changes, checkout ref (the PR head would hide earlier commits from HEAD^1)', read(inputs, 'ref'), undefined);
  });

  // Each HEAD is a merge commit like GitHub's, whose base has moved on since the PR branched.
  const merge = (inPr, inBase) => {
    reset('start');
    commit([inPr]);
    const pr = git('rev-parse', 'HEAD');
    reset('start');
    commit([inBase]);
    git('merge', '-q', '--no-ff', '-m', 'merge', pr);
    return git('rev-parse', 'HEAD');
  };
  const heads = {};
  before(() => {
    heads.docs = merge('docs/pr.md', 'client/base.ts');
    heads.client = merge('client/pr.ts', 'docs/base.md');
    heads['no parent'] = git('rev-parse', 'start');
  });

  const cases = [
    ['pull_request', 'docs', 'opened', '', false],
    ['pull_request', 'client', 'opened', '', true],
    ['pull_request', 'client', 'reopened', '', true],
    ['pull_request', 'docs', 'synchronize', '', false],
    ['pull_request', 'client', 'synchronize', '', true],
    ['pull_request', 'client', 'edited', '', false],
    ['pull_request', 'no parent', 'edited', '', false], // The diff would fail here, so it must not run.
    ['pull_request', 'client', 'edited', 'feature/app', true],
    ['pull_request', 'docs', 'edited', 'feature/app', false],
    ['workflow_dispatch', 'docs', '', '', true],
    ['pull_request', 'no parent', 'opened', '', undefined],
  ];
  for (const [GITHUB_EVENT_NAME, head, ACTION, OLD_BASE, needed] of cases) {
    const expected = needed === undefined ? 'a non-zero exit and no output' : `exit 0 and output needed=${needed}`;
    const name = `${GITHUB_EVENT_NAME} ACTION=${fmt(ACTION)} OLD_BASE=${fmt(OLD_BASE)}, diff: ${head}`;
    it(`${name} -> ${expected}`, () => {
      const { script } = onlyRunStep('changes');
      reset(heads[head]);
      const GITHUB_OUTPUT = join(scratch, 'output');
      writeFileSync(GITHUB_OUTPUT, '');
      const { status, stdout, stderr } = spawnSync('bash', ['-e', '-c', script], {
        cwd: repo, encoding: 'utf8', env: { ...env, GITHUB_EVENT_NAME, ACTION, OLD_BASE, GITHUB_OUTPUT },
      });
      const output = readFileSync(GITHUB_OUTPUT, 'utf8');
      const ok = needed === undefined ? status !== 0 && output === '' : status === 0 && output === `needed=${needed}\n`;
      assert.ok(ok, `${name}: expected ${expected}, received exit ${status}, output ${fmt(output)}, logs ${fmt(stdout + stderr)}`);
    });
  }
});

describe('e2e.yml: jobs that depend on changes', () => {
  for (const name of ['e2e-shard', 'e2e-release', 'e2e-crumbs-stack']) {
    it(`${name} runs only when E2E is needed`, () => {
      assertNeeds(name, ['changes']);
      assertText(`${name}, if`, read(job(name), 'if'), "needs.changes.outputs.needed == 'true'");
    });
  }
});

describe('e2e.yml: required check e2e', () => {
  // GitHub reads the check from the newest run of the workflow, so a run without it blocks the PR.
  it('has the same name on a title or description edit', () => {
    assertText('e2e, name', read(job('e2e'), 'name'), 'e2e');
  });

  it('repeats the result of the run that tested the commit on a title or description edit', () => {
    assertText('run-name', read(workflow, 'run-name'), `\${{ ${TEXT_EDIT} && 'E2E (text edit)' || github.event.pull_request && format('E2E {0} {1} - {2}', github.event.pull_request.number, github.event.pull_request.base.sha, github.event.pull_request.title) || 'E2E' }}`);
    const { step, script } = onlyRunStep('e2e', TEXT_EDIT);
    assertText('e2e, text edit script', script, 'node scripts/e2e-tested-result.mjs "$HEAD_SHA" "$PR" "$BASE_SHA"');
    assertEnv('e2e', step, { HEAD_SHA: 'github.event.pull_request.head.sha', BASE_SHA: 'github.event.pull_request.base.sha', PR: 'github.event.pull_request.number', GITHUB_TOKEN: 'github.token' });
    assertText('e2e, text edit continue-on-error', read(step, 'continue-on-error'), undefined);
    const permissions = read(job('e2e'), 'permissions');
    for (const scope of ['actions', 'contents']) assertText(`e2e, permission ${scope}`, read(permissions, scope), 'read');
  });

  it('always runs and reads the results of the other jobs', () => {
    const { step } = onlyRunStep('e2e', TESTED);
    assertNeeds('e2e', ['changes', 'e2e-release', 'e2e-shard']);
    assertText('e2e, if', read(job('e2e'), 'if'), 'always()');
    for (const yaml of [job('e2e'), step]) assertText('e2e, continue-on-error', read(yaml, 'continue-on-error'), undefined);
    assertEnv('e2e', step, {
      CHANGES: 'needs.changes.result', NEEDED: 'needs.changes.outputs.needed',
      RESULT: 'needs.e2e-shard.result', RELEASE: 'needs.e2e-release.result',
    });
  });

  // One bash process, with a `set -e` subshell per combination, prints "<results> <exit code>" lines.
  const EVERY_COMBINATION = `
    export CHANGES RESULT RELEASE
    for CHANGES in $STATES; do for RESULT in $STATES; do for RELEASE in $STATES; do
      ( set -e; eval "$SCRIPT" ) >/dev/null 2>&1
      echo "$CHANGES $RESULT $RELEASE $?"
    done; done; done`;
  const passing = { true: ['success success success'], false: ['success skipped skipped'] };
  for (const NEEDED of ['true', 'false', '', 'TRUE', '*', undefined]) {
    const expected = passing[NEEDED] ?? [];
    it(`NEEDED=${NEEDED === undefined ? '(unset)' : fmt(NEEDED)} passes only for ${fmt(expected)}`, () => {
      const { stdout, stderr } = spawnSync('bash', ['-c', EVERY_COMBINATION], {
        encoding: 'utf8',
        env: {
          PATH: env.PATH, SCRIPT: onlyRunStep('e2e', TESTED).script, STATES: 'success failure cancelled skipped',
          ...(NEEDED === undefined ? {} : { NEEDED }),
        },
      });
      const lines = stdout.trim().split('\n');
      assert.equal(lines.length, 64, `NEEDED=${NEEDED}: expected 64 combinations to run, received ${lines.length} ${stderr}`);
      const actual = lines.filter((line) => line.endsWith(' 0')).map((line) => line.slice(0, -2));
      assert.deepEqual(actual, expected,
        `NEEDED=${NEEDED}: CHANGES RESULT RELEASE combinations that exit 0: expected ${fmt(expected)}, received ${fmt(actual)}`);
    });
  }
});
