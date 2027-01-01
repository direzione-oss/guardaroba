import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';
import { verifyJwt } from '../utils/jwt.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}

export function isSuperAdminEmail(email: string, config: AppConfig): boolean {
  if (!config.superAdminEmail) return false;
  return email.trim().toLowerCase() === config.superAdminEmail;
}

export function createRequireAuth(db: DbPool, config: AppConfig) {
  return async function requireAuth(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const token = request.cookies[config.cookieName];
    if (!token) {
      reply.code(401).send({ error: 'Autenticazione richiesta' });
      return;
    }

    const payload = verifyJwt(token, config.jwtSecret);
    if (!payload) {
      reply.clearCookie(config.cookieName, { path: '/' });
      reply.code(401).send({ error: 'Sessione scaduta o non valida' });
      return;
    }

    const res = await db.query<{
      id: string;
      email: string;
      name: string;
      is_active: boolean;
      token_version: number;
    }>(
      'SELECT id, email, name, is_active, token_version FROM users WHERE id = $1',
      [payload.sub]
    );
    const user = res.rows[0];

    if (!user) {
      reply.clearCookie(config.cookieName, { path: '/' });
      reply.code(401).send({ error: 'Utente non trovato' });
      return;
    }

    if (!user.is_active) {
      reply.clearCookie(config.cookieName, { path: '/' });
      reply
        .code(403)
        .send({ error: 'Account sospeso. Contatta l amministratore.' });
      return;
    }

    if ((payload.tv ?? 1) !== Number(user.token_version ?? 1)) {
      reply.clearCookie(config.cookieName, { path: '/' });
      reply
        .code(401)
        .send({ error: 'Sessione revocata. Effettua nuovamente il login.' });
      return;
    }

    request.authUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      isSuperAdmin: isSuperAdminEmail(user.email, config),
    };
  };
}

export async function requireSuperAdmin(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  if (!request.authUser?.isSuperAdmin) {
    reply.code(403).send({ error: 'Accesso riservato al SuperAdmin' });
    return;
  }
}
