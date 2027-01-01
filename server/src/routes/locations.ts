import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';
import { createRequireAuth } from '../middleware/auth.js';
import {
  deleteStoredFiles,
  resolveSafeUploadPath,
  validateUploadMetadata,
} from '../services/storage.js';
import { canUserAccessGarmentViaShare } from './locationShares.js';

interface LocationRow {
  id: string;
  user_id: string;
  name: string;
  image_path: string;
  updated_at: string | Date;
}

function mapLocationRow(row: LocationRow) {
  const ts =
    row.updated_at instanceof Date
      ? row.updated_at.getTime()
      : Date.parse(String(row.updated_at)) || Date.now();
  return {
    id: row.id,
    name: row.name,
    imageUrl: row.image_path ? `/api/locations/${row.id}/image?v=${ts}` : null,
  };
}

async function saveLocationCover(
  buffer: Buffer,
  userId: string,
  config: AppConfig
): Promise<string> {
  try {
    await sharp(buffer, { limitInputPixels: 25_000_000 }).metadata();
  } catch {
    throw new Error('Immagine non valida o risoluzione eccessiva');
  }

  const safeUserDir = path.basename(userId);
  const locDir = path.join(config.uploadDir, safeUserDir, 'locations');
  await fs.mkdir(locDir, { recursive: true });

  const fileName = `${crypto.randomUUID()}.webp`;
  const absPath = path.join(locDir, fileName);

  await sharp(buffer, { limitInputPixels: 25_000_000 })
    .rotate()
    .resize(1200, 720, { fit: 'cover', position: 'centre' })
    .webp({ quality: 82 })
    .toFile(absPath);

  return `${safeUserDir}/locations/${fileName}`;
}

