import { z } from 'zod';

// ============================================================
// AUTH
// ============================================================

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password ít nhất 8 ký tự'),
  displayName: z.string().min(1).max(50),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const cefrLevelSchema = z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
export type CEFRLevel = z.infer<typeof cefrLevelSchema>;

export const userPublicSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  displayName: z.string(),
  level: cefrLevelSchema,
  role: z.enum(['user', 'admin']).default('user'),
  createdAt: z.string(),
});
export type UserPublic = z.infer<typeof userPublicSchema>;

export const authResponseSchema = z.object({
  user: userPublicSchema,
  token: z.string(),
});

// ============================================================
// SYNC — payload từ client gửi lên (push) và server trả về (pull)
// ============================================================

/**
 * 1 record được client gửi lên — luôn kèm updatedAt để server quyết định LWW.
 * deletedAt != null nghĩa là record đã bị xóa ở client.
 */
export const syncDeckSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  language: z.string().default('en'),
  createdAt: z.string(), // ISO timestamp
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});
export type SyncDeck = z.infer<typeof syncDeckSchema>;

export const syncCardSchema = z.object({
  id: z.string(),
  deckId: z.string(),
  word: z.string(),
  meaning: z.string(),
  pronunciation: z.string().nullable(),
  exampleSentence: z.string().nullable(),
  exampleTranslation: z.string().nullable(),
  imageUrl: z.string().nullable(),
  easeFactor: z.number(),
  interval: z.number().int(),
  repetitions: z.number().int(),
  nextReviewAt: z.string(),
  lastReviewedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});
export type SyncCard = z.infer<typeof syncCardSchema>;

export const syncReviewLogSchema = z.object({
  id: z.string(),
  cardId: z.string(),
  rating: z.number().int().min(0).max(5),
  reviewedAt: z.string(),
  intervalBefore: z.number().int(),
  intervalAfter: z.number().int(),
});
export type SyncReviewLog = z.infer<typeof syncReviewLogSchema>;

/**
 * Push: client → server.
 * Client gửi tất cả changes (decks, cards, review logs) từ lần sync trước.
 */
export const syncPushRequestSchema = z.object({
  decks: z.array(syncDeckSchema).default([]),
  cards: z.array(syncCardSchema).default([]),
  reviewLogs: z.array(syncReviewLogSchema).default([]),
});
export type SyncPushRequest = z.infer<typeof syncPushRequestSchema>;

export const syncPushResponseSchema = z.object({
  syncedAt: z.string(), // server timestamp — client lưu lại làm "lastSyncAt"
  conflicts: z.object({
    decks: z.array(syncDeckSchema), // server's version that won the conflict
    cards: z.array(syncCardSchema),
  }),
});

/**
 * Pull: server → client.
 * Client gửi `since` (lastSyncAt), server trả về mọi record có updatedAt > since.
 */
export const syncPullQuerySchema = z.object({
  since: z.string().optional(), // ISO timestamp. Nếu undefined → pull all.
});
export type SyncPullQuery = z.infer<typeof syncPullQuerySchema>;

export const syncPullResponseSchema = z.object({
  syncedAt: z.string(),
  decks: z.array(syncDeckSchema),
  cards: z.array(syncCardSchema),
});
