import type { Request, Response } from 'express';
import { asyncHandler, AppError } from '../../utils/errors.js';
import { getAuthenticatedProfile, loginUser, registerUser } from './auth.service.js';

export const registerHandler = asyncHandler(async (req: Request, res: Response) => {
  const result = await registerUser(req.body, req.user?.role);
  res.status(201).json(result);
});

export const loginHandler = asyncHandler(async (req: Request, res: Response) => {
  const result = await loginUser(req.body);
  res.status(200).json(result);
});

export const meHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  }
  const result = await getAuthenticatedProfile(req.user.id);
  res.status(200).json(result);
});

export const logoutHandler = asyncHandler(async (_req: Request, res: Response) => {
  res.status(200).json({
    message: 'Session terminated. Discard client JWT.',
  });
});
