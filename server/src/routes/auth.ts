import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';
import { createRequireAuth, isSuperAdminEmail } from '../middleware/auth.js';
import { getRuntimeSettings } from '../services/settings.js';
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
  shareToken: z.string().trim().max(120).optional().default(''),
});

const loginSchema = z.object({
  email: z.string().trim().email('Email non valida'),
  password: z.string().min(1, 'Password richiesta'),
});

const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Inserisci la tua password per confermare'),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(1, 'Il nome è obbligatorio').max(100).optional(),
  email: z.string().trim().email('Email non valida').max(200).optional(),
  currentPassword: z.string().optional(),
  newPassword: z
    .string()
    .min(8, 'La nuova password deve avere almeno 8 caratteri')
    .max(128)
    .optional(),
});

function setSessionCookie(
  reply: FastifyReply,
  user: { id: string; email: string; tv?: number },
  config: AppConfig
) {
  const ttlSeconds = config.sessionTtlDays * 24 * 60 * 60;
  const token = signJwt(
    { sub: user.id, email: user.email, tv: user.tv ?? 1 },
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

      const settings = await getRuntimeSettings(db, config);
      const email = parsed.data.email.toLowerCase();
      const isSuper = isSuperAdminEmail(email, config);

      // Se l'utente si registra tramite un link invito di famiglia (/join/:token) valido, consenti l'accesso
      let validFamilyShareId: string | null = null;
      if (parsed.data.shareToken) {
        const sRes = await db.query<{ id: string }>(
          'SELECT id FROM location_shares WHERE token = $1 AND is_active = TRUE',
          [parsed.data.shareToken]
        );
        if (sRes.rows[0]) {
          validFamilyShareId = sRes.rows[0].id;
        }
      }

      if (!settings.registrationsEnabled && !isSuper && !validFamilyShareId) {
        return reply.code(403).send({
          error:
            'Le nuove registrazioni sono temporaneamente disabilitate dall amministratore.',
        });
      }

      if (settings.inviteCode && !isSuper && !validFamilyShareId) {
        const provided = parsed.data.inviteCode || '';
        if (!timingSafeMatch(provided, settings.inviteCode)) {
          return reply
            .code(403)
            .send({ error: 'Codice invito mancante o non valido' });
        }
      }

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
        'INSERT INTO users (id, email, name, password_hash, last_login_at) VALUES ($1, $2, $3, $4, NOW())',
        [id, email, name, passwordHash]
      );

      if (validFamilyShareId) {
        await db.query(
          'INSERT INTO location_share_members (share_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [validFamilyShareId, id]
        );
      }

      setSessionCookie(reply, { id, email, tv: 1 }, config);
      return reply.code(201).send({
        user: { id, email, name, isSuperAdmin: isSuper },
        usage: { garmentCount: 0, maxGarments: settings.maxGarmentsPerUser },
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
        is_active: boolean;
        token_version: number;
      }>(
        'SELECT id, email, name, password_hash, is_active, token_version FROM users WHERE LOWER(email) = LOWER($1)',
        [email]
      );
      const user = res.rows[0];

      if (!user) {
        return reply.code(401).send({ error: 'Email o password errati' });
      }

      if (!user.is_active) {
        return reply
          .code(403)
          .send({ error: 'Account sospeso. Contatta l amministratore.' });
      }

      const valid = await verifyPassword(parsed.data.password, user.password_hash);
      if (!valid) {
        return reply.code(401).send({ error: 'Email o password errati' });
      }

      await db.query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [
        user.id,
      ]);

      const settings = await getRuntimeSettings(db, config);
      setSessionCookie(
        reply,
        { id: user.id, email: user.email, tv: Number(user.token_version || 1) },
        config
      );
      const countRes = await db.query<{ cnt: string }>(
        'SELECT COUNT(*)::text AS cnt FROM garments WHERE user_id = $1',
        [user.id]
      );

      return {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          isSuperAdmin: isSuperAdminEmail(user.email, config),
        },
        usage: {
          garmentCount: Number(countRes.rows[0]?.cnt || 0),
          maxGarments: settings.maxGarmentsPerUser,
        },
      };
    }
  );

  app.post('/api/auth/logout', async (_request, reply) => {
    reply.clearCookie(config.cookieName, { path: '/' });
    return { ok: true };
  });

  app.get('/api/auth/me', { preHandler: [requireAuth] }, async (request) => {
    const [countRes, settings] = await Promise.all([
      db.query<{ cnt: string }>(
        'SELECT COUNT(*)::text AS cnt FROM garments WHERE user_id = $1',
        [request.authUser!.id]
      ),
      getRuntimeSettings(db, config),
    ]);
    return {
      user: request.authUser,
      usage: {
        garmentCount: Number(countRes.rows[0]?.cnt || 0),
        maxGarments: settings.maxGarmentsPerUser,
      },
    };
  });

  // Modifica dati account: nome/cognome, email e opzionalmente password
  app.patch(
    '/api/auth/profile',
    { preHandler: [requireAuth], config: authRateLimit },
    async (request, reply) => {
      const parsed = updateProfileSchema.safeParse(request.body || {});
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: parsed.error.issues[0]?.message || 'Dati non validi' });
      }

      const userId = request.authUser!.id;
      const curRes = await db.query<{
        id: string;
        email: string;
        name: string;
        password_hash: string;
        token_version: number;
      }>(
        'SELECT id, email, name, password_hash, token_version FROM users WHERE id = $1',
        [userId]
      );
      const current = curRes.rows[0];
      if (!current) {
        return reply.code(404).send({ error: 'Account non trovato' });
      }

      const d = parsed.data;
      let nextName = current.name;
      let nextEmail = current.email;
      let nextHash = current.password_hash;
      let nextTv = Number(current.token_version || 1);
      let refreshCookie = false;

      if (d.name !== undefined) {
        nextName = d.name;
      }

      if (d.email !== undefined && d.email.toLowerCase() !== current.email.toLowerCase()) {
        const emailLower = d.email.toLowerCase();
        const taken = await db.query<{ id: string }>(
          'SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id != $2',
          [emailLower, userId]
        );
        if (taken.rows.length > 0) {
          return reply
            .code(409)
            .send({ error: 'Questa email è già utilizzata da un altro account' });
        }
        nextEmail = emailLower;
        refreshCookie = true;
      }

      if (d.newPassword) {
        if (!d.currentPassword) {
          return reply.code(400).send({
            error: 'Inserisci la password attuale per impostarne una nuova',
          });
        }
        const ok = await verifyPassword(d.currentPassword, current.password_hash);
        if (!ok) {
          return reply.code(401).send({ error: 'Password attuale non corretta' });
        }
        nextHash = await hashPassword(d.newPassword);
        nextTv += 1;
        refreshCookie = true;
      }

      await db.query(
        'UPDATE users SET name = $1, email = $2, password_hash = $3, token_version = $4 WHERE id = $5',
        [nextName, nextEmail, nextHash, nextTv, userId]
      );

      if (refreshCookie) {
        setSessionCookie(reply, { id: userId, email: nextEmail, tv: nextTv }, config);
      }

      return {
        user: {
          id: userId,
          email: nextEmail,
          name: nextName,
          isSuperAdmin: isSuperAdminEmail(nextEmail, config),
        },
      };
    }
  );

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
