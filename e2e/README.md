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

## Firefox and WebKit

The [cross-browser workflow](../.github/workflows/cross-browser.yml) runs
at 18:17 UTC each night, on manual dispatch and on PRs that change the
workflow or its [Playwright config](cross-browser.config.ts). Firefox and
WebKit share one production build with CRUMBS enabled. The tests exercise
navigation, all seven visualisers, debugger input and output, and a CRUMBS
puzzle. The narrow layout check uses a 390×844 viewport in both engines.
The graph keypad test uses real cut and paste shortcuts. On Windows,
another browser run using the clipboard at the same time can interfere.

After installing dependencies and building wasm as above, run both engines
from the repo root.

```sh
pnpm exec playwright install firefox webkit
pnpm exec playwright test -c e2e/cross-browser.config.ts
```

Append `--project=firefox` or `--project=webkit` to isolate one engine.
To extend the nightly suite, add `{ tag: '@cross-browser' }` to an existing
test. It still runs in the regular Chromium suite. CI runs the tagged tests
with `E2E_STRICT=1` and uploads the HTML report on failure.

## Release client

The regular suite includes CRUMBS. To check the release image with the
game hidden, run these commands from the repo root with Docker running.

```sh
docker build -f client/Dockerfile.prod -t structs-release .
docker run --rm -d --name structs-release -p 127.0.0.1:8080:80 structs-release
E2E_BASE_URL=http://127.0.0.1:8080 pnpm exec playwright test -c e2e/release.config.ts
docker stop structs-release
```

The release suite checks the landing page on desktop and mobile, the
missing page at `/crumbs`, graph sharing, debugger navigation and the
shared wasm engine in hash tables and heaps. Use
`docker-compose.crumbs.yml` for the full game stack.

## Visualiser recordings

`e2e/fixtures/visualiser-steps/<topic>/<case>.json` records what today's
visualisers and /crumbs show after every step of every case in
`e2e/support/visualiser-cases.ts`. `visualiser-parity.spec.ts` runs with the
normal suite and replays each case against its recording. To record them
again, from the repo root:

```sh
pnpm run e2e:record-visualiser
```

The recorder has its own config (`e2e/record.config.ts`), so the normal suite
never writes recordings. It plays each case twice at 1440x900 and once on a
390x844 phone, and writes nothing for a case whose three takes differ. Check a
new recording by hand before trusting it, and never edit one to make another
engine pass.

## Graph editor baseline

The editor scenarios from [upstream #871](https://github.com/devsoc-unsw/structs.sh/pull/871)
run with the normal suite. To check Graphs and its navigation alone, run

```sh
pnpm exec playwright test -c e2e graphs.spec.ts visualiser-navigation.spec.ts landing.spec.ts
```

The scenarios cover all four edits, invalid input, New, Clear, layout,
playback and shared links. They sample the moving edges during deletion.
The [recordings](fixtures/visualiser-steps/graphs) check each settled step
of the [worked example](../docs/graph-staging.md#a-worked-example-for-design-review-and-tests),
deleting an isolated vertex and inserting into an empty graph. To replay
just those cases, run

```sh
pnpm exec playwright test -c e2e visualiser-parity.spec.ts --grep 'graphs/'
```

In each drawing, `5@83,-27` places vertex 5 at (83, −27) in SVG units.
`5-12` joins the rims of vertices 5 and 12. The two lists `litVertices`
and `litEdges` identify the highlighted parts. Keep the example inputs in
`graph-example.ts`, controls in `graph-page.ts` and the drawing reader in
`graph-view.ts` under `e2e/support/`.

## Known failures

`e2e/known-failures/*.json` (`wasm.json`, `game.json`) lists tests that are expected to fail, each with a reason. Playwright fails the run if a listed test unexpectedly passes, so fixed behaviours must be removed in the same PR.

- `pnpm run e2e:strict` ignores the lists and reports raw results.
- `pnpm run check:known-failures` verifies every entry matches a real test with a reason.

## Authoring

- Group each feature in a top-level `test.describe()`.
- Assert on observable behaviour (`stepUntilLine(n)`, `values()`, `root()`) rather than exact click counts or compiler error phrasing.
- Put C test programs in `e2e/programs/` and comment line numbers tests rely on.
- Keep selectors and page internals inside `e2e/support/` page objects (`pnpm run e2e:lint` enforces this, along with no `waitForTimeout`, no `setTimeout`, no `.only`/`.skip`, and awaited promises).
