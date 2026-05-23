import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import sensible from '@fastify/sensible';
import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import multipart from '@fastify/multipart';
import adminRoutes from '@/routes/admin.routes';
import examUserRoutes from '@/routes/exam.routes';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { loadEnv } from '@/lib/env';
import { disconnectPrisma } from '@/lib/prisma';
import { authRoutes } from '@/routes/auth.routes';
import { syncRoutes } from '@/routes/sync.routes';
import { statsRoutes } from '@/routes/stats.routes';
import { badgeRoutes } from '@/routes/badge.routes';
import { lessonRoutes } from '@/routes/lesson.routes';
import { prisma } from '@/lib/prisma';

async function buildServer() {
  const env = loadEnv();

  const app = Fastify({
    trustProxy: true,
    logger: {
      level: env.NODE_ENV === 'production' ? 'info' : 'debug',
      transport:
        env.NODE_ENV === 'development'
          ? { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } }
          : undefined,
    },
  }).withTypeProvider<ZodTypeProvider>();

  // Zod validators
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Plugins
  await app.register(sensible);
  await app.register(cors, {
    origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(','),
  });
  await app.register(jwt, {
    secret: env.JWT_SECRET,
    sign: { expiresIn: env.JWT_EXPIRES_IN },
  });

  // Global rate limit fallback
  await app.register(rateLimit, {
    max: 200,
    timeWindow: '1 minute',
    // Trust X-Real-IP từ Caddy/Nginx proxy
    keyGenerator: (req) => {
      return (req.headers['x-real-ip'] as string) ?? req.ip ?? 'unknown';
    },
  });

  // Register multipart support (cho upload DOCX)
  await app.register(multipart, {
    limits: {
      fileSize: 10 * 1024 * 1024, // 10MB
    },
  });

  // Health check (không cần auth, dùng cho load balancer)
  app.get('/health', async () => ({ status: 'ok', timestamp: new Date().toISOString() }));
  app.get('/health/db', async (req, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: 'ok' };
    } catch (err) {
      reply.code(503).send({ status: 'error', error: 'DB unreachable' });
    }
  });

  // Routes
  await app.register(authRoutes);
  await app.register(syncRoutes);
  await app.register(statsRoutes);
  await app.register(badgeRoutes);
  await app.register(lessonRoutes);
  await app.register(adminRoutes);
  await app.register(examUserRoutes);

  // Global error handler — không leak stack trace ra prod
  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    req.log.error(err);
    if (reply.statusCode < 400) reply.code(500);
    reply.send({
      error: err.name || 'InternalError',
      message: env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
    });
  });

  return { app, env };
}

async function main(): Promise<void> {
  const { app, env } = await buildServer();

  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`🌙 Luna API listening on http://localhost:${env.PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down...`);
    await app.close();
    await disconnectPrisma();
    process.exit(0);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

void main();
