# The API's image (phase 10, run first in phase 6; D116, D122). Render
# builds it from the repo root: `npm ci` needs the root lockfile, since
# `server/` is an npm workspace. `.dockerignore` sends only what is listed,
# so no `.env`, `client/src` or test file reaches the build.
#
# Build and run by hand (settings come from the environment, never a file
# inside the image):
#   docker build -t web-banking-api .
#   docker run --rm -p 3000:3000 --env-file server/.env web-banking-api

# Stage 1, `build`: every dependency (TypeScript too), then compile.
# `node:26-slim` = Debian with Node 26, matching `.nvmrc`.
FROM node:26-slim AS build
WORKDIR /app
# Manifests first: this layer is cached until a package.json or the lock
# changes, so a code-only change skips the install.
COPY package.json package-lock.json ./
COPY server/package.json server/
# The client's manifest only lets `npm ci` read the lockfile's workspaces;
# `-w server` installs nothing for the client.
COPY client/package.json client/
RUN npm ci -w server
COPY server/tsconfig.json server/tsconfig.build.json server/
COPY server/src server/src
RUN npm run build -w server

# Stage 2, the image Render runs: production dependencies and the compiled
# JavaScript only. The compiler and dev packages stay in stage 1.
FROM node:26-slim
# Express and our config read it: production rules switch on (D98, D120).
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
# `--omit=dev` = skip devDependencies; the cache is deleted to slim the image.
RUN npm ci -w server --omit=dev && npm cache clean --force
COPY --from=build /app/server/dist server/dist
# The official image's unprivileged user (uid 1000): a hijacked process does
# not own the container (Watch AI for: running as root).
USER node
WORKDIR /app/server
# Not `npm start`: that script loads `.env`, which the image never has.
# Render sets PORT (default 10000); the app reads it (config.ts).
CMD ["node", "dist/src/server.js"]
