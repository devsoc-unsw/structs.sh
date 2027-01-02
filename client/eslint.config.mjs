import path from 'node:path';

import globals from 'globals';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import { includeIgnoreFile } from '@eslint/compat';
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import { configs } from 'eslint-config-airbnb-extended/legacy';
import { rules as prettierConfigRules } from 'eslint-config-prettier';
import prettierPlugin from 'eslint-plugin-prettier';
import vitestPlugin from '@vitest/eslint-plugin';

import { STRICT_STATE_MACHINE_FILES } from '../scripts/check-exhaustive-deps-disables.mjs';
import { inScope, kindOf } from '../scripts/check-file-sizes.mjs';
import conciseUiCopy from '../scripts/lint-concise-ui-copy.mjs';
import oneStageValue, { noExhaustiveDepsDisable } from '../scripts/lint-one-stage-value.mjs';
import { noTopicSlugBranch, noVisualiserDurationConstants } from '../scripts/lint-visualiser-rules.mjs';
import { retiredNames, studentFreeIdentifier } from '../scripts/retired-names.mjs';

const gitignorePath = path.resolve('.', '.gitignore');

const jsConfig = defineConfig([{ name: 'js/config', ...js.configs.recommended }]);

const reactConfig = defineConfig([...configs.react.recommended, ...configs.react.hooks]);

const typescriptConfig = defineConfig([...configs.react.typescript]);

const prettierConfig = defineConfig([
  { name: 'prettier/plugin/config', plugins: { prettier: prettierPlugin } },
  {
    name: 'prettier/config',
    rules: { ...prettierConfigRules, 'prettier/prettier': 'error' },
  },
]);

const airbnbRestrictedSyntax = configs.react.recommended
  .flatMap((config) => {
    const entry = config.rules?.['no-restricted-syntax'];
    return Array.isArray(entry) ? entry.slice(1) : [];
  })
  .filter((entry) => entry?.selector !== 'ForOfStatement');

const overrideConfig = defineConfig([
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { '@typescript-eslint': tsPlugin },
    languageOptions: {
      globals: { ...globals.browser, ...globals.jest },
      parser: tsParser,
      ecmaVersion: 12,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    settings: { react: { version: 'detect' } },
    rules: {
      'react/prop-types': 'error',
      'no-underscore-dangle': 'off',
      'no-param-reassign': ['error', { props: false }],
      'react/function-component-definition': [2, { namedComponents: 'arrow-function', unnamedComponents: 'arrow-function' }],
      'no-console': 'off',
      'no-alert': 'off',
      'no-nested-ternary': 'off',
      'import/prefer-default-export': 'off',
      'react/require-default-props': 'off',
      'react/no-array-index-key': 'off',
      'react/jsx-props-no-spreading': 'off',
      'react/no-unstable-nested-components': ['error', { allowAsProps: true }],
      'react/react-in-jsx-scope': 'off',
      'jsx-a11y/anchor-is-valid': 'off',
      'class-methods-use-this': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', ignoreRestSiblings: true }],
      'no-plusplus': 'off',
      'no-restricted-syntax': ['error', ...airbnbRestrictedSyntax],
      'prettier/prettier': ['error', { endOfLine: 'auto' }],
    },
  },
  {
    files: ['**/*.test.{ts,tsx}', 'src/test/**', 'vitest.config.ts'],
    rules: { 'import/no-extraneous-dependencies': ['error', { devDependencies: true }] },
  },
]);


