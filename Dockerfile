# Multi-stage Dockerfile cho Luna API
# Stage 1: deps   — install ALL dependencies (kể cả dev) để build
# Stage 2: build  — compile TypeScript + generate Prisma client
# Stage 3: prod   — chỉ chứa production deps + compiled code (image nhỏ)

# ============================================================
# Stage 1: Dependencies
# ============================================================
FROM node:20-alpine AS deps
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma/
# Install all deps (including dev) cho build step
# Prisma generate sẽ chạy via postinstall
RUN npm ci

# ============================================================
# Stage 2: Build
# ============================================================
FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/prisma ./prisma
COPY . .

# Generate Prisma client (idempotent, nhưng cần explicit để chắc)
RUN npx prisma generate

# Compile TypeScript → dist/
RUN npm run build

# Loại bỏ dev dependencies sau build
RUN npm prune --production

# ============================================================
# Stage 3: Production runtime
# ============================================================
FROM node:20-alpine AS prod
WORKDIR /app

# OpenSSL needed cho Prisma trên Alpine
RUN apk add --no-cache openssl python3 py3-pip && \
    pip3 install --break-system-packages python-docx==1.1.2

# Non-root user cho security
RUN addgroup -g 1001 -S luna && adduser -S luna -u 1001 -G luna

# Copy chỉ những gì cần để chạy
COPY --from=build --chown=luna:luna /app/dist ./dist
COPY --from=build --chown=luna:luna /app/node_modules ./node_modules
COPY --from=build --chown=luna:luna /app/prisma ./prisma
COPY --from=build --chown=luna:luna /app/seeds ./seeds
COPY --from=build --chown=luna:luna /app/scripts ./scripts
COPY --from=build --chown=luna:luna /app/package.json ./

USER luna
EXPOSE 3000

# Health check để Docker/Caddy biết container ready
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://localhost:3000/health || exit 1

# Entrypoint: chạy migrations rồi start server
# tini làm PID 1 để forward signals đúng (graceful shutdown)
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
