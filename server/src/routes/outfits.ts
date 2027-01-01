import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';
import { createRequireAuth } from '../middleware/auth.js';
import {
  analyzeWardrobeGaps,
  generateOutfits,
  suggestMatchingGarments,
  type FeedbackSignal,
} from '../services/outfitEngine.js';
import { resolveSafeUploadPath } from '../services/storage.js';
import { mapGarmentRow, type GarmentDto, type GarmentRow } from './garments.js';

const generateSchema = z.object({
  mode: z.enum(['intonato', 'moda']).default('intonato'),
  occasion: z
    .enum(['ufficio', 'casual', 'sera', 'viaggio', 'tutti'])
    .default('tutti'),
  location: z.string().trim().max(80).optional().default('all'),
  temperatureC: z.number().min(-30).max(55).nullable().optional(),
  lockedGarmentIds: z.array(z.string()).max(5).optional().default([]),
  antiRepeatDays: z.number().int().min(0).max(60).optional().default(10),
  limit: z.number().int().min(1).max(12).optional().default(6),
});

const saveOutfitSchema = z.object({
  name: z.string().trim().min(1).max(120),
  mode: z.enum(['intonato', 'moda']),
  occasion: z.string().trim().max(40).default('casual'),
  score: z.number().min(0).max(100).default(80),
  explanation: z.string().max(400).optional().default(''),
  isFavorite: z.boolean().optional().default(true),
  items: z
    .array(
      z.object({
        garmentId: z.string().min(1),
        slot: z.enum([
          'top',
          'shirt',
          'trousers',
          'skirt',
          'outerwear',
          'dress',
          'jumpsuit',
          'shoes',
          'accessory',
        ]),
      })
    )
    .min(1),
});

const feedbackSchema = z.object({
  outfitId: z.string().optional().nullable(),
  garmentIds: z.array(z.string()).min(1),
  mode: z.enum(['intonato', 'moda']).default('intonato'),
  action: z.enum(['like', 'save', 'skip', 'hide']),
});

const updateOutfitSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  mode: z.enum(['intonato', 'moda']).optional(),
  occasion: z.string().trim().max(40).optional(),
  items: z
    .array(
      z.object({
        garmentId: z.string().min(1),
        slot: z.enum([
          'top',
          'shirt',
          'trousers',
          'skirt',
          'outerwear',
          'dress',
          'jumpsuit',
          'shoes',
          'accessory',
        ]),
      })
    )
    .min(1)
    .optional(),
});

const suggestMatchSchema = z.object({
  garmentIds: z.array(z.string()).min(1).max(10),
  mode: z.enum(['intonato', 'moda']).default('intonato'),
  occasion: z
    .enum(['ufficio', 'casual', 'sera', 'viaggio', 'tutti'])
    .default('tutti'),
  query: z.string().trim().max(80).optional().default(''),
  category: z.string().trim().max(30).optional().default('all'),
  location: z.string().trim().max(80).optional().default('all'),
  limit: z.number().int().min(1).max(30).optional().default(12),
});

export interface OutfitRow {
  id: string;
  user_id: string;
  name: string;
  mode: string;
  occasion: string;
  score: number;
  explanation: string;
  is_favorite: boolean;
  share_token: string | null;
  created_at: string | Date;
}

export async function hydrateOutfits(
  db: DbPool,
  outfitRows: OutfitRow[]
): Promise<
  Array<{
    id: string;
    name: string;
    mode: string;
    occasion: string;
    score: number;
    explanation: string;
    isFavorite: boolean;
    shareToken: string | null;
    createdAt: string;
    items: Array<{ slot: string; garment: GarmentDto }>;
  }>
> {
  if (outfitRows.length === 0) return [];

  const hydrated = [];
  for (const row of outfitRows) {
    const itemsRes = await db.query<GarmentRow & { slot: string }>(
      `SELECT oi.slot, g.*
       FROM outfit_items oi
       JOIN garments g ON g.id = oi.garment_id
       WHERE oi.outfit_id = $1`,
      [row.id]
    );

    hydrated.push({
      id: row.id,
      name: row.name,
      mode: row.mode,
      occasion: row.occasion,
      score: Number(row.score),
      explanation: row.explanation,
      isFavorite: Boolean(row.is_favorite),
      shareToken: row.share_token || null,
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at),
      items: itemsRes.rows.map((ir) => ({
        slot: ir.slot,
        garment: mapGarmentRow(ir),
      })),
    });
  }

  return hydrated;
}

