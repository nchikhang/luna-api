import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * Plugin auth: gắn user vào request từ JWT.
 *
 * Cách dùng:
 *   app.addHook('onRequest', authHook)  // global
 *   hoặc:
 *   app.get('/me', { onRequest: [authHook] }, handler)
 *
 * Sau hook, request.user = { sub: userId, iat, exp }
 */
export async function authHook(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  try {
    await req.jwtVerify();
  } catch (err) {
    reply.code(401).send({ error: 'Unauthorized', message: 'Token không hợp lệ hoặc đã hết hạn' });
  }
}

/**
 * Helper: lấy userId từ request đã được auth.
 * Throws nếu chưa qua authHook → lỗi lập trình, không phải lỗi runtime.
 */
export function getUserId(req: FastifyRequest): string {
  const user = req.user as { sub: string } | undefined;
  if (!user?.sub) {
    throw new Error('getUserId() called before authHook — check route registration');
  }
  return user.sub;
}
