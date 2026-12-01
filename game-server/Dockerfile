# The Structs CRUMBS HTTP server and the `seed-crumbs` fixture seeder. Build
# from the repo root, because the toolchain file and the Cargo workspace live
# there:
#   docker build -f game-server/Dockerfile .
#   docker build -f game-server/Dockerfile --target seed-runtime .

# ===== Stage 1: Building the server =====
FROM rust:1.99-slim-bookworm AS builder
WORKDIR /app
ENV SQLX_OFFLINE=true
COPY rust-toolchain.toml ./
RUN rustup toolchain install

# Build the dependencies against stub sources first, so this layer stays
# cached until a Cargo.toml or Cargo.lock changes.
COPY game-server/Cargo.toml game-server/Cargo.lock game-server/
COPY game-server/crumbs/Cargo.toml game-server/crumbs/
COPY game-server/db/Cargo.toml game-server/db/
COPY game-server/api/Cargo.toml game-server/api/
COPY game-server/server/Cargo.toml game-server/server/
RUN for crate in crumbs db api server; do \
      mkdir -p game-server/$crate/src && touch game-server/$crate/src/lib.rs; \
    done \
 && echo 'fn main() {}' > game-server/server/src/main.rs \
 && mkdir -p game-server/db/src/bin \
 && echo 'fn main() {}' > game-server/db/src/bin/seed-crumbs.rs \
 && cargo build --release --locked --manifest-path game-server/Cargo.toml \
      -p crumbs-server -p crumbs-db --bin crumbs-server --bin seed-crumbs

# Then the real sources. Touching them makes Cargo rebuild the workspace
# crates instead of trusting the stubs' newer timestamps.
COPY game-server game-server
RUN find game-server/crumbs/src game-server/db/src game-server/api/src \
      game-server/server/src -name '*.rs' -exec touch {} + \
 && cargo build --release --locked --manifest-path game-server/Cargo.toml \
      -p crumbs-server -p crumbs-db --bin crumbs-server --bin seed-crumbs

# ===== Stage 2: Seeding the fixture crumbs =====
# Used by docker-compose.crumbs.yml to fill a fresh database before the
# server starts.
FROM debian:bookworm-slim AS seed-runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --no-create-home --shell /usr/sbin/nologin crumbs
COPY --from=builder /app/game-server/target/release/seed-crumbs /usr/local/bin/seed-crumbs
USER crumbs
ENTRYPOINT ["/usr/local/bin/seed-crumbs"]

# ===== Stage 3: Running the server =====
# The last stage, so a build without --target gives the server.
FROM debian:bookworm-slim AS runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --no-create-home --shell /usr/sbin/nologin crumbs
COPY --from=builder /app/game-server/target/release/crumbs-server /usr/local/bin/crumbs-server
USER crumbs
ENV PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s --retries=10 CMD ["/usr/local/bin/crumbs-server", "--healthcheck"]
ENTRYPOINT ["/usr/local/bin/crumbs-server"]
