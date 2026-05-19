import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type {
  SyncCard,
  SyncDeck,
  SyncPushRequest,
} from '@/types/schemas';
import { awardXp } from './xp.service';

/**
 * ============================================================
 * SYNC ENGINE — Last-Write-Wins (LWW)
 * ============================================================
 *
 * Nguyên tắc:
 * 1. Client gửi PUSH với mọi changes (decks/cards/reviewLogs) từ lần sync trước.
 *    - Mỗi record có updatedAt. Server so sánh với row hiện tại:
 *      + Client newer → ghi đè (winner).
 *      + Server newer → giữ nguyên, trả về row server cho client (conflict).
 *    - Record chưa tồn tại → insert.
 *    - deletedAt != null → soft delete (set deletedAt ở server).
 *
 * 2. Client gọi PULL với `since` = lastSyncAt local.
 *    - Server trả về mọi row có updatedAt > since của user đó.
 *    - Client apply về SQLite (insert nếu chưa có, update nếu có).
 *
 * 3. ReviewLogs là APPEND-ONLY: chỉ push, không pull, không conflict.
 *    Server bỏ qua nếu id đã tồn tại (idempotent).
 *
 * Lý do chọn LWW:
 * - Use case học từ vựng: user hiếm khi sửa cùng deck trên 2 thiết bị cùng lúc.
 * - LWW đơn giản, không cần CRDT/OT.
 * - Trade-off: nếu thực sự conflict, mất change ở thiết bị "thua". Chấp nhận được.
 *
 * Idempotency:
 * - Client có thể retry push nhiều lần (timeout, mất sóng). Server phải idempotent.
 * - LWW tự nhiên idempotent: gửi lại cùng record updatedAt → kết quả như nhau.
 * ============================================================
 */

interface PushResult {
  syncedAt: string;
  conflicts: {
    decks: SyncDeck[];
    cards: SyncCard[];
  };
}

export async function pushChanges(
  userId: string,
  payload: SyncPushRequest
): Promise<PushResult> {
  const conflictDecks: SyncDeck[] = [];
  const conflictCards: SyncCard[] = [];
  const newlyInsertedLogs: Array<{ id: string; cardId: string; rating: number }> = [];

  // Wrap trong transaction để all-or-nothing
  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // ---- DECKS ----
    for (const incoming of payload.decks) {
      const existing = await tx.deck.findUnique({ where: { id: incoming.id } });

      if (!existing) {
        // INSERT — nhưng chỉ nếu user là owner (id chưa tồn tại nên không có conflict)
        await tx.deck.create({
          data: {
            id: incoming.id,
            userId,
            name: incoming.name,
            description: incoming.description,
            language: incoming.language,
            createdAt: new Date(incoming.createdAt),
            updatedAt: new Date(incoming.updatedAt),
            deletedAt: incoming.deletedAt ? new Date(incoming.deletedAt) : null,
          },
        });
        continue;
      }

      // Authorization: deck của user khác → bỏ qua (đừng leak existence)
      if (existing.userId !== userId) {
        continue;
      }

      const serverUpdatedAt = existing.updatedAt.getTime();
      const clientUpdatedAt = new Date(incoming.updatedAt).getTime();

      if (clientUpdatedAt > serverUpdatedAt) {
        // Client wins
        await tx.deck.update({
          where: { id: incoming.id },
          data: {
            name: incoming.name,
            description: incoming.description,
            language: incoming.language,
            updatedAt: new Date(incoming.updatedAt),
            deletedAt: incoming.deletedAt ? new Date(incoming.deletedAt) : null,
            version: { increment: 1 },
          },
        });
      } else if (serverUpdatedAt > clientUpdatedAt) {
        // Server wins → trả về cho client để overwrite local
        conflictDecks.push(deckToSync(existing));
      }
      // Equal → no-op (idempotent retry)
    }

    // ---- CARDS ----
    for (const incoming of payload.cards) {
      const existing = await tx.card.findUnique({ where: { id: incoming.id } });

      if (!existing) {
        // Cần verify deck tồn tại và thuộc user (FK + auth)
        const deck = await tx.deck.findUnique({
          where: { id: incoming.deckId },
          select: { userId: true },
        });
        if (!deck || deck.userId !== userId) continue;

        await tx.card.create({
          data: {
            id: incoming.id,
            deckId: incoming.deckId,
            userId,
            word: incoming.word,
            meaning: incoming.meaning,
            pronunciation: incoming.pronunciation,
            exampleSentence: incoming.exampleSentence,
            exampleTranslation: incoming.exampleTranslation,
            imageUrl: incoming.imageUrl,
            easeFactor: incoming.easeFactor,
            interval: incoming.interval,
            repetitions: incoming.repetitions,
            nextReviewAt: new Date(incoming.nextReviewAt),
            lastReviewedAt: incoming.lastReviewedAt ? new Date(incoming.lastReviewedAt) : null,
            createdAt: new Date(incoming.createdAt),
            updatedAt: new Date(incoming.updatedAt),
            deletedAt: incoming.deletedAt ? new Date(incoming.deletedAt) : null,
          },
        });
        continue;
      }

      if (existing.userId !== userId) continue;

      const serverUpdatedAt = existing.updatedAt.getTime();
      const clientUpdatedAt = new Date(incoming.updatedAt).getTime();

      if (clientUpdatedAt > serverUpdatedAt) {
        await tx.card.update({
          where: { id: incoming.id },
          data: {
            word: incoming.word,
            meaning: incoming.meaning,
            pronunciation: incoming.pronunciation,
            exampleSentence: incoming.exampleSentence,
            exampleTranslation: incoming.exampleTranslation,
            imageUrl: incoming.imageUrl,
            easeFactor: incoming.easeFactor,
            interval: incoming.interval,
            repetitions: incoming.repetitions,
            nextReviewAt: new Date(incoming.nextReviewAt),
            lastReviewedAt: incoming.lastReviewedAt ? new Date(incoming.lastReviewedAt) : null,
            updatedAt: new Date(incoming.updatedAt),
            deletedAt: incoming.deletedAt ? new Date(incoming.deletedAt) : null,
            version: { increment: 1 },
          },
        });
      } else if (serverUpdatedAt > clientUpdatedAt) {
        conflictCards.push(cardToSync(existing));
      }
    }

    // ---- REVIEW LOGS (append-only, idempotent) ----
    for (const log of payload.reviewLogs) {
      const existing = await tx.reviewLog.findUnique({ where: { id: log.id } });
      if (existing) continue; // idempotent

      // Verify card thuộc user
      const card = await tx.card.findUnique({
        where: { id: log.cardId },
        select: { userId: true },
      });
      if (!card || card.userId !== userId) continue;

      await tx.reviewLog.create({
        data: {
          id: log.id,
          cardId: log.cardId,
          userId,
          rating: log.rating,
          reviewedAt: new Date(log.reviewedAt),
          intervalBefore: log.intervalBefore,
          intervalAfter: log.intervalAfter,
        },
      });

      // *** PHASE G1.A: track để award XP sau transaction ***
      newlyInsertedLogs.push({ id: log.id, cardId: log.cardId, rating: log.rating });
    }
  });

  // Phase G1.A: Award XP cho các reviews mới (ngoài transaction để awardXp có tx riêng)
  for (const log of newlyInsertedLogs) {
    try {
      const action = log.rating >= 3 ? 'REVIEW_CORRECT' : 'REVIEW_WRONG';
      await awardXp({
        userId,
        action,
        refId: log.id,
        refType: 'review_log',
        meta: { cardId: log.cardId, rating: log.rating },
      });
    } catch (err) {
      console.warn('[Sync] Award XP failed:', (err as Error).message);
    }
  }

  return {
    syncedAt: new Date().toISOString(),
    conflicts: { decks: conflictDecks, cards: conflictCards },
  };
}

