/**
 * Seed script — import lesson content vào DB.
 *
 * Usage:
 *   npm run seed-lessons
 *
 * Behavior:
 * - Idempotent: chạy nhiều lần OK. Existing rows được UPDATE, missing rows được INSERT.
 * - Không xóa lessons cũ (tránh data loss). Nếu muốn xóa cứng, dùng db:reset.
 * - User progress KHÔNG bị ảnh hưởng (cascade trên Lesson nếu Lesson bị xóa thật).
 */

import { PrismaClient } from '@prisma/client';
import { courseA1Greetings } from './a1-greetings';
import type { SeedCourse } from './types';

const prisma = new PrismaClient();

const ALL_COURSES: SeedCourse[] = [
  courseA1Greetings,
  // Sau này thêm: courseA2, courseB1, ...
];

async function seedCourse(course: SeedCourse): Promise<void> {
  console.log(`\n📘 Seeding course: ${course.id} (${course.level})`);

  // Course
  await prisma.course.upsert({
    where: { id: course.id },
    create: {
      id: course.id,
      level: course.level,
      title: course.title,
      description: course.description,
      sortOrder: course.sortOrder,
    },
    update: {
      title: course.title,
      description: course.description,
      sortOrder: course.sortOrder,
    },
  });

  for (const unit of course.units) {
    console.log(`  📁 Unit: ${unit.title}`);

    await prisma.unit.upsert({
      where: { id: unit.id },
      create: {
        id: unit.id,
        courseId: course.id,
        title: unit.title,
        description: unit.description,
        icon: unit.icon,
        sortOrder: unit.sortOrder,
      },
      update: {
        courseId: course.id,
        title: unit.title,
        description: unit.description,
        icon: unit.icon,
        sortOrder: unit.sortOrder,
      },
    });

    for (const lesson of unit.lessons) {
      console.log(`    📄 Lesson ${lesson.sortOrder}: ${lesson.title}`);

      await prisma.lesson.upsert({
        where: { id: lesson.id },
        create: {
          id: lesson.id,
          unitId: unit.id,
          title: lesson.title,
          description: lesson.description,
          sortOrder: lesson.sortOrder,
          estimatedMinutes: lesson.estimatedMinutes ?? 5,
          xpReward: lesson.xpReward ?? 50,
        },
        update: {
          unitId: unit.id,
          title: lesson.title,
          description: lesson.description,
          sortOrder: lesson.sortOrder,
          estimatedMinutes: lesson.estimatedMinutes ?? 5,
          xpReward: lesson.xpReward ?? 50,
        },
      });

      // Xóa exercises cũ, replace bằng exercises mới
      // Vì exercise content có thể đổi shape, dễ nhất là xóa hết và create lại.
      // Không có FK cascade với user data (exercises không có user-specific data).
      await prisma.exercise.deleteMany({ where: { lessonId: lesson.id } });

      for (const exercise of lesson.exercises) {
        await prisma.exercise.create({
          data: {
            id: exercise.id,
            lessonId: lesson.id,
            type: exercise.type,
            sortOrder: lesson.exercises.indexOf(exercise) + 1,
            content: exercise.content as never, // Prisma Json
            pointsCorrect: exercise.pointsCorrect ?? 5,
          },
        });
      }

      console.log(`      → ${lesson.exercises.length} exercises`);
    }
  }
}

async function main(): Promise<void> {
  console.log('🌱 Seeding lessons...\n');
  const startedAt = Date.now();

  try {
    for (const course of ALL_COURSES) {
      await seedCourse(course);
    }

    const ms = Date.now() - startedAt;
    console.log(`\n✅ Seed completed in ${ms}ms`);
  } catch (err) {
    console.error('\n❌ Seed failed:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
