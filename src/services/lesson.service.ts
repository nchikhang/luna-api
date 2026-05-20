import { prisma } from '@/lib/prisma';
import { awardXp } from './xp.service';

/**
 * Lesson service.
 *
 * Concepts:
 * - Tree: course → unit → lesson (cho list view với lock state)
 * - Detail: lesson + exercises (cho lesson player)
 * - Progress: track user completion + best score
 *
 * Unlock logic (server-enforced):
 * - Lesson đầu tiên của unit luôn unlock
 * - Lesson N unlock khi lesson N-1 trong cùng unit đã complete (firstCompletedAt != null)
 * - Server check trước khi return exercises → tránh client bypass
 */

export class LessonError extends Error {
  constructor(
    message: string,
    public readonly code: 'NOT_FOUND' | 'LOCKED' | 'INVALID_SUBMISSION'
  ) {
    super(message);
    this.name = 'LessonError';
  }
}

// ============================================================
// TREE — courses + units + lessons (light, no exercises)
// ============================================================

export interface LessonTreeNode {
  id: string;
  title: string;
  description: string | null;
  sortOrder: number;
  estimatedMinutes: number;
  xpReward: number;
  // Progress
  unlocked: boolean;
  completed: boolean;
  bestScore: number | null;
}

export interface UnitTreeNode {
  id: string;
  title: string;
  description: string | null;
  icon: string | null;
  sortOrder: number;
  lessons: LessonTreeNode[];
  // Aggregate
  completedCount: number;
  totalCount: number;
}

export interface CourseTreeNode {
  id: string;
  level: string;
  title: string;
  description: string | null;
  sortOrder: number;
  units: UnitTreeNode[];
}

export async function getLessonTree(userId: string): Promise<CourseTreeNode[]> {
  const courses = await prisma.course.findMany({
    orderBy: { sortOrder: 'asc' },
    include: {
      units: {
        orderBy: { sortOrder: 'asc' },
        include: {
          lessons: {
            orderBy: { sortOrder: 'asc' },
            select: {
              id: true,
              title: true,
              description: true,
              sortOrder: true,
              estimatedMinutes: true,
              xpReward: true,
            },
          },
        },
      },
    },
  });

  // Load user progress 1 lần để map vào tree
  const progresses = await prisma.lessonProgress.findMany({
    where: { userId },
    select: {
      lessonId: true,
      bestScore: true,
      firstCompletedAt: true,
    },
  });
  const progressMap = new Map(progresses.map((p) => [p.lessonId, p]));

  return courses.map((course) => ({
    id: course.id,
    level: course.level,
    title: course.title,
    description: course.description,
    sortOrder: course.sortOrder,
    units: course.units.map((unit) => {
      const lessons: LessonTreeNode[] = unit.lessons.map((lesson, idx) => {
        const prog = progressMap.get(lesson.id);
        const completed = !!prog?.firstCompletedAt;
        // Unlock logic
        let unlocked: boolean;
        if (idx === 0) {
          unlocked = true; // Lesson đầu tiên luôn unlock
        } else {
          // Check lesson trước có complete chưa
          const prevLesson = unit.lessons[idx - 1];
          const prevProg = progressMap.get(prevLesson.id);
          unlocked = !!prevProg?.firstCompletedAt;
        }

        return {
          id: lesson.id,
          title: lesson.title,
          description: lesson.description,
          sortOrder: lesson.sortOrder,
          estimatedMinutes: lesson.estimatedMinutes,
          xpReward: lesson.xpReward,
          unlocked,
          completed,
          bestScore: prog?.bestScore ?? null,
        };
      });

      const completedCount = lessons.filter((l) => l.completed).length;
      return {
        id: unit.id,
        title: unit.title,
        description: unit.description,
        icon: unit.icon,
        sortOrder: unit.sortOrder,
        lessons,
        completedCount,
        totalCount: lessons.length,
      };
    }),
  }));
}

// ============================================================
// DETAIL — get lesson với exercises, check unlock
// ============================================================

export interface LessonDetailResponse {
  id: string;
  title: string;
  description: string | null;
  unitId: string;
  estimatedMinutes: number;
  xpReward: number;
  exercises: Array<{
    id: string;
    type: string;
    sortOrder: number;
    content: unknown; // JSON shape tùy type
    pointsCorrect: number;
  }>;
}

export async function getLessonDetail(
  userId: string,
  lessonId: string
): Promise<LessonDetailResponse> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: {
      exercises: { orderBy: { sortOrder: 'asc' } },
      unit: {
        include: {
          lessons: {
            orderBy: { sortOrder: 'asc' },
            select: { id: true, sortOrder: true },
          },
        },
      },
    },
  });

  if (!lesson) throw new LessonError('Lesson not found', 'NOT_FOUND');

  // Check unlock
  const lessonIdx = lesson.unit.lessons.findIndex((l) => l.id === lessonId);
  if (lessonIdx > 0) {
    const prevLessonId = lesson.unit.lessons[lessonIdx - 1].id;
    const prevProg = await prisma.lessonProgress.findUnique({
      where: { userId_lessonId: { userId, lessonId: prevLessonId } },
    });
    if (!prevProg?.firstCompletedAt) {
      throw new LessonError('Phải hoàn thành lesson trước', 'LOCKED');
    }
  }

  return {
    id: lesson.id,
    title: lesson.title,
    description: lesson.description,
    unitId: lesson.unitId,
    estimatedMinutes: lesson.estimatedMinutes,
    xpReward: lesson.xpReward,
    exercises: lesson.exercises.map((e) => ({
      id: e.id,
      type: e.type,
      sortOrder: e.sortOrder,
      content: e.content,
      pointsCorrect: e.pointsCorrect,
    })),
  };
}

