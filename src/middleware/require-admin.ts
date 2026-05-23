import { FastifyRequest, FastifyReply } from 'fastify';
import { authHook, getUserId } from './auth';
import { prisma } from '@/lib/prisma';

export async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  await authHook(req, reply);
  if (reply.sent) return;

  const userId = getUserId(req);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });

  if (!user || user.role !== 'admin') {
    return reply.code(403).send({ error: 'Forbidden: admin only' });
  }
}
