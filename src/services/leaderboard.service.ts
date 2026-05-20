import { prisma } from '@/lib/prisma';

/**
 * Leaderboard service.
 *
 * Scopes:
 * - 'alltime': Top 100 by total_xp (từ user_stats)
 * - 'week': Top 50 by XP earned this week (Mon UTC+7 → Sun UTC+7)
 *
 * Privacy:
 * - Trả về displayName, KHÔNG trả email/userId/createdAt thật.
 * - userId trả về DUY NHẤT để client biết "đây có phải mình không"
 *   (đối chiếu với auth state, không expose user khác).
 *
 * Performance:
 * - All-time: 1 query với ORDER BY indexed totalXp → ~20ms
 * - Week: aggregate xp_events qua GROUP BY user_id. Với <10k users, <100ms.
 *   Nếu scale, thêm Redis cache hoặc materialized view.
 */

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  level: number;
  // total_xp cho all-time, week_xp cho week scope
  xp: number;
  // Có phải user đang query không (mark "Bạn" trong UI)
  isMe?: boolean;
}

export interface LeaderboardResult {
  scope: 'alltime' | 'week';
  entries: LeaderboardEntry[];
  myRank: number | null; // null nếu không trong top
  myXp: number;
  totalUsers: number;
}

const ALLTIME_LIMIT = 100;
const WEEK_LIMIT = 50;

// ============================================================
// ALL-TIME
// ============================================================

export async function getAllTimeLeaderboard(
  currentUserId: string
): Promise<LeaderboardResult> {
  const [topEntries, myStats, totalUsers] = await Promise.all([
    prisma.userStats.findMany({
      orderBy: { totalXp: 'desc' },
      take: ALLTIME_LIMIT,
      include: {
        user: { select: { displayName: true } },
      },
    }),

    prisma.userStats.findUnique({
      where: { userId: currentUserId },
    }),

    prisma.userStats.count(),
  ]);

  const entries: LeaderboardEntry[] = topEntries.map((row, idx) => ({
    rank: idx + 1,
    userId: row.userId,
    displayName: row.user.displayName,
    level: row.level,
    xp: row.totalXp,
    isMe: row.userId === currentUserId,
  }));

  // Tính rank của current user (nếu không trong top 100)
  let myRank: number | null = null;
  const myIdxInTop = entries.findIndex((e) => e.userId === currentUserId);
  if (myIdxInTop !== -1) {
    myRank = myIdxInTop + 1;
  } else if (myStats) {
    // Đếm số user có totalXp > của mình → rank = count + 1
    const above = await prisma.userStats.count({
      where: { totalXp: { gt: myStats.totalXp } },
    });
    myRank = above + 1;
  }

  return {
    scope: 'alltime',
    entries,
    myRank,
    myXp: myStats?.totalXp ?? 0,
    totalUsers,
  };
}

// ============================================================
// WEEKLY
// ============================================================

export async function getWeeklyLeaderboard(
  currentUserId: string
): Promise<LeaderboardResult> {
  const { weekStart, weekEnd } = getWeekRange();

  // Aggregate XP earned trong tuần qua xp_events
  // Raw SQL vì Prisma không hỗ trợ GROUP BY + ORDER BY ngon trên agg
  type RankedRow = {
    user_id: string;
    display_name: string;
    week_xp: bigint;
    level: number;
  };

  const rows = await prisma.$queryRaw<RankedRow[]>`
    SELECT
      e.user_id,
      u.display_name,
      SUM(e.points)::bigint as week_xp,
      COALESCE(s.level, 1) as level
    FROM xp_events e
    JOIN users u ON u.id = e.user_id
    LEFT JOIN user_stats s ON s.user_id = e.user_id
    WHERE e.created_at >= ${weekStart}
      AND e.created_at < ${weekEnd}
    GROUP BY e.user_id, u.display_name, s.level
    ORDER BY week_xp DESC
    LIMIT ${WEEK_LIMIT}
  `;

  const entries: LeaderboardEntry[] = rows.map((r, idx) => ({
    rank: idx + 1,
    userId: r.user_id,
    displayName: r.display_name,
    level: r.level,
    xp: Number(r.week_xp),
    isMe: r.user_id === currentUserId,
  }));

  // My XP this week
  const myWeekXp = await prisma.xpEvent.aggregate({
    where: {
      userId: currentUserId,
      createdAt: { gte: weekStart, lt: weekEnd },
    },
    _sum: { points: true },
  });

  let myRank: number | null = null;
  const myIdxInTop = entries.findIndex((e) => e.userId === currentUserId);
  if (myIdxInTop !== -1) {
    myRank = myIdxInTop + 1;
  } else if ((myWeekXp._sum.points ?? 0) > 0) {
    // Đếm số user có week_xp > của mình
    type CountRow = { count: bigint };
    const result = await prisma.$queryRaw<CountRow[]>`
      SELECT COUNT(*)::bigint as count FROM (
        SELECT user_id, SUM(points) as total
        FROM xp_events
        WHERE created_at >= ${weekStart} AND created_at < ${weekEnd}
        GROUP BY user_id
        HAVING SUM(points) > ${myWeekXp._sum.points ?? 0}
      ) sub
    `;
    myRank = Number(result[0]?.count ?? 0) + 1;
  }

  return {
    scope: 'week',
    entries,
    myRank,
    myXp: myWeekXp._sum.points ?? 0,
    totalUsers: entries.length, // Approximate — chỉ count users có hoạt động tuần này
  };
}

// ============================================================
// HELPERS
// ============================================================

/**
 * Tuần Việt Nam: Mon 00:00 UTC+7 → next Mon 00:00 UTC+7.
 *
 * Vd lúc gọi: Tue 2026-05-19 15:00 UTC+7
 * → weekStart = Mon 2026-05-18 00:00 UTC+7 = Sun 2026-05-17 17:00 UTC
 * → weekEnd   = Mon 2026-05-25 00:00 UTC+7 = Sun 2026-05-24 17:00 UTC
 */
function getWeekRange(): { weekStart: Date; weekEnd: Date } {
  const now = new Date();

  // Convert sang UTC+7
  const tzOffsetMs = 7 * 60 * 60 * 1000;
  const localTime = new Date(now.getTime() + tzOffsetMs);

  // Find Monday của tuần hiện tại (local)
  const dayOfWeek = localTime.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const daysSinceMonday = (dayOfWeek + 6) % 7; // 0 nếu Mon, 6 nếu Sun
  const monday = new Date(localTime);
  monday.setUTCDate(monday.getUTCDate() - daysSinceMonday);
  monday.setUTCHours(0, 0, 0, 0);

  // Convert back về UTC để query DB
  const weekStartUTC = new Date(monday.getTime() - tzOffsetMs);
  const weekEndUTC = new Date(weekStartUTC.getTime() + 7 * 24 * 60 * 60 * 1000);

  return { weekStart: weekStartUTC, weekEnd: weekEndUTC };
}
