import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inScope, kindOf, limitFor, oversized } from './check-file-sizes.mjs';

const fmt = (value) => JSON.stringify(value);

describe('inScope: all code files by default', () => {
  const included = [
    'client/src/App.tsx',
    'client/src/crumbs/Crumbs.tsx',
    'client/src/crumbs/crumb.ts',
    'client/src/crumbs/crumb.test.ts',
    'client/src/landing/Hero.tsx',
    'client/src/visualiser/Stage.tsx',
    'client/src/Services/crumbs/crumbs.ts',
    'client/src/Services/crumbs/crumbs.test.ts',
    'client/src/visualiser-src/controller/VisualiserController.ts',
    'client/src/visualiser-src/controller/TimelineTrack.ts',
    'client/src/visualiser-src/controller/operationArgs.ts',
    'client/src/test/FakeSession.ts',
    'game-server/crumbs/src/lib.rs',
    'game-server/crumbs/src/wire.rs',
    'game-server/crumbs/tests/quicksort.rs',
    'game-server/server/src/main.rs',
    'game-server/server/tests/api.rs',
    'instrumenter/build.rs',
    'game-server/crumbs/build.rs',
  ];

  for (const path of included) {
    it(`includes ${path}`, () => {
      assert.equal(inScope(path), true, `inScope(${fmt(path)}) should be true for every code file`);
    });
  }

  const excluded = [
    ['client/src/crumbs/Crumbs.module.css', 'a CSS module'],
    ['client/src/Services/crumbs/generated/crumbs.wasm', 'a generated wasm file'],
    ['client/src/Services/crumbs/generated/glue.ts', 'a file in generated/'],
    ['client/__mocks__/styleMock.js', 'a file in __mocks__/'],
    ['game-server/crumbs/Cargo.toml', 'a Cargo manifest'],
    ['game-server/crumbs/tests/fixtures/helper.rs', 'a file in fixtures/'],
    ['game-server/crumbs/src/generated/tables.rs', 'a file in generated/'],
    ['game-server/README.md', 'a markdown file'],
  ];

  for (const [path, why] of excluded) {
    it(`excludes ${path} (${why})`, () => {
      assert.equal(inScope(path), false, `inScope(${fmt(path)}) should be false (${why})`);
    });
  }
});

describe('kindOf: crumbs game, client test helpers and game-server workspace', () => {
  const cases = [
    ['client/src/App.tsx', 'source'],
    ['client/src/crumbs/Crumbs.tsx', 'source'],
    ['client/src/crumbs/crumb.test.ts', 'test'],
    ['client/src/test/FakeSession.ts', 'test'],
    ['client/src/Services/crumbs/crumbs.ts', 'source'],
    ['client/src/Services/crumbs/crumbs.test.ts', 'test'],
    ['game-server/crumbs/src/lib.rs', 'source'],
    ['game-server/crumbs/tests/quicksort.rs', 'test'],
    ['game-server/crumbs/tests/common/mod.rs', 'test'],
  ];

  for (const [path, expected] of cases) {
    it(`calls ${path} a ${expected} file`, () => {
      assert.equal(kindOf(path), expected, `kindOf(${fmt(path)}) should be '${expected}'`);
    });
  }
});

describe('oversized: default limits and legacy ceilings', () => {
  it('enforces 300-line source and 500-line test limits across all code files', () => {
    const files = [
      { path: 'client/src/App.tsx', lines: 301 },
      { path: 'client/src/crumbs/Crumbs.tsx', lines: 300 },
      { path: 'client/src/crumbs/CrumbCards.tsx', lines: 301 },
      { path: 'client/src/Services/crumbs/crumbs.test.ts', lines: 500 },
      { path: 'client/src/crumbs/crumb.test.ts', lines: 501 },
      { path: 'game-server/crumbs/src/lib.rs', lines: 301 },
      { path: 'game-server/crumbs/tests/quicksort.rs', lines: 501 },
    ];
    assert.deepStrictEqual(oversized(files, {}), [
      { path: 'client/src/App.tsx', lines: 301, limit: 300, kind: 'source' },
      { path: 'client/src/crumbs/CrumbCards.tsx', lines: 301, limit: 300, kind: 'source' },
      { path: 'client/src/crumbs/crumb.test.ts', lines: 501, limit: 500, kind: 'test' },
      { path: 'game-server/crumbs/src/lib.rs', lines: 301, limit: 300, kind: 'source' },
      { path: 'game-server/crumbs/tests/quicksort.rs', lines: 501, limit: 500, kind: 'test' },
    ]);
  });

  it('ratchets legacy oversized files at their ceiling so they cannot grow', () => {
    const legacy = 'client/src/visualiser-debugger/Component/FileTree/FS/IFileSystem.ts';
    const ceiling = limitFor(legacy);
    assert.equal(ceiling, 771);
    assert.deepStrictEqual(oversized([{ path: legacy, lines: ceiling }], {}), []);
    assert.deepStrictEqual(oversized([{ path: legacy, lines: ceiling + 1 }], {}), [
      { path: legacy, lines: ceiling + 1, limit: ceiling, kind: 'source' },
    ]);
  });
});
