import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

// Tests of the visualiser ESLint rules in scripts/lint-visualiser-rules.mjs:
// - noTopicSlugBranch: shared code must not branch on a topic slug.
// - noVisualiserDurationConstants: visualisers must not invent new duration constants.

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

let noTopicSlugBranch;
let noVisualiserDurationConstants;
let loadError;
try {
  ({ noTopicSlugBranch, noVisualiserDurationConstants } = await import('./lint-visualiser-rules.mjs'));
} catch (error) {
  loadError = error;
}

const lines = (...rows) => rows.join('\n');

const topicSlugValid = [
  {
    name: 'comparing topic.slug to another non-literal variable (topic.slug === current) is allowed',
    code: 'const same = topic.slug === current;',
  },
  {
    name: 'comparing topic.slug to a method call result (topic.slug === slug?.toLowerCase()) is allowed',
    code: 'const match = topic.slug === slug?.toLowerCase();',
  },
  {
    name: 'reading topic.slug without comparing it to a literal is allowed',
    code: 'const path = `/visualiser/${topic.slug}`;',
  },
  {
    name: 'comparing an unrelated identifier to a non-slug string literal (arg === "values") is allowed',
    code: "const hasValues = arg === 'values';",
  },
  {
    name: 'comparing a state kind to a non-slug string literal (kind === "occupied") is allowed',
    code: "const occupied = kind === 'occupied';",
  },
  {
    name: 'switch on a non-.slug discriminant with non-topic literal cases is allowed',
    code: lines("switch (kind) {", "  case 'occupied': return 1;", '  default: return 0;', '}'),
  },
  {
    name: 'switch on topic.slug with only a default clause (no literal case) is allowed',
    code: lines('switch (topic.slug) {', '  default: return 0;', '}'),
  },
];

