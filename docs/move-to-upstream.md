# Moving to the main repo

All work on `structs.sh` since September happens in the fork,
`gyoumi/structs.sh`. This plan moves it back to the main repo,
`devsoc-unsw/structs.sh`: the fork's `dev` becomes upstream's `dev`,
production serves it, and new work is planned, reviewed and merged upstream.

Before anything moves, the fork holds everything upstream has. Otherwise
the move would delete other people's work, such as the subcom's graph
visualiser.

Everything that reaches upstream's `dev` has to be safe for production,
because a push there deploys it. That covers the fork's `dev` on the day it
moves, and every merge after. Unfinished work waits on its own branch until
it's ready.

None of the decisions below are final. Change this document when they change.

## Where things stand

As of 17 December 2026:

- **Upstream's `dev` and `staging` are both inside the fork's `dev`.** The
  fork branched at `68b98a9e` and has added 50 commits since. Upstream's
  `dev` hasn't moved in that time.
- **The fork's `dev` differs from upstream's in 805 files**, with about
  110,000 lines added and 25,000 removed. It deletes the GDB debugger and
  Grafana, swaps npm for pnpm, and adds the wasm debugger, Structs CRUMBS,
  the hash table, the heap, Rust crates, Playwright, Vitest, CI checks and
  agent config.
- **One person has full control of upstream**, the same person who runs the
  fork, so no one else has to agree to or merge any step. The `gyoumi`
  account that runs the fork's `gh` and git has admin rights upstream.
- **Upstream's one ruleset blocks force-pushes to `dev` and deleting it.**
  It doesn't require PRs or checks, so a fast-forward push to `dev` is
  allowed.
- **A push to upstream's `dev` deploys production**, and a push to `staging`
  deploys staging (`.github/workflows/docker.yml`). The deploy to the
  `Production` environment waits for approval from `goldfish088` or
  `Pvtrickt`.
- **The old debugger runs submitted C on DevSoc's server.** The new client
  runs C in the user's browser. Deploying it alone leaves the old service
  reachable until infrastructure removes the route and retires the server.

The table tracks upstream work, including items already closed. PR numbers
in this plan refer to upstream.

| Upstream PR or branch | What it is | Plan |
|---|---|---|
| #871 `graphs-master` | The subcom's graph visualiser | Into the fork first, rebuilt on the fork's parts, then upstream with the move (1a). See [`graphs.md`](graphs.md) |
| #862 vite 8.1.6, #855 react-router-dom 6.30.6, #820 axios 1.20.0, #823 ws 8.23.0, #825 uuid 11 | Security updates. The fork's lockfile has vite 8.0.16, react-router-dom 6.30.3, axios 1.15.2, ws 8.20.0 and uuid 10.0.0 | Same versions in the fork's `pnpm-lock.yaml` |
| #864 certifi, #865 urllib3, #866 wcmatch | Security updates to the docs site's Python packages | Same versions in the fork's `docs/uv.lock` |
| Renovate's radix-ui, pigment-css, eslint and svg.js updates | Minor updates against upstream's `package-lock.json`, which the fork deleted | Left to the fork's Renovate config (see [`roadmaps.md`](roadmaps.md)) |
| #857, #860 `feat-record-visual-*` | Linked list snapshots with their operation history, stored by a new Node server in Postgres. About 8,900 lines | Closed on 17 December. Keep snapshot links and defer replay (step 1c) |
| #845 `808-create-notification-hook` | A notification hook for `CreateLink.tsx` and `Saving.tsx` | Neither file exists in the fork. Ask the author to close it |
| #722 draft tree visualisation, #688 draft socket IPC | Both are for the GDB debugger | The fork deleted the GDB debugger. Ask the authors to close them |
| Branches with no PR (`vite_6`, `setup_zac`, `735-implement-avl-tree-deletion---part-1` and others) | Old work | Check each with its author, then delete it |

## Steps

```
1. The fork has everything ──► 2. Upstream is ready ──► 3. Staging ──► 4. Production ──► 5. Work moves upstream
```

### 1. The fork has everything

**Done when** every upstream branch with open work is merged into the
fork, superseded, or closed by its author, and the table above says which.

#### 1a. Graphs

