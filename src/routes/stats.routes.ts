import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authHook, getUserId } from '@/middleware/auth';
import * as xpService from '@/services/xp.service';

const updateGoalSchema = z.object({
  dailyGoalXp: z.number().int().min(10).max(1000),
});

export async function statsRoutes(app: FastifyInstance): Promise<void> {
  const a = app.withTypeProvider<ZodTypeProvider>();

  // GET /me/stats — full stats của user
  a.get('/me/stats', { onRequest: [authHook] }, async (req) => {
    const userId = getUserId(req);
    return await xpService.getUserStats(userId);
  });

  // PATCH /me/daily-goal — update daily goal
  a.patch(
    '/me/daily-goal',
    { onRequest: [authHook], schema: { body: updateGoalSchema } },
    async (req, reply) => {
      try {
        await xpService.updateDailyGoal(getUserId(req), req.body.dailyGoalXp);
        return { success: true, dailyGoalXp: req.body.dailyGoalXp };
      } catch (err) {
        return reply.code(400).send({
          error: 'INVALID_GOAL',
          message: err instanceof Error ? err.message : 'Invalid goal',
        });
      }
    }
  );

  // GET /me/xp-history — log XP events gần đây (cho activity feed)
  a.get<{ Querystring: { limit?: string } }>(
    '/me/xp-history',
    { onRequest: [authHook] },
    async (req) => {
      const userId = getUserId(req);
      const limit = Math.min(parseInt(req.query.limit ?? '30'), 100);
      const { prisma } = await import('@/lib/prisma');
      const events = await prisma.xpEvent.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      return {
        events: events.map((e) => ({
          id: e.id,
          action: e.action,
          points: e.points,
          createdAt: e.createdAt.toISOString(),
          meta: e.meta,
        })),
      };
    }
  );
}
