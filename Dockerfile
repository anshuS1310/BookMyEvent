FROM node:24-slim AS base

RUN corepack enable && corepack prepare pnpm@11.17.0 --activate
WORKDIR /workspace

FROM base AS build

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile --filter @evc/api... --filter .

COPY apps/api apps/api
RUN pnpm --filter @evc/api build

FROM base AS runtime

ENV NODE_ENV=production PORT=80
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --prod --frozen-lockfile --filter @evc/api...

COPY --from=build /workspace/apps/api/dist apps/api/dist
COPY --from=build /workspace/apps/api/migrations apps/api/migrations

WORKDIR /app/apps/api
EXPOSE 80
CMD ["node", "dist/server.js"]
