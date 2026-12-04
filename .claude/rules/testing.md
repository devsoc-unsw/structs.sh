# Testing judgment

Automated lints enforce no `.only`/`.skip`, no `setTimeout`/`waitForTimeout`, page-object boundaries in `e2e/`, and known-failures integrity. Follow these judgment rules too:

- **Every behaviour change needs a test** at the cheapest level that catches regressions: Vitest (`client/src/**/*.test.ts(x)`), `cargo test` (`instrumenter/tests/`, `game-server/*/tests/`), or Playwright (`e2e/tests/`).
- **Write the failing test first** and confirm it fails for the expected reason before writing the fix. If a test is written after the code, break the code briefly to prove the test catches it.
- **Keep test writing and implementation separate** when delegating across agents: the implementer works from the spec and test output without reading test files.
- **Self-explaining assertions**: include input, checked behaviour, and context in failure messages (e.g. `expect(actual, 'input X: expected Y').toBe(...)`) so failures diagnose themselves without opening the test file.
- **Test observable behaviour**, not private internals or compiler wording. Prefer real recordings over hand-written fixtures.
- **Debugger parity**: any claim of GDB behaviour must cite a recording in `e2e/fixtures/gdb-steps/`, never memory. Don't edit e2e tests to make the wasm debugger pass; update `e2e/support/` or add a reasoned entry to `e2e/known-failures/`.
- **Report only what actually ran** and its real outcome. Never mark unrun checks as passing.
