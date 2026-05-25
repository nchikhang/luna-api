import bcrypt from 'bcryptjs';
import type { FastifyInstance } from 'fastify';
import { prisma } from '@/lib/prisma';
import type { CEFRLevel, UserPublic } from '@/types/schemas';

const BCRYPT_ROUNDS = 12;

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly code: 'EMAIL_IN_USE' | 'INVALID_CREDENTIALS' | 'NOT_FOUND'
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

interface UserRecord {
  id: string;
  email: string;
  displayName: string;
  level: string;
  role: 'user' | 'admin';
  createdAt: Date;
}

function toPublic(u: UserRecord): UserPublic {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    level: u.level as CEFRLevel,
    role: u.role,
    createdAt: u.createdAt.toISOString(),
  };
}

export async function register(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<UserPublic> {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) throw new AuthError('Email đã được sử dụng', 'EMAIL_IN_USE');

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const user = await prisma.user.create({
    data: {
      email: input.email,
      passwordHash,
      displayName: input.displayName,
    },
  });

  return toPublic(user);
}

export async function login(input: {
  email: string;
  password: string;
}): Promise<UserPublic> {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user) throw new AuthError('Email hoặc mật khẩu sai', 'INVALID_CREDENTIALS');

  const ok = await bcrypt.compare(input.password, user.passwordHash);
  if (!ok) throw new AuthError('Email hoặc mật khẩu sai', 'INVALID_CREDENTIALS');

  return toPublic(user);
}

export async function getUserById(id: string): Promise<UserPublic> {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new AuthError('User not found', 'NOT_FOUND');
  return toPublic(user);
}

/**
 * Sign JWT cho user. Token chứa { sub: userId }.
 */
export function signToken(app: FastifyInstance, userId: string): string {
  return app.jwt.sign({ sub: userId });
}