// ============================================================
// COMPLETE — user submit kết quả, award XP, update progress
// ============================================================

export interface CompleteLessonInput {
  results: Array<{
    exerciseId: string;
    correct: boolean;
    userAnswer?: string;
  }>;
}

export interface CompleteLessonResponse {
  score: number;        // 0-100
  passed: boolean;
  perfect: boolean;
  xpEarned: number;
  newBest: boolean;     // Score này > bestScore cũ?
  firstTime: boolean;   // Lần đầu pass lesson này?
  totalXp: number;
  level: number;
  levelUp: boolean;
  newBadges: unknown[]; // pass through từ awardXp
}

const PASS_THRESHOLD = 80; // 80% pass

export async function completeLesson(
  userId: string,
  lessonId: string,
  input: CompleteLessonInput
): Promise<CompleteLessonResponse> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: { exercises: true },
  });
  if (!lesson) throw new LessonError('Lesson not found', 'NOT_FOUND');

  // Validate results
  if (input.results.length === 0) {
    throw new LessonError('Phải có ít nhất 1 kết quả', 'INVALID_SUBMISSION');
  }

  // Validate exercise IDs thuộc lesson này
  const validIds = new Set(lesson.exercises.map((e) => e.id));
  for (const r of input.results) {
    if (!validIds.has(r.exerciseId)) {
      throw new LessonError(`Exercise ${r.exerciseId} không thuộc lesson`, 'INVALID_SUBMISSION');
    }
  }

  // Compute score
  const correctCount = input.results.filter((r) => r.correct).length;
  const totalCount = input.results.length;
  const score = Math.round((correctCount / totalCount) * 100);
  const passed = score >= PASS_THRESHOLD;
  const perfect = score === 100;

  // Get current progress
  const existing = await prisma.lessonProgress.findUnique({
    where: { userId_lessonId: { userId, lessonId } },
  });
  const firstTime = !existing?.firstCompletedAt && passed;
  const newBest = passed && (!existing?.bestScore || score > existing.bestScore);

  // Upsert progress
  await prisma.lessonProgress.upsert({
    where: { userId_lessonId: { userId, lessonId } },
    create: {
      userId,
      lessonId,
      attempts: 1,
      bestScore: passed ? score : null,
      firstCompletedAt: passed ? new Date() : null,
      lastCompletedAt: passed ? new Date() : null,
      lastResults: input.results as never,
    },
    update: {
      attempts: { increment: 1 },
      bestScore: newBest ? score : existing?.bestScore,
      firstCompletedAt: existing?.firstCompletedAt ?? (passed ? new Date() : null),
      lastCompletedAt: passed ? new Date() : existing?.lastCompletedAt,
      lastResults: input.results as never,
    },
  });

  // Award XP (chỉ khi pass; perfect bonus)
  let xpEarned = 0;
  let xpResult = {
    totalXp: 0,
    level: 1,
    levelUp: false,
    newBadges: [] as unknown[],
  };

  if (passed) {
    const baseXp = lesson.xpReward;
    const perfectBonus = perfect ? 20 : 0;
    // Refund: nếu không phải first time, chỉ award 50% (replay)
    const multiplier = firstTime ? 1 : 0.5;
    const totalPoints = Math.round((baseXp + perfectBonus) * multiplier);

    // awardXp dùng custom action (chưa có trong XP_REWARDS) → bypass:
    // Tạo xp event trực tiếp + recompute stats sau.
    // Đơn giản hơn: chạy awardXp với LESSON_COMPLETED action (đã có trong reg).
    // Với perfect bonus: gọi thêm 1 awardXp với custom action.
    //
    // Để đơn giản, tạm dùng LESSON_COMPLETED single shot.
    // refId = lessonId + attempt để first-time và replay khác nhau.

    const refId = firstTime
      ? `lesson_first_${lessonId}`
      : `lesson_replay_${lessonId}_${Date.now()}`;

    try {
      const result = await awardXp({
        userId,
        action: 'LESSON_COMPLETED',
        refId,
        refType: 'lesson',
        meta: { lessonId, score, perfect, firstTime },
        customPoints: totalPoints,
      });

      xpEarned = result.pointsAwarded;
      xpResult = {
        totalXp: result.totalXp,
        level: result.level,
        levelUp: result.levelUp,
        newBadges: result.newBadges ?? [],
      };
    } catch (err) {
      console.warn('[Lesson] Award XP failed:', (err as Error).message);
    }
  }

  return {
    score,
    passed,
    perfect,
    xpEarned,
    newBest,
    firstTime,
    totalXp: xpResult.totalXp,
    level: xpResult.level,
    levelUp: xpResult.levelUp,
    newBadges: xpResult.newBadges,
  };
}
