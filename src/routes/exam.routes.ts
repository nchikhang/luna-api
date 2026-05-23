/**
 * User-facing exam routes.
 *
 * All routes require auth (JWT) but không cần admin.
 *
 * Endpoints:
 *   GET    /exams                  - List published exams + user's best score
 *   GET    /exams/:id              - Get exam detail (without correct answers)
 *   POST   /exams/:id/attempts     - Start new attempt
 *   POST   /attempts/:id/submit    - Submit answers, get score
 *   GET    /attempts/:id           - Get attempt detail (with answers if config allows)
 *   GET    /me/exam-history        - List user's all attempts
 */

import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import * as examService from '@/services/exam.service';

export default async function examUserRoutes(app: FastifyInstance) {
  // Authentication required for all routes (JWT verification)
  app.addHook('preHandler', async (req) => {
    await req.jwtVerify();
  });

  // ============================================================
  // GET /exams
  // ============================================================
  app.get('/exams', async (req) => {
    const userId = (req.user as any).sub as string;
    const exams = await examService.listExamsForUser(userId);
    return { exams };
  });

  // ============================================================
  // GET /exams/:id
  // ============================================================
  app.get<{ Params: { id: string } }>(
    '/exams/:id',
    async (req, reply) => {
      const exam = await examService.getExamForUser(req.params.id);
      if (!exam) return reply.code(404).send({ error: 'Exam không tồn tại' });
      return { exam };
    }
  );

  // ============================================================
  // POST /exams/:id/attempts - Start
  // ============================================================
  app.post<{ Params: { id: string } }>(
    '/exams/:id/attempts',
    async (req, reply) => {
      const userId = (req.user as any).sub as string;
      try {
        const attempt = await examService.startAttempt(req.params.id, userId);
        return reply.code(201).send({ attempt });
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }
    }
  );

  // ============================================================
  // POST /attempts/:id/submit
  // ============================================================
  const submitSchema = z.object({
    answers: z.array(
      z.object({
        questionId: z.string(),
        selectedAnswer: z.enum(['A', 'B', 'C', 'D']).nullable(),
      })
    ),
  });

  app.post<{ Params: { id: string } }>(
    '/attempts/:id/submit',
    {
      schema: { body: submitSchema as any },
    },
    async (req, reply) => {
      const userId = (req.user as any).sub as string;
      const body = req.body as z.infer<typeof submitSchema>;

      try {
        const result = await examService.submitAttempt({
          attemptId: req.params.id,
          userId,
          answers: body.answers,
        });
        return { result };
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }
    }
  );

  // ============================================================
  // GET /attempts/:id
  // ============================================================
  app.get<{ Params: { id: string } }>(
    '/attempts/:id',
    async (req, reply) => {
      const userId = (req.user as any).sub as string;
      const detail = await examService.getAttemptDetail(req.params.id, userId);
      if (!detail) return reply.code(404).send({ error: 'Attempt không tồn tại' });
      return { attempt: detail };
    }
  );

  // ============================================================
  // GET /me/exam-history
  // ============================================================
  app.get('/me/exam-history', async (req) => {
    const userId = (req.user as any).sub as string;
    const history = await examService.getUserExamHistory(userId);
    return { history };
  });
}
