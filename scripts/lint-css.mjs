#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const TARGET_DIRS = [
  'client/src/ui',
  'client/src/landing',
  'client/src/crumbs',
  'client/src/visualiser',
];

export const LEGACY_HEX_CEILINGS = {
  'client/src/landing/Landing.module.css': 35,
  'client/src/landing/Sponsors.module.css': 2,
  'client/src/crumbs/CrumbArray.module.css': 1,
  'client/src/crumbs/Crumbs.module.css': 14,
  'client/src/visualiser/CodePanel.module.css': 2,
  'client/src/visualiser/Operations.module.css': 4,
  'client/src/visualiser/Shortcuts.module.css': 14,
  'client/src/visualiser/Transport.module.css': 4,
  'client/src/visualiser/Visualiser.module.css': 27,
};

const VISUALISER_PATH = /(^|\/)client\/src\/visualiser\//;
const TRANSITION_DECL = /(?:^|[;{}])\s*(transition(?:-property)?)\s*:\s*([^;{}]+)/gi;
const TIMING_DECL = /(?:^|[;{}])\s*((?:transition|animation)(?:-timing-function)?)\s*:\s*([^;{}]+)/gi;
const SCALE_ZERO = /(?<![a-zA-Z0-9_-])scale\(\s*0\s*\)/gi;
const BARE_EASE_IN = /(?<![a-zA-Z0-9_-])ease-in(?!-out)(?![a-zA-Z0-9_-])/i;
const TOPIC_CLASS =
  /\.(hash-table|hashTable|linked-list|linkedList|binary-search-tree|binarySearchTree|bst|avl|sorting|heap)(?=[-_A-Z]|(?![a-zA-Z0-9_-]))/g;
const URL_FUNC = /url\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^)]*)\s*\)/gi;
const HEX_COLOUR = /(?<![a-zA-Z0-9_-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![a-zA-Z0-9_-])/g;

function stripCssComments(content) {
  return content.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '));
}

function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

export function checkCssText(filePath, content) {
  const stripped = stripCssComments(content);
  const findings = [];

  for (const match of stripped.matchAll(TRANSITION_DECL)) {
    const value = match[2];
    const allMatch = /\ball\b/i.exec(value);
    if (!allMatch) continue;
    const valueOffset = match[0].length - value.length;
    findings.push({
      path: filePath,
      line: lineAt(stripped, match.index + valueOffset + allMatch.index),
      rule: 'no-transition-all',
      message: `Avoid \`${match[1]}: ... all\`; transition specific properties instead.`,
    });
  }

  for (const match of stripped.matchAll(SCALE_ZERO)) {
    findings.push({
      path: filePath,
      line: lineAt(stripped, match.index),
      rule: 'no-scale-zero',
      message: 'Avoid `scale(0)`; scale from a non-zero resting size instead.',
    });
  }

  for (const match of stripped.matchAll(TIMING_DECL)) {
    const value = match[2];
    const easeMatch = BARE_EASE_IN.exec(value);
    if (!easeMatch) continue;
    const valueOffset = match[0].length - value.length;
    findings.push({
      path: filePath,
      line: lineAt(stripped, match.index + valueOffset + easeMatch.index),
      rule: 'no-ease-in',
      message: `Avoid bare \`ease-in\` in \`${match[1]}\`; use ease-out or ease-in-out instead.`,
    });
  }

  const normalizedPath = filePath.replace(/\\/g, '/').replace(/^(\.\/)+/, '');
  if (VISUALISER_PATH.test(normalizedPath)) {
    for (const match of stripped.matchAll(TOPIC_CLASS)) {
      findings.push({
        path: filePath,
        line: lineAt(stripped, match.index),
        rule: 'no-topic-css-class',
        message: `Avoid topic-specific CSS class \`${match[0]}\` in shared visualiser styles.`,
      });
    }
  }

  const withoutUrls = stripped.replace(URL_FUNC, (match) => match.replace(/[^\n]/g, ' '));
  const hexMatches = [...withoutUrls.matchAll(HEX_COLOUR)];
  const ceiling = Object.hasOwn(LEGACY_HEX_CEILINGS, normalizedPath)
    ? LEGACY_HEX_CEILINGS[normalizedPath]
    : undefined;

  if (ceiling === undefined) {
    for (const match of hexMatches) {
      findings.push({
        path: filePath,
        line: lineAt(stripped, match.index),
        rule: 'no-hardcoded-css-colour',
        message: `Avoid hardcoded colour \`${match[0]}\`; use a CSS custom property from the theme instead.`,
      });
    }
  } else if (hexMatches.length > ceiling) {
    for (const match of hexMatches.slice(ceiling)) {
      findings.push({
        path: filePath,
        line: lineAt(stripped, match.index),
        rule: 'no-hardcoded-css-colour',
        message: `Hardcoded colour \`${match[0]}\` exceeds legacy ceiling of ${ceiling} (${hexMatches.length} found); use a CSS custom property from the theme instead.`,
      });
    }
  }

  return findings.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
}

function collectCssFiles(dir, results) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) collectCssFiles(fullPath, results);
    else if (entry.isFile() && entry.name.endsWith('.css')) results.push(fullPath);
  }
}

function main() {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  const files = [];
  for (const dir of TARGET_DIRS) collectCssFiles(join(repoRoot, dir), files);
  files.sort();

  const findings = [];
  for (const fullPath of files) {
    const relPath = relative(repoRoot, fullPath).replace(/\\/g, '/');
    findings.push(...checkCssText(relPath, readFileSync(fullPath, 'utf8')));
  }

  if (findings.length === 0) {
    console.log(`CSS lint OK (${files.length} files checked).`);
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