// Colours come from the theme (src/structsThemes.ts), a palette.ts or a
// constants.ts. A hex literal anywhere else is reported. It is a warning for
// now: 79 literals in 25 files predate it, so it flags new ones without failing CI.
const HEX_COLOUR = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/;
const structsPlugin = {
  rules: {
    'concise-ui-copy': conciseUiCopy,
    'one-stage-value': oneStageValue,
    'no-topic-slug-branch': noTopicSlugBranch,
    'no-visualiser-duration-constants': noVisualiserDurationConstants,
    'no-exhaustive-deps-disable': noExhaustiveDepsDisable,
    'no-hardcoded-colour': {
      meta: {
        type: 'suggestion',
        messages: {
          hex: 'Hardcoded colour {{value}}. Use a value from the theme (src/structsThemes.ts) or a palette/constants file.',
        },
        schema: [],
      },
      create(context) {
        const check = (node, text) => {
          const match = HEX_COLOUR.exec(text);
          if (match) context.report({ node, messageId: 'hex', data: { value: match[0] } });
        };
        return {
          Literal(node) {
            if (typeof node.value === 'string') check(node, node.value);
          },
          TemplateElement(node) {
            check(node, node.value.raw);
          },
        };
      },
    },
  },
};

const COLOURS_STRICT = [
  'src/visualiser/**/*.{ts,tsx}',
  'src/crumbs/**/*.{ts,tsx}',
  'src/ui/**/*.{ts,tsx}',
  'src/visualiser-src/hash-table-visualiser/**/*.{ts,tsx}',
  'src/visualiser-src/heap-visualiser/**/*.{ts,tsx}',
];
const COLOUR_THEME_IGNORES = ['src/visualiser/canvasThemes.ts', 'src/**/palette.ts', 'src/**/constants.ts'];
const coloursConfig = defineConfig([
  {
    name: 'structs/colours',
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/structsThemes.ts', ...COLOUR_THEME_IGNORES, ...COLOURS_STRICT],
    plugins: { structs: structsPlugin },
    rules: { 'structs/no-hardcoded-colour': 'warn' },
  },
  {
    name: 'structs/colours-strict',
    files: COLOURS_STRICT,
    ignores: [...COLOUR_THEME_IGNORES, '**/*.test.{ts,tsx}'],
    plugins: { structs: structsPlugin },
    rules: { 'structs/no-hardcoded-colour': 'error' },
  },
]);

// Interface copy stays short (scripts/lint-concise-ui-copy.mjs). It fails CI
// in the newer feature folders and warns elsewhere, where older copy predates it.
const CONCISE_COPY_STRICT = ['src/crumbs/**/*.tsx', 'src/landing/**/*.tsx', 'src/visualiser/**/*.tsx', 'src/ui/**/*.tsx'];
const copyConfig = defineConfig([
  {
    name: 'structs/concise-ui-copy',
    files: ['src/**/*.tsx'],
    ignores: ['**/*.test.tsx', ...CONCISE_COPY_STRICT],
    plugins: { structs: structsPlugin },
    rules: { 'structs/concise-ui-copy': 'warn' },
  },
  {
    name: 'structs/concise-ui-copy-strict',
    files: CONCISE_COPY_STRICT,
    ignores: ['**/*.test.tsx'],
    plugins: { structs: structsPlugin },
    rules: { 'structs/concise-ui-copy': 'error' },
  },
]);

// ESLint passes each file's absolute path to a function in `files`.
const repoRoot = path.resolve(import.meta.dirname, '..');
const debuggerFile = (kind) => (filePath) => {
  const repoPath = path.relative(repoRoot, filePath).split(path.sep).join('/');
  return inScope(repoPath) && kindOf(repoPath) === kind;
};

