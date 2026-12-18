# End-to-end feature tests

These Playwright tests check observable user behaviour across the visual debugger, landing page, visualisers, and Structs CRUMBS without coupling to internal implementation details.

## Running

From the repo root:

```sh
pnpm install
pnpm exec playwright install chromium
pnpm run wasm
pnpm run e2e
```

`pnpm run e2e` builds `client/` and serves it via `vite preview` on port 4173 (testing the production build, where React StrictMode does not double-run effects). If a server is already running on port 4173, Playwright reuses it, so stop it after client edits.

Set `E2E_BASE_URL` to target an existing server (for example `E2E_BASE_URL=http://localhost:3000 pnpm run e2e`). Run `pnpm run e2e:report` to inspect HTML traces and screenshots.

## Graph editor baseline

The fork has no Graphs route yet. Run the same editor scenarios against
[upstream #871](https://github.com/devsoc-unsw/structs.sh/pull/871) before
porting the controls. Use a separate checkout at `0f933fa0`. In that
checkout's `client/`, run `npm ci` and `npm start -- --port 3000`. From
the fork root, with Playwright and Chromium installed, run

```sh
pnpm exec playwright test -c e2e/graphs
```

Set `E2E_BASE_URL` if the old client runs elsewhere. The scenarios cover
the four edits, invalid input, New, Clear, layout and playback. Once the
fork exposes Graphs, move the spec into `e2e/tests/` for normal CI, adapt
`GraphPage` and remove the separate config.

## Known failures

`e2e/known-failures/*.json` (`wasm.json`, `game.json`) lists tests that are expected to fail, each with a reason. Playwright fails the run if a listed test unexpectedly passes, so fixed behaviours must be removed in the same PR.

- `pnpm run e2e:strict` ignores the lists and reports raw results.
- `pnpm run check:known-failures` verifies every entry matches a real test with a reason.

## Authoring

- Group each feature in a top-level `test.describe()`.
- Assert on observable behaviour (`stepUntilLine(n)`, `values()`, `root()`) rather than exact click counts or compiler error phrasing.
- Put C test programs in `e2e/programs/` and comment line numbers tests rely on.
- Keep selectors and page internals inside `e2e/support/` page objects (`pnpm run e2e:lint` enforces this, along with no `waitForTimeout`, no `setTimeout`, no `.only`/`.skip`, and awaited promises).
