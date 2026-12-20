# Moving to the main repo

The new UI, graph editor and browser debugger are in the fork,
`gyoumi/structs.sh`. This plan moves them back to the main repo,
`devsoc-unsw/structs.sh`: the fork's `dev` becomes upstream's `dev`,
production serves it, and new work is planned, reviewed and merged upstream.

Before staging, check which upstream changes the fork includes, which it
supersedes and which should stay on their own branches. A fast-forward
of `staging` or `dev` leaves the other branches in place.

Everything that reaches upstream's `dev` has to be safe for production,
because a push there deploys it. That covers the fork's `dev` on the day it
moves, and every merge after. Unfinished work waits on its own branch until
it's ready.

None of the decisions below are final. Change this document when they change.

## Where things stand

On 20 December 2026, the fork's `dev` at `83131ab6` contained upstream's
`dev` (`68b98a9e`), `staging` (`220cb888`) and `graphs-master` (`0f933fa0`).
That commit was 104 commits ahead of upstream's `dev` and changed 841 files.
Repeat the ancestry checks before deployment.

The move also depends on the following settings and services, last
checked on 20 December.

- **The fork changes what gets deployed.** It deletes the GDB debugger and
  Grafana, swaps npm for pnpm, and adds the wasm debugger, Structs CRUMBS,
  the hash table, the heap, Rust crates, Playwright, Vitest, CI checks and
  agent config.
