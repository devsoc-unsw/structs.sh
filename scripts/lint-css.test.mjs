import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

// Tests of scripts/lint-css.mjs: checks CSS files for motion, colour, and
// shared-visualiser rules (no-transition-all, no-scale-zero, no-ease-in,
// no-topic-css-class, no-hardcoded-css-colour).

let checkCssText;
let legacyHexCeilings;
let loadError;
try {
  const mod = await import('./lint-css.mjs');
  checkCssText = mod.checkCssText;
  legacyHexCeilings = mod.LEGACY_HEX_CEILINGS;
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

function getLegacyCeiling(filePath) {
  if (loadError) {
    assert.fail(`could not import scripts/lint-css.mjs: ${loadError.message}`);
  }
  assert.ok(
    legacyHexCeilings && typeof legacyHexCeilings === 'object' && !Array.isArray(legacyHexCeilings),
    `named export LEGACY_HEX_CEILINGS from scripts/lint-css.mjs should be a plain object, got ${JSON.stringify(legacyHexCeilings)}`,
  );
  const ceiling = legacyHexCeilings[filePath];
  assert.equal(
    typeof ceiling,
    'number',
    `LEGACY_HEX_CEILINGS[${JSON.stringify(filePath)}] should be a number, got ${JSON.stringify(ceiling)}`,
  );
  return ceiling;
}

describe('lint-css: no-hardcoded-css-colour', () => {
  const newFile = 'client/src/visualiser/LoadDialog.module.css';
  const legacyFile = 'client/src/visualiser/Shortcuts.module.css';

  const hexCases = [
    ['3-digit hex #fff', '  background: #fff;'],
    ['4-digit hex #fff8', '  border-color: #fff8;'],
    ['6-digit hex #23225e', '  color: #23225e;'],
    ['8-digit hex #c53a3a80', '  box-shadow: 0 2px 4px #c53a3a80;'],
    ['mixed-case hex #A1b2C3', '  border: 2px solid #A1b2C3;'],
  ];

  for (const [label, declaration] of hexCases) {
    it(`flags ${label} in a non-legacy CSS file`, () => {
      const css = lines('.dialog {', declaration, '}');
      assertSingleFinding(
        newFile,
        css,
        'no-hardcoded-css-colour',
        2,
        `${label} (${declaration.trim()})`,
      );
    });
  }

  it('reports every hardcoded hex colour with its line number in a non-legacy file', () => {
    const css = lines(
      '.dialog {',
      '  border: 1px solid #23225e;',
      '  background: #fff;',
      '}',
    );
    const findings = runCheck(newFile, css);
    assert.deepEqual(
      findings.map((f) => `${f.rule}@${f.line}`),
      ['no-hardcoded-css-colour@2', 'no-hardcoded-css-colour@3'],
      `${newFile} with hex colours on lines 2 and 3 should report two no-hardcoded-css-colour findings, got ${show(findings)}`,
    );
  });

  it('ignores hex colours inside single-line and multi-line comments', () => {
    const css = lines(
      '/* color: #fff; */',
      '.dialog {',
      '  /*',
      '   * background: #23225e;',
      '   * box-shadow: 0 2px 4px #c53a3a80;',
      '   */',
      '  color: var(--ink);',
      '}',
    );
    const findings = runCheck(newFile, css);
    assert.deepEqual(
      findings,
      [],
      `commented hex colours in ${newFile} should produce no findings, got ${show(findings)}`,
    );
  });

  it('ignores URL fragment references like url(#clip) and url(#abc)', () => {
    const css = lines(
      '.icon {',
      '  clip-path: url(#clip);',
      '  filter: url(#abc);',
      '  mask: url(#deadbeef);',
      '}',
    );
    const findings = runCheck(newFile, css);
    assert.deepEqual(
      findings,
      [],
      `URL fragment references url(#clip), url(#abc), url(#deadbeef) in ${newFile} should produce no findings, got ${show(findings)}`,
    );
  });

  it('does not flag CSS custom properties, transparent, or currentColor', () => {
    const css = lines(
      '.panel {',
      '  color: var(--ink);',
      '  background: var(--surface);',
      '  border-color: transparent;',
      '  outline-color: currentColor;',
      '}',
    );
    const findings = runCheck(newFile, css);
    assert.deepEqual(
      findings,
      [],
      `CSS custom properties (var(--ink), var(--surface)), transparent, and currentColor in ${newFile} should produce no findings, got ${show(findings)}`,
    );
  });

  it('exports LEGACY_HEX_CEILINGS with positive integer ceilings including Shortcuts.module.css at 14', () => {
    const ceiling = getLegacyCeiling(legacyFile);
    assert.equal(
      ceiling,
      14,
      `LEGACY_HEX_CEILINGS[${JSON.stringify(legacyFile)}] should be 14, got ${JSON.stringify(ceiling)}`,
    );
    assert.equal(
      legacyHexCeilings[newFile],
      undefined,
      `new file ${newFile} should not appear in LEGACY_HEX_CEILINGS, got ${JSON.stringify(legacyHexCeilings[newFile])}`,
    );
    for (const [path, limit] of Object.entries(legacyHexCeilings)) {
      assert.ok(
        Number.isInteger(limit) && limit > 0,
        `LEGACY_HEX_CEILINGS[${JSON.stringify(path)}] should be a positive integer, got ${JSON.stringify(limit)}`,
      );
    }
  });

  it('reports zero no-hardcoded-css-colour findings for a legacy file at its ceiling', () => {
    const ceiling = getLegacyCeiling(legacyFile);
    const css = lines('.dialog {', ...Array.from({ length: ceiling }, () => '  color: #23225e;'), '}');
    const findings = runCheck(legacyFile, css);
    assert.deepEqual(
      findings,
      [],
      `${legacyFile} with ${ceiling} hex literals (at its legacy ceiling of ${ceiling}) should report no findings, got ${show(findings)}`,
    );
  });

  it('reports a no-hardcoded-css-colour finding when a legacy file exceeds its ceiling', () => {
    const ceiling = getLegacyCeiling(legacyFile);
    const count = ceiling + 1;
    const css = lines('.dialog {', ...Array.from({ length: count }, () => '  color: #23225e;'), '}');
    const findings = runCheck(legacyFile, css);
    const colourFindings = findings.filter((f) => f.rule === 'no-hardcoded-css-colour');
    assert.ok(
      colourFindings.length >= 1,
      `${legacyFile} with ${count} hex literals (exceeding its legacy ceiling of ${ceiling}) should report at least one no-hardcoded-css-colour finding, got ${show(findings)}`,
    );
    for (const finding of colourFindings) {
      assert.equal(
        finding.path,
        legacyFile,
        `legacy ceiling finding.path should be ${legacyFile}, got ${JSON.stringify(finding.path)} (finding: ${show([finding])})`,
      );
      assert.ok(
        Number.isInteger(finding.line) && finding.line >= 1,
        `legacy ceiling finding.line should be a positive integer, got ${JSON.stringify(finding.line)} (finding: ${show([finding])})`,
      );
      assert.ok(
        typeof finding.message === 'string' && finding.message.trim().length > 0,
        `legacy ceiling finding.message should be a non-empty string, got ${JSON.stringify(finding.message)}`,
      );
    }
  });

  it('still reports other CSS rules in a legacy file at or below its hex ceiling', () => {
    const ceiling = getLegacyCeiling(legacyFile);
    assert.ok(
      ceiling >= 1,
      `${legacyFile} legacy ceiling should be >= 1 for this test, got ${JSON.stringify(ceiling)}`,
    );
    const css = lines('.dialog {', '  color: #23225e;', '  transition: all 0.2s;', '}');
    assertSingleFinding(
      legacyFile,
      css,
      'no-transition-all',
      3,
      `transition: all 0.2s; alongside 1 legacy hex literal in ${legacyFile}`,
    );
  });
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
