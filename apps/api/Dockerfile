FROM rust:1.86-slim-bookworm AS builder
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends pkg-config libssl-dev && rm -rf /var/lib/apt/lists/*

COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
COPY apps/api ./apps/api
COPY migrations ./migrations
COPY assets ./assets

RUN sed -i '/apps\/desktop\/src-tauri/d' Cargo.toml && cargo build --release -p peryton-api

FROM debian:bookworm-slim AS runtime
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libssl3 && rm -rf /var/lib/apt/lists/* \
  && useradd --system --uid 10001 --create-home peryton

COPY --from=builder /app/target/release/peryton-api /usr/local/bin/peryton-api
COPY --from=builder /app/migrations /app/migrations

USER peryton
EXPOSE 8080
ENV PORT=8080

CMD ["peryton-api"]
