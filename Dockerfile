# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN apt-get update -y \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g pnpm@12.21.0

WORKDIR /app

FROM base AS builder
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/mobile/package.json apps/mobile/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/domain/package.json packages/domain/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/application/package.json packages/application/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/integrations/package.json packages/integrations/package.json
COPY packages/sdk/package.json packages/sdk/package.json
COPY packages/testing/package.json packages/testing/package.json

RUN pnpm install --frozen-lockfile \
  --filter @cinebridge/api... \
  --filter @cinebridge/worker... \
  --filter @cinebridge/db...

COPY packages/config packages/config
COPY packages/domain packages/domain
COPY packages/contracts packages/contracts
COPY packages/application packages/application
COPY packages/db packages/db
COPY packages/integrations packages/integrations
COPY packages/testing packages/testing
COPY apps/api apps/api
COPY apps/worker apps/worker

RUN pnpm --filter @cinebridge/db db:generate \
  && pnpm --filter @cinebridge/api... --filter @cinebridge/worker... --filter @cinebridge/db build

FROM base AS runner
ENV NODE_ENV=production
ENV API_HOST=0.0.0.0
ENV API_PORT=4000

COPY --from=builder --chown=node:node /app /app

USER node
EXPOSE 4000

CMD ["node", "apps/api/dist/index.js"]
