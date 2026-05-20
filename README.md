# 🌙 Luna English — Backend API

Backend cho Luna English mobile app. Phase E: auth + cloud sync.

## Tech stack

- **Runtime**: Node.js 20+
- **Framework**: Fastify 5
- **ORM**: Prisma 5
- **Database**: Postgres 16
- **Auth**: JWT (HS256)
- **Validation**: Zod (shared schemas với mobile)

## Setup local

### 1. Cài Postgres

Cách nhanh nhất — dùng Docker:

```bash
docker compose up -d
```

Hoặc cài Postgres native, tạo database `luna_english` với user `luna` / password `luna`.

### 2. Cài dependencies

```bash
npm install
```

### 3. Setup env

```bash
cp .env.example .env
# Tạo JWT secret an toàn:
openssl rand -hex 64
# Paste vào JWT_SECRET trong .env
```

### 4. Chạy migration

```bash
npm run db:migrate
```

Tạo schema lần đầu — Prisma sẽ hỏi đặt tên migration, gõ `init`.

### 5. Chạy dev server

```bash
npm run dev
```

Server start ở `http://localhost:3000`. Test health check:

```bash
curl http://localhost:3000/health
```

## API endpoints

| Method | Path             | Auth | Mô tả                        |
|--------|------------------|------|------------------------------|
| GET    | `/health`        | -    | Health check                 |
| POST   | `/auth/register` | -    | Tạo account mới              |
| POST   | `/auth/login`    | -    | Login → trả về token         |
| GET    | `/auth/me`       | ✓    | Lấy user hiện tại            |
| POST   | `/sync/push`     | ✓    | Push changes (client → server) |
| GET    | `/sync/pull?since=ISO` | ✓ | Pull changes (server → client) |

Auth: `Authorization: Bearer <token>`.

## Test nhanh

```bash
# Register
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@luna.app","password":"password123","displayName":"Tester"}'

# Response: { "user": {...}, "token": "eyJ..." }

# Push 1 deck
TOKEN="eyJ..."
curl -X POST http://localhost:3000/sync/push \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "decks": [{
      "id": "deck_abc123",
      "name": "Test deck",
      "description": null,
      "language": "en",
      "createdAt": "2026-05-19T10:00:00.000Z",
      "updatedAt": "2026-05-19T10:00:00.000Z",
      "deletedAt": null
    }],
    "cards": [],
    "reviewLogs": []
  }'

# Pull
curl "http://localhost:3000/sync/pull?since=2026-01-01T00:00:00.000Z" \
  -H "Authorization: Bearer $TOKEN"
```

## Cấu trúc thư mục

```
src/
  routes/          # Fastify route handlers
    auth.routes.ts
    sync.routes.ts
  services/        # Business logic
    auth.service.ts
    sync.service.ts
  middleware/
    auth.ts        # JWT verify hook
  lib/
    prisma.ts      # Prisma singleton
    env.ts         # Env validation
  types/
    schemas.ts     # Zod schemas (share với mobile)
  server.ts        # Entry point
prisma/
  schema.prisma    # DB schema
```

## Production checklist

- [x] Đổi `JWT_SECRET` thành random 64+ ký tự
- [ ] Set `CORS_ORIGIN` cụ thể (không dùng `*`)
- [ ] Set `NODE_ENV=production`
- [ ] Setup HTTPS (Nginx reverse proxy hoặc Caddy)
- [ ] Backup Postgres định kỳ
- [ ] Monitor: pino logs → Grafana Loki / Datadog
- [ ] Rate limit: thêm `@fastify/rate-limit` cho `/auth/*`