export function registerOutfitRoutes(
  app: FastifyInstance,
  db: DbPool,
  config: AppConfig
): void {
  const requireAuth = createRequireAuth(db, config);

  app.post(
    '/api/outfits/generate',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const parsed = generateSchema.safeParse(request.body || {});
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message || 'Parametri non validi',
        });
      }

      const userId = request.authUser!.id;
      const rowsRes = await db.query<GarmentRow>(
        'SELECT * FROM garments WHERE user_id = $1',
        [userId]
      );
      let garments = rowsRes.rows.map(mapGarmentRow);
      if (parsed.data.location && parsed.data.location !== 'all') {
        const loc = parsed.data.location.toLowerCase();
        garments = garments.filter((g) => g.location.toLowerCase() === loc);
      }

      const fbRes = await db.query<{
        garment_ids_json: string;
        action: 'like' | 'save' | 'skip' | 'hide';
        mode: string;
      }>(
        'SELECT garment_ids_json, action, mode FROM outfit_feedback WHERE user_id = $1 ORDER BY created_at DESC LIMIT 200',
        [userId]
      );

      const feedback: FeedbackSignal[] = fbRes.rows.map((r) => {
        let ids: string[] = [];
        try {
          ids = JSON.parse(r.garment_ids_json || '[]');
        } catch {
          ids = [];
        }
        return { garmentIds: ids, action: r.action, mode: r.mode };
      });

      const outfits = generateOutfits({
        garments,
        mode: parsed.data.mode,
        occasion: parsed.data.occasion,
        temperatureC: parsed.data.temperatureC,
        lockedGarmentIds: parsed.data.lockedGarmentIds,
        antiRepeatDays: parsed.data.antiRepeatDays,
        limit: parsed.data.limit,
        feedback,
      });

      return { outfits };
    }
  );

  // Cerca e ordina i capi del guardaroba più adatti da abbinare a un outfit proposto
  app.post(
    '/api/outfits/suggest-match',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const parsed = suggestMatchSchema.safeParse(request.body || {});
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message || 'Parametri ricerca non validi',
        });
      }

      const userId = request.authUser!.id;
      const rowsRes = await db.query<GarmentRow>(
        'SELECT * FROM garments WHERE user_id = $1',
        [userId]
      );
      const allGarmentsRaw = rowsRes.rows.map(mapGarmentRow);
      const idSet = new Set(parsed.data.garmentIds);
      const baseGarments = allGarmentsRaw.filter((g) => idSet.has(g.id));
      const allGarments =
        parsed.data.location && parsed.data.location !== 'all'
          ? allGarmentsRaw.filter(
              (g) =>
                idSet.has(g.id) ||
                g.location.toLowerCase() === parsed.data.location.toLowerCase()
            )
          : allGarmentsRaw;

      const matches = suggestMatchingGarments({
        baseGarments,
        allGarments,
        mode: parsed.data.mode,
        occasion: parsed.data.occasion,
        query: parsed.data.query,
        category: parsed.data.category,
        limit: parsed.data.limit,
      });

      return { matches };
    }
  );

  app.get(
    '/api/outfits/gap-analysis',
    { preHandler: [requireAuth] },
    async (request) => {
      const userId = request.authUser!.id;
      const rowsRes = await db.query<GarmentRow>(
        'SELECT * FROM garments WHERE user_id = $1',
        [userId]
      );
      const garments = rowsRes.rows.map(mapGarmentRow);
      return { gaps: analyzeWardrobeGaps(garments) };
    }
  );

  app.get('/api/outfits', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.authUser!.id;
    const rowsRes = await db.query<OutfitRow>(
      'SELECT * FROM outfits WHERE user_id = $1 ORDER BY created_at DESC',
      [userId]
    );
    return { outfits: await hydrateOutfits(db, rowsRes.rows) };
  });

  app.post(
    '/api/outfits',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const parsed = saveOutfitSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message || 'Dati outfit non validi',
        });
      }

      const userId = request.authUser!.id;
      const d = parsed.data;

      for (const item of d.items) {
        const owns = await db.query<{ id: string }>(
          'SELECT id FROM garments WHERE id = $1 AND user_id = $2',
          [item.garmentId, userId]
        );
        if (owns.rows.length === 0) {
          return reply.code(403).send({
            error: 'Uno o più capi non appartengono al tuo guardaroba',
          });
        }
      }

      const id = crypto.randomUUID();
      await db.withTransaction(async (client) => {
        await client.query(
          `INSERT INTO outfits (id, user_id, name, mode, occasion, score, explanation, is_favorite)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            id,
            userId,
            d.name,
            d.mode,
            d.occasion,
            d.score,
            d.explanation,
            d.isFavorite,
          ]
        );

        for (const item of d.items) {
          await client.query(
            'INSERT INTO outfit_items (outfit_id, garment_id, slot) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
            [id, item.garmentId, item.slot]
          );
        }

        await client.query(
          `INSERT INTO outfit_feedback (id, user_id, outfit_id, garment_ids_json, mode, action)
           VALUES ($1, $2, $3, $4, $5, 'save')`,
          [
            crypto.randomUUID(),
            userId,
            id,
            JSON.stringify(d.items.map((i) => i.garmentId)),
            d.mode,
          ]
        );
      });

      const rowRes = await db.query<OutfitRow>(
        'SELECT * FROM outfits WHERE id = $1',
        [id]
      );
      const hydrated = await hydrateOutfits(db, rowRes.rows);
      return reply.code(201).send({ outfit: hydrated[0] });
    }
  );

  // Genera o recupera share_token per condividere un outfit in sola lettura
  app.post<{ Params: { id: string } }>(
    '/api/outfits/:id/share',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const res = await db.query<{ id: string; share_token: string | null }>(
        'SELECT id, share_token FROM outfits WHERE id = $1 AND user_id = $2',
        [request.params.id, userId]
      );
      const outfit = res.rows[0];
      if (!outfit) {
        return reply.code(404).send({ error: 'Outfit non trovato' });
      }

      const token =
        outfit.share_token || crypto.randomBytes(12).toString('base64url');
      if (!outfit.share_token) {
        await db.query(
          'UPDATE outfits SET share_token = $1 WHERE id = $2 AND user_id = $3',
          [token, outfit.id, userId]
        );
      }

      return { shareToken: token, sharePath: `/share/${token}` };
    }
  );

  // Revoca condivisione pubblica dell'outfit
  app.delete<{ Params: { id: string } }>(
    '/api/outfits/:id/share',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const res = await db.query(
        'UPDATE outfits SET share_token = NULL WHERE id = $1 AND user_id = $2',
        [request.params.id, request.authUser!.id]
      );
      if ((res.rowCount || 0) === 0) {
        return reply.code(404).send({ error: 'Outfit non trovato' });
      }
      return { ok: true };
    }
  );

  const publicShareRateLimit = {
    rateLimit: {
      max: config.nodeEnv === 'test' ? 300 : 60,
      timeWindow: '1 minute',
    },
  };

  // Endpoint PUBBLICO in sola lettura per visualizzare un outfit condiviso
  app.get<{ Params: { token: string } }>(
    '/api/shared/:token',
    { config: publicShareRateLimit },
    async (request, reply) => {
      const res = await db.query<OutfitRow & { owner_name: string }>(
        `SELECT o.*, u.name AS owner_name
         FROM outfits o
         JOIN users u ON u.id = o.user_id
         WHERE o.share_token = $1`,
        [request.params.token]
      );
      const row = res.rows[0];
      if (!row) {
        return reply
          .code(404)
          .send({ error: 'Link di condivisione non valido o revocato' });
      }

      const itemsRes = await db.query<GarmentRow & { slot: string }>(
        `SELECT oi.slot, g.*
         FROM outfit_items oi
         JOIN garments g ON g.id = oi.garment_id
         WHERE oi.outfit_id = $1`,
        [row.id]
      );

      return {
        outfit: {
          name: row.name,
          ownerName: row.owner_name || 'Utente Guardaroba',
          mode: row.mode,
          occasion: row.occasion,
          score: Number(row.score),
          explanation: row.explanation,
          createdAt:
            row.created_at instanceof Date
              ? row.created_at.toISOString()
              : String(row.created_at),
          items: itemsRes.rows.map((ir) => {
            const dto = mapGarmentRow(ir);
            return {
              slot: ir.slot,
              garment: {
                id: dto.id,
                title: dto.title,
                category: dto.category,
                subcategory: dto.subcategory,
                colors: dto.colors,
                pattern: dto.pattern,
                fabric: dto.fabric,
                thumbUrl: `/api/shared/${request.params.token}/media/${dto.id}`,
                imageUrl: `/api/shared/${request.params.token}/media/${dto.id}`,
              },
            };
          }),
        },
      };
    }
  );

  // Media pubblico SOLO per capi effettivamente inclusi nell'outfit condiviso
  app.get<{ Params: { token: string; garmentId: string } }>(
    '/api/shared/:token/media/:garmentId',
    {
      config: {
        rateLimit: {
          max: config.nodeEnv === 'test' ? 300 : 120,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const { token, garmentId } = request.params;
      const res = await db.query<{ thumb_path: string }>(
        `SELECT g.thumb_path
         FROM outfits o
         JOIN outfit_items oi ON oi.outfit_id = o.id
         JOIN garments g ON g.id = oi.garment_id
         WHERE o.share_token = $1 AND g.id = $2`,
        [token, garmentId]
      );
      const row = res.rows[0];
      if (!row) {
        return reply.code(404).send({ error: 'Immagine non disponibile' });
      }

      const absPath = resolveSafeUploadPath(config.uploadDir, row.thumb_path);
      if (!absPath) {
        return reply.code(403).send({ error: 'Percorso non consentito' });
      }

      try {
        const buf = await fs.readFile(absPath);
        return reply
          .header('Content-Type', 'image/webp')
          .header('Cache-Control', 'public, max-age=3600')
          .send(buf);
      } catch {
        return reply.code(404).send({ error: 'File non trovato' });
      }
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/outfits/:id',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const res = await db.query(
        'DELETE FROM outfits WHERE id = $1 AND user_id = $2',
        [request.params.id, request.authUser!.id]
      );
      if ((res.rowCount || 0) === 0) {
        return reply.code(404).send({ error: 'Outfit non trovato' });
      }
      return { ok: true };
    }
  );

  // Modifica un outfit salvato (nome, modalità, occasione e/o lista capi)
  app.patch<{ Params: { id: string } }>(
    '/api/outfits/:id',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const existingRes = await db.query<OutfitRow>(
        'SELECT * FROM outfits WHERE id = $1 AND user_id = $2',
        [request.params.id, userId]
      );
      if (existingRes.rows.length === 0) {
        return reply.code(404).send({ error: 'Outfit non trovato' });
      }

      const parsed = updateOutfitSchema.safeParse(request.body || {});
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message || 'Dati outfit non validi',
        });
      }

      const d = parsed.data;
      if (d.items) {
        for (const item of d.items) {
          const owns = await db.query<{ id: string }>(
            'SELECT id FROM garments WHERE id = $1 AND user_id = $2',
            [item.garmentId, userId]
          );
          if (owns.rows.length === 0) {
            return reply.code(403).send({
              error: 'Uno o più capi non appartengono al tuo guardaroba',
            });
          }
        }
      }

      await db.withTransaction(async (client) => {
        const updates: string[] = [];
        const params: unknown[] = [];
        let idx = 1;
        if (d.name !== undefined) {
          updates.push(`name = $${idx++}`);
          params.push(d.name);
        }
        if (d.mode !== undefined) {
          updates.push(`mode = $${idx++}`);
          params.push(d.mode);
        }
        if (d.occasion !== undefined) {
          updates.push(`occasion = $${idx++}`);
          params.push(d.occasion);
        }
        if (updates.length > 0) {
          params.push(request.params.id, userId);
          await client.query(
            `UPDATE outfits SET ${updates.join(', ')} WHERE id = $${idx++} AND user_id = $${idx++}`,
            params
          );
        }

        if (d.items) {
          await client.query('DELETE FROM outfit_items WHERE outfit_id = $1', [
            request.params.id,
          ]);
          for (const item of d.items) {
            await client.query(
              'INSERT INTO outfit_items (outfit_id, garment_id, slot) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
              [request.params.id, item.garmentId, item.slot]
            );
          }
        }
      });

      const updatedRes = await db.query<OutfitRow>(
        'SELECT * FROM outfits WHERE id = $1',
        [request.params.id]
      );
      const hydrated = await hydrateOutfits(db, updatedRes.rows);
      return { outfit: hydrated[0] };
    }
  );

  app.post(
    '/api/outfits/feedback',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const parsed = feedbackSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: parsed.error.issues[0]?.message || 'Feedback non valido',
        });
      }

      if (parsed.data.outfitId) {
        const ownsOutfit = await db.query<{ id: string }>(
          'SELECT id FROM outfits WHERE id = $1 AND user_id = $2',
          [parsed.data.outfitId, request.authUser!.id]
        );
        if (ownsOutfit.rows.length === 0) {
          return reply.code(404).send({ error: 'Outfit non trovato' });
        }
      }

      const id = crypto.randomUUID();
      await db.query(
        `INSERT INTO outfit_feedback (id, user_id, outfit_id, garment_ids_json, mode, action)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          id,
          request.authUser!.id,
          parsed.data.outfitId || null,
          JSON.stringify(parsed.data.garmentIds),
          parsed.data.mode,
          parsed.data.action,
        ]
      );

      return reply.code(201).send({ ok: true, id });
    }
  );
}
