import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import type { AuthenticatedUser } from '../types/express.js';
import { AppError } from '../utils/errors.js';

interface JwtClaims extends AuthenticatedUser {
  sub?: string;
  iat?: number;
  exp?: number;
}

export function signAccessToken(user: AuthenticatedUser): string {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      desk: user.desk,
    },
    env.JWT_SECRET,
    {
      subject: user.id,
      expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    }
  );
}

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next(new AppError(401, 'UNAUTHORIZED', 'Missing or malformed Authorization Bearer token.'));
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    next(new AppError(401, 'UNAUTHORIZED', 'Empty Bearer token.'));
    return;
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtClaims;
    req.user = {
      id: decoded.id ?? decoded.sub ?? '',
      email: decoded.email,
      name: decoded.name,
      role: decoded.role,
      desk: decoded.desk,
    };

    if (!req.user.id || !req.user.email || !req.user.role) {
      next(new AppError(401, 'UNAUTHORIZED', 'Invalid token payload claims.'));
      return;
    }

    next();
  } catch {
    next(new AppError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token.'));
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(
        new AppError(
          403,
          'FORBIDDEN',
          `Role "${req.user.role}" does not have permission for this operation.`
        )
      );
      return;
    }

    next();
  };
}
