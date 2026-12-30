#!/usr/bin/env node
// It only reads the two commits with git and never runs code from them, so CI
// can run the base branch's copy of this script against an untrusted PR.

import { execFileSync } from 'node:child_process';
import { closeSync, lstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { checkPr, PRODUCT_CODE } from './pr-rules.mjs';
import { findTargetBranch } from './target-branch.mjs';

// pnpm passes a `--` through to the script, so drop it.
const { values: args } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    base: { type: 'string' },
    head: { type: 'string' },
    local: { type: 'boolean', default: false },
    target: { type: 'string' },
  },
});

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const base = args.base ?? git('merge-base', 'HEAD', findTargetBranch(args.target)).trim();
const head = args.local ? undefined : (args.head ?? 'HEAD');
const range = head ? [base, head] : [base];

// -z gives raw paths. Without it git quotes names with non-ASCII or control
// characters, and a quoted name would slip past every path rule.
const nulList = (text) => text.split('\0').filter(Boolean);
const statusRecords = [];
for (const fields = nulList(git('diff', '-z', '--name-status', '-M', ...range)); fields.length; ) {
  const status = fields.shift()[0];
  statusRecords.push(status === 'R' || status === 'C' ? { status, oldPath: fields.shift(), path: fields.shift() } : { status, path: fields.shift() });
}

const files = statusRecords.map(({ status, path, oldPath }) =>
  status === 'R' ? { status, path, oldPath } : { status: status === 'C' ? 'A' : status, path },
);

const untracked = args.local ? nulList(git('ls-files', '-z', '--others', '--exclude-standard')) : [];
for (const path of untracked) files.push({ status: 'A', path });

// Patch headers can't be made NUL-safe, so decode git's C-style quoting.
const unquote = (raw) => {
  if (!raw.startsWith('"')) return raw;
  const bytes = [];
  const named = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '"': 34, '\\': 92 };
  const body = raw.slice(1, -1);
  for (let i = 0; i < body.length; i++) {
    if (body[i] !== '\\') {
      bytes.push(...Buffer.from(body[i]));
    } else if (/[0-7]/.test(body[i + 1])) {
      bytes.push(parseInt(body.slice(i + 1, i + 4), 8));
      i += 3;
    } else {
      bytes.push(named[body[++i]]);
    }
  }
  return Buffer.from(bytes).toString('utf8');
};

const addedLines = [];
let current;
let lineNo = 0;
// "+++ " names the file only in the header before the first hunk.
// Inside a hunk it is a line that starts with "++", such as "++ counter;".
let inHeader = false;
for (const row of git('diff', '-U0', '--no-color', '--no-ext-diff', '-M', ...range).split('\n')) {
  if (row.startsWith('diff --git ')) {
    inHeader = true;
    current = undefined;
  } else if (inHeader && row.startsWith('+++ ')) {
    current = unquote(row.slice(4)).replace(/^b\//, '');
  } else if (row.startsWith('@@')) {
    inHeader = false;
    lineNo = Number(/\+(\d+)/.exec(row)[1]);
  } else if (!inHeader && row.startsWith('+') && current) {
    addedLines.push({ path: current, line: lineNo++, text: row.slice(1) });
  }
}
// Only debug-tags needs untracked contents. Keep every path for filename rules.
// Like Git, treat a NUL in the first 8000 bytes as binary. Never follow symlinks.
const prefix = Buffer.alloc(8000);
for (const path of untracked) {
  if (!PRODUCT_CODE.test(path) || !lstatSync(path, { throwIfNoEntry: false })?.isFile()) continue;
  const fd = openSync(path, 'r');
  try {
    const length = readSync(fd, prefix, 0, prefix.length, 0);
    if (prefix.subarray(0, length).includes(0)) continue;
    readFileSync(fd, 'utf8')
      .split('\n')
      .forEach((text, i) => addedLines.push({ path, line: i + 1, text }));
  } finally {
    closeSync(fd);
  }
}

// The head commit's files, not the checkout's: in CI the checkout is the base branch.
const tracked = head ? nulList(git('ls-tree', '-z', '-r', '--name-only', head)) : [...nulList(git('ls-files', '-z')), ...untracked];

const findings = checkPr({ files, tracked, addedLines });

for (const f of findings) {
  const where = f.path ? `${f.path}${f.line ? `:${f.line}` : ''}` : '';
  if (process.env.GITHUB_ACTIONS) {
    console.log(`::error title=${f.rule}${f.path ? `,file=${f.path}` : ''}${f.line ? `,line=${f.line}` : ''}::${f.message}`);
  }
  console.log(`✗ ${f.rule}  ${where}\n    ${f.message}`);
}

if (findings.length) process.exit(1);
console.log(`PR rules: ${files.length} changed files checked, no failures.`);
