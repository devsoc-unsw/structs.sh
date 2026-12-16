import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { ESLint } from 'eslint';

import { createDisableDirectiveLinter } from './check-exhaustive-deps-disables.mjs';

// The binary heap visualiser (src/visualiser-src/heap-visualiser/) is held to
// the same strict lint rules as the other strict folders: hardcoded colours are
// errors, @ts-ignore / @ts-nocheck / undescribed @ts-expect-error are banned,
// switches over unions must be exhaustive even with a default branch, and
// exhaustive-deps cannot be switched off by an eslint-disable comment.

const repoRoot = path.resolve(import.meta.dirname, '..');
const clientDir = path.join(repoRoot, 'client');
const heapProbeDir = 'src/visualiser-src/heap-visualiser/__probe__';
const probeRel = `${heapProbeDir}/Probe.ts`;
const probeTsxRel = `${heapProbeDir}/Probe.tsx`;
const probeTestRel = `${heapProbeDir}/Probe.test.ts`;
const constantsRel = `${heapProbeDir}/constants.ts`;
// The base config already parses every src/**/*.{ts,tsx} file with projectService,
// so all four virtual probe paths must be in allowDefaultProject.
const probePaths = [probeRel, probeTsxRel, probeTestRel, constantsRel];

const eslint = new ESLint({
  cwd: clientDir,
  overrideConfigFile: path.join(clientDir, 'eslint.config.mjs'),
  overrideConfig: [
    {
      files: probePaths,
      languageOptions: {
        parserOptions: {
          tsconfigRootDir: clientDir,
          projectService: { allowDefaultProject: probePaths },
        },
      },
    },
  ],
});

const disableLinter = createDisableDirectiveLinter(clientDir);

const lines = (...rows) => rows.join('\n');

const show = (messages) =>
  messages.length
    ? JSON.stringify(messages.map(({ ruleId, severity, line, message }) => ({ ruleId, severity, line, message })))
    : '[]';

async function lintAt(linter, linterName, relPath, code) {
  const filePath = path.join(clientDir, relPath);
  const [result] = await linter.lintText(code, { filePath });
  const fatal = result.messages.filter((m) => m.fatal);
  assert.deepEqual(fatal, [], `${linterName} failed to parse \`${code}\` at ${relPath}: ${show(fatal)}`);
  return result.messages;
}

const byRule = (messages, ruleId) => messages.filter((m) => m.ruleId === ruleId);

const colourCode = "export const accent = '#123456';";

describe('client/eslint.config.mjs: heap visualiser structs/no-hardcoded-colour is strict', () => {
  it(`errors on a hex colour in ${probeRel}`, async () => {
    const messages = byRule(await lintAt(eslint, 'eslint.config.mjs', probeRel, colourCode), 'structs/no-hardcoded-colour');
    assert.equal(
      messages.length,
      1,
      `${probeRel} \`${colourCode}\`: expected 1 structs/no-hardcoded-colour message, got ${messages.length}: ${show(messages)}`,
    );
    assert.equal(
      messages[0].severity,
      2,
      `${probeRel} \`${colourCode}\`: structs/no-hardcoded-colour should be an error (severity 2) in the heap visualiser, got severity ${messages[0].severity}: ${show(messages)}`,
    );
  });

  it(`does not error on a hex colour in ${probeTestRel} (control: test files exempt)`, async () => {
    const messages = byRule(await lintAt(eslint, 'eslint.config.mjs', probeTestRel, colourCode), 'structs/no-hardcoded-colour');
    const errors = messages.filter((m) => m.severity === 2);
    assert.deepEqual(
      errors,
      [],
      `${probeTestRel} \`${colourCode}\`: test files should get no structs/no-hardcoded-colour errors (severity 2), got ${show(errors)}`,
    );
  });

  it(`allows a hex colour in ${constantsRel} (control: COLOUR_THEME_IGNORES)`, async () => {
    const messages = byRule(await lintAt(eslint, 'eslint.config.mjs', constantsRel, colourCode), 'structs/no-hardcoded-colour');
    assert.deepEqual(
      messages,
      [],
      `${constantsRel} \`${colourCode}\`: constants.ts is in COLOUR_THEME_IGNORES, expected no structs/no-hardcoded-colour messages, got ${show(messages)}`,
    );
  });
});

