/**
 * Badge Registry — catalog các badges hard-coded.
 *
 * Tại sao không lưu DB?
 * - Số lượng nhỏ (10), không thay đổi runtime
 * - Type-safe ở TypeScript
 * - Deploy không cần seed migration
 * - Logic check phức tạp khó express bằng SQL
 *
 * Add badge mới:
 * 1. Thêm entry vào BADGE_REGISTRY
 * 2. Định nghĩa check function với access tới user stats
 * 3. Mobile tự pull qua /me/badges, không cần update mobile
 */

import type { UserStats, XpEvent } from '@prisma/client';

export interface Badge {
  id: string;
  name: string;        // Tên hiển thị tiếng Việt
  description: string; // Mô tả tiếng Việt
  icon: string;        // Emoji (đơn giản, không cần asset)
  tier: 'bronze' | 'silver' | 'gold' | 'platinum'; // Visual tier
  // Function check xem user có meet condition không
  // Nhận stats + recent events (trong trường hợp cần check specific action)
  check: (ctx: BadgeContext) => boolean;
}

export interface BadgeContext {
  stats: UserStats;
  // Total cards đã tạo (không lưu trong stats)
  totalCardsCreated: number;
  // XP earned hôm nay
  xpEarnedToday: number;
  // Số ngày liên tiếp đạt daily goal
  consecutiveGoalDays: number;
  // Số quiz đã complete
  totalQuizzesCompleted: number;
}

/**
 * Catalog 10 badges. Order quan trọng — hiển thị theo thứ tự này ở mobile.
 */
export const BADGE_REGISTRY: Badge[] = [
  {
    id: 'first_steps',
    name: 'Khởi đầu',
    description: 'Review thẻ đầu tiên',
    icon: '🌱',
    tier: 'bronze',
    check: (ctx) => ctx.stats.totalReviews >= 1,
  },
  {
    id: 'on_fire_7',
    name: 'Đang cháy',
    description: 'Học liên tiếp 7 ngày',
    icon: '🔥',
    tier: 'bronze',
    check: (ctx) => ctx.stats.currentStreak >= 7 || ctx.stats.longestStreak >= 7,
  },
  {
    id: 'unstoppable_30',
    name: 'Bất khả ngăn cản',
    description: 'Học liên tiếp 30 ngày',
    icon: '⚡',
    tier: 'gold',
    check: (ctx) => ctx.stats.currentStreak >= 30 || ctx.stats.longestStreak >= 30,
  },
  {
    id: 'centurion',
    name: 'Bách phu',
    description: 'Review 100 thẻ',
    icon: '💯',
    tier: 'silver',
    check: (ctx) => ctx.stats.totalReviews >= 100,
  },
  {
    id: 'polyglot',
    name: 'Học giả',
    description: 'Review 500 thẻ',
    icon: '📚',
    tier: 'gold',
    check: (ctx) => ctx.stats.totalReviews >= 500,
  },
  {
    id: 'perfect_week',
    name: 'Tuần hoàn hảo',
    description: 'Đạt mục tiêu hàng ngày 5 ngày liên tiếp',
    icon: '✨',
    tier: 'silver',
    check: (ctx) => ctx.consecutiveGoalDays >= 5,
  },
  {
    id: 'bookworm',
    name: 'Mọt sách',
    description: 'Tạo 50 thẻ riêng',
    icon: '🐛',
    tier: 'silver',
    check: (ctx) => ctx.totalCardsCreated >= 50,
  },
  {
    id: 'quiz_master',
    name: 'Vua quiz',
    description: 'Hoàn thành 20 quiz',
    icon: '🎯',
    tier: 'silver',
    check: (ctx) => ctx.totalQuizzesCompleted >= 20,
  },
  {
    id: 'speed_demon',
    name: 'Tốc độ',
    description: 'Học 50 thẻ trong một ngày',
    icon: '🚀',
    tier: 'gold',
    check: (ctx) => ctx.xpEarnedToday >= 500, // ~50 cards correct
  },
  {
    id: 'luna_lover',
    name: 'Người bạn của Luna',
    description: 'Đạt cấp 10',
    icon: '🌙',
    tier: 'platinum',
    check: (ctx) => ctx.stats.level >= 10,
  },
];

/**
 * Tier styling cho mobile UI.
 */
export const TIER_COLORS = {
  bronze: '#cd7f32',
  silver: '#c0c0c0',
  gold: '#ffd700',
  platinum: '#9333ea',
} as const;

export function getBadge(id: string): Badge | undefined {
  return BADGE_REGISTRY.find((b) => b.id === id);
}
