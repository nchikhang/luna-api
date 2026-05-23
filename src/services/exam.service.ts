/**
 * Exam service — CRUD + business logic.
 */

import { prisma } from '@/lib/prisma';
import type { ParsedExam, ParsedQuestion } from './exam-parser.service';

// ============================================================
// TYPES
// ============================================================
export type CreateExamInput = ParsedExam & {
  uploadedBy: string;
  sourceFileName?: string;
};

export type SubmitAttemptInput = {
  attemptId: string;
  userId: string;
  answers: Array<{ questionId: string; selectedAnswer: 'A' | 'B' | 'C' | 'D' | null }>;
};

// ============================================================
// CREATE EXAM (từ parsed JSON, có thể đã edit bởi admin)
// ============================================================
export async function createExamFromParsed(input: CreateExamInput) {
  // Validate basics
  if (!input.title || input.questions.length === 0) {
    throw new Error('Exam title và questions không được rỗng');
  }

  // Filter invalid questions (no correctAnswer)
  const validQuestions = input.questions.filter((q) => q.correctAnswer);
  if (validQuestions.length === 0) {
    throw new Error('Không có câu hỏi nào có đáp án — exam không thể tạo');
  }

  // Create transaction
  return await prisma.$transaction(async (tx) => {
    // 1. Create exam
    const exam = await tx.exam.create({
      data: {
        title: input.title,
        subject: input.subject || null,
        grade: input.grade || null,
        examCode: input.examCode || null,
        instructions: input.instructions || null,
        totalQuestions: validQuestions.length,
        uploadedBy: input.uploadedBy,
        sourceFileName: input.sourceFileName || null,
        status: 'draft', // mặc định draft, admin phải publish manually
      },
    });

    // 2. Create sections
    for (let i = 0; i < input.sections.length; i++) {
      const s = input.sections[i];
      await tx.section.create({
        data: {
          examId: exam.id,
          title: s.title,
          context: s.context || null,
          sortOrder: i,
          startQNum: s.questionRange[0],
          endQNum: s.questionRange[1],
        },
      });
    }

    // 3. Create questions + options
    for (const q of validQuestions) {
      // Find which section this question belongs to
      const section = await tx.section.findFirst({
        where: {
          examId: exam.id,
          startQNum: { lte: q.number },
          endQNum: { gte: q.number },
        },
      });

      const question = await tx.question.create({
        data: {
          examId: exam.id,
          number: q.number,
          text: q.text || `Câu ${q.number}`, // fallback nếu rỗng
          correctAnswer: q.correctAnswer!,
          sectionId: section?.id || null,
        },
      });

      // Create options
      for (const opt of q.options) {
        await tx.option.create({
          data: {
            questionId: question.id,
            letter: opt.letter,
            text: opt.text,
          },
        });
      }
    }

    return exam;
  });
}

// ============================================================
// LIST EXAMS (user view - only published)
// ============================================================
export async function listExamsForUser(userId: string) {
  const exams = await prisma.exam.findMany({
    where: { status: 'published' },
    select: {
      id: true,
      title: true,
      subject: true,
      grade: true,
      totalQuestions: true,
      publishedAt: true,
      _count: { select: { attempts: { where: { userId, status: 'submitted' } } } },
    },
    orderBy: { publishedAt: 'desc' },
  });

  // For each exam, find user's best score
  const result = await Promise.all(
    exams.map(async (e) => {
      const bestAttempt = await prisma.examAttempt.findFirst({
        where: { examId: e.id, userId, status: 'submitted' },
        orderBy: { score: 'desc' },
        select: { score: true, totalQuestions: true, submittedAt: true },
      });
      return {
        id: e.id,
        title: e.title,
        subject: e.subject,
        grade: e.grade,
        totalQuestions: e.totalQuestions,
        publishedAt: e.publishedAt,
        attemptsCount: e._count.attempts,
        bestScore: bestAttempt?.score ?? null,
        bestScorePercentage: bestAttempt
          ? Math.round((bestAttempt.score! / bestAttempt.totalQuestions) * 100)
          : null,
      };
    })
  );

  return result;
}