export async function pullChanges(
  userId: string,
  since?: string
): Promise<{ syncedAt: string; decks: SyncDeck[]; cards: SyncCard[] }> {
  const sinceDate = since ? new Date(since) : new Date(0);

  // syncedAt phải lấy TRƯỚC khi query để tránh miss row ghi giữa lúc query
  const syncedAt = new Date().toISOString();

  const [decks, cards] = await Promise.all([
    prisma.deck.findMany({
      where: { userId, updatedAt: { gt: sinceDate } },
      orderBy: { updatedAt: 'asc' },
    }),
    prisma.card.findMany({
      where: { userId, updatedAt: { gt: sinceDate } },
      orderBy: { updatedAt: 'asc' },
    }),
  ]);

  return {
    syncedAt,
    decks: decks.map(deckToSync),
    cards: cards.map(cardToSync),
  };
}

// ============================================================
// Mappers: Prisma model → wire format (ISO string dates)
// ============================================================

function deckToSync(d: {
  id: string;
  name: string;
  description: string | null;
  language: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}): SyncDeck {
  return {
    id: d.id,
    name: d.name,
    description: d.description,
    language: d.language,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
    deletedAt: d.deletedAt?.toISOString() ?? null,
  };
}

function cardToSync(c: {
  id: string;
  deckId: string;
  word: string;
  meaning: string;
  pronunciation: string | null;
  exampleSentence: string | null;
  exampleTranslation: string | null;
  imageUrl: string | null;
  easeFactor: number;
  interval: number;
  repetitions: number;
  nextReviewAt: Date;
  lastReviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}): SyncCard {
  return {
    id: c.id,
    deckId: c.deckId,
    word: c.word,
    meaning: c.meaning,
    pronunciation: c.pronunciation,
    exampleSentence: c.exampleSentence,
    exampleTranslation: c.exampleTranslation,
    imageUrl: c.imageUrl,
    easeFactor: c.easeFactor,
    interval: c.interval,
    repetitions: c.repetitions,
    nextReviewAt: c.nextReviewAt.toISOString(),
    lastReviewedAt: c.lastReviewedAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    deletedAt: c.deletedAt?.toISOString() ?? null,
  };
}
