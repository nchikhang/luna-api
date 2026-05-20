import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { BADGE_REGISTRY, getBadge, type BadgeContext } from '@/lib/badges-registry';

/**
 * Badge service.
 *
 * Lifecycle:
 * - Gọi `checkAndUnlock(userId)` sau mỗi action có thể thay đổi stats:
 *   - Award XP (review, quiz)
 *   - Card created
 *   - Streak updated
 * - Function này check tất cả badges, unlock những cái pass condition mà
 *   user chưa có.
 * - Return list badges vừa unlock — caller (vd /sync/push) có thể bao gồm
 *   vào response cho client biết để show toast.
 *
 * Performance:
 * - Đọc 1 row user_stats + COUNT vài tables → ~10ms
 * - Sau đó for-loop 10 badges, check function thuần JS → <1ms
 * - Insert N badges (thường 0-1) → ~5ms
 * - Total ~20ms — không impact perceptible với UX
 */

export interface BadgeInfo {
  id: string;
  name: string;
  description: string;
  icon: string;
  tier: string;
  unlocked: boolean;
  unlockedAt: string | null;
}

/**
 * Check tất cả badges, unlock những badge user đủ điều kiện mà chưa có.
 * Return list badges VỪA unlock trong call này (để show notification).
 */
export async function checkAndUnlock(userId: string): Promise<BadgeInfo[]> {
  // Build context
  const ctx = await buildContext(userId);

  // Get badges already unlocked
  const existing = await prisma.userBadge.findMany({
    where: { userId },
    select: { badgeId: true },
  });
  const existingIds = new Set(existing.map((b) => b.badgeId));

  const newlyUnlocked: BadgeInfo[] = [];

  for (const badge of BADGE_REGISTRY) {
    if (existingIds.has(badge.id)) continue; // skip đã có
    if (!badge.check(ctx)) continue; // không đủ điều kiện

    try {
      const inserted = await prisma.userBadge.create({
        data: {
          userId,
          badgeId: badge.id,
          snapshot: {
            totalXp: ctx.stats.totalXp,
            level: ctx.stats.level,
            totalReviews: ctx.stats.totalReviews,
            currentStreak: ctx.stats.currentStreak,
          },
        },
      });

      newlyUnlocked.push({
        id: badge.id,
        name: badge.name,
        description: badge.description,
        icon: badge.icon,
        tier: badge.tier,
        unlocked: true,
        unlockedAt: inserted.unlockedAt.toISOString(),
      });
    } catch (err) {
      // Unique constraint violation → đã unlock từ race condition khác, skip
      if ((err as { code?: string }).code !== 'P2002') {
        console.warn('[Badge] Unlock failed:', badge.id, err);
      }
    }
  }

  return newlyUnlocked;
}

/**
 * Build context cần thiết để evaluate badge conditions.
 *
 * Vài giá trị không có sẵn trong UserStats → query thêm.
 * Optimize: 1 transaction để query parallel.
 */
async function buildContext(userId: string): Promise<BadgeContext> {
  const [stats, totalCardsCreated, todayProgress, quizCount, consecutiveGoal] =
    await Promise.all([
      prisma.userStats.upsert({
        where: { userId },
        create: { userId },
        update: {},
      }),

      // Số card user TỰ TẠO (không phải pulled từ server)
      // Phase G1.B không có cách phân biệt — coi tất cả cards là user tạo
      prisma.card.count({
        where: { userId, deletedAt: null },
      }),

      // XP today
      prisma.dailyProgress.findFirst({
        where: { userId },
        orderBy: { date: 'desc' },
      }),

      // Số quiz đã complete — đếm từ xp_events với action QUIZ_*
      prisma.xpEvent.count({
        where: {
          userId,
          action: {
            in: ['QUIZ_MULTIPLE_CHOICE', 'QUIZ_TYPE_ANSWER', 'QUIZ_LISTEN', 'MATCH_PAIRS'],
          },
        },
      }),

      // Số ngày LIÊN TIẾP đạt daily goal gần nhất
      countConsecutiveGoalDays(userId),
    ]);

  return {
    stats,
    totalCardsCreated,
    xpEarnedToday: todayProgress?.xpEarned ?? 0,
    consecutiveGoalDays: consecutiveGoal,
    totalQuizzesCompleted: quizCount,
  };
}

/**
 * Đếm số ngày LIÊN TIẾP gần nhất user đạt daily goal.
 *
 * Vd: nếu user đạt goal hôm nay, hôm qua, hôm kia, nhưng 3 hôm trước không đạt
 * → return 3.
 *
 * Implement: query 30 daily_progress gần nhất theo desc date, scan từ trên xuống.
 * Stop khi gặp ngày không đạt (goalMet = false) hoặc gap > 1 ngày.
 */
async function countConsecutiveGoalDays(userId: string): Promise<number> {
  const recent = await prisma.dailyProgress.findMany({
    where: { userId, goalMet: true },
    orderBy: { date: 'desc' },
    take: 30,
  });

  if (recent.length === 0) return 0;

  let count = 1;
  let prevDate = recent[0].date;

  for (let i = 1; i < recent.length; i++) {
    const expected = subtractDays(prevDate, 1);
    if (recent[i].date !== expected) break;
    count++;
    prevDate = recent[i].date;
  }

  return count;
}

function subtractDays(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T00:00:00.000Z');
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

// ============================================================
// QUERY: list all badges (earned + locked) cho user
// ============================================================

export async function listUserBadges(userId: string): Promise<{
  earned: BadgeInfo[];
  locked: BadgeInfo[];
}> {
  const userBadges = await prisma.userBadge.findMany({
    where: { userId },
    orderBy: { unlockedAt: 'desc' },
  });

  const earnedMap = new Map(userBadges.map((b) => [b.badgeId, b]));

  const earned: BadgeInfo[] = [];
  const locked: BadgeInfo[] = [];

  for (const badge of BADGE_REGISTRY) {
    const ub = earnedMap.get(badge.id);
    if (ub) {
      earned.push({
        id: badge.id,
        name: badge.name,
        description: badge.description,
        icon: badge.icon,
        tier: badge.tier,
        unlocked: true,
        unlockedAt: ub.unlockedAt.toISOString(),
      });
    } else {
      locked.push({
        id: badge.id,
        name: badge.name,
        description: badge.description,
        icon: badge.icon,
        tier: badge.tier,
        unlocked: false,
        unlockedAt: null,
      });
    }
  }

  return { earned, locked };
}
