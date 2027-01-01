import fs from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';
import { createRequireAuth } from '../middleware/auth.js';
import { resolveSafeUploadPath } from '../services/storage.js';
import { canUserAccessGarmentViaShare } from './locationShares.js';

export function registerMediaRoutes(
  app: FastifyInstance,
  db: DbPool,
  config: AppConfig
): void {
  const requireAuth = createRequireAuth(db, config);

  // Serving autenticato e isolato per user_id: nessun file è accessibile pubblicamente
  app.get<{ Params: { id: string; kind: string } }>(
    '/api/media/:id/:kind',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const { id, kind } = request.params;
      if (kind !== 'original' && kind !== 'thumb') {
        return reply.code(400).send({ error: 'Tipo immagine non valido' });
      }

      const res = await db.query<{
        user_id: string;
        location: string;
        image_path: string;
        thumb_path: string;
      }>(
        'SELECT user_id, location, image_path, thumb_path FROM garments WHERE id = $1',
        [id]
      );
      const garment = res.rows[0];

      if (!garment) {
        return reply.code(404).send({ error: 'Immagine non trovata' });
      }

      const viewerId = request.authUser!.id;
      if (garment.user_id !== viewerId) {
        const sharedOk = await canUserAccessGarmentViaShare(
          db,
          viewerId,
          garment.user_id,
          garment.location
        );
        if (!sharedOk) {
          return reply.code(404).send({ error: 'Immagine non trovata' });
        }
      }

      const relPath = kind === 'thumb' ? garment.thumb_path : garment.image_path;

      if (config.nginxAccelPrefix) {
        reply
          .header('X-Accel-Redirect', `${config.nginxAccelPrefix}/${relPath}`)
          .header('Content-Type', 'image/webp')
          .header('Cache-Control', 'private, max-age=86400');
        return reply.code(200).send();
      }

      const absPath = resolveSafeUploadPath(config.uploadDir, relPath);
      if (!absPath) {
        return reply.code(403).send({ error: 'Percorso non consentito' });
      }

      try {
        const buf = await fs.readFile(absPath);
        return reply
          .header('Content-Type', 'image/webp')
          .header('Cache-Control', 'private, max-age=86400')
          .send(buf);
      } catch {
        return reply.code(404).send({ error: 'File immagine mancante su disco' });
      }
    }
  );
}