const topicSlugInvalid = [
  {
    name: "topic.slug === 'hash-tables' branches on a .slug member expression",
    code: "if (topic.slug === 'hash-tables') { render(); }",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "t.slug !== 'avl-trees' branches on a .slug member expression",
    code: "if (t.slug !== 'avl-trees') { render(); }",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "'linked-lists' === topic.slug (string literal on left) branches on a .slug member expression",
    code: "const isList = 'linked-lists' === topic.slug;",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "topic.slug == 'sorting-algorithms' (loose equality) branches on a .slug member expression",
    code: "if (topic.slug == 'sorting-algorithms') { render(); }",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "topic.slug != 'binary-search-trees' (loose inequality) branches on a .slug member expression",
    code: "if (topic.slug != 'binary-search-trees') { render(); }",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "topic.slug === 'heaps' (any string literal against .slug) branches on a .slug member expression",
    code: "if (topic.slug === 'heaps') { render(); }",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "switch (topic.slug) with a string literal case branches on topic.slug",
    code: "switch (topic.slug) { case 'hash-tables': render(); break; default: break; }",
    errors: [{ messageId: 'topicSlugBranch' }],
  },
  {
    name: "slug === 'hash-tables' compares against known topic slug literal 'hash-tables'",
    code: "if (slug === 'hash-tables') { render(); }",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "current !== 'linked-lists' compares against known topic slug literal 'linked-lists'",
    code: "if (current !== 'linked-lists') { render(); }",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "'binary-search-trees' === mode compares against known topic slug literal 'binary-search-trees'",
    code: "const isBst = 'binary-search-trees' === mode;",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "name == 'avl-trees' compares against known topic slug literal 'avl-trees'",
    code: "const isAvl = name == 'avl-trees';",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "topicName != 'sorting-algorithms' compares against known topic slug literal 'sorting-algorithms'",
    code: "const other = topicName != 'sorting-algorithms';",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "switch (slug) with aliased discriminant and known topic slug case 'hash-tables' branches on topic slug",
    code: "switch (slug) { case 'hash-tables': render(); break; default: break; }",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "switch (currentTopic) with aliased discriminant and known topic slugs 'linked-lists' and 'avl-trees'",
    code: "switch (currentTopic) { case 'linked-lists': break; case 'avl-trees': break; }",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "slug === 'heaps' compares against known topic slug literal 'heaps'",
    code: "if (slug === 'heaps') { render(); }",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
  {
    name: "switch (slug) with aliased discriminant and known topic slug case 'heaps' branches on topic slug",
    code: "switch (slug) { case 'heaps': render(); break; default: break; }",
    errors: [{ messageId: 'topicSlugBranch', line: 1 }],
  },
];

const durationValid = [
  {
    name: 'non-duration numeric constant const MAX_NODES = 11 is allowed',
    code: 'const MAX_NODES = 11;',
  },
  {
    name: 'non-duration numeric constant const NODE_WIDTH = 50 is allowed',
    code: 'const NODE_WIDTH = 50;',
  },
  {
    name: "string literal constant const LABEL = 'FADE_MS' is allowed",
    code: "const LABEL = 'FADE_MS';",
  },
  {
    name: "duration-named variable initialized to a string literal (const FADE_MS = '250ms') is not a numeric literal",
    code: "const FADE_MS = '250ms';",
  },
  {
    name: 'duration-named variable initialized to a call expression (const delayMs = getSpeed()) is allowed',
    code: 'const delayMs = getSpeed();',
  },
  {
    name: 'FADE_MS initialized to a call expression (const FADE_MS = getDuration()) is allowed',
    code: 'const FADE_MS = getDuration();',
  },
  {
    name: 'uninitialized duration variable (let FADE_MS: number) is allowed',
    code: 'let FADE_MS: number;',
  },
];

const durationInvalid = [
  {
    name: 'const FADE_MS = 250 defines a duration constant',
    code: 'const FADE_MS = 250;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'const SLIDE_MS = 300 defines a duration constant',
    code: 'const SLIDE_MS = 300;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'const MOVE_MS = 400 defines a duration constant',
    code: 'const MOVE_MS = 400;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'const ANIMATION_MS = 350 defines a duration constant',
    code: 'const ANIMATION_MS = 350;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'const TRANSITION_MS = 180 defines a duration constant',
    code: 'const TRANSITION_MS = 180;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'const STEP_MS = 200 * 2 (numeric binary expression) defines a duration constant',
    code: 'const STEP_MS = 200 * 2;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'const SWAP_DURATION = 400 (_DURATION suffix) defines a duration constant',
    code: 'const SWAP_DURATION = 400;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'const HIGHLIGHT_DURATION_MS = 500 (DURATION_MS suffix) defines a duration constant',
    code: 'const HIGHLIGHT_DURATION_MS = 500;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'const fadeDurationMs = 200 (camelCase *DurationMs) defines a duration constant',
    code: 'const fadeDurationMs = 200;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'const nodeFadeMs = 150 (camelCase *FadeMs) defines a duration constant',
    code: 'const nodeFadeMs = 150;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'const panelSlideMs = 250 (camelCase *SlideMs) defines a duration constant',
    code: 'const panelSlideMs = 250;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'let step_ms = 100 (let declaration with lowercase _ms suffix) defines a duration constant',
    code: 'let step_ms = 100;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'var moveDuration = 300 (var declaration with Duration suffix) defines a duration constant',
    code: 'var moveDuration = 300;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'const DURATION = 400 (bare uppercase DURATION) defines a duration constant',
    code: 'const DURATION = 400;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'const FADE_DURATION_SECONDS = 1 (DURATION segment in middle of snake_case) defines a duration constant',
    code: 'const FADE_DURATION_SECONDS = 1;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
  {
    name: 'const fadeDurationSeconds = 1 (Duration segment in middle of camelCase) defines a duration constant',
    code: 'const fadeDurationSeconds = 1;',
    errors: [{ messageId: 'durationConstant', line: 1 }],
  },
];

describe('lint-visualiser-rules exports', () => {
  it('exports noTopicSlugBranch as an ESLint rule with create() and topicSlugBranch message', () => {
    if (loadError) assert.fail(`could not import scripts/lint-visualiser-rules.mjs: ${loadError.message}`);
    assert.equal(
      typeof noTopicSlugBranch,
      'object',
      `named export noTopicSlugBranch should be an ESLint rule object, got ${typeof noTopicSlugBranch}`,
    );
    assert.equal(
      typeof noTopicSlugBranch?.create,
      'function',
      `noTopicSlugBranch.create should be a function, got ${typeof noTopicSlugBranch?.create}`,
    );
    assert.equal(
      typeof noTopicSlugBranch?.meta?.messages?.topicSlugBranch,
      'string',
      `noTopicSlugBranch.meta.messages.topicSlugBranch should be a non-empty string, got ${JSON.stringify(noTopicSlugBranch?.meta?.messages?.topicSlugBranch)}`,
    );
  });

  it('exports noVisualiserDurationConstants as an ESLint rule with create() and durationConstant message', () => {
    if (loadError) assert.fail(`could not import scripts/lint-visualiser-rules.mjs: ${loadError.message}`);
    assert.equal(
      typeof noVisualiserDurationConstants,
      'object',
      `named export noVisualiserDurationConstants should be an ESLint rule object, got ${typeof noVisualiserDurationConstants}`,
    );
    assert.equal(
      typeof noVisualiserDurationConstants?.create,
      'function',
      `noVisualiserDurationConstants.create should be a function, got ${typeof noVisualiserDurationConstants?.create}`,
    );
    assert.equal(
      typeof noVisualiserDurationConstants?.meta?.messages?.durationConstant,
      'string',
      `noVisualiserDurationConstants.meta.messages.durationConstant should be a non-empty string, got ${JSON.stringify(noVisualiserDurationConstants?.meta?.messages?.durationConstant)}`,
    );
  });
});

function runOrFail(ruleName, rule, cases) {
  if (loadError || !rule) {
    const reason = loadError ? loadError.message : `named export ${ruleName} was not found`;
    describe(ruleName, () => {
      for (const { name } of [...cases.valid, ...cases.invalid]) {
        it(name, () => assert.fail(`could not load ${ruleName} from scripts/lint-visualiser-rules.mjs: ${reason}`));
      }
    });
    return;
  }
  const ruleTester = new RuleTester({ languageOptions: { parser: tseslint.parser } });
  ruleTester.run(ruleName, rule, cases);
}

runOrFail('no-topic-slug-branch', noTopicSlugBranch, { valid: topicSlugValid, invalid: topicSlugInvalid });
runOrFail('no-visualiser-duration-constants', noVisualiserDurationConstants, {
  valid: durationValid,
  invalid: durationInvalid,
});
