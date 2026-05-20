import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { checkAndUnlock as checkAndUnlockBadges, type BadgeInfo } from './badge.service';

/**
 * XP & Gamification service.
 *
 * Design principles:
 * 1. Server is source of truth — client KHÔNG self-report XP.
 * 2. XP awards trigger từ events server biết chắc (review_logs, lesson completion).
 * 3. Idempotent — gọi awardXp() với cùng refId 2 lần chỉ award 1 lần
 *    (qua check trong xp_events table).
 * 4. Atomic — award XP + update stats + update daily progress trong 1 transaction.
 * 5. Streak tính theo timezone của user — fix issue user ở các múi giờ khác.
 */

// ============================================================
// CONSTANTS — XP values per action
// ============================================================
export const XP_REWARDS = {
  REVIEW_CORRECT: 10,       // rating 3-5
  REVIEW_WRONG: 3,          // rating 0-2 (vẫn award để encourage)
  QUIZ_MULTIPLE_CHOICE: 30, // 10 questions
  QUIZ_TYPE_ANSWER: 30,
  QUIZ_LISTEN: 40,          // khó hơn
  MATCH_PAIRS: 25,
  CARD_CREATED: 5,
  STREAK_BONUS: 20,         // mỗi ngày streak tiếp tục
  LESSON_COMPLETED: 50,     // CEFR lesson (Phase G2)
} as const;

export type XpAction = keyof typeof XP_REWARDS;

// ============================================================
// LEVEL FORMULA
// ============================================================
/**
 * level = floor(sqrt(total_xp / 50)) + 1
 * Examples:
 *   0-49 XP → level 1
 *   50-199 → level 2
 *   200-449 → level 3
 *   1000-1249 → level 5
 *   4500-4999 → level 10
 */
export function calculateLevel(totalXp: number): number {
  return Math.floor(Math.sqrt(totalXp / 50)) + 1;
}

export function xpForNextLevel(currentLevel: number): number {
  return Math.pow(currentLevel, 2) * 50;
}

export function xpForCurrentLevel(currentLevel: number): number {
  if (currentLevel <= 1) return 0;
  return Math.pow(currentLevel - 1, 2) * 50;
}

// ============================================================
// AWARD XP — main entry point
// ============================================================

export interface AwardXpInput {
  userId: string;
  action: XpAction;
  refId?: string;     // cardId, quizId, lessonId — để idempotent
  refType?: string;
  meta?: Record<string, unknown>;
  timezone?: string;  // override user timezone (test)
  /** Override XP_REWARDS[action] với số custom. Dùng cho lessons (XP varies). */
  customPoints?: number;
}

export interface AwardXpResult {
  awarded: boolean;        // false nếu đã award rồi (idempotent skip)
  pointsAwarded: number;
  totalXp: number;
  level: number;
  levelUp: boolean;        // user vừa lên level
  streakUpdated: boolean;  // streak vừa +1
  currentStreak: number;
  newBadges: BadgeInfo[];
}

/**
 * Award XP cho user với action cụ thể.
 *
 * Idempotency: nếu (userId, action, refId) đã tồn tại trong xp_events,
 * SKIP — không award lại. Cần thiết vì sync push có thể replay events.
 */