export function registerLocationRoutes(
  app: FastifyInstance,
  db: DbPool,
  config: AppConfig
): void {
  const requireAuth = createRequireAuth(db, config);

  const uploadRateLimit = {
    rateLimit: {
      max: config.nodeEnv === 'test' ? 200 : 30,
      timeWindow: '1 minute',
    },
  };

  // Lista ambienti salvati dell'utente con eventuale immagine copertina
  app.get('/api/locations', { preHandler: [requireAuth] }, async (request) => {
    const res = await db.query<LocationRow>(
      'SELECT * FROM wardrobe_locations WHERE user_id = $1 ORDER BY name ASC',
      [request.authUser!.id]
    );
    return { locations: res.rows.map(mapLocationRow) };
  });

  // Crea o aggiorna un ambiente (con eventuale immagine copertina multipart)
  app.post(
    '/api/locations',
    { preHandler: [requireAuth], config: uploadRateLimit },
    async (request, reply) => {
      const userId = request.authUser!.id;
      let name = '';
      let fileBuffer: Buffer | null = null;
      let filename = 'cover.jpg';
      let mimetype = 'image/jpeg';

      if (request.isMultipart()) {
        for await (const part of request.parts()) {
          if (part.type === 'file') {
            if (!fileBuffer) {
              filename = part.filename || 'cover.jpg';
              mimetype = part.mimetype || 'application/octet-stream';
              fileBuffer = await part.toBuffer();
            } else {
              await part.toBuffer();
            }
          } else if (part.fieldname === 'name') {
            name = String(part.value ?? '').trim();
          }
        }
      } else {
        const body = (request.body || {}) as { name?: string };
        name = String(body.name || '').trim();
      }

      if (!name || name.length > 80) {
        return reply
          .code(400)
          .send({ error: 'Nome ambiente richiesto (max 80 caratteri)' });
      }

      let newImagePath: string | null = null;
      if (fileBuffer && fileBuffer.length > 0) {
        try {
          validateUploadMetadata(
            filename,
            mimetype,
            fileBuffer.length,
            config.maxUploadBytes
          );
          newImagePath = await saveLocationCover(fileBuffer, userId, config);
        } catch (err) {
          return reply.code(400).send({ error: (err as Error).message });
        }
      }

      const existingRes = await db.query<LocationRow>(
        'SELECT * FROM wardrobe_locations WHERE user_id = $1 AND LOWER(name) = LOWER($2)',
        [userId, name]
      );
      const existing = existingRes.rows[0];

      if (existing) {
        if (newImagePath) {
          const oldPath = existing.image_path;
          await db.query(
            'UPDATE wardrobe_locations SET image_path = $1, updated_at = NOW() WHERE id = $2',
            [newImagePath, existing.id]
          );
          if (oldPath) {
            await deleteStoredFiles(config.uploadDir, [oldPath]);
          }
        }
        const updatedRes = await db.query<LocationRow>(
          'SELECT * FROM wardrobe_locations WHERE id = $1',
          [existing.id]
        );
        return { location: mapLocationRow(updatedRes.rows[0]) };
      }

      const id = crypto.randomUUID();
      await db.query(
        'INSERT INTO wardrobe_locations (id, user_id, name, image_path) VALUES ($1, $2, $3, $4)',
        [id, userId, name, newImagePath || '']
      );
      const createdRes = await db.query<LocationRow>(
        'SELECT * FROM wardrobe_locations WHERE id = $1',
        [id]
      );
      return reply
        .code(201)
        .send({ location: mapLocationRow(createdRes.rows[0]) });
    }
  );

  // Rinomina un ambiente e aggiorna tutti i capi + sessioni mobile associati
  app.post(
    '/api/locations/rename',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const body = (request.body || {}) as {
        oldName?: string;
        newName?: string;
      };
      const oldName = String(body.oldName || '').trim();
      const newName = String(body.newName || '').trim();

      if (!oldName || !newName || newName.length > 80) {
        return reply
          .code(400)
          .send({ error: 'Nome ambiente non valido (max 80 caratteri)' });
      }
      if (oldName.toLowerCase() === newName.toLowerCase()) {
        return { ok: true, name: newName };
      }

      await db.withTransaction(async (client) => {
        await client.query(
          'UPDATE garments SET location = $1, updated_at = NOW() WHERE user_id = $2 AND LOWER(location) = LOWER($3)',
          [newName, userId, oldName]
        );
        await client.query(
          'UPDATE mobile_upload_tokens SET location = $1 WHERE user_id = $2 AND LOWER(location) = LOWER($3)',
          [newName, userId, oldName]
        );

        const existingNew = await client.query<LocationRow>(
          'SELECT * FROM wardrobe_locations WHERE user_id = $1 AND LOWER(name) = LOWER($2)',
          [userId, newName]
        );
        const existingOld = await client.query<LocationRow>(
          'SELECT * FROM wardrobe_locations WHERE user_id = $1 AND LOWER(name) = LOWER($2)',
          [userId, oldName]
        );

        if (existingOld.rows.length > 0) {
          if (existingNew.rows.length > 0) {
            // Unisci: se il vecchio aveva una foto e il nuovo no, spostala
            if (existingOld.rows[0].image_path && !existingNew.rows[0].image_path) {
              await client.query(
                'UPDATE wardrobe_locations SET image_path = $1, updated_at = NOW() WHERE id = $2',
                [existingOld.rows[0].image_path, existingNew.rows[0].id]
              );
            }
            await client.query('DELETE FROM wardrobe_locations WHERE id = $1', [
              existingOld.rows[0].id,
            ]);
          } else {
            await client.query(
              'UPDATE wardrobe_locations SET name = $1, updated_at = NOW() WHERE id = $2',
              [newName, existingOld.rows[0].id]
            );
          }
        } else if (existingNew.rows.length === 0) {
          await client.query(
            "INSERT INTO wardrobe_locations (id, user_id, name, image_path) VALUES ($1, $2, $3, '')",
            [crypto.randomUUID(), userId, newName]
          );
        }
      });

      return { ok: true, name: newName };
    }
  );

  // Elimina un ambiente (e la sua foto copertina), spostando eventuali capi in un ambiente di destinazione
  app.post(
    '/api/locations/delete',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const body = (request.body || {}) as {
        name?: string;
        moveTo?: string;
      };
      const name = String(body.name || '').trim();
      const moveTo = String(body.moveTo || '').trim() || 'Casa';

      if (!name) {
        return reply.code(400).send({ error: 'Nome ambiente richiesto' });
      }

      const existingRes = await db.query<LocationRow>(
        'SELECT * FROM wardrobe_locations WHERE user_id = $1 AND LOWER(name) = LOWER($2)',
        [userId, name]
      );
      const existing = existingRes.rows[0];

      await db.withTransaction(async (client) => {
        await client.query(
          'UPDATE garments SET location = $1, updated_at = NOW() WHERE user_id = $2 AND LOWER(location) = LOWER($3)',
          [moveTo, userId, name]
        );
        await client.query(
          'DELETE FROM wardrobe_locations WHERE user_id = $1 AND LOWER(name) = LOWER($2)',
          [userId, name]
        );
      });

      if (existing?.image_path) {
        await deleteStoredFiles(config.uploadDir, [existing.image_path]);
      }

      return { ok: true };
    }
  );

  // Rimuovi solo la foto copertina di un ambiente
  app.delete<{ Params: { id: string } }>(
    '/api/locations/:id/image',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const res = await db.query<LocationRow>(
        'SELECT * FROM wardrobe_locations WHERE id = $1 AND user_id = $2',
        [request.params.id, userId]
      );
      const row = res.rows[0];
      if (!row) {
        return reply.code(404).send({ error: 'Ambiente non trovato' });
      }
      if (row.image_path) {
        await deleteStoredFiles(config.uploadDir, [row.image_path]);
        await db.query(
          "UPDATE wardrobe_locations SET image_path = '', updated_at = NOW() WHERE id = $1",
          [row.id]
        );
      }
      return { ok: true };
    }
  );

  // Serving autenticato della foto copertina dell'ambiente (proprietario o familiare con cui è condiviso)
  app.get<{ Params: { id: string } }>(
    '/api/locations/:id/image',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const res = await db.query<{
        user_id: string;
        name: string;
        image_path: string;
      }>(
        'SELECT user_id, name, image_path FROM wardrobe_locations WHERE id = $1',
        [request.params.id]
      );
      const row = res.rows[0];
      if (!row || !row.image_path) {
        return reply.code(404).send({ error: 'Immagine ambiente non trovata' });
      }
      const viewerId = request.authUser!.id;
      if (row.user_id !== viewerId) {
        const sharedOk = await canUserAccessGarmentViaShare(
          db,
          viewerId,
          row.user_id,
          row.name
        );
        if (!sharedOk) {
          return reply.code(404).send({ error: 'Immagine ambiente non trovata' });
        }
      }
      const absPath = resolveSafeUploadPath(config.uploadDir, row.image_path);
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
        return reply.code(404).send({ error: 'File immagine non trovato' });
      }
    }
  );
}
