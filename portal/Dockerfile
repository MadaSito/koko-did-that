# Node 22 version verified against the official nodejs/docker-node repository.
ARG NODE_IMAGE=node:22.23.5-bookworm-slim
FROM ${NODE_IMAGE} AS dependencies
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 COREPACK_HOME=/usr/local/share/corepack
RUN corepack enable && corepack prepare pnpm@10.18.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM dependencies AS builder
COPY . .
RUN mkdir -p public && pnpm build \
    && test -f .next/standalone/server.js \
    && rm -f .next/standalone/.env .next/standalone/.env.production

# Includes tsx and migration sources, unlike the minimal runtime image.
# Always run this as a separate, one-shot job with MIGRATION_DATABASE_URL.
FROM dependencies AS tools
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node db ./db
COPY --chown=node:node lib ./lib
COPY --chown=node:node tsconfig.json ./tsconfig.json
ENV NODE_ENV=production
USER node
CMD ["pnpm", "db:migrate"]

FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
RUN mkdir -p .next/cache && chown node:node .next/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/v1/health',{signal:AbortSignal.timeout(4000),headers:{'X-Aegis-Proxy-Token':process.env.TRUSTED_PROXY_SECRET||'','X-Aegis-Client-IP':'127.0.0.1'}}).then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