export async function awardXp(input: AwardXpInput): Promise<AwardXpResult> {
  const defaultPoints = XP_REWARDS[input.action];
  if (defaultPoints === undefined) {
    throw new Error(`Unknown XP action: ${input.action}`);
  }
  // Custom points override (e.g. lessons với multiplier/bonus dynamic)
  const points = input.customPoints ?? defaultPoints;
  if (points < 0) {
    throw new Error('Custom points không được âm');
  }

  // Get user để biết timezone
  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { timezone: true, dailyGoalXp: true } as any, // cast vì Prisma client chưa generate ở dev
  });
  if (!user) throw new Error(`User ${input.userId} not found`);

  const tz = input.timezone ?? (user as any).timezone ?? 'Asia/Ho_Chi_Minh';
  const today = getDateInTimezone(new Date(), tz);

  const transactionResult = await prisma.$transaction(async (tx) => {
    // 1. Check idempotent — nếu đã award với cùng (action, refId), skip
    if (input.refId) {
      const existing = await tx.xpEvent.findFirst({
        where: {
          userId: input.userId,
          action: input.action,
          refId: input.refId,
        },
      });
      if (existing) {
        // Đã award rồi — trả về current state
        const stats = await tx.userStats.upsert({
          where: { userId: input.userId },
          create: { userId: input.userId },
          update: {},
        });
        return {
          awarded: false,
          pointsAwarded: 0,
          totalXp: stats.totalXp,
          level: stats.level,
          levelUp: false,
          streakUpdated: false,
          currentStreak: stats.currentStreak,
          newBadges: [],
        };
      }
    }

    // 2. Insert XP event
    await tx.xpEvent.create({
      data: {
        userId: input.userId,
        action: input.action,
        points,
        refId: input.refId,
        refType: input.refType,
        meta: input.meta as Prisma.InputJsonValue | undefined,
      },
    });

    // 3. Update or create user_stats
    const oldStats = await tx.userStats.findUnique({
      where: { userId: input.userId },
    });
    const oldLevel = oldStats?.level ?? 1;
    const oldStreak = oldStats?.currentStreak ?? 0;
    const lastStreakDate = oldStats?.lastStreakDate ?? null;

    const newTotalXp = (oldStats?.totalXp ?? 0) + points;
    const newLevel = calculateLevel(newTotalXp);

    // 4. Update daily progress (XP earned today)
    const dailyProgress = await tx.dailyProgress.upsert({
      where: { userId_date: { userId: input.userId, date: today } },
      create: {
        userId: input.userId,
        date: today,
        xpEarned: points,
        reviewsCount: input.action.startsWith('REVIEW_') ? 1 : 0,
      },
      update: {
        xpEarned: { increment: points },
        reviewsCount: input.action.startsWith('REVIEW_') ? { increment: 1 } : undefined,
      },
    });

    // 5. Streak logic
    // - Nếu hôm nay đã +streak rồi → skip
    // - Nếu hôm qua có streak (lastStreakDate = yesterday) → +1
    // - Nếu lastStreakDate < yesterday → reset về 1
    // - Nếu chưa có streak → bắt đầu 1
    let newStreak = oldStreak;
    let streakUpdated = false;
    let streakBonusPoints = 0;

    if (lastStreakDate !== today) {
      const yesterday = getDateInTimezone(
        new Date(Date.now() - 24 * 60 * 60 * 1000),
        tz
      );
      if (lastStreakDate === yesterday) {
        newStreak = oldStreak + 1;
      } else {
        newStreak = 1; // reset (đầu tiên hoặc bị break)
      }
      streakUpdated = true;

      // Bonus XP cho streak (chỉ khi continue streak, không phải reset)
      if (lastStreakDate === yesterday) {
        streakBonusPoints = XP_REWARDS.STREAK_BONUS;
        await tx.xpEvent.create({
          data: {
            userId: input.userId,
            action: 'STREAK_BONUS',
            points: streakBonusPoints,
            refType: 'streak',
            refId: `streak_${today}`, // idempotent guard
            meta: { streakDay: newStreak },
          },
        });
        await tx.dailyProgress.update({
          where: { userId_date: { userId: input.userId, date: today } },
          data: { xpEarned: { increment: streakBonusPoints } },
        });
      }
    }

    // 6. Check daily goal met
    const totalToday = dailyProgress.xpEarned + streakBonusPoints;
    const goalXp = (user as any).dailyGoalXp ?? 50;
    if (totalToday >= goalXp && !dailyProgress.goalMet) {
      await tx.dailyProgress.update({
        where: { userId_date: { userId: input.userId, date: today } },
        data: { goalMet: true },
      });
    }

    // 7. Final stats update
    const finalTotalXp = newTotalXp + streakBonusPoints;
    const finalLevel = calculateLevel(finalTotalXp);

    const stats = await tx.userStats.upsert({
      where: { userId: input.userId },
      create: {
        userId: input.userId,
        totalXp: finalTotalXp,
        level: finalLevel,
        currentStreak: newStreak,
        longestStreak: Math.max(newStreak, oldStats?.longestStreak ?? 0),
        lastStreakDate: today,
        totalReviews: input.action.startsWith('REVIEW_') ? 1 : 0,
      },
      update: {
        totalXp: finalTotalXp,
        level: finalLevel,
        currentStreak: newStreak,
        longestStreak: Math.max(newStreak, oldStats?.longestStreak ?? 0),
        lastStreakDate: today,
        totalReviews: input.action.startsWith('REVIEW_')
          ? { increment: 1 }
          : undefined,
      },
    });

    return {
      awarded: true,
      pointsAwarded: points + streakBonusPoints,
      totalXp: stats.totalXp,
      level: stats.level,
      levelUp: finalLevel > oldLevel,
      streakUpdated,
      currentStreak: stats.currentStreak,
    };
  });

  // Sau transaction: check badges (chạy ngoài để tránh long transaction)
  // Nếu fail, không crash awardXp — badges sẽ unlock ở lần check sau.
  let newBadges: BadgeInfo[] = [];
  if (transactionResult.awarded) {
    try {
      newBadges = await checkAndUnlockBadges(input.userId);
    } catch (err) {
      console.warn('[XP] Badge check failed:', (err as Error).message);
    }
  }

  return { ...transactionResult, newBadges };
}

