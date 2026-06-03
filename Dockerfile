# syntax=docker/dockerfile:1.7
#
# Single-image mongonavigator build. Three stages:
#   1. frontend-build → Vite/React production bundle.
#   2. backend-build  → tsc → dist/.
#   3. runtime        → slim Node image with prod deps, the compiled backend,
#                       and the built frontend served by Express.
#
# The backend reads STATIC_DIR at startup; when it's set it serves the
# frontend itself with an SPA fallback and skips CORS. See backend/src/index.ts.

# ────────────────────────────────────────────────────────────────
# 1. Frontend build
# ────────────────────────────────────────────────────────────────
FROM node:20-alpine AS frontend-build
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build
# → /app/dist (static assets + index.html)

# ────────────────────────────────────────────────────────────────
# 2. Backend build
# ────────────────────────────────────────────────────────────────
FROM node:20-alpine AS backend-build
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY backend/ ./
RUN npm run build
# → /app/dist (compiled JS)

# ────────────────────────────────────────────────────────────────
# 3. Runtime
# ────────────────────────────────────────────────────────────────
FROM node:20-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=4000 \
    STATIC_DIR=/app/static

# Install production dependencies only.
COPY backend/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
 && npm cache clean --force

# Compiled backend + built frontend.
COPY --from=backend-build  /app/dist   ./dist
COPY --from=frontend-build /app/dist   ./static

EXPOSE 4000
USER node

CMD ["node", "dist/index.js"]
