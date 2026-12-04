#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const USES_LINE = /^\s*(?:-\s+)?uses:\s*(.+)$/;
const PINNED_SHA_WITH_COMMENT = /^(['"]?)[^\s#'"]+@[0-9a-f]{40}\1\s+#\s*\S/;

function isLocalOrDocker(value) {
  const unquoted = value.replace(/^['"]|['"]$/g, '');
  return unquoted.startsWith('./') || unquoted.startsWith('docker://');
}

export function checkWorkflowText(filePath, content) {
  const lines = content.split(/\r?\n/);
  const findings = [];

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    if (/^\s*#/.test(rawLine)) continue;
    const match = USES_LINE.exec(rawLine);
    if (!match) continue;
    const value = match[1].trim();
    if (isLocalOrDocker(value)) continue;
    if (!PINNED_SHA_WITH_COMMENT.test(value)) {
      findings.push({
        path: filePath,
        line: i + 1,
        rule: 'pin-action-sha',
        message: `Pin GitHub Action to a 40-char lowercase commit SHA with a version comment: \`${value}\``,
      });
    }
  }

  return findings;
}

function main() {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  const workflowDir = join(repoRoot, '.github', 'workflows');
  const files = existsSync(workflowDir)
    ? readdirSync(workflowDir)
        .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
        .sort()
        .map((name) => join(workflowDir, name))
    : [];

  const findings = [];
  for (const fullPath of files) {
    const relPath = relative(repoRoot, fullPath).replace(/\\/g, '/');
    findings.push(...checkWorkflowText(relPath, readFileSync(fullPath, 'utf8')));
  }

  if (findings.length === 0) {
    console.log(`Workflow checks OK (${files.length} files checked).`);
    return 0;
  }

  for (const { path, line, rule, message } of findings) {
    console.log(`${path}:${line} [${rule}] ${message}`);
  }
  return 1;
}

const isEntryPoint = () => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};

if (isEntryPoint()) process.exitCode = main();
