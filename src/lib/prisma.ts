import { PrismaClient } from '@prisma/client';

/**
 * Prisma singleton. Fastify chạy 1 process nên 1 instance là đủ.
 * Export getter để tránh khởi tạo khi import (tránh side effect ở test).
 */
export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect();
}
