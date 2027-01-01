import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';
import { createRequireAuth } from '../middleware/auth.js';
import { analyzeGarmentImage } from '../services/autoTag.js';
import { applyRuntimeToConfig, getRuntimeSettings } from '../services/settings.js';
import {
  processAndStoreImage,
  validateUploadMetadata,
} from '../services/storage.js';
import {
  checkUserGarmentQuota,
  mapGarmentRow,
  type GarmentRow,
} from './garments.js';

export function registerMobileUploadRoutes(
  app: FastifyInstance,
  db: DbPool,
  config: AppConfig
): void {
  const requireAuth = createRequireAuth(db, config);

  const mobileRateLimit = {
    rateLimit: {
      max: config.nodeEnv === 'test' ? 200 : 40,
      timeWindow: '1 minute',
    },
  };

  // Crea una sessione temporanea (QR code / link) per scattare e caricare foto dal cellulare senza rifare login
  app.post(
    '/api/mobile-upload/session',
    {
      preHandler: [requireAuth],
      config: {
        rateLimit: {
          max: config.nodeEnv === 'test' ? 200 : 15,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const body = (request.body || {}) as { location?: string };
      const location =
        typeof body.location === 'string' && body.location.trim()
          ? body.location.trim().slice(0, 80)
          : 'Casa';
      const token = crypto.randomBytes(18).toString('base64url');
      const expiresAt = new Date(
        Date.now() + config.mobileUploadTtlMinutes * 60 * 1000
      );

      // Pulisci eventuali token scaduti dell'utente
      await db.query(
        'DELETE FROM mobile_upload_tokens WHERE user_id = $1 AND expires_at < NOW()',
        [userId]
      );

      await db.query(
        'INSERT INTO mobile_upload_tokens (token, user_id, location, expires_at) VALUES ($1, $2, $3, $4)',
        [token, userId, location, expiresAt.toISOString()]
      );

      return reply.code(201).send({
        token,
        location,
        uploadPath: `/mobile-upload/${token}`,
        expiresAt: expiresAt.toISOString(),
        ttlMinutes: config.mobileUploadTtlMinutes,
      });
    }
  );

  // Verifica validità sessione mobile (chiamata dal telefono appena apre il QR)
  app.get<{ Params: { token: string } }>(
    '/api/mobile-upload/:token',
    { config: mobileRateLimit },
    async (request, reply) => {
      const res = await db.query<{
        user_id: string;
        location: string;
        expires_at: string | Date;
        name: string;
      }>(
        `SELECT t.user_id, t.location, t.expires_at, u.name
         FROM mobile_upload_tokens t
         JOIN users u ON u.id = t.user_id
         WHERE t.token = $1`,
        [request.params.token]
      );
      const row = res.rows[0];
      if (!row) {
        return reply
          .code(404)
          .send({ error: 'Link di caricamento non valido o revocato' });
      }
      const exp = new Date(row.expires_at);
      if (exp.getTime() < Date.now()) {
        return reply.code(410).send({
          error: 'Link scaduto: genera un nuovo QR code dal tuo Guardaroba',
        });
      }

      const runtimeConfig = applyRuntimeToConfig(
        config,
        await getRuntimeSettings(db, config)
      );
      const quota = await checkUserGarmentQuota(
        db,
        row.user_id,
        runtimeConfig.maxGarmentsPerUser
      );

      return {
        valid: true,
        ownerName: row.name || 'Utente',
        location: row.location || 'Casa',
        expiresAt: exp.toISOString(),
        usage: { garmentCount: quota.current, maxGarments: quota.max },
      };
    }
  );

  // Upload rapido da cellulare (auto-tag automatico + salvataggio immediato su VPS)
  app.post<{ Params: { token: string } }>(
    '/api/mobile-upload/:token/upload',
    { config: mobileRateLimit },
    async (request, reply) => {
      const res = await db.query<{
        user_id: string;
        location: string;
        expires_at: string | Date;
      }>(
        'SELECT user_id, location, expires_at FROM mobile_upload_tokens WHERE token = $1',
        [request.params.token]
      );
      const session = res.rows[0];
      if (!session) {
        return reply.code(404).send({ error: 'Link non valido' });
      }
      if (new Date(session.expires_at).getTime() < Date.now()) {
        return reply.code(410).send({ error: 'Link scaduto' });
      }

      const userId = session.user_id;
      const runtimeConfig = applyRuntimeToConfig(
        config,
        await getRuntimeSettings(db, config)
      );
      const quota = await checkUserGarmentQuota(
        db,
        userId,
        runtimeConfig.maxGarmentsPerUser
      );
      if (!quota.allowed) {
        return reply.code(403).send({
          error: `Quota massima raggiunta (${quota.max} capi).`,
        });
      }

      const file = await request.file();
      if (!file) {
        return reply.code(400).send({ error: 'Nessuna foto ricevuta' });
      }
      const buffer = await file.toBuffer();

      try {
        validateUploadMetadata(
          file.filename,
          file.mimetype,
          buffer.length,
          config.maxUploadBytes
        );
      } catch (err) {
        return reply.code(400).send({ error: (err as Error).message });
      }

      let stored;
      try {
        stored = await processAndStoreImage(buffer, userId, runtimeConfig, {
          removeBackground: Boolean(runtimeConfig.bgRemovalUrl),
        });
      } catch (err) {
        return reply.code(400).send({ error: (err as Error).message });
      }

      const suggestion = await analyzeGarmentImage(
        buffer,
        file.filename,
        runtimeConfig
      );

      const id = crypto.randomUUID();
      const targetLocation = session.location || 'Casa';
      await db.query(
        `INSERT INTO garments (
          id, user_id, title, category, subcategory, colors_json, pattern,
          fabric, weight, formality, seasons_json, occasions_json, status,
          location, notes, image_path, thumb_path, image_hash
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'disponibile',$13,'',$14,$15,$16)`,
        [
          id,
          userId,
          suggestion.title,
          suggestion.category,
          suggestion.subcategory,
          JSON.stringify(suggestion.colors),
          suggestion.pattern,
          suggestion.fabric,
          suggestion.weight,
          suggestion.formality,
          JSON.stringify(suggestion.seasons),
          JSON.stringify(suggestion.occasions),
          targetLocation,
          stored.imagePath,
          stored.thumbPath,
          stored.imageHash,
        ]
      );

      const createdRes = await db.query<GarmentRow>(
        'SELECT * FROM garments WHERE id = $1',
        [id]
      );
      return reply.code(201).send({
        garment: mapGarmentRow(createdRes.rows[0]),
      });
    }
  );
}
