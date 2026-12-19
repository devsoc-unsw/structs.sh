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

The editor scenarios from [upstream #871](https://github.com/devsoc-unsw/structs.sh/pull/871)
run with the normal suite. To check Graphs and its navigation alone, run

```sh
pnpm exec playwright test -c e2e graphs.spec.ts visualiser-navigation.spec.ts landing.spec.ts
```

The scenarios cover all four edits, invalid input, New, Clear, layout,
playback and shared links. Keep link encoding, controls and SVG details
in `e2e/support/graph-page.ts` so the examples stay independent of the UI.

## Known failures

`e2e/known-failures/*.json` (`wasm.json`, `game.json`) lists tests that are expected to fail, each with a reason. Playwright fails the run if a listed test unexpectedly passes, so fixed behaviours must be removed in the same PR.

- `pnpm run e2e:strict` ignores the lists and reports raw results.
- `pnpm run check:known-failures` verifies every entry matches a real test with a reason.

## Authoring

- Group each feature in a top-level `test.describe()`.
- Assert on observable behaviour (`stepUntilLine(n)`, `values()`, `root()`) rather than exact click counts or compiler error phrasing.
- Put C test programs in `e2e/programs/` and comment line numbers tests rely on.
- Keep selectors and page internals inside `e2e/support/` page objects (`pnpm run e2e:lint` enforces this, along with no `waitForTimeout`, no `setTimeout`, no `.only`/`.skip`, and awaited promises).