describe('client/eslint.config.mjs: heap visualiser @typescript-eslint/ban-ts-comment', () => {
  const banned = [
    [probeRel, '// @ts-ignore'],
    [probeRel, '// @ts-nocheck'],
    [probeRel, '// @ts-expect-error'],
    [probeTestRel, '// @ts-ignore'],
  ];

  for (const [relPath, directive] of banned) {
    it(`errors on \`${directive}\` in ${relPath}`, async () => {
      const code = lines(directive, 'export const count: number = 1;');
      const messages = byRule(await lintAt(eslint, 'eslint.config.mjs', relPath, code), '@typescript-eslint/ban-ts-comment');
      assert.equal(
        messages.length,
        1,
        `${relPath} \`${code}\`: expected 1 @typescript-eslint/ban-ts-comment message for \`${directive}\`, got ${messages.length}: ${show(messages)}`,
      );
      assert.equal(
        messages[0].severity,
        2,
        `${relPath} \`${code}\`: @typescript-eslint/ban-ts-comment should be an error (severity 2), got severity ${messages[0].severity}: ${show(messages)}`,
      );
    });
  }

  it(`allows \`// @ts-expect-error\` with a description in ${probeRel} (control)`, async () => {
    const code = lines('// @ts-expect-error deliberate test reason', "export const count: number = 'one';");
    const messages = byRule(await lintAt(eslint, 'eslint.config.mjs', probeRel, code), '@typescript-eslint/ban-ts-comment');
    assert.deepEqual(
      messages,
      [],
      `${probeRel} \`${code}\`: a described @ts-expect-error is allowed, expected no @typescript-eslint/ban-ts-comment messages, got ${show(messages)}`,
    );
  });
});

describe('client/eslint.config.mjs: heap visualiser structs/explicit-state-machines', () => {
  const stepType = "type Step = { kind: 'a' } | { kind: 'b' };";
  it(`errors on switch (step.kind) covering only 'a' even with default in ${probeRel}`, async () => {
    const label = "switch (step.kind) covering only 'a', with default";
    const code = lines(
      stepType,
      'export const label = (step: Step): string => {',
      '  switch (step.kind) {',
      "    case 'a':",
      "      return 'A';",
      '    default:',
      "      return '';",
      '  }',
      '};',
    );
    const messages = byRule(
      await lintAt(eslint, 'eslint.config.mjs', probeRel, code),
      '@typescript-eslint/switch-exhaustiveness-check',
    );
    assert.equal(
      messages.length,
      1,
      `${probeRel} ${label}:\n${code}\nexpected 1 @typescript-eslint/switch-exhaustiveness-check message (missing 'b'), got ${messages.length}: ${show(messages)}`,
    );
    assert.equal(
      messages[0].severity,
      2,
      `${probeRel} ${label}: @typescript-eslint/switch-exhaustiveness-check should be an error (severity 2), got severity ${messages[0].severity}: ${show(messages)}`,
    );
  });

  it(`errors on two nullable useState hooks in ${probeTsxRel} (checkMultipleNullableStates)`, async () => {
    const code = lines(
      "import { useState } from 'react';",
      'export const useProbe = () => {',
      '  const [data, setData] = useState<string | null>(null);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [data, setData, error, setError];',
      '};',
    );
    const messages = byRule(await lintAt(eslint, 'eslint.config.mjs', probeTsxRel, code), 'structs/one-stage-value');
    assert.equal(
      messages.length,
      1,
      `${probeTsxRel} two nullable useState hooks:\n${code}\nexpected 1 structs/one-stage-value message (checkMultipleNullableStates: true), got ${messages.length}: ${show(messages)}`,
    );
    assert.equal(
      messages[0].severity,
      2,
      `${probeTsxRel} two nullable useState hooks: structs/one-stage-value should be an error (severity 2), got severity ${messages[0].severity}: ${show(messages)}`,
    );
  });

  it(`allows an exhaustive switch (step.kind) in ${probeRel} (control)`, async () => {
    const code = lines(
      stepType,
      'export const label = (step: Step): string => {',
      '  switch (step.kind) {',
      "    case 'a':",
      "      return 'A';",
      "    case 'b':",
      "      return 'B';",
      '  }',
      '};',
    );
    const messages = byRule(
      await lintAt(eslint, 'eslint.config.mjs', probeRel, code),
      '@typescript-eslint/switch-exhaustiveness-check',
    );
    assert.deepEqual(
      messages,
      [],
      `${probeRel} exhaustive switch over 'a' and 'b':\n${code}\nexpected no @typescript-eslint/switch-exhaustiveness-check messages, got ${show(messages)}`,
    );
  });

  it(`createDisableDirectiveLinter() errors on blanket /* eslint-disable */ around useEffect in ${probeRel}`, async () => {
    const code = lines(
      "import { useEffect } from 'react';",
      '/* eslint-disable */',
      'export const useProbe = (x: number) => {',
      '  useEffect(() => {',
      '    console.log(x);',
      '  }, []);',
      '};',
    );
    const messages = byRule(
      await lintAt(disableLinter, 'createDisableDirectiveLinter()', probeRel, code),
      'structs/no-exhaustive-deps-disable',
    );
    assert.ok(
      messages.length >= 1,
      `${probeRel} blanket /* eslint-disable */ around useEffect:\n${code}\nexpected >= 1 structs/no-exhaustive-deps-disable error from createDisableDirectiveLinter(), got ${messages.length}: ${show(messages)}`,
    );
    assert.equal(
      messages[0].severity,
      2,
      `${probeRel} blanket /* eslint-disable */: structs/no-exhaustive-deps-disable should be an error (severity 2), got severity ${messages[0].severity}: ${show(messages)}`,
    );
  });
});
