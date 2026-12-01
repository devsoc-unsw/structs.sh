---
name: explicit-state-machines
description: Enforce explicit discriminated-union state machines in TypeScript and React code. Use when designing, writing, or reviewing stateful hooks, controllers, async loaders, animation or camera lifecycles, and multi-tab or async coordination flows.
---

# Explicit state machines

Model every multi-state lifecycle explicitly as a discriminated union with named variants and total transitions. Never reconstruct state from combinations of flags, nullable refs, sentinel numbers, or cross-field invariants.

## The rule

When a component, hook, controller, or helper moves between distinct stages, interaction modes, or async lifecycles, declare one tagged union type (using `status`, `kind`, or `stage`) where each variant carries only the data valid in that state. Keep transitions explicit so impossible combinations cannot be represented in types.

```ts
type LoaderState =
  | { status: 'unloaded' }
  | { status: 'loading'; promise: Promise<WasmExports> }
  | { status: 'loaded'; exports: WasmExports };
```

## Smells to catch and replace

1. **Flag clusters and boolean plus nullable pairs**: two booleans (`loading` and `error`) or a boolean alongside `T | null` encode three or more states implicitly. Collapse them into one tagged union. This complements the `structs/one-stage-value` ESLint rule (`scripts/lint-one-stage-value.mjs`).
2. **Nullable refs or fields acting as hidden states**: `T | null`, `Promise<T> | null`, or `string | null` used to check "are we currently doing X?" hides the mode inside null checks and lets callers read stale data from an earlier run. Tag each active variant explicitly and store its handle (`runId`, `promise`, `timer`) only on that variant.
3. **Sentinel numbers and revision counters**: checks like `nonce === 0`, `appliedRevision !== revision`, `batchDepth > 0`, or storing a deadline timestamp with no mode tag force readers to infer state from arithmetic. Replace counters and sentinels with named variants (`idle`, `clicked`, `keyboard-moved`; `live`, `batched`; `awaiting-answer`).
4. **Cross-field invariants across optional fields**: avoid flat objects where `timerId`, `frameId`, `pointer`, or `result` only exist when another field holds a specific value. Put each payload strictly on the variant where it exists so TypeScript enforces presence on narrow.
5. **Hidden side effects in getters or shared payload mutation**: functions such as `getSnapshot()`, `combine()`, or selectors must compute read-only values without flipping internal state. Do not mutate shared message or state objects across async continuations or `BroadcastChannel` handlers; build and return new state values or explicit outcomes instead.
6. **Non-exhaustive switches and leaked handles**: finish transition `switch` statements with an exhaustiveness check (`default: event satisfies never`) so adding a variant fails compilation until every caller handles it. Cancel pending timers, animation frames, and subscriptions inside the helper that leaves a state, never left dangling on unload, unmount, or reset.

## Design rules

- **Extract pure state modules**: keep transition logic and invariants in framework-free functions or reducers alongside the hook or session that owns them (for example `client/src/crumbs/playMachine.ts`, `client/src/crumbs/runSyncMachine.ts`, `client/src/visualiser/stageCamera.ts`, and `client/src/visualiser/dualSessionState.ts`). Keep source files within `scripts/check-file-sizes.mjs`.
- **Gate effects on state, not best-effort suppression**: if an effect runs before a dependency attaches (such as theme restoration or initial playback sync), do not mark the pending transition as applied until the effect can act.
- **Pair async results with an identity when races exist**: tag in-flight work and held slots with a monotonic `runId` or `key` so stale resolutions from an aborted run or React StrictMode double-mount are ignored cleanly.

## Verification

Automated checks catch only part of this rule; reviewers must still inspect the state types and switches manually.

- **Automated checks**:
  - `pnpm --dir client run lint`: enforces `structs/one-stage-value` (`scripts/lint-one-stage-value.mjs`), which catches multiple recognized boolean flags in one scope. It does not catch boolean plus nullable pairs, nullable refs, sentinel counters, cross-field invariants, or side effects in getters.
  - `pnpm --dir client exec tsc --noEmit`: checks discriminated-union narrowing, and proves exhaustiveness only on `switch` statements that include an explicit `value satisfies never` assertion (a `default: return state;` without `satisfies never` silently accepts new unhandled variants).
- **Manual review and tests**:
  - Audit every modified state type, ref, getter, and `switch` against all six smells above and verify each transition `switch` contains an explicit `satisfies never` check.
  - Unit-test every pure transition module in Vitest without DOM boilerplate: assert each variant, ignored no-op transitions, cleanup callbacks, and edge transitions (such as child reloads, cancellation, and race-id mismatch).
  - When user-visible behaviour changes across interactions or reloads, run the relevant Playwright specs.
