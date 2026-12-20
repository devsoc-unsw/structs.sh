# Roadmap

Structs.sh is a data structures and algorithms visualiser. It started as a
COMP2521 tool. The aim is for it to stay useful after that course: for later
algorithms courses such as COMP3121, for revising before interviews, and for
LeetCode practice.

Two things grow side by side:

- **The visualisers**, with more data structures and algorithms, up to and
  beyond what VisuAlgo covers.
- **Structs CRUMBS, a puzzle game** built on the visualisers. The app names an
  algorithm, and the player designs an input that pushes it to an extreme.

[`roadmaps.md`](roadmaps.md) lists the work under way, with the plan,
status and next step of each.

None of the decisions below are final. Change this document when they change.

## Stages

```
0. Server deleted ──► 1. Structs CRUMBS MVP ──► 2. Visualisers and game grow together ──► 3. Accounts and leaderboard
```

### 0. Finish the debugger rewrite

The debugger moves entirely into the browser, and the GDB server is deleted.

**Status (21 November 2026):** the rewrite is merged into the fork's `dev`
([#35](https://github.com/gyoumi/structs.sh/pull/35)), and the GDB server is
deleted there.

The [move to the main repo](move-to-upstream.md) takes the tested fork
commit through staging to production. DevSoc's infrastructure team then
removes the old debugger (see "Deployment").

**Done when** production serves the wasm debugger and the GDB server is gone
from DevSoc's cluster.

### 1. Structs CRUMBS MVP

The game uses the visualisers that exist today: linked lists, BSTs, AVL
trees and the five sorts. There are no accounts and no leaderboard yet.
Streaks and history are kept in the browser.

The MVP ships in three checkpoints:

```
1. One puzzle plays ──► 2. Every day is new ──► 3. It runs daily ──► Goal: launched
```

1. **One puzzle plays.** A quicksort puzzle, hard-coded in the client, is
   scored in the browser by `crumbs` built to wasm, then
   playtested.
2. **Every day is new.** All seven launch templates play, and
   `daily-generator` generates, checks and schedules their puzzles.
3. **It runs daily.** `crumbs-server` serves today's puzzle, the
   browser keeps streaks, and the whole stack runs in CI.

**Done when** someone with no context can play today's puzzle, share the
result, and come back tomorrow with their streak intact.

### 2. Visualisers and game grow together

The visualiser track, in order:

1. **Done in the fork.** The [graph editor](graphs.md) supports editing,
   playback and snapshot links. [PR #169](https://github.com/gyoumi/structs.sh/pull/169)
   brought the original circular layout and straight edges into the new UI.
2. An edge type with weights and direction.
3. BFS and DFS together, with Rust step logs showing the queue and stack.
4. Dijkstra, showing how a priority queue orders vertices by distance.
5. The existing visualisers move onto the step log
   ([`visualiser-rewrite.md`](visualiser-rewrite.md)).
6. The rest of COMP2521's core: hash tables, union-find and tries, plus an
   LRU cache.
   - **Hash tables (v1)** (linear probing with tombstones) are
     the first step-log visualiser, proving the `step_log` WASM boundary inside
     `crumbs` / `crumbs.wasm` behind `AnimationProducer` before
     existing visualisers move over.
   - **Binary heaps** (min-heap and max-heap, tree and array views,
     [`heap.md`](heap.md)) are the second step-log visualiser, built on BST
     tree nodes, sorting bars, and the shared header variant picker.
7. Later-year content: DP tables, KMP, flow networks.
8. Interview patterns: binary search, sliding window, two pointers,
   monotonic stack and queue, bitmasks.
9. Beyond VisuAlgo: segment trees, binary heap compared with Fibonacci heap.

The game track:

- Every new algorithm brings its templates from `puzzle-ideas.md`. Graphs
  bring "Dijkstra changes its mind" and "Fool BFS".
- Difficulty set by weekday.
- Yesterday's best solution replayed as an animation.

An algorithm is finished when it has a step log, a visual and at least one
template. Moving the visualisers onto the step log also removes the second
copy of each algorithm that stage 1 adds, since game mode can then animate
from the step log `crumbs` produces.

### 3. Accounts and leaderboard

- Sign in with GitHub or Google.
- `POST /api/submit` takes the input and the run history. The server
  re-scores the input with `crumbs` and records the time on its own
  clock.
- **Pressing Run is the submission, and it is idempotent.** The request
  carries a key for the account, the day and the try number, so a retry, a
  reload or a second device sending the same try records it once. The
  animation starts only once the server has recorded the try, so a reload
  before then hasn't seen any of the run and one after it can't get the try
  back. That closes the local-storage reload gap from stage 1. If
  the reply is lost, the client sends the same key again, and the server
  answers with the try it already recorded.
- **Every device on the account plays the same run.** Each open client
  holds a WebSocket to `crumbs-server`. When one presses Run, the server
  records the try and sends it to every client of that account, so the
  animation also plays on the player's phone. Playback stays in step on
  every device, including the speed multiplier, pause, stepping and
  seeking: any device can change it, the last change wins, and every device
  shows the result when the run ends.
- **A device that joins mid-run joins the run.** The server keeps the run in
  progress for each account: the try, and the latest playback state (step,
  playing or paused, speed) with the server time it was set. A device that
  signs in or reconnects while a run plays is sent that state when its
  WebSocket opens, works out the current step from it (the step it was set
  at, plus the time since then at that speed while playing), and starts
  playing from there, in step with the others. If the run has ended by
  then, it shows the finished try as a reload does. Without an account,
  tabs of one browser do the same through `BroadcastChannel`.
- Friends boards need only a sign-in.
- The global board needs one of these on the account:
  - a verified university email address, such as `@unsw.edu.au` or another
    `.edu` domain. The server sends a link to the address, and one address
    can belong to only one account.
  - a linked LinkedIn profile. The player pastes their profile URL. It isn't
    verified, and one URL can belong to only one account. If someone links a
    profile that isn't theirs, the owner reports it and an admin moves the
    link by hand.
- On first sign-in, the browser's history is uploaded and checked by
  re-running each saved input.
- `structs-review` flags suspicious results for a person to look at.

**Ranking**, best first:

1. Score.
2. Time taken, from when the signed-in player first opened the puzzle to the
   submission that first reached their final best score.
3. How soon after the puzzle's release that submission came.

### Later

- Friend duels.
- The LeetCode companion: paste a solution and an input in LeetCode's
  format, and step through it with the right visual. Python and C++ come
  with it.
- Code challenges scored on step count. These are where the instrumenter
  and the game meet, because the player's own code produces the recording.

## Structs CRUMBS

### How a puzzle works

Each day has one puzzle, made from a template. The template fixes the
algorithm, what's counted, what the player may change, and any rules. For
example: "change the edge weights so Dijkstra corrects a distance as many
times as possible".

The player experiments. They change the input, press Run, watch the
algorithm react, and adjust. The solver finds the best score. The goal sits 65%
of the way from a typical random input's score to the best, so there's room
above the goal to compete. When the solver couldn't try every input, the best is
only the best known score, and a player can beat it.

Each template says whether a higher or lower score wins. Exact-target
puzzles are solved or not, so they also name a second count to rank by, such
as fewest rotations. When no second count fits, time decides.

### The puzzle day

A new puzzle starts at midnight in Sydney (`Australia/Sydney`), so it moves
with daylight saving. On the two days a year the clocks change, the puzzle
day is 23 or 25 hours long. Every time is stored as an absolute timestamp,
so "how soon after release" stays correct on those days.

### Templates

The full list of templates, with the checks each one has passed, is in
[`puzzle-ideas.md`](puzzle-ideas.md). The rules in short:

- **The answer has to depend on the instance.** A template whose answer
  follows one rule on every instance (for example "put the smallest value
  last") is the same puzzle every day once someone knows the rule, so it's
  left out.
- **A set of values isn't enough of an instance.** Sorts and trees react only
  to the order of the values, so these instances add generated constraints,
  such as values fixed in place, or given repeats.
- **The generator checks every instance.** It rerolls instances with no
  solution, and instances where a shortcut reaches the best. A shortcut is a rule
  you can apply without working through the instance, such as "insert the
  keys in preorder". The bot player then grades how hard the instance is.

Kinds of puzzle:

- **Extreme**: maximise or minimise a count.
- **Disagree**: make two algorithms behave as differently as possible.
- **Break it**: make a flawed algorithm as wrong as possible on today's
  instance.
- **Exact target**: make the output come out exactly as given.
- **Budget**: the biggest effect from at most k changes.

The linked list has no tail pointer. Each list operation costs 1, plus every
node the animated pointer lands on, so an edit deep in the list costs more
than one near the front.

The game launches with seven templates, each brute-forced at small sizes
against the visualisers' code:

| Template | Kind | Visualiser |
|---|---|---|
| Index drift: turn list A into list B with insert and delete by index, at the lowest cost | Exact target | Linked list |
| The most quicksort comparisons | Extreme | Sorting |
| Insertion beats merge: the most out-of-order pairs while insertion sort still compares less than merge sort | Disagree | Sorting |
| Bubble sort: exactly k passes, with the most swaps | Exact target | Sorting |
| Forced order: an insert order that builds the given tree with the longest increasing run (the easy-day template) | Exact target | BST |
| The most rotations from inserting today's keys | Extreme | AVL tree |
| Upset: an insert order where building a plain BST passes fewer nodes than building an AVL tree, by the most (the hard-day template, used sparingly) | Disagree | BST and AVL tree |

Every template needs a panel showing the counts it scores. Index drift shows
both operations and nodes walked. The upset builds both trees side by side,
with the nodes each insert passes.

### Cheating

Anyone can write a script that solves a puzzle the generator can solve.
These steps make cheating harder, and the rest is accepted:

- The server re-scores every submission, so a faked score doesn't count.
- The server's clock times every submission, so a faked time doesn't count.
- The solver and the bot player are private, so solving a puzzle takes a
  script the cheater writes themselves.
- Templates whose answer follows a fixed rule are left out.
- The global board needs a university email or a linked LinkedIn profile,
  each of which can belong to only one account.
- `structs-review` flags results such as reaching the goal on the first run day after
  day, solves faster than the bot's fastest, and many accounts from one
  network. A flag hides the result from the global board until a person
  reviews it. Nothing is banned automatically.

## Architecture

```
client/ (TypeScript)
  game page ── imports ──► api.ts (generated from crumbs-api)
            ── imports ──► the existing visualisers
            ── loads ────► crumbs.wasm (built from crumbs)
            ── HTTP ─────► crumbs-server

game-server/ (Rust, public, in this repo)
  crumbs-server ──► crumbs-api, crumbs-db, crumbs
  crumbs-api ─────► crumbs
  crumbs-db ──────► crumbs, and Postgres at runtime
  crumbs (depends on none of the others)

private repo (Rust, in the devsoc-unsw org)
  daily-generator ────────► crumbs, crumbs-db
  structs-review ───────► crumbs-db
```

| Crate | Holds | Used by |
|---|---|---|
| `crumbs` | The `Template` trait, the instance, input and step log types, and each template's `run`, `score`, `rules` and `generate`. No networking, database or file access. Built as a Rust library and as `.wasm`. | Every other crate, and the browser |
| `crumbs-api` | Every HTTP request and response type. Generates `client/src/crumbs/api.ts` with `ts-rs`. | The server, and the client through `api.ts` |
| `crumbs-db` | The schema, migrations and queries | The server, `daily-generator`, `structs-review` |
| `crumbs-server` | The HTTP server: today's puzzle, submissions, sign-in, leaderboards, and the WebSocket that plays a run on every device of an account | Runs in DevSoc's cluster |
| `daily-generator` (private) | The schedule of which template runs on which date, the solver, the bot player, and the loop that turns a `generate` candidate into a stored puzzle | Runs on a schedule |
| `structs-review` (private) | The cheat-flag rules | Runs on a schedule |

`daily-generator` does this for each upcoming date: pick the template, call
its `generate` with a random seed, find the best score with the solver and
set the goal from it, reroll if the instance has no solution or one of the
template's shortcuts reaches the best, grade difficulty with the bot player,
reroll if the grade misses that weekday's range, and store the instance,
rules, seed, goal, the best score and one best solution.

The bot player plays like an impatient person. It tries a random change and
keeps it if the score didn't drop. How often it reaches the goal measures how
hard the puzzle is.

### Rules

- **Imports only go from private to public.** The public repo builds and
  tests without access to the private one. The private repo pins the public
  crates to a commit through a git dependency.
- **The database is the only link between the private and public code.**
  `daily-generator` writes puzzles, the server reads them, and
  `structs-review` writes flags.
- **The solver works on any template**, using only what the `Template` trait
  exposes: the moves a player can make, and the score. A template added in
  this repo gets a goal and a best score without changes to the private repo.
- **A template's scoring is frozen once puzzles exist for it.** Each stored
  puzzle names its template and version, and a scoring change becomes a new
  version.
- **Seeds are random and stored with each puzzle**, so the public `generate`
  code can't rebuild future puzzles.
- **Runtime secrets live in the deployment**, in neither repo: the database
  URL, the session signing key, the GitHub and Google OAuth client secrets,
  and the email provider's key.

### Builds

- `game-server/` is its own Cargo workspace. The instrumenter stays a separate
  crate with its own build profile.
- The client's Dockerfile builds `crumbs` in its own stage next to
  the instrumenter's, so Docker builds the two at the same time.
- In CI and locally, one root script runs both wasm builds at the same time.
- Rust dependencies are cached in CI and in Docker.

## Deployment

### How it works today

1. A push to `dev` (production) or `staging` on `devsoc-unsw/structs.sh`
   builds `structs-client` and `structs-debugger` images (`structs-staging-*`
   for staging) and pushes them to `ghcr.io/devsoc-unsw`. Forks build the
   images as a check but don't push or deploy.
2. The deploy job calls `devsoc-unsw/deployment-dispatch-action`. It starts
   the `dispatch-image-update.yml` workflow in DevSoc's private
   `devsoc-unsw/deployment` repo with `image=sha` pairs, and waits for it.
3. That repo holds Kubernetes manifests for each project
   (`projects/structs/prod/` and `staging/`). The new image tags are applied
   to DevSoc's cluster.
4. Cloudflare handles DNS and proxying, with an Envoy proxy behind it. The
   cluster sends `structs.sh/dapi` to the GDB server and everything else to
   the client's nginx.
5. The docs site is served by GitHub Pages from the `gh-pages` branch.

Other DevSoc projects deploy the same way. CHAOS is the closest example for
the game server: a Rust backend using `sqlx` with Postgres, built for amd64
and arm64.

### Changes for the debugger rewrite

The [Deploy workflow](../.github/workflows/docker.yml) builds the amd64
client without QEMU. Only the main repo publishes and dispatches the image.

Once the wasm client is live, ask DevSoc's infrastructure team to:

- Remove the debugger's Deployment, Service and `/dapi` route for prod and
  staging.
- Add a Cloudflare cache rule for `structs.sh/assets/*`. A first visit to
  the debugger downloads about 27 MB of compiler. nginx marks `/assets/` as
  cacheable for a year, but as far as we know Cloudflare doesn't cache
  `.wasm` files by default.

### Changes for the game

In this repo:

- A `game-server` entry in the Deploy workflow's build matrix and dispatch,
  with a Dockerfile that follows CHAOS (`sqlx` offline query data, cached
  cargo dependencies, cached Docker layers).
- The `crumbs` stage in the client's Dockerfile.

In DevSoc's deployment repo, for prod and staging:

- A Deployment and Service for the game server.
- A route sending `structs.sh/api` to it. Keeping the API on the same domain
  as the client lets sign-in cookies work without cross-origin setup.
- A Postgres database.
- The runtime secrets listed under "Rules".
- Kubernetes CronJobs for `daily-generator` and `structs-review`, so they reach
  Postgres from inside the cluster. Their images come from the private repo,
  so the cluster needs permission to pull them.

Accounts to set up:

- A GitHub OAuth app owned by the `devsoc-unsw` org.
- A Google OAuth client.
- An email provider for university email checks.

## Open questions

For DevSoc's infrastructure team:

1. How does CHAOS get its Postgres and secrets, and can the game server do
   the same?
2. Can a private repo in the org use the deployment dispatcher, and can the
   cluster pull private images?
3. Are CronJobs allowed, and do any limits apply?
4. Does the cluster have arm64 nodes? If so, the game server is built for
   arm64 as well.
5. Can a Cloudflare cache rule be added for `structs.sh/assets/*`?
6. Does the cluster already run Grafana or Pyroscope for structs.sh? Can
   we keep them for the game server? What services are available for logs,
   metrics, alerts and browser telemetry?

For this project:

- Which email domains count as universities.

## Terms

- **Template**: a kind of puzzle, written once in code. It fixes the
  algorithm, what's counted, what the player may change, and any rules.
- **Instance**: one puzzle made from a template, such as one particular
  graph. Each day's puzzle is one instance.
- **Seed**: a number that makes random choices repeatable.
- **Generator**: `daily-generator`, which makes the crumbs ahead of
  time.
- **Solver**: the part of `daily-generator` that finds the best score for an
  instance, by trying every input or by searching when there are too many.
- **Best**: the solver's best score for an instance. The generator uses it
  offline to work out the Goal, and the page never shows it.
- **Goal**: the day's target score, 65% of the way from a typical random
  input's score to the best (stored as `goal` in the puzzle file).
- **Shortcut**: a rule that solves a template without working through the
  instance, such as "insert the keys in preorder". The generator rerolls any
  instance a shortcut solves.
- **Bot player**: a simple program that plays like an impatient person, used
  to grade difficulty.
- **Step log**: the list of events an algorithm produces, such as "visit B".
  The visualiser animates it, and the score is counted from it.
- **Parity test**: a test that runs the Rust copy of an algorithm and the
  TypeScript visualiser on the same inputs and checks they count the same.
