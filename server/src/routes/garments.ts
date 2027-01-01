import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';
import { createRequireAuth } from '../middleware/auth.js';
import { analyzeGarmentImage } from '../services/autoTag.js';
import { applyRuntimeToConfig, getRuntimeSettings } from '../services/settings.js';
import {
  deleteStoredFiles,
  processAndStoreImage,
  validateUploadMetadata,
} from '../services/storage.js';
import { enrichColor, type ColorSwatch } from '../utils/colors.js';

const CATEGORIES = [
  'top',
  'shirt',
  'trousers',
  'skirt',
  'outerwear',
  'dress',
  'jumpsuit',
  'shoes',
  'accessory',
] as const;

const PATTERNS = [
  'solido',
  'righe',
  'quadri',
  'stampa',
  'pois',
  'melange',
] as const;

const STATUSES = [
  'disponibile',
  'in_lavaggio',
  'prestato',
  'archiviato',
] as const;

const WEIGHTS = ['leggero', 'medio', 'pesante'] as const;

const colorSchema = z.object({
  hex: z.string().min(4).max(16),
  name: z.string().max(40).optional(),
  isNeutral: z.boolean().optional(),
});

const updateGarmentSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  category: z.enum(CATEGORIES).optional(),
  subcategory: z.string().trim().max(80).optional(),
  colors: z.array(colorSchema).max(5).optional(),
  pattern: z.enum(PATTERNS).optional(),
  fabric: z.string().trim().max(60).optional(),
  weight: z.enum(WEIGHTS).optional(),
  formality: z.coerce.number().int().min(1).max(5).optional(),
  seasons: z.array(z.string().trim().max(30)).max(6).optional(),
  occasions: z.array(z.string().trim().max(30)).max(6).optional(),
  status: z.enum(STATUSES).optional(),
  location: z.string().trim().min(1).max(80).optional(),
  notes: z.string().max(500).optional(),
});

