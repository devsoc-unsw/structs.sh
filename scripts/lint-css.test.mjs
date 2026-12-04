import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

// Tests of scripts/lint-css.mjs: checks CSS files for motion and shared-visualiser
// rules (no-transition-all, no-scale-zero, no-ease-in, no-topic-css-class).

let checkCssText;
let loadError;
try {
  ({ checkCssText } = await import('./lint-css.mjs'));
} catch (error) {
  loadError = error;
}

const lines = (...rows) => rows.join('\n');
const show = (findings) => (findings.length ? JSON.stringify(findings) : '[]');

function runCheck(filePath, content) {
  if (loadError) {
    assert.fail(`could not import scripts/lint-css.mjs: ${loadError.message}`);
  }
  assert.equal(
    typeof checkCssText,
    'function',
    `named export checkCssText from scripts/lint-css.mjs should be a function, got ${typeof checkCssText}`,
  );
  return checkCssText(filePath, content);
}

function assertSingleFinding(filePath, content, expectedRule, expectedLine, label) {
  const findings = runCheck(filePath, content);
  assert.equal(
    findings.length,
    1,
    `${label} in ${filePath}: expected 1 finding (${expectedRule} at line ${expectedLine}), got ${findings.length}: ${show(findings)}`,
  );
  const [finding] = findings;
  assert.equal(
    finding.path,
    filePath,
    `${label}: finding.path should be ${filePath}, got ${JSON.stringify(finding.path)} (finding: ${show(findings)})`,
  );
  assert.equal(
    finding.rule,
    expectedRule,
    `${label}: finding.rule should be ${expectedRule}, got ${JSON.stringify(finding.rule)} (finding: ${show(findings)})`,
  );
  assert.equal(
    finding.line,
    expectedLine,
    `${label}: finding.line should be ${expectedLine}, got ${JSON.stringify(finding.line)} (finding: ${show(findings)})`,
  );
  assert.ok(
    typeof finding.message === 'string' && finding.message.trim().length > 0,
    `${label}: finding.message should be a non-empty string, got ${JSON.stringify(finding.message)}`,
  );
}

describe('lint-css: no-transition-all', () => {
  const file = 'client/src/components/Button.module.css';

  it('flags transition: all 0.2s;', () => {
    const css = lines('.button {', '  transition: all 0.2s;', '}');
    assertSingleFinding(file, css, 'no-transition-all', 2, 'transition: all 0.2s;');
  });

  it('flags transition-property: all;', () => {
    const css = lines('.button {', '  color: inherit;', '  transition-property: all;', '}');
    assertSingleFinding(file, css, 'no-transition-all', 3, 'transition-property: all;');
  });

  it('ignores transition: all inside single-line and multi-line comments', () => {
    const css = lines(
      '/* transition: all 0.2s; */',
      '.button {',
      '  /*',
      '   * transition: all 200ms;',
      '   * transition-property: all;',
      '   */',
      '  transition: opacity 0.2s, transform 0.2s;',
      '}',
    );
    const findings = runCheck(file, css);
    assert.deepEqual(
      findings,
      [],
      `commented transition: all and explicit property list in ${file} should produce no findings, got ${show(findings)}`,
    );
  });

  it('does not flag explicit properties in transition or transition-property', () => {
    const css = lines(
      '.button {',
      '  transition: opacity 0.2s, transform 0.2s;',
      '  transition-property: background-color, border-color;',
      '}',
    );
    const findings = runCheck(file, css);
    assert.deepEqual(
      findings,
      [],
      `explicit transition properties in ${file} should produce no findings, got ${show(findings)}`,
    );
  });
});

describe('lint-css: no-scale-zero', () => {
  const file = 'client/src/components/Popover.module.css';

  it('flags transform: scale(0);', () => {
    const css = lines('.popover {', '  transform: scale(0);', '}');
    assertSingleFinding(file, css, 'no-scale-zero', 2, 'transform: scale(0);');
  });

  it('flags scale(0) combined with other transforms', () => {
    const css = lines('.popover {', '  transform: translateY(4px) scale(0);', '}');
    assertSingleFinding(file, css, 'no-scale-zero', 2, 'transform: translateY(4px) scale(0);');
  });

  it('flags scale(0) inside @keyframes', () => {
    const css = lines(
      '@keyframes popIn {',
      '  from {',
      '    opacity: 0;',
      '    transform: scale(0);',
      '  }',
      '  to {',
      '    opacity: 1;',
      '    transform: scale(1);',
      '  }',
      '}',
    );
    assertSingleFinding(file, css, 'no-scale-zero', 4, '@keyframes scale(0)');
  });

  it('does not flag scale(0.95), scale(0.9), scale(1), or commented scale(0)', () => {
    const css = lines(
      '/* transform: scale(0); */',
      '.a { transform: scale(0.95); }',
      '.b { transform: scale(0.9); }',
      '.c { transform: translateY(4px) scale(1); }',
    );
    const findings = runCheck(file, css);
    assert.deepEqual(
      findings,
      [],
      `non-zero scale values (0.95, 0.9, 1) and commented scale(0) in ${file} should produce no findings, got ${show(findings)}`,
    );
  });
});

