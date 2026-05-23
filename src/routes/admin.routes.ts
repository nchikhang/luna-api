/**
 * Admin routes cho exam management.
 *
 * All routes require admin role (checked by requireAdmin middleware).
 *
 * Endpoints:
 *   POST   /admin/exams/parse           - Upload DOCX, parse, return JSON preview
 *   POST   /admin/exams                 - Save exam từ JSON (sau khi admin review)
 *   GET    /admin/exams                 - List all exams
 *   GET    /admin/exams/:id             - Get exam detail (với correct answers)
 *   PATCH  /admin/exams/:id             - Update exam metadata + config
 *   DELETE /admin/exams/:id             - Delete exam
 *   POST   /admin/exams/:id/publish     - Publish exam
 *   POST   /admin/exams/:id/unpublish   - Unpublish (archive)
 *   PATCH  /admin/questions/:id         - Update question (text, answer, options)
 *   PATCH  /admin/users/:id/role        - Promote/demote user role
 */

import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAdmin } from '@/middleware/require-admin';
import { parseExamDocx } from '@/services/exam-parser.service';
import * as examService from '@/services/exam.service';
import { prisma } from '@/lib/prisma';

export default async function adminRoutes(app: FastifyInstance) {
  // ============================================================
  // POST /admin/exams/parse - Upload DOCX, parse, return preview
  // ============================================================
  app.post(
    '/admin/exams/parse',
    { preHandler: [requireAdmin] },
    async (req, reply) => {
      // Expect multipart/form-data với 1 file
      const data = await req.file();
      if (!data) {
        return reply.code(400).send({ error: 'Không tìm thấy file upload' });
      }
      if (!data.filename?.endsWith('.docx')) {
        return reply.code(400).send({ error: 'Chỉ accept .docx file' });
      }

      // Read file vào buffer
      const buffer = await data.toBuffer();

      // Limit size 10MB
      if (buffer.length > 10 * 1024 * 1024) {
        return reply.code(400).send({ error: 'File quá lớn (max 10MB)' });
      }

      try {
        const parsed = await parseExamDocx(buffer);
        return {
          ...parsed,
          sourceFileName: data.filename,
        };
      } catch (err: any) {
        req.log.error(err);
        return reply.code(400).send({
          error: 'Parse thất bại',
          message: err.message,
        });
      }
    }
  );

  // ============================================================
  // POST /admin/exams - Save exam (admin đã review JSON)
  // ============================================================
  const saveExamSchema = z.object({
    title: z.string().min(1),
    subject: z.string().optional(),
    grade: z.string().optional(),
    examCode: z.string().optional(),
    instructions: z.string().optional(),
    sourceFileName: z.string().optional(),
    sections: z.array(
      z.object({
        title: z.string(),
        context: z.string().default(''),
        questionRange: z.tuple([z.number(), z.number()]),
      })
    ),
    questions: z.array(
      z.object({
        number: z.number().int(),
        text: z.string(),
        options: z.array(
          z.object({
            letter: z.enum(['A', 'B', 'C', 'D']),
            text: z.string(),
          })
        ).length(4),
        correctAnswer: z.enum(['A', 'B', 'C', 'D']).nullable(),
      })
    ),
    totalQuestions: z.number().int().optional(),
    warnings: z.array(z.string()).optional(),
  });

  app.post(
    '/admin/exams',
    {
      preHandler: [requireAdmin],
      schema: { body: saveExamSchema as any },
    },
    async (req, reply) => {
      const body = req.body as z.infer<typeof saveExamSchema>;
      const userId = (req.user as any).sub as string;

      try {
        const exam = await examService.createExamFromParsed({
          ...body,
          totalQuestions: body.questions.length,
          uploadedBy: userId,
          instructions: body.instructions || '',
          examCode: body.examCode || '',
          subject: body.subject || '',
          grade: body.grade || '',
          warnings: body.warnings || [],
        });
        return reply.code(201).send({ exam });
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }
    }
  );

  // ============================================================
  // GET /admin/exams - List all
  // ============================================================
  app.get('/admin/exams', { preHandler: [requireAdmin] }, async () => {
    const exams = await examService.listExamsForAdmin();
    return { exams };
  });

  // ============================================================
  // GET /admin/exams/:id
  // ============================================================
  app.get<{ Params: { id: string } }>(
    '/admin/exams/:id',
    { preHandler: [requireAdmin] },
    async (req, reply) => {
      const exam = await examService.getExamForAdmin(req.params.id);
      if (!exam) return reply.code(404).send({ error: 'Không tồn tại' });
      return { exam };
    }
  );

  // ============================================================
  // PATCH /admin/exams/:id - Update metadata + config
  // ============================================================
  const updateExamSchema = z.object({
    title: z.string().optional(),
    subject: z.string().optional(),
    grade: z.string().optional(),
    instructions: z.string().optional(),
    showAnswersAfterSubmit: z.boolean().optional(),
  });

  app.patch<{ Params: { id: string } }>(
    '/admin/exams/:id',
    {
      preHandler: [requireAdmin],
      schema: { body: updateExamSchema as any },
    },
    async (req) => {
      const body = req.body as z.infer<typeof updateExamSchema>;
      const exam = await examService.updateExam(req.params.id, body);
      return { exam };
    }
  );

  // ============================================================
  // DELETE /admin/exams/:id
  // ============================================================
  app.delete<{ Params: { id: string } }>(
    '/admin/exams/:id',
    { preHandler: [requireAdmin] },
    async (req, reply) => {
      await examService.deleteExam(req.params.id);
      return reply.code(204).send();
    }
  );

  // ============================================================
  // POST /admin/exams/:id/publish
  // ============================================================
  app.post<{ Params: { id: string } }>(
    '/admin/exams/:id/publish',
    { preHandler: [requireAdmin] },
    async (req) => {
      const exam = await examService.publishExam(req.params.id);
      return { exam };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/admin/exams/:id/unpublish',
    { preHandler: [requireAdmin] },
    async (req) => {
      const exam = await examService.unpublishExam(req.params.id);
      return { exam };
    }
  );

  // ============================================================
  // PATCH /admin/questions/:id - Update question
  // ============================================================
  const updateQuestionSchema = z.object({
    text: z.string().optional(),
    correctAnswer: z.enum(['A', 'B', 'C', 'D']).optional(),
    explanation: z.string().optional(),
    options: z.array(
      z.object({
        letter: z.enum(['A', 'B', 'C', 'D']),
        text: z.string(),
      })
    ).length(4).optional(),
  });

  app.patch<{ Params: { id: string } }>(
    '/admin/questions/:id',
    {
      preHandler: [requireAdmin],
      schema: { body: updateQuestionSchema as any },
    },
    async (req) => {
      const body = req.body as z.infer<typeof updateQuestionSchema>;
      const question = await examService.updateQuestion(req.params.id, body);
      return { question };
    }
  );

  // ============================================================
  // PATCH /admin/users/:id/role - Promote/demote
  // ============================================================
  const updateRoleSchema = z.object({
    role: z.enum(['user', 'admin']),
  });

  app.patch<{ Params: { id: string } }>(
    '/admin/users/:id/role',
    {
      preHandler: [requireAdmin],
      schema: { body: updateRoleSchema as any },
    },
    async (req, reply) => {
      const body = req.body as z.infer<typeof updateRoleSchema>;
      const targetUserId = req.params.id;
      const callerUserId = (req.user as any).sub as string;

      // Safety: không cho self-demote (tránh accidentally lock self out)
      if (targetUserId === callerUserId && body.role !== 'admin') {
        return reply.code(400).send({
          error: 'Không thể tự demote chính mình. Nhờ admin khác làm.',
        });
      }

      const user = await prisma.user.update({
        where: { id: targetUserId },
        data: { role: body.role },
        select: { id: true, email: true, displayName: true, role: true },
      });

      return { user };
    }
  );

  // ============================================================
  // GET /admin/users - List users (for promote UI)
  // ============================================================
  app.get('/admin/users', { preHandler: [requireAdmin] }, async () => {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        displayName: true,
        role: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return { users };
  });
}
