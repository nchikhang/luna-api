import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authHook, getUserId } from '@/middleware/auth';
import * as lessonService from '@/services/lesson.service';
import { LessonError } from '@/services/lesson.service';

const lessonIdSchema = z.object({ lessonId: z.string() });

const completeBodySchema = z.object({
  results: z.array(
    z.object({
      exerciseId: z.string(),
      correct: z.boolean(),
      userAnswer: z.string().optional(),
    })
  ).min(1),
});

export async function lessonRoutes(app: FastifyInstance): Promise<void> {
  const a = app.withTypeProvider<ZodTypeProvider>();

  // GET /lessons/tree — toàn bộ course tree với progress
  a.get('/lessons/tree', { onRequest: [authHook] }, async (req) => {
    const userId = getUserId(req);
    const courses = await lessonService.getLessonTree(userId);
    return { courses };
  });

  // GET /lessons/:lessonId — chi tiết lesson với exercises
  a.get(
    '/lessons/:lessonId',
    { onRequest: [authHook], schema: { params: lessonIdSchema } },
    async (req, reply) => {
      try {
        const userId = getUserId(req);
        return await lessonService.getLessonDetail(userId, req.params.lessonId);
      } catch (err) {
        if (err instanceof LessonError) {
          const status = err.code === 'NOT_FOUND' ? 404 : err.code === 'LOCKED' ? 403 : 400;
          return reply.code(status).send({ error: err.code, message: err.message });
        }
        throw err;
      }
    }
  );

  // POST /lessons/:lessonId/complete — submit results, award XP
  a.post(
    '/lessons/:lessonId/complete',
    {
      onRequest: [authHook],
      schema: { params: lessonIdSchema, body: completeBodySchema },
    },
    async (req, reply) => {
      try {
        const userId = getUserId(req);
        return await lessonService.completeLesson(userId, req.params.lessonId, req.body);
      } catch (err) {
        if (err instanceof LessonError) {
          const status = err.code === 'NOT_FOUND' ? 404 : 400;
          return reply.code(status).send({ error: err.code, message: err.message });
        }
        throw err;
      }
    }
  );
}