// ============================================================
// LIST EXAMS (admin view - all statuses)
// ============================================================
export async function listExamsForAdmin() {
  return await prisma.exam.findMany({
    select: {
      id: true,
      title: true,
      subject: true,
      grade: true,
      status: true,
      totalQuestions: true,
      createdAt: true,
      uploader: { select: { id: true, displayName: true } },
      _count: { select: { attempts: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

// ============================================================
// GET EXAM DETAIL (for user - WITHOUT correct answers)
// ============================================================
export async function getExamForUser(examId: string) {
  const exam = await prisma.exam.findFirst({
    where: { id: examId, status: 'published' },
    include: {
      sections: { orderBy: { sortOrder: 'asc' } },
      questions: {
        orderBy: { number: 'asc' },
        select: {
          id: true,
          number: true,
          text: true,
          sectionId: true,
          options: {
            select: { id: true, letter: true, text: true },
          },
        },
      },
    },
  });

  if (!exam) return null;

  return {
    id: exam.id,
    title: exam.title,
    subject: exam.subject,
    grade: exam.grade,
    instructions: exam.instructions,
    totalQuestions: exam.totalQuestions,
    showAnswersAfterSubmit: exam.showAnswersAfterSubmit,
    sections: exam.sections.map((s) => ({
      id: s.id,
      title: s.title,
      context: s.context,
      startQNum: s.startQNum,
      endQNum: s.endQNum,
    })),
    questions: exam.questions.map((q) => ({
      id: q.id,
      number: q.number,
      text: q.text,
      sectionId: q.sectionId,
      options: q.options,
    })),
  };
}

// ============================================================
// GET EXAM DETAIL (for admin - WITH correct answers)
// ============================================================
export async function getExamForAdmin(examId: string) {
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      sections: { orderBy: { sortOrder: 'asc' } },
      questions: {
        orderBy: { number: 'asc' },
        include: { options: true },
      },
    },
  });

  return exam;
}

// ============================================================
// PUBLISH / UNPUBLISH
// ============================================================
export async function publishExam(examId: string) {
  return await prisma.exam.update({
    where: { id: examId },
    data: { status: 'published', publishedAt: new Date() },
  });
}

export async function unpublishExam(examId: string) {
  return await prisma.exam.update({
    where: { id: examId },
    data: { status: 'archived' },
  });
}

export async function deleteExam(examId: string) {
  // Cascade delete sẽ xóa sections, questions, options, attempts, answers
  return await prisma.exam.delete({ where: { id: examId } });
}

// ============================================================
// UPDATE EXAM (admin edits metadata + config)
// ============================================================
export type UpdateExamInput = {
  title?: string;
  subject?: string;
  grade?: string;
  instructions?: string;
  showAnswersAfterSubmit?: boolean;
};

export async function updateExam(examId: string, input: UpdateExamInput) {
  return await prisma.exam.update({
    where: { id: examId },
    data: {
      ...(input.title !== undefined && { title: input.title }),
      ...(input.subject !== undefined && { subject: input.subject }),
      ...(input.grade !== undefined && { grade: input.grade }),
      ...(input.instructions !== undefined && { instructions: input.instructions }),
      ...(input.showAnswersAfterSubmit !== undefined && {
        showAnswersAfterSubmit: input.showAnswersAfterSubmit,
      }),
    },
  });
}

// ============================================================
// UPDATE QUESTION (admin edits text/correctAnswer/options)
// ============================================================
export type UpdateQuestionInput = {
  text?: string;
  correctAnswer?: 'A' | 'B' | 'C' | 'D';
  options?: Array<{ letter: 'A' | 'B' | 'C' | 'D'; text: string }>;
  explanation?: string;
};

export async function updateQuestion(questionId: string, input: UpdateQuestionInput) {
  return await prisma.$transaction(async (tx) => {
    const question = await tx.question.update({
      where: { id: questionId },
      data: {
        ...(input.text !== undefined && { text: input.text }),
        ...(input.correctAnswer !== undefined && { correctAnswer: input.correctAnswer }),
        ...(input.explanation !== undefined && { explanation: input.explanation }),
      },
    });

    if (input.options) {
      // Delete existing options + recreate
      await tx.option.deleteMany({ where: { questionId } });
      for (const opt of input.options) {
        await tx.option.create({
          data: { questionId, letter: opt.letter, text: opt.text },
        });
      }
    }

    return question;
  });
}

// ============================================================
// ATTEMPT - START
// ============================================================
export async function startAttempt(examId: string, userId: string) {
  // Check exam exists + published
  const exam = await prisma.exam.findFirst({
    where: { id: examId, status: 'published' },
    select: { id: true, totalQuestions: true },
  });
  if (!exam) {
    throw new Error('Exam không tồn tại hoặc chưa publish');
  }

  // Optional: kiểm tra có in-progress attempt chưa, nếu có thì return luôn
  const existing = await prisma.examAttempt.findFirst({
    where: { examId, userId, status: 'in_progress' },
  });
  if (existing) return existing;

  return await prisma.examAttempt.create({
    data: {
      examId,
      userId,
      totalQuestions: exam.totalQuestions,
      status: 'in_progress',
    },
  });
}

// ============================================================
// ATTEMPT - SUBMIT
// ============================================================
export async function submitAttempt(input: SubmitAttemptInput) {
  const { attemptId, userId, answers } = input;

  return await prisma.$transaction(async (tx) => {
    // 1. Verify attempt belongs to user + is in_progress
    const attempt = await tx.examAttempt.findFirst({
      where: { id: attemptId, userId },
      include: {
        exam: {
          include: {
            questions: { select: { id: true, correctAnswer: true } },
          },
        },
      },
    });
    if (!attempt) throw new Error('Attempt không tồn tại');
    if (attempt.status === 'submitted') {
      throw new Error('Attempt đã submit');
    }

    // 2. Calculate score
    const correctMap = new Map(attempt.exam.questions.map((q) => [q.id, q.correctAnswer]));
    let correctCount = 0;

    for (const ans of answers) {
      const correct = correctMap.get(ans.questionId);
      if (!correct) continue;

      const isCorrect =
        ans.selectedAnswer !== null && ans.selectedAnswer === correct;
      if (isCorrect) correctCount++;

      // Upsert AttemptAnswer
      await tx.attemptAnswer.upsert({
        where: {
          attemptId_questionId: {
            attemptId,
            questionId: ans.questionId,
          },
        },
        update: {
          selectedAnswer: ans.selectedAnswer,
          isCorrect,
        },
        create: {
          attemptId,
          questionId: ans.questionId,
          selectedAnswer: ans.selectedAnswer,
          isCorrect,
        },
      });
    }

    // 3. Update attempt với score
    const updated = await tx.examAttempt.update({
      where: { id: attemptId },
      data: {
        status: 'submitted',
        score: correctCount,
        correctCount,
        submittedAt: new Date(),
      },
    });

    return {
      attemptId,
      score: correctCount,
      totalQuestions: attempt.totalQuestions,
      percentage: Math.round((correctCount / attempt.totalQuestions) * 100),
      submittedAt: updated.submittedAt,
    };
  });
}

// ============================================================
// GET ATTEMPT DETAIL (with answers nếu exam config cho phép)
// ============================================================
export async function getAttemptDetail(attemptId: string, userId: string) {
  const attempt = await prisma.examAttempt.findFirst({
    where: { id: attemptId, userId },
    include: {
      exam: {
        select: {
          id: true,
          title: true,
          showAnswersAfterSubmit: true,
        },
      },
      answers: {
        include: {
          question: {
            include: { options: true },
          },
        },
      },
    },
  });

  if (!attempt) return null;

  const showAnswers =
    attempt.status === 'submitted' && attempt.exam.showAnswersAfterSubmit;

  return {
    id: attempt.id,
    examId: attempt.examId,
    examTitle: attempt.exam.title,
    status: attempt.status,
    score: attempt.score,
    correctCount: attempt.correctCount,
    totalQuestions: attempt.totalQuestions,
    percentage: attempt.score
      ? Math.round((attempt.score / attempt.totalQuestions) * 100)
      : null,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    answers: attempt.answers.map((a) => ({
      questionId: a.questionId,
      questionNumber: a.question.number,
      questionText: a.question.text,
      options: a.question.options.map((o) => ({ letter: o.letter, text: o.text })),
      selectedAnswer: a.selectedAnswer,
      correctAnswer: showAnswers ? a.question.correctAnswer : null,
      isCorrect: showAnswers ? a.isCorrect : null,
    })),
  };
}

// ============================================================
// GET USER'S EXAM HISTORY
// ============================================================
export async function getUserExamHistory(userId: string) {
  const attempts = await prisma.examAttempt.findMany({
    where: { userId },
    include: {
      exam: { select: { id: true, title: true, subject: true, grade: true } },
    },
    orderBy: { startedAt: 'desc' },
    take: 50,
  });

  return attempts.map((a) => ({
    attemptId: a.id,
    examId: a.examId,
    examTitle: a.exam.title,
    examSubject: a.exam.subject,
    examGrade: a.exam.grade,
    status: a.status,
    score: a.score,
    totalQuestions: a.totalQuestions,
    percentage: a.score
      ? Math.round((a.score / a.totalQuestions) * 100)
      : null,
    startedAt: a.startedAt,
    submittedAt: a.submittedAt,
  }));
}