- **`gyoumi` can push to both repos** and has admin rights on both.
  A separate reviewer must approve the production deployment.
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
| #871 `graphs-master` | The subcom's graph visualiser | In the fork's `dev` (1a). Check it on staging with the debugger |
| #862 Vite 8.1.7, #855 react-router-dom 6.30.6, #820 axios 1.20.0, #823 ws 8.23.0, #825 uuid 11.1.1 | Client security updates | Matched in the fork's `pnpm-lock.yaml` |
| #864 certifi 2026.10.18, #865 urllib3 2.8.0, #866 wcmatch 11.2 | Security updates to the docs site's Python packages | Matched in the fork's `docs/uv.lock` |
| #837, #838, #839, #841, #842, #850, #851, #852 | ESLint, Radix UI and SVG.js updates confined to `client/package-lock.json` | The fork uses pnpm. Reassess these versions during the [Renovate changes](roadmaps.md#dependencies-and-front-end-fixes) |
| #826, #827 | Both request Pigment CSS `^0.0.31` in `client/package.json` | Keep open until the fork covers both updates or maintainers defer them. The [current rules](../renovate.json) skip both packages |
| #857, #860 `feat-record-visual-*` | Linked list snapshots with their operation history, stored by a new Node server in Postgres. About 8,900 lines | Closed on 17 December. Keep snapshot links and defer replay (step 1c) |
| [#845](https://github.com/devsoc-unsw/structs.sh/pull/845) | Shared notifications for two retired components | Superseded by inline feedback in the new UI |
| [#688](https://github.com/devsoc-unsw/structs.sh/pull/688) | Socket IPC for the GDB server removed from the fork | Superseded by the browser debugger. Upstream still runs GDB pending step 4 |
| [#722](https://github.com/devsoc-unsw/structs.sh/pull/722) | Draft client controls for binary tree annotations | Preserve for a browser debugger follow-up |
| 16 other development branches without an open PR | Four tips already in `dev`, twelve with separate history | See [the branch inventory](#1e-review-the-remaining-work) |

## Steps

```
1. The fork has everything ──► 2. Upstream is ready ──► 3. Staging ──► 4. Production ──► 5. Work moves upstream
```

### 1. The fork has everything

**Done when** the inventory accounts for every upstream branch and the
fork includes all work needed for the release. Keep deferred work on its
own branches. Maintainers can close superseded PRs separately.

#### 1a. Graphs

**Decided:** #871 comes into the fork first, so the graph can be rebuilt on
the fork's parts and UI before anyone uses it in production. #871 isn't
merged into upstream's `dev` as it is.

- [PR #169](https://github.com/gyoumi/structs.sh/pull/169) brought the
  editor into `graphs`. The fork disables merge commits in GitHub's PR
  menu. A fast-forward preserved the original import merge `1c77947d`.
- [PR #170](https://github.com/gyoumi/structs.sh/pull/170) fast-forwarded
  the fork's `dev` to `e55099ad`. The ancestry check below confirmed that
  it includes #871 at `0f933fa0`. Run it again before staging in case the
  upstream branch has changed. The last command must exit successfully.

  ```sh
  git fetch origin dev
  git fetch https://github.com/devsoc-unsw/structs.sh.git refs/pull/871/head
  git merge-base --is-ancestor FETCH_HEAD origin/dev
  ```
- After step 4, check whether GitHub marked #871 as merged. If it remains
  open, confirm its latest head (`0f933fa0` as of 18 December) is in
  upstream's `dev` before closing it with a link to the integration commit.

#### 1b. Security updates

[PR #171](https://github.com/gyoumi/structs.sh/pull/171) brought the eight
versions in the table above into the fork's `dev` at `9209b6c7`. After
step 4, compare each upstream PR's latest version with the deployed commit
before closing it. Check the client packages in `pnpm-lock.yaml` because
the fork replaced npm with pnpm.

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

[PR #172](https://github.com/gyoumi/structs.sh/pull/172) merged into the
fork at `83131ab6`. All 12 checks passed on its head, including the
release image and full game stack. The fork's Deploy workflow passes
`VITE_CRUMBS_ENABLED=false` to `client/Dockerfile.prod`.
The image also defaults to false when built directly. The landing page
starts on Linked Lists, the game links disappear and `/crumbs` shows the
missing page. Hash tables and heaps still use the shared wasm engine.

Development and the regular test suite keep the game enabled. The CRUMBS
Compose stack opts in explicitly. CI also runs the
[release checks](../e2e/README.md#release-client) against the nginx image.

Once the game infrastructure is ready, set the Deploy build argument to
`true` and rebuild. Changing an environment variable on a running nginx
container cannot change the bundled client.

#### 1e. Review the remaining work

On 20 December, upstream had 41 branches. Three serve the project
(`dev`, `staging`, `gh-pages`). The 22 open PRs account for 18 Renovate
branches, `graphs-master` and the three branches below. The other 16
branches have no open PR.

**PRs outside the release**

The maintainers can proceed with staging preparations without waiting
for replies on these three PRs.

- **#722, PolarisXII** (`708-tree-visulization`, `d3515e25`). All five
  changed files are client code. The draft lets students choose a tree
  node's value, left and right fields. The fork still has
  [tree parsing](../client/src/visualiser-debugger/Component/Visualizer/Parser/treeParser.ts),
  but [the configuration UI](../client/src/visualiser-debugger/Component/Configuration/TypeAnnotation.tsx)
  only offers field controls for linked lists. Keep the draft as a
  reference for adding tree controls to the browser debugger after staging.
- **#845, sushmaviswa** (`808-create-notification-hook`, `c07345b2`).
  Both callers, `CreateLink.tsx` and `Saving.tsx`, are gone. The
  [Copy link button](../client/src/visualiser/DataActions.tsx) reports
  success or failure inline. The new UI has no callers for this hook.
- **#688, dqna64** (`feature/socket-ipc`, `eda16b98`). The Python server
  and GDB subprocesses that exchange messages are gone from the fork.
  The [browser worker](../client/src/Services/debugger/wasm/runner.worker.ts)
  runs the program, so this IPC change has no role in the release.

**Branches without an open PR**

Keep `feat-sandbox` (`77c22f31`). On 18 December Zackkzz added one commit
on top of #860, installing nsjail in `debugger/Dockerfile.prod`. The
browser debugger has no dependency on that image. Preserve the branch
separately from the release while the GDB service is still running.

| Other branch tips | How the fork handles the work |
|---|---|
| `748-command-line-functionalities-for-debugger-terminal` (`a554359d`), `764-set-up-for-graph-visualisation` (`9c0f6ab3`), `781-record-visualisation-sessions-for-all-existing-dsas` (`52cdc7a2`), `chore/update-deps` (`5c3108b5`) | Both repos' `dev` branches contain these tips. The first three issues are still open. |
| `735-implement-avl-tree-deletion---part-1` (`bec08e19`) | The tip reports a rebalancing bug. The fork already has AVL deletion and [rebalancing tests](../e2e/tests/avl-delete-rebalance.spec.ts). |
| `742-update-client-communication` (`97e6c648`), `750-refactor-socket-client` (`01f4f1a6`) | The browser debugger handles stdin without the old socket client. Update the toast store import during the [planned Zustand 5 upgrade](roadmaps.md#dependencies-and-front-end-fixes). |
| `enh/debugger-preemptive-local-var-init` (`92a4747c`), `setup_zac` (`45bd644b`) | The old test expects zero for an uninitialised integer. The browser debugger's [variable tests](../client/src/Services/debugger/wasm/recording.variables.test.ts) expect a nonzero fill pattern. Keep the GDB container separate from the release. |
| `feat-record-visualisation-session` (`8f1be3e4`), `feat-record-visual` (`e5a971e4`, #853), `feat-record-visual-new` (`74d9c391`, #857), `feat-record-visual-doc` (`0397251d`, #860) | Keep the history available for the deferred replay work alongside `feat-sandbox`. |
| `sponsor-2025-update` (`c87a344f`), `vite_6` (`fe223ca7`) | Sponsor PRs #731, #733 and #734 merged. The fork uses the lowercase Trade Desk asset. #810 closed and the fork now builds with Vite 8 and Node 22. |

Before retiring a branch, fetch its tip again and compare it with the
commit above. Review any new commits first. Keep a recoverable copy of
any history outside `dev`.

### 2. Upstream is ready

**Done when** the subcom knows the schedule, a production reviewer is
available and infrastructure can restore the current images if needed.
The settings and workflow checks below are complete. Coordination is open.

#### Checked on 20 December 2026

- The fork's `dev` at `effd6aed` contains all three upstream commits listed
  above. Both deployment branches can fast-forward and keep the original
  commit IDs. Choose the release commit only after the fork's checks pass.
- Upstream restricts the `Staging` environment to `staging` with no review.
  Pushing starts deployment. Only `dev` can deploy to `Production`.
  Self-review is allowed, but `gyoumi` isn't a listed reviewer. Arrange
  approval from `goldfish088` or `Pvtrickt` for the tested commit.
- Upstream requires actions pinned by SHA. Deploy is active. GitHub lists
  the `DEPLOYMENT_DISPATCHER_APP_ID` variable and the
  `DEPLOYMENT_DISPATCHER_APP_PRIVATE_KEY` secret for this repo. Verify
  that dispatch works on staging.
  The [fork workflow](../.github/workflows/docker.yml) builds just the
  `linux/amd64` client with Buildx. It needs no ARM64 emulation.
- The latest successful GitHub deployment records point to
  staging at `220cb888` and production at `68b98a9e`.
  Confirm the actual running image tags with infrastructure before each
  push and record how to restore them without rewriting branch history.

#### Coordination before staging

Agree on a staging window, a provisional production window and a merge
pause. Send the subcom the dates and this summary before the first push.

> We're staging the new UI, graph editor and browser debugger together.
> Share links open the finished graph. C runs locally in the browser and
> we'll retire the GDB server after the production checks. Use pnpm and
> Rust for local builds and check the new agent instructions. Keep work
> on feature branches during the merge pause. We'll confirm when to open
> new PRs against the main repo.

Confirm a rollback contact with DevSoc infrastructure. Once staging
passes, send the tested commit, the production window and this request.

> Please prepare the changes in `devsoc-unsw/deployment` and Cloudflare.
> Wait for us to verify the production client before removing the GDB
> Deployment, Service and `/dapi` route in both environments. Add a cache
> rule for `structs.sh/assets/*`. Confirm removal and check the compiler
> asset's cache headers on repeat requests.

#### Settings to apply after the production push

1. Keep upstream's deletion and force-push protections. Copy the fork's
   [Protect dev](https://github.com/gyoumi/structs.sh/rules/27418640)
   ruleset to the default branch with no bypasses. Require branches to be
   up to date and require six checks from GitHub Actions (`15368`):
   `e2e`, `sanity-client`, `sanity-instrumenter`, `sanity-e2e`,
   `repo-checks` and `pr-rules`. Verify the effective rules on `dev`.
2. Allow squash merges only and turn off auto-merge.
3. Create the three missing labels below. Check that `pr-rules` sees
   them on the first upstream PR that needs a waiver.
4. Verify CodeRabbit reviews PRs into `dev`. The incoming
   [config](../.coderabbit.yaml) drops the GDB review instructions.
   Check availability before adding Copilot review alongside it.

| Label | Colour | Description |
|---|---|---|
| `human-approved` | `0e8a16` | A person reviewed changes to CI, lint config, agent config or the sandbox |
| `no-test-needed` | `c5def5` | A person agreed this debugger change needs no new test |
| `removal-ok` | `fbca04` | A person agreed a large removal or deleted test is intended |

### 3. Staging

**Done when** staging serves the fork's `dev`, and the smoke checks pass on
it.

- With `origin` pointing to the fork, run these checks in Bash.
  Stop on any error. Record the full candidate ID.

  ```sh
  upstream=https://github.com/devsoc-unsw/structs.sh.git
  git fetch origin dev || exit 1
  candidate=$(git rev-parse FETCH_HEAD) || exit 1
  echo "$candidate"
  for branch in staging dev graphs-master; do
    git fetch "$upstream" "refs/heads/$branch" || exit 1
    git merge-base --is-ancestor FETCH_HEAD "$candidate" || exit 1
  done
  ```

- Check the merged PR's required checks and compare its tree with the
  candidate. If they differ, repeat CI for the changed tree. Check the
  fork's Deploy build and run the [E2E workflow](../.github/workflows/e2e.yml)
  on the fork's `dev` for the [release checks](../e2e/README.md#release-client).
  Confirm both runs passed on the recorded commit.
- After the step 2 handoff, push from the same shell with
  `git push "$upstream" "${candidate:?}:refs/heads/staging"`.
  Confirm the live `structs-staging-client` tag matches the full commit ID.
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
  Set `candidate` to the full commit ID recorded in step 3 and run
  `git push https://github.com/devsoc-unsw/structs.sh.git "${candidate:?}:refs/heads/dev"`.
  Have the arranged reviewer approve the `Production` deploy for that
  commit. Verify the rebuilt `structs-client` tag and repeat the staging
  checks on production before asking infrastructure to retire GDB.
- Copy the fork's settings from step 2 to upstream.
- Confirm with infrastructure that the old `/dapi` route, Service and
  Deployment are gone in both environments.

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
