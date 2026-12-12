# Canonical Node.js application and explicit offline provisioner. Context: repository root.
FROM node:22-bookworm-slim AS frontend-build
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:22-bookworm-slim AS server-build
WORKDIR /build/server
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@10.34.6 --activate
COPY server/package.json server/pnpm-lock.yaml ./
COPY server/prisma/ ./prisma/
RUN pnpm install --frozen-lockfile && pnpm prisma:generate
COPY server/tsconfig.json ./
COPY server/src/ ./src/
RUN pnpm build

FROM server-build AS production-dependencies
RUN pnpm prune --prod
RUN node --input-type=module -e "import {PrismaClient} from '@prisma/client'; import bcrypt from 'bcrypt'; import sharp from 'sharp'; new PrismaClient({datasources:{db:{url:'file:/tmp/build-probe-only.db'}}}); await bcrypt.hash('build-probe-only',4); await sharp({create:{width:1,height:1,channels:3,background:'red'}}).png().toBuffer();"

# Explicit provisioning tool, never the application entrypoint. Keep the full
# CLI dependencies in a separate target; do not put a migration CLI in runtime.
FROM node:22-bookworm-slim AS provisioner
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server
COPY --from=server-build --chown=node:node /build/server/ ./
COPY --chown=node:node server/scripts/initialize-sqlite.mjs server/scripts/staging-init.mjs ./scripts/
RUN mkdir -p /app/data && chown node:node /app/data
USER node
ENTRYPOINT ["node", "scripts/staging-init.mjs"]

FROM node:22-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl tzdata && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=production-dependencies --chown=node:node /build/server/node_modules ./server/node_modules/
COPY --from=server-build --chown=node:node /build/server/dist ./server/dist/
COPY --from=server-build --chown=node:node /build/server/prisma ./server/prisma/
COPY --from=server-build --chown=node:node /build/server/package.json ./server/package.json
COPY --from=frontend-build --chown=node:node /build/frontend/dist ./static/
RUN mkdir -p /app/data/uploads && chown node:node /app/data /app/data/uploads
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8122 STATIC_DIR=/app/static UPLOAD_DIR=/app/data/uploads
EXPOSE 8122
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:8122/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "server/dist/server.js"]
