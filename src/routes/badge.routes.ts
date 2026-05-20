import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authHook, getUserId } from '@/middleware/auth';
import * as badgeService from '@/services/badge.service';
import * as leaderboardService from '@/services/leaderboard.service';

const leaderboardQuerySchema = z.object({
  scope: z.enum(['alltime', 'week']).default('alltime'),
});

export async function badgeRoutes(app: FastifyInstance): Promise<void> {
  const a = app.withTypeProvider<ZodTypeProvider>();

  // GET /me/badges — list earned + locked
  a.get('/me/badges', { onRequest: [authHook] }, async (req) => {
    const userId = getUserId(req);
    return await badgeService.listUserBadges(userId);
  });

  // GET /leaderboard?scope=alltime|week
  a.get(
    '/leaderboard',
    { onRequest: [authHook], schema: { querystring: leaderboardQuerySchema } },
    async (req) => {
      const userId = getUserId(req);
      if (req.query.scope === 'week') {
        return await leaderboardService.getWeeklyLeaderboard(userId);
      }
      return await leaderboardService.getAllTimeLeaderboard(userId);
    }
  );
}
