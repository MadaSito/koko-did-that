# syntax=docker/dockerfile:1
# KOKO DID THAT — production image
# Zero runtime dependencies: Node's standard library serves the site.

# --- Build stage: compose pages from src/ into site/ -------------------------
FROM node:25-alpine AS build

WORKDIR /app
COPY scripts ./scripts
COPY src ./src
COPY site ./site
RUN node scripts/build-pages.js

# --- Runtime -----------------------------------------------------------------
FROM node:25-alpine AS runtime

LABEL org.opencontainers.image.title="KOKO DID THAT" \
      org.opencontainers.image.description="Luxury hair atelier marketing site" \
      org.opencontainers.image.licenses="UNLICENSED" \
      org.opencontainers.image.source="https://github.com/MadaSito/koko-did-that"

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    SITE_ROOT=/app/site \
    LOG_DIR=/var/log/koko-did-that \
    DATA_DIR=/var/lib/koko-did-that \
    LOG_LEVEL=info

WORKDIR /app

# Only what the server needs. No dev dependencies, no tooling, no secrets.
COPY --chown=node:node package.json server.js ./
COPY --chown=node:node lib ./lib
COPY --chown=node:node content ./content
COPY --from=build --chown=node:node /app/site ./site

# Writable state lives on volumes; the image itself stays immutable.
RUN mkdir -p "$LOG_DIR" "$DATA_DIR" && chown -R node:node "$LOG_DIR" "$DATA_DIR"
VOLUME ["/var/log/koko-did-that", "/var/lib/koko-did-that"]

USER node

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=4s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
