# Contributing to Structs.sh

!!! note "Before you begin"
    Feel free to use your preferred LLM to help along the way. The guidelines below are kept short on purpose.

## Getting started

- Install [pnpm](https://pnpm.io/installation), then clone the repository and install the development dependencies:

  ```bash
  git clone {{ extra.repo_clone_url }} structs
  cd structs
  pnpm install
  ```

- Build the WebAssembly modules, which need [Rust](https://rustup.rs/): the debugger's instrumenter (see `instrumenter/README.md`) and the Structs CRUMBS puzzles. Then start the project locally:

  ```bash
  pnpm run wasm
  docker compose up --build
  ```

## Before you push

Run the fast checks for what you changed:

```bash
pnpm check:changed
```

Use `pnpm check:changed --explain` to see the inputs and commands without running
them. During development, `--fast` omits Knip and asks Vitest for related tests
when client changes touch only existing TypeScript source files. Dynamic
imports can escape that selection. Run the default checks before pushing.

Pass `--base <branch>` to choose the comparison branch. Otherwise the checks
use the open PR's base, then the parent you saved, then `origin/dev`. If you
branch from another parent, save it once in the new checkout. For example:

```bash
git config --local "branch.$(git branch --show-current).structsBase" origin/structs-compiler
```

The command `pnpm check:changed` runs type checks, lint, the client's unit tests, the e2e
lint rules, knip, and the instrumenter's cargo checks, for
the areas you touched. It rebuilds the instrumenter or the puzzles
WebAssembly module first when their sources changed or the build is
missing. CI runs these plus the client build and the e2e suite. It skips the
e2e suite when a PR only changes files the app never reads, such as docs
(`scripts/e2e-needed.mjs` has the list).

CI also checks every PR for a few things a reviewer would otherwise have to
catch (`scripts/pr-rules.mjs`). These rules run from the base branch, so a
PR that edits them is judged by the rules it started from:

| Check | Fails when |
|---|---|
| Forbidden files | A non-pnpm lockfile, an `.env` file, a `.tsbuildinfo`, or a screenshot outside the image folders is committed |
| Debug tags | A temporary `[DEBUG-xxxx]` line is left in |
| Agent config alone | `.claude/` or `skills-lock.json` changes are mixed with other changes |

The PR title must be a [Conventional Commit](https://www.conventionalcommits.org/), because squash merges use it as the commit message.

## Find the current work

- `pnpm roadmap:next` prints the work list. Add a plan name to read its status,
  for example `pnpm roadmap:next structs-compiler origin/structs-compiler`.
  For plans without a status section it lists the headings and line numbers.
- `pnpm findings:open` lists unresolved Bombadil findings. Add an ID such as
  `B35` to see its reproduction steps, including for a resolved finding.
- Download the `vitest-results` artifacts from comparable PR runs, then run
  `pnpm test:audit path/to/first/vitest.json path/to/second/vitest.json`.
  It lists the top 20 tests by sole failures, failures and total time.
  Reproduce a defect against the old code before dropping overlapping tests.

## Contribution models

There are two ways to contribute to Structs.sh:

### [<u>Subcommittee members</u>]({{ extra.github_team_url }})

- Follow GitHub's [shared repository model](https://docs.github.com/en/pull-requests/reference/pull-requests#shared-repository-model).
- Use [Conventional Branch](https://conventionalbranch.org/#summary) when naming branches.
- Discuss ideas, questions, or ongoing work in the internal Discord server.

### External contributors

- Follow GitHub's [fork and pull model](https://docs.github.com/en/pull-requests/how-tos/create-pull-requests/creating-a-pull-request-from-a-fork).
- If you need a hand, open a `help wanted` issue or [contact us](mailto:{{ extra.email }}).
