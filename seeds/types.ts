/**
 * Lesson content types — dùng cho seed data + runtime validation.
 *
 * Lưu ý: TypeScript types KHÔNG ép schema ở runtime. App layer phải
 * validate exercise.content shape khi nhận từ DB (qua zod hoặc manual).
 */

export type ExerciseType = 'vocabulary' | 'multiple_choice' | 'fill_blank';

// ============================================================
// EXERCISE CONTENT SHAPES
// ============================================================

export interface VocabularyContent {
  word: string;                  // "hello"
  meaning: string;               // "xin chào"
  pronunciation?: string;        // "/həˈloʊ/"
  exampleSentence?: string;      // "Hello, how are you?"
  exampleTranslation?: string;   // "Xin chào, bạn khỏe không?"
  imageEmoji?: string;           // '👋' để minh họa
}

export interface MultipleChoiceContent {
  question: string;              // "What does 'hello' mean?"
  questionVi?: string;           // "Từ 'hello' nghĩa là gì?" (optional bản dịch)
  options: string[];             // ["Xin chào", "Tạm biệt", "Cảm ơn", "Xin lỗi"]
  correctIndex: number;          // 0
  explanation?: string;          // "Hello dùng để chào ai đó khi gặp mặt."
}

export interface FillBlankContent {
  sentence: string;              // "_____, my name is John."
  // Multiple accept để linh hoạt: ["Hello", "Hi"]
  correctAnswers: string[];
  hint?: string;                 // "Lời chào thân thiện"
  translation?: string;          // "______, tôi tên là John."
  // Optional: nếu chỉ 1 chỗ trống và muốn pre-fill prefix/suffix
  prefix?: string;
  suffix?: string;
}

// ============================================================
// SEED DATA TYPES
// ============================================================

export interface SeedExercise {
  id: string;
  type: ExerciseType;
  content: VocabularyContent | MultipleChoiceContent | FillBlankContent;
  pointsCorrect?: number;
}

export interface SeedLesson {
  id: string;
  title: string;
  description?: string;
  sortOrder: number;
  estimatedMinutes?: number;
  xpReward?: number;
  exercises: SeedExercise[];
}

export interface SeedUnit {
  id: string;
  title: string;
  description?: string;
  icon?: string;
  sortOrder: number;
  lessons: SeedLesson[];
}

export interface SeedCourse {
  id: string;
  level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
  title: string;
  description?: string;
  sortOrder: number;
  units: SeedUnit[];
}
