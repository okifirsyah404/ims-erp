# syntax=docker/dockerfile:1
# Build context is the repository root:
#   docker build -f apps/web-investor/Dockerfile .
#   docker compose build web-investor

# ---- deps: install workspace deps (build needs devDeps) ----
# bun.lock lists every workspace; manifests for web-investor and the workspace
# packages it imports (ui, common, locales) are provided. Other workspaces are
# skipped with a note by bun.
FROM oven/bun:1.4-alpine AS deps
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
# patchedDependencies (package.json): bun install needs the patch files.
COPY patches/ patches/
COPY packages/ui/package.json packages/ui/
COPY packages/common/package.json packages/common/
COPY packages/locales/package.json packages/locales/
COPY apps/web-investor/package.json apps/web-investor/
RUN --mount=type=cache,target=/root/.bun/install/cache \
	bun install --frozen-lockfile --ignore-scripts

# ---- build: bundle SPA with vite ----
FROM deps AS build
COPY packages/ui/ packages/ui/
# packages/common/tsconfig.json extends the root tsconfig, and so does the app's.
COPY tsconfig.json ./
# @ims-erp/common is compiled before the app build (install ran --ignore-scripts,
# so `prepare` did not build it).
COPY packages/common/ packages/common/
RUN bun run --cwd packages/common build
# @ims-erp/locales is source-only: the app aliases it to its src/index.ts.
COPY packages/locales/ packages/locales/
COPY apps/web-investor/ apps/web-investor/
# Layout /app/apps/web-investor + /app/packages/ui keeps the tsconfig path
# aliases (@ims-erp/ui/*, @workspace/ui/* -> ../../packages/ui/src/*) valid.
RUN bun run --cwd apps/web-investor build

# ---- runtime: nginx serving static files ----
FROM nginx:1.31-alpine AS runtime
COPY apps/web-investor/.docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web-investor/dist /usr/share/nginx/html
EXPOSE 80
