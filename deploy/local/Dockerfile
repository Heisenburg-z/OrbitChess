FROM node:24-bookworm-slim

ENV NEXT_TELEMETRY_DISABLED=1 \
    NX_DAEMON=false \
    NX_NO_CLOUD=true \
    CYPRESS_INSTALL_BINARY=0

RUN apt-get update && apt-get install --no-install-recommends -y ca-certificates openssl python3 make g++ git \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json yarn.lock ./
RUN corepack yarn@1.22.22 install --frozen-lockfile --non-interactive
COPY . .
RUN node scripts/patch-movex.cjs
ENV DATABASE_URL=file:/data/orbitchess.db
RUN mkdir -p /data && corepack yarn@1.22.22 prisma generate --schema apps/chessroulette-web/prisma/schema.prisma
