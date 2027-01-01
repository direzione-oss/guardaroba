import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';
import { createRequireAuth } from '../middleware/auth.js';
import { deleteUserUploadDirectory } from '../services/storage.js';
import { signJwt } from '../utils/jwt.js';
import { hashPassword, verifyPassword } from '../utils/password.js';

const registerSchema = z.object({
  email: z.string().trim().email('Email non valida').max(200),
  password: z
    .string()
    .min(8, 'La password deve avere almeno 8 caratteri')
    .max(128),
  name: z.string().trim().max(100).optional().default(''),
  inviteCode: z.string().trim().max(120).optional().default(''),
});

const loginSchema = z.object({
  email: z.string().trim().email('Email non valida'),
  password: z.string().min(1, 'Password richiesta'),
});

const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Inserisci la tua password per confermare'),
});

function setSessionCookie(
  reply: FastifyReply,
  user: { id: string; email: string },
  config: AppConfig
) {
  const ttlSeconds = config.sessionTtlDays * 24 * 60 * 60;
  const token = signJwt(
    { sub: user.id, email: user.email },
    config.jwtSecret,
    ttlSeconds
  );
  reply.setCookie(config.cookieName, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: ttlSeconds,
  });
}

function timingSafeMatch(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function registerAuthRoutes(
  app: FastifyInstance,
  db: DbPool,
  config: AppConfig
): void {
  const requireAuth = createRequireAuth(db, config);

  const authRateLimit = {
    rateLimit: {
      max: config.nodeEnv === 'test' ? 100 : 15,
      timeWindow: '1 minute',
    },
  };

  app.post(
    '/api/auth/register',
    { config: authRateLimit },
    async (request, reply) => {
      const parsed = registerSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: parsed.error.issues[0]?.message || 'Dati non validi' });
      }

      if (config.inviteCode) {
        const provided = parsed.data.inviteCode || '';
        if (!timingSafeMatch(provided, config.inviteCode)) {
          return reply
            .code(403)
            .send({ error: 'Codice invito mancante o non valido' });
        }
      }

      const email = parsed.data.email.toLowerCase();
      const existing = await db.query<{ id: string }>(
        'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
        [email]
      );
      if (existing.rows.length > 0) {
        return reply
          .code(409)
          .send({ error: 'Esiste già un account con questa email' });
      }

      const id = crypto.randomUUID();
      const passwordHash = await hashPassword(parsed.data.password);
      const name = parsed.data.name || email.split('@')[0];

      await db.query(
        'INSERT INTO users (id, email, name, password_hash) VALUES ($1, $2, $3, $4)',
        [id, email, name, passwordHash]
      );

      setSessionCookie(reply, { id, email }, config);
      return reply.code(201).send({
        user: { id, email, name },
        usage: { garmentCount: 0, maxGarments: config.maxGarmentsPerUser },
      });
    }
  );

  app.post(
    '/api/auth/login',
    { config: authRateLimit },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message || 'Credenziali non valide',
        });
      }

      const email = parsed.data.email.toLowerCase();
      const res = await db.query<{
        id: string;
        email: string;
        name: string;
        password_hash: string;
      }>(
        'SELECT id, email, name, password_hash FROM users WHERE LOWER(email) = LOWER($1)',
        [email]
      );
      const user = res.rows[0];

      if (!user) {
        return reply.code(401).send({ error: 'Email o password errati' });
      }

      const valid = await verifyPassword(parsed.data.password, user.password_hash);
      if (!valid) {
        return reply.code(401).send({ error: 'Email o password errati' });
      }

      setSessionCookie(reply, { id: user.id, email: user.email }, config);
      const countRes = await db.query<{ cnt: string }>(
        'SELECT COUNT(*)::text AS cnt FROM garments WHERE user_id = $1',
        [user.id]
      );

      return {
        user: { id: user.id, email: user.email, name: user.name },
        usage: {
          garmentCount: Number(countRes.rows[0]?.cnt || 0),
          maxGarments: config.maxGarmentsPerUser,
        },
      };
    }
  );

  app.post('/api/auth/logout', async (_request, reply) => {
    reply.clearCookie(config.cookieName, { path: '/' });
    return { ok: true };
  });

  app.get('/api/auth/me', { preHandler: [requireAuth] }, async (request) => {
    const countRes = await db.query<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM garments WHERE user_id = $1',
      [request.authUser!.id]
    );
    return {
      user: request.authUser,
      usage: {
        garmentCount: Number(countRes.rows[0]?.cnt || 0),
        maxGarments: config.maxGarmentsPerUser,
      },
    };
  });

  // Cancellazione definitiva account + CASCADE DB + pulizia completa file su disco
  app.delete(
    '/api/auth/account',
    { preHandler: [requireAuth], config: authRateLimit },
    async (request, reply) => {
      const parsed = deleteAccountSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error:
            parsed.error.issues[0]?.message ||
            'Password richiesta per eliminare l account',
        });
      }

      const userId = request.authUser!.id;
      const res = await db.query<{ password_hash: string }>(
        'SELECT password_hash FROM users WHERE id = $1',
        [userId]
      );
      const row = res.rows[0];
      if (!row) {
        return reply.code(404).send({ error: 'Account non trovato' });
      }

      const valid = await verifyPassword(parsed.data.password, row.password_hash);
      if (!valid) {
        return reply.code(401).send({ error: 'Password non corretta' });
      }

      await db.query('DELETE FROM users WHERE id = $1', [userId]);
      await deleteUserUploadDirectory(config.uploadDir, userId);
      reply.clearCookie(config.cookieName, { path: '/' });
      return { ok: true };
    }
  );
}