const debuggerConfig = defineConfig([
  {
    name: 'structs/one-stage-value',
    files: [debuggerFile('source')],
    plugins: { structs: structsPlugin },
    rules: { 'structs/one-stage-value': 'error' },
  },
  {
    name: 'structs/debugger-tests',
    files: [debuggerFile('test')],
    plugins: { vitest: vitestPlugin },
    rules: {
      'vitest/prefer-each': 'error',
      'vitest/no-identical-title': 'error',
      'vitest/expect-expect': 'error',
    },
  },
  {
    name: 'structs/retired-names',
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'id-denylist': ['error', ...retiredNames],
      'id-match': ['error', studentFreeIdentifier, { properties: true, classFields: true }],
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: '@ui-sdk/react', message: 'Import from a @ui-sdk/react subpath instead (e.g. @ui-sdk/react/button).' }],
          patterns: [{ group: ['@ui-sdk/core/internal/*'], message: 'Do not import from @ui-sdk/core/internal/*.' }],
        },
      ],
    },
  },
  {
    name: 'structs/vitest-hygiene',
    files: ['src/**/*.test.{ts,tsx}'],
    plugins: { vitest: vitestPlugin },
    rules: { 'vitest/no-focused-tests': 'error', 'vitest/no-disabled-tests': 'error' },
  },
  {
    name: 'structs/visualiser-rules',
    files: ['src/visualiser/**/*.{ts,tsx}', 'src/visualiser-src/common/**/*.{ts,tsx}', 'src/visualiser-src/controller/**/*.{ts,tsx}'],
    ignores: ['src/visualiser/topics.ts', '**/*.test.{ts,tsx}'],
    plugins: { structs: structsPlugin },
    rules: { 'structs/no-topic-slug-branch': 'error' },
  },
  {
    name: 'structs/visualiser-durations',
    files: ['src/visualiser-src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    plugins: { structs: structsPlugin },
    rules: { 'structs/no-visualiser-duration-constants': 'error' },
  },
  {
    name: 'structs/ban-ts-comment',
    files: [
      'src/crumbs/**/*.{ts,tsx}',
      'src/landing/**/*.{ts,tsx}',
      'src/visualiser/**/*.{ts,tsx}',
      'src/ui/**/*.{ts,tsx}',
      'src/visualiser-src/hash-table-visualiser/**/*.{ts,tsx}',
      'src/visualiser-src/heap-visualiser/**/*.{ts,tsx}',
      'src/Services/debugger/**/*.{ts,tsx}',
      'src/Services/crumbs/**/*.{ts,tsx}',
    ],
    rules: { '@typescript-eslint/ban-ts-comment': ['error', { 'ts-ignore': true, 'ts-nocheck': true, 'ts-expect-error': 'allow-with-description' }] },
  },
]);

const uiWidgetRoleConfig = defineConfig([
  {
    name: 'structs/no-raw-aria-widget-roles',
    files: CONCISE_COPY_STRICT,
    ignores: ['**/*.test.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...airbnbRestrictedSyntax,
        {
          selector:
            "JSXAttribute[name.name='role'][value.type='Literal'][value.value=/^(dialog|alertdialog|menu|listbox|combobox)$/], JSXAttribute[name.name='role'] > JSXExpressionContainer > Literal[value=/^(dialog|alertdialog|menu|listbox|combobox)$/], JSXAttribute[name.name='role'] > JSXExpressionContainer > TemplateLiteral[expressions.length=0][quasis.0.value.cooked=/^(dialog|alertdialog|menu|listbox|combobox)$/]",
          message: 'Use the @ui-sdk/react primitive (e.g. @ui-sdk/react/dialog, menu, select, combobox) instead of hand-rolling a raw ARIA widget role.',
        },
      ],
    },
  },
]);

const stateMachineConfig = defineConfig([
  {
    name: 'structs/explicit-state-machines',
    files: STRICT_STATE_MACHINE_FILES,
    ignores: ['**/*.test.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      structs: structsPlugin,
      '@typescript-eslint': tsPlugin,
    },
    rules: {
      'structs/one-stage-value': ['error', { checkMultipleNullableStates: true }],
      'structs/no-exhaustive-deps-disable': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': ['error', { considerDefaultExhaustiveForUnions: false }],
    },
  },
]);

export default defineConfig([
  includeIgnoreFile(gitignorePath),
  ...jsConfig,
  ...reactConfig,
  ...typescriptConfig,
  ...prettierConfig,
  ...overrideConfig,
  ...coloursConfig,
  ...copyConfig,
  ...debuggerConfig,
  ...uiWidgetRoleConfig,
  ...stateMachineConfig,
]);
