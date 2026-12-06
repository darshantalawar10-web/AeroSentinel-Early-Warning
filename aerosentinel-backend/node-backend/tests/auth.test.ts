import bcrypt from 'bcryptjs';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken, requireRole } from '../src/middleware/auth.js';

const mockUserFindUnique = vi.fn();
const mockUserCreate = vi.fn();

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    user: {
      findUnique: mockUserFindUnique,
      create: mockUserCreate,
    },
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
  },
  checkDatabaseConnection: vi.fn().mockResolvedValue({ connected: true, latencyMs: 1 }),
  disconnectPrisma: vi.fn(),
}));

const { createApp } = await import('../src/app.js');

describe('Stage 5 Authentication & RBAC', () => {
  const app = createApp();

  beforeEach(() => {
    mockUserFindUnique.mockReset();
    mockUserCreate.mockReset();
  });

  it('POST /api/auth/register creates a new user with hashed password and returns 201 + JWT', async () => {
    mockUserFindUnique.mockResolvedValueOnce(null);
    mockUserCreate.mockImplementationOnce(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'usr-001',
      name: data.name,
      email: data.email,
      passwordHash: data.passwordHash,
      role: data.role,
      desk: data.desk,
      avatarUrl: null,
    }));

    const res = await request(app).post('/api/auth/register').send({
      name: 'Elena Rostova',
      email: 'elena@aerosentinel.ops',
      password: 'StrongPassword123!',
      role: 'operator',
      desk: 'North Atlantic Desk',
    });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('elena@aerosentinel.ops');
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(typeof res.body.token).toBe('string');

    const createdPayload = mockUserCreate.mock.calls[0][0].data;
    expect(createdPayload.passwordHash).not.toBe('StrongPassword123!');
    expect(await bcrypt.compare('StrongPassword123!', createdPayload.passwordHash)).toBe(true);
  });

  it('POST /api/auth/register returns 409 when email already exists', async () => {
    mockUserFindUnique.mockResolvedValueOnce({ id: 'usr-existing', email: 'dup@aerosentinel.ops' });

    const res = await request(app).post('/api/auth/register').send({
      name: 'Duplicate User',
      email: 'dup@aerosentinel.ops',
      password: 'StrongPassword123!',
    });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_EXISTS');
  });

  it('POST /api/auth/register returns 400 on weak password or invalid email', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'not-an-email',
      password: '123',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/auth/login returns 200 on valid credentials and 401 on wrong password', async () => {
    const hash = await bcrypt.hash('AeroAdmin2026!', 10);
    mockUserFindUnique.mockResolvedValue({
      id: 'usr-admin',
      name: 'D. Vance',
      email: 'admin@aerosentinel.ops',
      passwordHash: hash,
      role: 'administrator',
      desk: 'Global Dispatch Center',
      avatarUrl: null,
    });

    const okRes = await request(app).post('/api/auth/login').send({
      email: 'admin@aerosentinel.ops',
      password: 'AeroAdmin2026!',
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.user.role).toBe('administrator');
    expect(typeof okRes.body.token).toBe('string');

    const badRes = await request(app).post('/api/auth/login').send({
      email: 'admin@aerosentinel.ops',
      password: 'WrongPassword!',
    });
    expect(badRes.status).toBe(401);
    expect(badRes.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('GET /api/auth/me enforces Bearer JWT and returns profile when valid', async () => {
    const unauthRes = await request(app).get('/api/auth/me');
    expect(unauthRes.status).toBe(401);

    const token = signAccessToken({
      id: 'usr-op',
      email: 'operator@aerosentinel.ops',
      name: 'M. Kowalski',
      role: 'operator',
      desk: 'Oceanic Sector',
    });

    mockUserFindUnique.mockResolvedValueOnce({
      id: 'usr-op',
      email: 'operator@aerosentinel.ops',
      name: 'M. Kowalski',
      role: 'operator',
      desk: 'Oceanic Sector',
      avatarUrl: null,
    });

    const okRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.user.email).toBe('operator@aerosentinel.ops');
  });

  it('POST /api/auth/logout returns 200 when authenticated', async () => {
    const token = signAccessToken({
      id: 'usr-op',
      email: 'operator@aerosentinel.ops',
      name: 'M. Kowalski',
      role: 'operator',
      desk: 'Oceanic Sector',
    });

    const res = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.message).toContain('Session terminated');
  });

  it('requireRole rejects unauthorized role with 403 FORBIDDEN', () => {
    const next = vi.fn();
    const middleware = requireRole('administrator');
    middleware(
      {
        user: {
          id: 'usr-op',
          email: 'op@aerosentinel.ops',
          name: 'Ops',
          role: 'operator',
          desk: 'Desk 1',
        },
      } as never,
      {} as never,
      next
    );

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
  });
});
