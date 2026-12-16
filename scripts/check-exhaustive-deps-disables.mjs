#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { noExhaustiveDepsDisable } from './lint-one-stage-value.mjs';

const clientRequire = createRequire(new URL('../client/package.json', import.meta.url));
const { ESLint } = clientRequire('eslint');
const tsParser = clientRequire('@typescript-eslint/parser');

export const STRICT_STATE_MACHINE_FILES = [
  'src/crumbs/**/*.{ts,tsx}',
  'src/landing/**/*.{ts,tsx}',
  'src/visualiser/**/*.{ts,tsx}',
  'src/visualiser-src/heap-visualiser/**/*.{ts,tsx}',
  'src/ui/**/*.{ts,tsx}',
  'src/Services/debugger/**/*.{ts,tsx}',
  'src/Services/crumbs/**/*.{ts,tsx}',
];

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const defaultClientDir = path.join(repoRoot, 'client');

export function createDisableDirectiveLinter(clientDir = defaultClientDir) {
  return new ESLint({
    cwd: clientDir,
    allowInlineConfig: false,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: STRICT_STATE_MACHINE_FILES,
        ignores: ['**/*.test.{ts,tsx}'],
        languageOptions: {
          parser: tsParser,
          ecmaVersion: 2022,
          sourceType: 'module',
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        plugins: {
          structs: { rules: { 'no-exhaustive-deps-disable': noExhaustiveDepsDisable } },
        },
        rules: {
          'structs/no-exhaustive-deps-disable': 'error',
        },
      },
    ],
  });
}

async function main() {
  const eslint = createDisableDirectiveLinter();
  const results = await eslint.lintFiles(STRICT_STATE_MACHINE_FILES);
  const errors = results.flatMap((result) =>
    result.messages
      .filter((message) => message.severity === 2)
      .map((message) => ({
        file: path.relative(repoRoot, result.filePath).replace(/\\/g, '/'),
        line: message.line,
        column: message.column,
        ruleId: message.ruleId,
        message: message.message,
      })),
  );
  if (errors.length === 0) return 0;
  for (const err of errors) {
    console.error(`${err.file}:${err.line}:${err.column} [${err.ruleId}] ${err.message}`);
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

if (isEntryPoint()) {
  main().then((code) => {
    process.exitCode = code;
  });
}
