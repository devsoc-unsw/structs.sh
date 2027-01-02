import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { ESLint } from 'eslint';

// Regression tests for structs/no-raw-aria-widget-roles in client/eslint.config.mjs:
// raw ARIA widget roles (dialog, alertdialog, menu, listbox, combobox) must be
// rejected whether written as a plain string attribute, a JSXExpressionContainer
// with a string literal, or a JSXExpressionContainer with a static template literal.

const repoRoot = path.resolve(import.meta.dirname, '..');
const clientDir = path.join(repoRoot, 'client');
const probeFile = path.join(clientDir, 'src/ui/Probe.tsx');
const plainProbeFile = path.join(clientDir, 'src/Probe.ts');

const eslint = new ESLint({
  cwd: clientDir,
  overrideConfigFile: path.join(clientDir, 'eslint.config.mjs'),
  overrideConfig: [
    {
      languageOptions: {
        parserOptions: {
          tsconfigRootDir: clientDir,
          projectService: { allowDefaultProject: ['src/ui/Probe.tsx', 'src/Probe.ts'] },
        },
      },
    },
  ],
});

const show = (messages) =>
  messages.length
    ? JSON.stringify(messages.map(({ ruleId, line, message }) => ({ ruleId, line, message })))
    : '[]';

async function lintRestrictedSyntax(code, filePath = probeFile) {
  const [result] = await eslint.lintText(code, { filePath });
  const fatal = result.messages.filter((m) => m.fatal);
  assert.deepEqual(
    fatal,
    [],
    `ESLint failed to parse \`${code}\` at ${filePath}: ${show(fatal)}`,
  );
  return result.messages.filter((m) => m.ruleId === 'no-restricted-syntax');
}

describe('client/eslint.config.mjs: structs/no-raw-aria-widget-roles', () => {
  const invalidCases = [
    [
      'JSXExpressionContainer with string literal role={\'dialog\'}',
      "export const Modal = () => <div role={'dialog'} />;",
    ],
    [
      'JSXExpressionContainer with static template literal role={`dialog`}',
      'export const Modal = () => <div role={`dialog`} />;',
    ],
    [
      'plain string attribute role="dialog" (control)',
      'export const Modal = () => <div role="dialog" />;',
    ],
  ];

  for (const [label, code] of invalidCases) {
    it(`flags ${label}`, async () => {
      const violations = await lintRestrictedSyntax(code);
      assert.equal(
        violations.length,
        1,
        `${label} (\`${code}\`) in src/ui/Probe.tsx should report 1 no-restricted-syntax violation for raw ARIA widget role, got ${violations.length}: ${show(violations)}`,
      );
      assert.match(
        violations[0].message,
        /raw ARIA widget role|@ui-sdk\/react/,
        `${label} (\`${code}\`) violation message should mention raw ARIA widget role / @ui-sdk/react, got ${JSON.stringify(violations[0].message)}`,
      );
    });
  }

  it('allows non-widget role in JSXExpressionContainer role={\'status\'} (control)', async () => {
    const code = "export const Banner = () => <div role={'status'} />;";
    const violations = await lintRestrictedSyntax(code);
    assert.deepEqual(
      violations,
      [],
      `non-widget role in \`${code}\` (src/ui/Probe.tsx) should produce no no-restricted-syntax violations, got ${show(violations)}`,
    );
  });
});

describe('client/eslint.config.mjs: no-restricted-syntax allows for..of', () => {
  it('allows for..of loops in plain TS files and UI TSX files', async () => {
    const tsCode = 'export const sum = (xs: number[]) => { let s = 0; for (const x of xs) s += x; return s; };';
    const tsViolations = await lintRestrictedSyntax(tsCode, plainProbeFile);
    assert.deepEqual(
      tsViolations,
      [],
      `for..of in src/Probe.ts should produce no no-restricted-syntax violations, got ${show(tsViolations)}`,
    );

    const tsxCode = 'export const List = ({ xs }: { xs: number[] }) => { let s = 0; for (const x of xs) s += x; return <div>{s}</div>; };';
    const tsxViolations = await lintRestrictedSyntax(tsxCode, probeFile);
    assert.deepEqual(
      tsxViolations,
      [],
      `for..of in src/ui/Probe.tsx should produce no no-restricted-syntax violations, got ${show(tsxViolations)}`,
    );
  });

  it('still rejects for..in and labeled statements', async () => {
    const forInCode = 'export const keys = (o: Record<string, number>) => { const out: string[] = []; for (const k in o) out.push(k); return out; };';
    const forInViolations = await lintRestrictedSyntax(forInCode, plainProbeFile);
    assert.equal(
      forInViolations.length,
      1,
      `for..in in src/Probe.ts should still report 1 no-restricted-syntax violation, got ${show(forInViolations)}`,
    );

    const labelCode = 'export const f = () => { outer: while (false) { break outer; } };';
    const labelViolations = await lintRestrictedSyntax(labelCode, plainProbeFile);
    assert.equal(
      labelViolations.length,
      1,
      `labeled statement in src/Probe.ts should still report 1 no-restricted-syntax violation, got ${show(labelViolations)}`,
    );
  });
});
