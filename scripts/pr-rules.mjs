const OTHER_LOCKFILES = new Set(['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'bun.lock', 'bun.lockb']);
const IMAGE_FOLDERS = [/^client\/public\//, /^client\/src\//, /^docs\/docs\/images\//];
export const PRODUCT_CODE = /^(client|e2e|instrumenter|game-server)\//;
const AGENT_CONFIG = /^(\.claude\/|skills-lock\.json$)/;

const basename = (path) => path.slice(path.lastIndexOf('/') + 1);

const finding = (rule, path, message, line) => ({ rule, path, line, message });

const changedPaths = (files) => files.flatMap((f) => (f.oldPath ? [f.path, f.oldPath] : [f.path]));

function forbiddenFiles({ files, tracked }) {
  const findings = [];
  for (const path of tracked) {
    const name = basename(path);
    if (OTHER_LOCKFILES.has(name)) findings.push(finding('forbidden-files', path, 'This repo uses pnpm (pnpm-lock.yaml). Delete this lockfile.'));
    else if (/^\.env(\..+)?$/.test(name) && name !== '.env.example') findings.push(finding('forbidden-files', path, 'Env files hold secrets. Untrack it and add it to .gitignore.'));
    else if (name.endsWith('.tsbuildinfo')) findings.push(finding('forbidden-files', path, 'TypeScript build cache. Untrack it.'));
  }
  for (const { status, path } of files) {
    if (status !== 'D' && path.endsWith('.png') && !IMAGE_FOLDERS.some((re) => re.test(path))) {
      findings.push(finding('forbidden-files', path, 'Screenshots are not committed. Images belong in client/public, client/src or docs/docs/images.'));
    }
  }
  return findings;
}

function debugTags({ addedLines }) {
  return addedLines
    .filter(({ path, text }) => PRODUCT_CODE.test(path) && text.includes('[DEBUG-'))
    .map(({ path, line }) => finding('debug-tags', path, 'Temporary [DEBUG-xxxx] line left in. Remove it before merging.', line));
}

function agentConfigAlone({ files }) {
  const paths = changedPaths(files);
  const agentConfig = paths.filter((p) => AGENT_CONFIG.test(p));
  if (agentConfig.length && agentConfig.length < paths.length) {
    return [finding('agent-config-alone', agentConfig[0], 'Agent config (.claude/, skills-lock.json) goes in its own PR, separate from other changes.')];
  }
  return [];
}

const RULES = [forbiddenFiles, debugTags, agentConfigAlone];

/**
 * @param {{
 *   files: { status: 'A' | 'M' | 'D' | 'R', path: string, oldPath?: string }[],
 *   tracked: string[],
 *   addedLines: { path: string, line: number, text: string }[],
 * }} pr
 * @returns {{ rule: string, path?: string, line?: number, message: string }[]}
 */
export function checkPr(pr) {
  return RULES.flatMap((rule) => rule(pr));
}
