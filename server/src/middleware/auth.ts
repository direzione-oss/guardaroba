import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';
import { verifyJwt } from '../utils/jwt.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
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

    const res = await db.query<AuthUser>(
      'SELECT id, email, name FROM users WHERE id = $1',
      [payload.sub]
    );
    const user = res.rows[0];

    if (!user) {
      reply.clearCookie(config.cookieName, { path: '/' });
      reply.code(401).send({ error: 'Utente non trovato' });
      return;
    }

    request.authUser = user;
  };
}