describe('lint-css: no-ease-in', () => {
  const file = 'client/src/components/Drawer.module.css';

  const invalidCases = [
    ['transition shorthand with ease-in', '  transition: opacity 150ms ease-in;'],
    ['transition-timing-function with ease-in', '  transition-timing-function: ease-in;'],
    ['animation shorthand with ease-in', '  animation: fadeIn 200ms ease-in;'],
    ['animation-timing-function with ease-in', '  animation-timing-function: ease-in;'],
  ];

  for (const [label, declaration] of invalidCases) {
    it(`flags ${label}`, () => {
      const css = lines('.drawer {', declaration, '}');
      assertSingleFinding(file, css, 'no-ease-in', 2, `${label} (${declaration.trim()})`);
    });
  }

  it('does not flag ease-in-out, ease-out, cubic-bezier, or commented ease-in', () => {
    const css = lines(
      '/* transition: opacity 150ms ease-in; */',
      '.drawer {',
      '  transition: opacity 150ms ease-in-out;',
      '  transition-timing-function: ease-out;',
      '  animation: fadeIn 200ms ease-out;',
      '  animation-timing-function: ease-in-out;',
      '}',
      '.panel {',
      '  transition: transform 200ms cubic-bezier(0.2, 0, 0, 1);',
      '}',
    );
    const findings = runCheck(file, css);
    assert.deepEqual(
      findings,
      [],
      `ease-in-out, ease-out, cubic-bezier, and commented ease-in in ${file} should produce no findings, got ${show(findings)}`,
    );
  });
});

describe('lint-css: no-topic-css-class', () => {
  const topicClasses = [
    '.hashTable',
    '.hash-table-banner',
    '.linked-list-panel',
    '.avl-controls',
    '.bst-header',
    '.sorting-bar',
  ];

  for (const selector of topicClasses) {
    it(`flags ${selector} in shared visualiser CSS under client/src/visualiser/`, () => {
      const file = 'client/src/visualiser/Stage.module.css';
      const css = lines('.stage {', '  display: flex;', '}', `${selector} {`, '  gap: 8px;', '}');
      assertSingleFinding(file, css, 'no-topic-css-class', 4, `selector ${selector}`);
    });
  }

  it('flags topic class selectors in nested directories under client/src/visualiser/', () => {
    const file = 'client/src/visualiser/components/Controls.module.css';
    const css = lines('.controls .hash-table-banner {', '  padding: 4px;', '}');
    assertSingleFinding(file, css, 'no-topic-css-class', 1, 'nested visualiser file .hash-table-banner');
  });

  it('does not flag generic class names or commented topic classes under client/src/visualiser/', () => {
    const file = 'client/src/visualiser/Stage.module.css';
    const css = lines(
      '/* .hash-table-banner */',
      '.stage { display: flex; }',
      '.controls { gap: 8px; }',
      '.header { font-weight: 600; }',
    );
    const findings = runCheck(file, css);
    assert.deepEqual(
      findings,
      [],
      `generic classes (.stage, .controls, .header) and comments in ${file} should produce no findings, got ${show(findings)}`,
    );
  });

  for (const outsideFile of ['client/src/crumbs/Crumbs.module.css', 'client/src/landing/Hero.module.css']) {
    it(`does not run no-topic-css-class on files outside client/src/visualiser/ (${outsideFile})`, () => {
      const css = topicClasses.map((selector) => `${selector} { display: block; }`).join('\n');
      const findings = runCheck(outsideFile, css);
      assert.deepEqual(
        findings,
        [],
        `topic class selectors in ${outsideFile} (outside client/src/visualiser/) should produce no findings, got ${show(findings)}`,
      );
    });
  }
});

describe('lint-css: multiple findings in one file', () => {
  it('reports every violation with its rule name and line number', () => {
    const file = 'client/src/visualiser/Stage.module.css';
    const css = lines(
      '.hash-table-banner {',
      '  transition: all 0.2s;',
      '  transform: scale(0);',
      '  animation: slide 150ms ease-in;',
      '}',
    );
    const findings = runCheck(file, css);
    assert.deepEqual(
      findings.map((f) => `${f.rule}@${f.line}`),
      ['no-topic-css-class@1', 'no-transition-all@2', 'no-scale-zero@3', 'no-ease-in@4'],
      `file ${file} with one violation of each rule on lines 1-4 should report all four findings, got ${show(findings)}`,
    );
  });
});
