# Structs client

## Local development

From the repo root:

1. `pnpm install`
2. `pnpm run wasm` (builds `instrumenter.wasm` and `crumbs.wasm`; requires Rust)
3. `cd client && pnpm start` (serves on `http://localhost:3000`)

## Docker

From the repo root, run `docker compose up --build` (see `docs/docs/contributing.md` for full setup details).