**Decided:** #871 comes into the fork first, so the graph can be rebuilt on
the fork's parts and UI before anyone uses it in production. #871 isn't
merged into upstream's `dev` as it is.

- [PR #169](https://github.com/gyoumi/structs.sh/pull/169) brought the
  editor into `graphs`. The fork disables merge commits in GitHub's PR
  menu. A fast-forward preserved the original import merge `1c77947d`.
- Before landing the reviewed PR from `graphs` into the fork's `dev`,
  fetch both tips and the latest upstream `graphs-master`. Check that
  the reviewed head contains both `dev` and `graphs-master`. If either
  has moved ahead, integrate the changes on `graphs` and rerun checks.
- Preserve the import merge. A fast-forward works when branch rules
  permit it. Squashing or rebasing loses the original ancestry.
  After landing, run these checks from the fork. The last command
  must exit successfully.

  ```sh
  git fetch origin dev
  git fetch https://github.com/devsoc-unsw/structs.sh.git refs/pull/871/head
  git merge-base --is-ancestor FETCH_HEAD origin/dev
  ```
- After step 4, check whether GitHub marked #871 as merged. If it remains
  open, confirm its latest head (`0f933fa0` as of 18 December) is in
  upstream's `dev` before closing it with a link to the integration commit.

#### 1b. Security updates

Bring the eight updates into the fork's `pnpm-lock.yaml` and `docs/uv.lock`.
After step 4, check each upstream PR against the deployed commit before
closing it. The npm lockfile has been replaced, but the Python lockfile
still exists.

#### 1c. Snapshots (#857, #860)

Zack's two PRs, open since September and October. A user saved a linked
list and got a share link that replayed the list's starting values, each
operation in order, and the result. A new Node server in `server/` stored
them in Postgres. #857 listed its own unfinished work: the client side of
recording the history, and failing lint and type checks.

**Done:** both were closed on 17 December with a comment explaining why.
[Share links](roadmaps.md#share-links) open the finished structure from a
snapshot in the URL. Operation history and optional replay can wait until
after the move.

#### 1d. Hide CRUMBS

**Decided:** CRUMBS stays out of production until its infrastructure is
set up (the game server's Deployment, Postgres, secrets and CronJobs).
Until then its page would only say "unavailable".

Hiding it is simpler than moving it to its own branch. The game's code is
merged into `dev` across many PRs, and the hash table and heap run on the
same `crumbs` engine, so a branch would mean reverting all of that and
conflicts every time `dev` moves.

**Recommendation.** Pass a build setting from the Deploy workflow through
`client/Dockerfile.prod` to the client build. With CRUMBS disabled, omit
the route in `App.tsx`, both links in `HeroSection.tsx`, the destination
in `StructurePicker.tsx` and the link in `VisualiserHeader.tsx`. Initialise
the picker and its fallback from the first visible destination. Keep the
shared wasm engine in the image.

Run the game tests with CRUMBS enabled. Also test the release build with
it disabled. A fresh landing page must show a working selection, the
header must still reach the debugger, and a direct visit to `/crumbs`
must not open the game. Switch it on for deployment once the infrastructure
is ready.

#### 1e. Close the rest

Close #845, #722 and #688, and delete the branches with no PR, each with a
comment naming the part of the fork that replaces it. Tell their authors
first, so nobody loses work they meant to finish.

### 2. Upstream is ready

**Done when** the fork's settings are written down ready to copy, the subcom
knows what changes, and the deployment changes are ready to apply.

- **How the fork lands: a fast-forward push.** Upstream's `dev` and
  `staging` are inside the fork's `dev`, so pushing the fork's `dev` to them
  moves each branch forward without a merge commit or a squash. Upstream
  ends up with the fork's commits exactly, with the same hashes, so the
  branches retain their shared history. Check the ancestry again before
  staging and before production.
- **Production approvals.** Confirm who can approve the deploy in the
  `Production` environment. Check that `gyoumi` is a reviewer and whether
  self-review is allowed. Arrange another reviewer if required.
- **Tell the subcom.** What the fork changes (the table under "Where things
  stand") and when the move happens. The GDB debugger's deletion, pnpm, Rust
  and the agent config each change how contributors work.
- **Settings**, copied from the fork, added after the push so the push
  isn't blocked by them:
  - The `dev` ruleset requiring `e2e`, `sanity-client`,
    `sanity-instrumenter`, `sanity-e2e`, `repo-checks` and `pr-rules`, with
    force-pushes blocked.
  - Squash merges only.
  - The waiver labels `human-approved`, `no-test-needed` and `removal-ok`.
  - Copilot code review, next to CodeRabbit, which upstream already runs.
    The fork has the same `.coderabbit.yaml`.
- **Fork workflow.** Remove the QEMU step from `docker.yml` while the
  client image targets amd64 alone.
- **Deployment**, from the "Deployment" section of
  [`roadmap.md`](roadmap.md). DevSoc's infrastructure team makes the changes
  in their private `devsoc-unsw/deployment` repo and Cloudflare account, so
  they get a message with the dates once staging works:
  - Remove the GDB debugger's Deployment, Service and `/dapi` route in
    DevSoc's deployment repo.
  - Add the Cloudflare cache rule for `structs.sh/assets/*`.

### 3. Staging

**Done when** staging serves the fork's `dev`, and the smoke checks pass on
it.

- Fetch both remotes. Record the full commit ID of the fork's `origin/dev`
  as the release candidate. Verify that upstream's `staging`, `dev` and
  `graphs-master` are ancestors of that commit and CI passed for it.
- Push that commit with `git push upstream <sha>:refs/heads/staging`.
  Confirm staging deployed the image tagged with that commit ID.
- Run the [combined staging walkthrough](graph-staging.md#ship-the-ui-graph-editor-and-browser-debugger-together)
  and the [smoke tests](roadmaps.md#regression-testing). Verify the new
  homepage, graph editing and sharing, all other visualisers, the browser
  debugger and the hidden game (1d).
- Try the debugger on a first visit with an empty cache, to see how long the
  27 MB compiler takes through Cloudflare.

### 4. Production

**Done when** production serves the fork's `dev` and the GDB server is gone
from DevSoc's cluster.

- Pause merges on the fork's `dev` and upstream's `dev`, `staging` and
  `graphs-master`. Fetch both remotes again. Confirm the fork's `dev` and
  upstream's `staging` still point to the tested commit and that it
  contains upstream's latest `dev` and `graphs-master`. If anything needs
  integrating, update the fork and repeat step 3.
- Confirm graphs part 1 is done, CRUMBS is hidden and staging passed.
  Push the exact commit from step 3 with
  `git push upstream <sha>:refs/heads/dev`. Approve the `Production` deploy
  for that commit.
- Once the new client is live, tell DevSoc's infrastructure team to make the
  deployment changes from step 2.
- Copy the fork's settings from step 2 to upstream.
- Repeat the staging checks on production. Confirm with infrastructure
  that the old `/dapi` route, Service and Deployment are gone in both
  environments.

This finishes stage 0 of [`roadmap.md`](roadmap.md).

### 5. Work moves upstream

**Done when** new branches and PRs go to `devsoc-unsw/structs.sh`, and the
fork is archived.

Every merge into upstream's `dev` starts a production deploy that needs
approval. Build features that take several PRs on their own parent branch
and merge into `dev` once finished and tested.

- **Branches in progress.** Push any active branches upstream and open
  replacement PRs there with links to the originals. The graph editor
  will already be in `dev`.
- **Remotes.** `origin` becomes upstream in the local clone, and the fork's
  `origin` becomes `fork` until it's archived.
- **Issues.** GitHub only transfers issues between repos with the same
  owner, so the fork's open issues are opened again upstream, each linking
  the original.
- **Links and pins.**
  - snitch pins the `crumbs` crates by git rev. Point it at upstream's URL,
    in a matching snitch PR.
  - Change links to `gyoumi/structs.sh` in the docs to upstream, where the
    same PR exists there, and leave links to merged fork PRs as they are.
- **Agent instructions.** Every rule, skill and memory that says "PRs go to
  the fork" changes to upstream.
- **Archive the fork** on GitHub, read-only, so its PRs and reviews stay
  readable.

## Open questions

1. Does anything for Grafana or Pyroscope run in DevSoc's cluster? Upstream
   only ran them in `docker-compose.yml`, to profile the GDB debugger. They
   come back for the game server ("Monitoring" in
   [`roadmaps.md`](roadmaps.md)), so if the cluster has them, keep them.
