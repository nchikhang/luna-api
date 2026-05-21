import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { authHook, getUserId } from '@/middleware/auth';
import * as authService from '@/services/auth.service';
import { AuthError } from '@/services/auth.service';
import { loginSchema, registerSchema } from '@/types/schemas';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const a = app.withTypeProvider<ZodTypeProvider>();

  // POST /auth/register
  a.post(
    '/auth/register',
    {
      config: {
        rateLimit: {
          max: 3,                  // 3 register/IP/giờ
          timeWindow: '1 hour',
        },
      },
      schema: { body: registerSchema },
    },
    async (req, reply) => {
      try {
        const user = await authService.register(req.body);
        const token = authService.signToken(app, user.id);
        return { user, token };
      } catch (err) {
        if (err instanceof AuthError && err.code === 'EMAIL_IN_USE') {
          return reply.code(409).send({ error: 'EMAIL_IN_USE', message: err.message });
        }
        throw err;
      }
    }
  );

  // POST /auth/login
  a.post(
    '/auth/login',
    {
      config: {
        rateLimit: {
          max: 5,                  // 5 lần thử trong window
          timeWindow: '15 minutes',
          keyGenerator: (req) => {
            // Rate limit theo email để chống brute force 1 account
            const body = req.body as { email?: string } | undefined;
            return body?.email ?? req.ip ?? 'unknown';
          },
        },
      },
      schema: { body: loginSchema },
    },
    async (req, reply) => {
      try {
        const user = await authService.login(req.body);
        const token = authService.signToken(app, user.id);
        return { user, token };
      } catch (err) {
        if (err instanceof AuthError && err.code === 'INVALID_CREDENTIALS') {
          return reply.code(401).send({ error: 'INVALID_CREDENTIALS', message: err.message });
        }
        throw err;
      }
    }
  );

  // GET /auth/me — verify token + return current user
  a.get('/auth/me', { onRequest: [authHook] }, async (req) => {
    const userId = getUserId(req);
    const user = await authService.getUserById(userId);
    return { user };
  });
}