export interface GarmentRow {
  id: string;
  user_id: string;
  title: string;
  category: string;
  subcategory: string;
  colors_json: string;
  pattern: string;
  fabric: string;
  weight: string;
  formality: number;
  seasons_json: string;
  occasions_json: string;
  status: string;
  location: string;
  notes: string;
  image_path: string;
  thumb_path: string;
  image_hash: string;
  wear_count: number;
  last_worn_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

export interface GarmentDto {
  id: string;
  title: string;
  category: string;
  subcategory: string;
  colors: ColorSwatch[];
  pattern: string;
  fabric: string;
  weight: string;
  formality: number;
  seasons: string[];
  occasions: string[];
  status: string;
  location: string;
  notes: string;
  imageUrl: string;
  thumbUrl: string;
  imageHash: string;
  wearCount: number;
  lastWornAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function toIsoStringOrNull(val: string | Date | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

export function mapGarmentRow(row: GarmentRow): GarmentDto {
  let colors: ColorSwatch[] = [];
  let seasons: string[] = [];
  let occasions: string[] = [];
  try {
    colors = JSON.parse(row.colors_json || '[]');
  } catch {
    colors = [];
  }
  try {
    seasons = JSON.parse(row.seasons_json || '[]');
  } catch {
    seasons = [];
  }
  try {
    occasions = JSON.parse(row.occasions_json || '[]');
  } catch {
    occasions = [];
  }

  return {
    id: row.id,
    title: row.title,
    category: row.category,
    subcategory: row.subcategory,
    colors,
    pattern: row.pattern,
    fabric: row.fabric,
    weight: row.weight,
    formality: Number(row.formality),
    seasons,
    occasions,
    status: row.status,
    location: row.location || 'Casa',
    notes: row.notes,
    imageUrl: `/api/media/${row.id}/original`,
    thumbUrl: `/api/media/${row.id}/thumb`,
    imageHash: row.image_hash,
    wearCount: Number(row.wear_count || 0),
    lastWornAt: toIsoStringOrNull(row.last_worn_at),
    createdAt: toIsoStringOrNull(row.created_at) || new Date().toISOString(),
    updatedAt: toIsoStringOrNull(row.updated_at) || new Date().toISOString(),
  };
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function checkUserGarmentQuota(
  db: DbPool,
  userId: string,
  maxGarmentsPerUser: number
): Promise<{ allowed: boolean; current: number; max: number }> {
  const res = await db.query<{ cnt: string }>(
    'SELECT COUNT(*)::text AS cnt FROM garments WHERE user_id = $1',
    [userId]
  );
  const current = Number(res.rows[0]?.cnt || 0);
  return {
    allowed: current < maxGarmentsPerUser,
    current,
    max: maxGarmentsPerUser,
  };
}

export function registerGarmentRoutes(
  app: FastifyInstance,
  db: DbPool,
  config: AppConfig
): void {
  const requireAuth = createRequireAuth(db, config);

  const uploadRateLimit = {
    rateLimit: {
      max: config.nodeEnv === 'test' ? 200 : 40,
      timeWindow: '1 minute',
    },
  };

  const analyzeRateLimit = {
    rateLimit: {
      max: config.nodeEnv === 'test' ? 200 : 20,
      timeWindow: '1 minute',
    },
  };

  app.get<{
    Querystring: {
      category?: string;
      color?: string;
      season?: string;
      occasion?: string;
      status?: string;
      location?: string;
      q?: string;
      includeArchived?: string;
    };
  }>('/api/garments', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.authUser!.id;
    const {
      category,
      color,
      season,
      occasion,
      status,
      location,
      q,
      includeArchived,
    } = request.query;

    const conditions = ['user_id = $1'];
    const params: unknown[] = [userId];
    let idx = 2;

    if (category && category !== 'all') {
      conditions.push(`category = $${idx++}`);
      params.push(category);
    }

    if (location && location !== 'all') {
      conditions.push(`LOWER(location) = LOWER($${idx++})`);
      params.push(location);
    }

    if (status && status !== 'all') {
      conditions.push(`status = $${idx++}`);
      params.push(status);
    } else if (includeArchived !== 'true') {
      conditions.push("status != 'archiviato'");
    }

    const sql = `SELECT * FROM garments WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC`;
    const res = await db.query<GarmentRow>(sql, params);
    let items = res.rows.map(mapGarmentRow);

    if (color && color.trim()) {
      const needle = color.trim().toLowerCase();
      items = items.filter((g) =>
        g.colors.some(
          (c) =>
            c.name.toLowerCase().includes(needle) ||
            c.hex.toLowerCase() === needle
        )
      );
    }

    if (season && season !== 'all') {
      const s = season.toLowerCase();
      items = items.filter((g) =>
        g.seasons.some((item) => item.toLowerCase() === s)
      );
    }

    if (occasion && occasion !== 'all') {
      const o = occasion.toLowerCase();
      items = items.filter((g) =>
        g.occasions.some((item) => item.toLowerCase() === o)
      );
    }

    if (q && q.trim()) {
      const term = q.trim().toLowerCase();
      items = items.filter(
        (g) =>
          g.title.toLowerCase().includes(term) ||
          g.subcategory.toLowerCase().includes(term) ||
          g.fabric.toLowerCase().includes(term) ||
          g.notes.toLowerCase().includes(term) ||
          g.colors.some((c) => c.name.toLowerCase().includes(term))
      );
    }

    return { garments: items };
  });

  app.get(
    '/api/garments/duplicates',
    { preHandler: [requireAuth] },
    async (request) => {
      const userId = request.authUser!.id;
      const res = await db.query<GarmentRow>(
        "SELECT * FROM garments WHERE user_id = $1 AND status != 'archiviato' ORDER BY created_at DESC",
        [userId]
      );
      const items = res.rows.map(mapGarmentRow);

      const groups = new Map<string, GarmentDto[]>();
      for (const item of items) {
        const key = item.imageHash
          ? `hash:${item.imageHash}`
          : `name:${item.category}:${item.title.toLowerCase()}`;
        const list = groups.get(key) || [];
        list.push(item);
        groups.set(key, list);
      }

      const duplicates = Array.from(groups.values()).filter(
        (g) => g.length > 1
      );
      return { duplicates };
    }
  );

  app.post(
    '/api/garments/analyze',
    { preHandler: [requireAuth], config: analyzeRateLimit },
    async (request, reply) => {
      const file = await request.file();
      if (!file) {
        return reply.code(400).send({ error: 'Nessuna immagine caricata' });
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
        return reply
          .code(400)
          .send({ error: (err as Error).message || 'File non valido' });
      }

      const runtimeConfig = applyRuntimeToConfig(
        config,
        await getRuntimeSettings(db, config)
      );
      const suggestion = await analyzeGarmentImage(
        buffer,
        file.filename,
        runtimeConfig
      );
      return { suggestion };
    }
  );

  app.post(
    '/api/garments',
    { preHandler: [requireAuth], config: uploadRateLimit },
    async (request, reply) => {
      const userId = request.authUser!.id;

      const runtimeConfig = applyRuntimeToConfig(
        config,
        await getRuntimeSettings(db, config)
      );

      // Controllo quota per utente
      const quota = await checkUserGarmentQuota(
        db,
        userId,
        runtimeConfig.maxGarmentsPerUser
      );
      if (!quota.allowed) {
        return reply.code(403).send({
          error: `Hai raggiunto il limite massimo di ${quota.max} capi nel tuo guardaroba. Elimina o libera spazio prima di aggiungerne altri.`,
        });
      }

      const parts = request.parts();

      let fileBuffer: Buffer | null = null;
      let filename = 'upload.jpg';
      let mimetype = 'image/jpeg';
      const fields: Record<string, string> = {};

      for await (const part of parts) {
        if (part.type === 'file') {
          if (!fileBuffer) {
            filename = part.filename || 'upload.jpg';
            mimetype = part.mimetype || 'application/octet-stream';
            fileBuffer = await part.toBuffer();
          } else {
            await part.toBuffer();
          }
        } else {
          fields[part.fieldname] = String(part.value ?? '');
        }
      }

      if (!fileBuffer) {
        return reply
          .code(400)
          .send({ error: 'Immagine obbligatoria per creare un capo' });
      }

      try {
        validateUploadMetadata(
          filename,
          mimetype,
          fileBuffer.length,
          config.maxUploadBytes
        );
      } catch (err) {
        return reply.code(400).send({ error: (err as Error).message });
      }

      const removeBg = fields.removeBackground === 'true';
      let stored;
      try {
        stored = await processAndStoreImage(fileBuffer, userId, runtimeConfig, {
          removeBackground: removeBg,
        });
      } catch (err) {
        return reply.code(400).send({ error: (err as Error).message });
      }

      const autoTagRequested = fields.autoTag === 'true';
      const suggestion = autoTagRequested
        ? await analyzeGarmentImage(fileBuffer, filename, runtimeConfig)
        : null;

      const parsedColors = safeParseJson<ColorSwatch[]>(
        fields.colors,
        suggestion?.colors || stored.dominantColors
      ).map((c) => enrichColor(c.hex, c.name));

      const category = CATEGORIES.includes(
        fields.category as (typeof CATEGORIES)[number]
      )
        ? fields.category
        : suggestion?.category || 'top';

      const pattern = PATTERNS.includes(
        fields.pattern as (typeof PATTERNS)[number]
      )
        ? fields.pattern
        : suggestion?.pattern || 'solido';

      const weight = WEIGHTS.includes(
        fields.weight as (typeof WEIGHTS)[number]
      )
        ? fields.weight
        : suggestion?.weight || 'medio';

      const status = STATUSES.includes(
        fields.status as (typeof STATUSES)[number]
      )
        ? fields.status
        : 'disponibile';

      const formalityRaw = Number.parseInt(fields.formality || '', 10);
      const formality =
        Number.isFinite(formalityRaw) && formalityRaw >= 1 && formalityRaw <= 5
          ? formalityRaw
          : suggestion?.formality || 3;

      const seasons = safeParseJson<string[]>(
        fields.seasons,
        suggestion?.seasons || ['primavera', 'autunno']
      );
      const occasions = safeParseJson<string[]>(
        fields.occasions,
        suggestion?.occasions || ['casual']
      );

      const title =
        (fields.title || '').trim() ||
        suggestion?.title ||
        `Capo ${parsedColors[0]?.name || ''}`.trim();

      const subcategory =
        (fields.subcategory || '').trim() || suggestion?.subcategory || '';
      const fabric =
        (fields.fabric || '').trim() || suggestion?.fabric || 'cotone';
      const location = (fields.location || '').trim().slice(0, 80) || 'Casa';
      const notes = (fields.notes || '').trim();

      const dupRes = await db.query<{ id: string; title: string }>(
        "SELECT id, title FROM garments WHERE user_id = $1 AND image_hash = $2 AND status != 'archiviato' LIMIT 1",
        [userId, stored.imageHash]
      );
      const duplicateMatch = dupRes.rows[0] || null;

      const id = crypto.randomUUID();
      await db.query(
        `INSERT INTO garments (
          id, user_id, title, category, subcategory, colors_json, pattern,
          fabric, weight, formality, seasons_json, occasions_json, status,
          location, notes, image_path, thumb_path, image_hash
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          id,
          userId,
          title,
          category,
          subcategory,
          JSON.stringify(parsedColors),
          pattern,
          fabric,
          weight,
          formality,
          JSON.stringify(seasons),
          JSON.stringify(occasions),
          status,
          location,
          notes,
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
        bgRemoved: stored.bgRemoved,
        possibleDuplicate: duplicateMatch,
      });
    }
  );

  app.get<{ Params: { id: string } }>(
    '/api/garments/:id',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const res = await db.query<GarmentRow>(
        'SELECT * FROM garments WHERE id = $1 AND user_id = $2',
        [request.params.id, request.authUser!.id]
      );
      const row = res.rows[0];
      if (!row) {
        return reply.code(404).send({ error: 'Capo non trovato' });
      }
      return { garment: mapGarmentRow(row) };
    }
  );

  app.patch<{ Params: { id: string } }>(
    '/api/garments/:id',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const existingRes = await db.query<GarmentRow>(
        'SELECT * FROM garments WHERE id = $1 AND user_id = $2',
        [request.params.id, userId]
      );
      const existing = existingRes.rows[0];

      if (!existing) {
        return reply.code(404).send({ error: 'Capo non trovato' });
      }

      const parsed = updateGarmentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: parsed.error.issues[0]?.message || 'Dati non validi' });
      }

      const d = parsed.data;
      const updates: string[] = ['updated_at = NOW()'];
      const params: unknown[] = [];
      let idx = 1;

      if (d.title !== undefined) {
        updates.push(`title = $${idx++}`);
        params.push(d.title);
      }
      if (d.category !== undefined) {
        updates.push(`category = $${idx++}`);
        params.push(d.category);
      }
      if (d.subcategory !== undefined) {
        updates.push(`subcategory = $${idx++}`);
        params.push(d.subcategory);
      }
      if (d.colors !== undefined) {
        const enriched = d.colors.map((c) => enrichColor(c.hex, c.name));
        updates.push(`colors_json = $${idx++}`);
        params.push(JSON.stringify(enriched));
      }
      if (d.pattern !== undefined) {
        updates.push(`pattern = $${idx++}`);
        params.push(d.pattern);
      }
      if (d.fabric !== undefined) {
        updates.push(`fabric = $${idx++}`);
        params.push(d.fabric);
      }
      if (d.weight !== undefined) {
        updates.push(`weight = $${idx++}`);
        params.push(d.weight);
      }
      if (d.formality !== undefined) {
        updates.push(`formality = $${idx++}`);
        params.push(d.formality);
      }
      if (d.seasons !== undefined) {
        updates.push(`seasons_json = $${idx++}`);
        params.push(JSON.stringify(d.seasons));
      }
      if (d.occasions !== undefined) {
        updates.push(`occasions_json = $${idx++}`);
        params.push(JSON.stringify(d.occasions));
      }
      if (d.status !== undefined) {
        updates.push(`status = $${idx++}`);
        params.push(d.status);
      }
      if (d.location !== undefined) {
        updates.push(`location = $${idx++}`);
        params.push(d.location);
      }
      if (d.notes !== undefined) {
        updates.push(`notes = $${idx++}`);
        params.push(d.notes);
      }

      params.push(existing.id, userId);
      await db.query(
        `UPDATE garments SET ${updates.join(', ')} WHERE id = $${idx++} AND user_id = $${idx++}`,
        params
      );

      const updatedRes = await db.query<GarmentRow>(
        'SELECT * FROM garments WHERE id = $1',
        [existing.id]
      );
      return { garment: mapGarmentRow(updatedRes.rows[0]) };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/garments/:id/wear',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const res = await db.query(
        `UPDATE garments
         SET wear_count = wear_count + 1,
             last_worn_at = NOW(),
             updated_at = NOW()
         WHERE id = $1 AND user_id = $2`,
        [request.params.id, userId]
      );

      if ((res.rowCount || 0) === 0) {
        return reply.code(404).send({ error: 'Capo non trovato' });
      }
      const updatedRes = await db.query<GarmentRow>(
        'SELECT * FROM garments WHERE id = $1',
        [request.params.id]
      );
      return { garment: mapGarmentRow(updatedRes.rows[0]) };
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/garments/:id',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const existingRes = await db.query<{
        id: string;
        image_path: string;
        thumb_path: string;
      }>(
        'SELECT id, image_path, thumb_path FROM garments WHERE id = $1 AND user_id = $2',
        [request.params.id, userId]
      );
      const existing = existingRes.rows[0];

      if (!existing) {
        return reply.code(404).send({ error: 'Capo non trovato' });
      }

      await db.query('DELETE FROM garments WHERE id = $1 AND user_id = $2', [
        existing.id,
        userId,
      ]);
      await deleteStoredFiles(config.uploadDir, [
        existing.image_path,
        existing.thumb_path,
      ]);
      return { ok: true };
    }
  );
}
