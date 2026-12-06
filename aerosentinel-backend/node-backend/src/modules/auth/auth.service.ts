import bcrypt from 'bcryptjs';
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import { signAccessToken } from '../../middleware/auth.js';
import { AppError } from '../../utils/errors.js';
import type { LoginInput, RegisterInput } from './auth.schema.js';

export interface SafeUserDto {
  id: string;
  name: string;
  email: string;
  role: 'administrator' | 'operator';
  desk: string;
  avatarUrl: string | null;
}

function toSafeUser(user: {
  id: string;
  name: string;
  email: string;
  role: 'administrator' | 'operator';
  desk: string;
  avatarUrl: string | null;
}): SafeUserDto {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    desk: user.desk,
    avatarUrl: user.avatarUrl,
  };
}

export async function registerUser(input: RegisterInput, requesterRole?: string) {
  if (!env.ALLOW_PUBLIC_REGISTER && requesterRole !== 'administrator') {
    throw new AppError(
      403,
      'REGISTRATION_DISABLED',
      'Public self-registration is disabled. Contact an administrator.'
    );
  }

  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new AppError(409, 'EMAIL_EXISTS', `User with email "${input.email}" already exists.`);
  }

  const passwordHash = await bcrypt.hash(input.password, 10);
  const created = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash,
      role: input.role,
      desk: input.desk,
    },
  });

  const safeUser = toSafeUser(created);
  const token = signAccessToken(safeUser);

  return {
    user: safeUser,
    token,
    expiresIn: env.JWT_EXPIRES_IN,
  };
}

export async function loginUser(input: LoginInput) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const safeUser = toSafeUser(user);
  const token = signAccessToken(safeUser);

  return {
    user: safeUser,
    token,
    expiresIn: env.JWT_EXPIRES_IN,
  };
}

export async function getAuthenticatedProfile(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Authenticated user account no longer exists.');
  }
  return { user: toSafeUser(user) };
}