// ============================================================
// STATS & PROGRESS QUERIES
// ============================================================

export async function getUserStats(userId: string) {
  const [stats, today, recentEvents] = await Promise.all([
    prisma.userStats.upsert({
      where: { userId },
      create: { userId },
      update: {},
    }),
    getTodayProgress(userId),
    prisma.xpEvent.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { dailyGoalXp: true, timezone: true } as any,
  });

  return {
    totalXp: stats.totalXp,
    level: stats.level,
    xpForCurrentLevel: xpForCurrentLevel(stats.level),
    xpForNextLevel: xpForNextLevel(stats.level),
    currentStreak: stats.currentStreak,
    longestStreak: stats.longestStreak,
    cardsMastered: stats.cardsMastered,
    totalReviews: stats.totalReviews,
    today: {
      xpEarned: today.xpEarned,
      goalXp: (user as any)?.dailyGoalXp ?? 50,
      goalMet: today.goalMet,
      reviewsCount: today.reviewsCount,
    },
    recentEvents: recentEvents.map((e) => ({
      action: e.action,
      points: e.points,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}

async function getTodayProgress(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { timezone: true } as any,
  });
  const tz = (user as any)?.timezone ?? 'Asia/Ho_Chi_Minh';
  const today = getDateInTimezone(new Date(), tz);

  return await prisma.dailyProgress.upsert({
    where: { userId_date: { userId, date: today } },
    create: { userId, date: today },
    update: {},
  });
}

export async function updateDailyGoal(userId: string, goalXp: number): Promise<void> {
  if (goalXp < 10 || goalXp > 1000) {
    throw new Error('Daily goal phải từ 10 đến 1000 XP');
  }
  await prisma.user.update({
    where: { id: userId },
    data: { dailyGoalXp: goalXp } as any,
  });
}

// ============================================================
// TIMEZONE HELPERS
// ============================================================

/**
 * Convert Date sang ISO date string YYYY-MM-DD theo timezone.
 *
 * Lý do tự implement thay vì dùng date-fns-tz:
 * - Tránh thêm dependency cho 1 hàm đơn giản
 * - Intl.DateTimeFormat support timezone IANA built-in Node
 */
function getDateInTimezone(date: Date, timezone: string): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date); // en-CA cho format YYYY-MM-DD
}
