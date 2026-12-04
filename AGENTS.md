# Agent instructions

Follow `.claude/rules/testing.md` and `.claude/rules/visualisers.md`.

For stateful hooks, controllers, or async lifecycles, model each stage as an explicit discriminated-union state machine carrying only stage-valid fields, with pure transitions, monotonic request IDs (rechecked on apply and invalidated on cancel/reset/topic change), and exhaustive `satisfies never` switches.

Checks CI runs:
- `pnpm run wasm` (builds debugger and crumbs wasm; needed before client tests/build)
- `cd client && pnpm run tsc && pnpm run lint && pnpm test && pnpm run build`
- `pnpm run lint:css && pnpm run check:file-sizes && pnpm run check:workflows && pnpm run test:scripts`
- `pnpm run e2e:typecheck && pnpm run e2e:lint --max-warnings 0 && pnpm run check:known-failures`
