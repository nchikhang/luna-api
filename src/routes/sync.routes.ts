import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { authHook, getUserId } from '@/middleware/auth';
import * as syncService from '@/services/sync.service';
import { syncPullQuerySchema, syncPushRequestSchema } from '@/types/schemas';

export async function syncRoutes(app: FastifyInstance): Promise<void> {
  const a = app.withTypeProvider<ZodTypeProvider>();

  // POST /sync/push — client gửi changes lên
  a.post(
    '/sync/push',
    {
      onRequest: [authHook],
      schema: { body: syncPushRequestSchema },
    },
    async (req) => {
      const userId = getUserId(req);
      return await syncService.pushChanges(userId, req.body);
    }
  );

  // GET /sync/pull?since=... — client pull changes về
  a.get(
    '/sync/pull',
    {
      onRequest: [authHook],
      schema: { querystring: syncPullQuerySchema },
    },
    async (req) => {
      const userId = getUserId(req);
      return await syncService.pullChanges(userId, req.query.since);
    }
  );
}
