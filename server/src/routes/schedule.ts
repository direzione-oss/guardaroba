import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';
import { createRequireAuth } from '../middleware/auth.js';
import { hydrateOutfits, type OutfitRow } from './outfits.js';

const assignScheduleSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato data atteso: YYYY-MM-DD'),
  outfitId: z.string().min(1),
  notes: z.string().max(300).optional().default(''),
});

const updateStatusSchema = z.object({
  status: z.enum(['planned', 'worn', 'skipped']),
});

export function registerScheduleRoutes(
  app: FastifyInstance,
  db: DbPool,
  config: AppConfig
): void {
  const requireAuth = createRequireAuth(db, config);

  app.get<{ Querystring: { from?: string; to?: string } }>(
    '/api/schedule',
    { preHandler: [requireAuth] },
    async (request) => {
      const userId = request.authUser!.id;
      const { from, to } = request.query;

      const conditions = ['s.user_id = $1'];
      const params: unknown[] = [userId];
      let idx = 2;
      if (from) {
        conditions.push(`s.date >= $${idx++}`);
        params.push(from);
      }
      if (to) {
        conditions.push(`s.date <= $${idx++}`);
        params.push(to);
      }

      const res = await db.query<{
        id: string;
        date: string;
        outfit_id: string;
        status: string;
        notes: string;
        created_at: string | Date;
      }>(
        `SELECT s.id, s.date, s.outfit_id, s.status, s.notes, s.created_at
         FROM scheduled_outfits s
         WHERE ${conditions.join(' AND ')}
         ORDER BY s.date ASC`,
        params
      );

      const entries = [];
      for (const r of res.rows) {
        const outfitRes = await db.query<OutfitRow>(
          'SELECT * FROM outfits WHERE id = $1 AND user_id = $2',
          [r.outfit_id, userId]
        );
        const outfit =
          outfitRes.rows.length > 0
            ? (await hydrateOutfits(db, outfitRes.rows))[0]
            : null;
        entries.push({
          id: r.id,
          date: r.date,
          outfitId: r.outfit_id,
          status: r.status,
          notes: r.notes,
          outfit,
        });
      }

      return { schedule: entries };
    }
  );

  app.post(
    '/api/schedule',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const parsed = assignScheduleSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: parsed.error.issues[0]?.message || 'Dati non validi' });
      }

      const userId = request.authUser!.id;
      const { date, outfitId, notes } = parsed.data;

      const outfitRes = await db.query<OutfitRow>(
        'SELECT * FROM outfits WHERE id = $1 AND user_id = $2',
        [outfitId, userId]
      );
      if (outfitRes.rows.length === 0) {
        return reply.code(404).send({ error: 'Outfit non trovato' });
      }

      const existingRes = await db.query<{ id: string }>(
        'SELECT id FROM scheduled_outfits WHERE user_id = $1 AND date = $2',
        [userId, date]
      );

      const id = existingRes.rows[0]?.id || crypto.randomUUID();
      if (existingRes.rows.length > 0) {
        await db.query(
          "UPDATE scheduled_outfits SET outfit_id = $1, status = 'planned', notes = $2 WHERE id = $3",
          [outfitId, notes, id]
        );
      } else {
        await db.query(
          "INSERT INTO scheduled_outfits (id, user_id, date, outfit_id, status, notes) VALUES ($1, $2, $3, $4, 'planned', $5)",
          [id, userId, date, outfitId, notes]
        );
      }

      const hydrated = await hydrateOutfits(db, outfitRes.rows);
      return reply.code(201).send({
        entry: {
          id,
          date,
          outfitId,
          status: 'planned',
          notes,
          outfit: hydrated[0],
        },
      });
    }
  );

  app.patch<{ Params: { id: string } }>(
    '/api/schedule/:id',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const parsed = updateStatusSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Stato non valido' });
      }

      const userId = request.authUser!.id;
      const entryRes = await db.query<{
        id: string;
        outfit_id: string;
        status: string;
        date: string;
      }>('SELECT * FROM scheduled_outfits WHERE id = $1 AND user_id = $2', [
        request.params.id,
        userId,
      ]);
      const entry = entryRes.rows[0];

      if (!entry) {
        return reply.code(404).send({ error: 'Pianificazione non trovata' });
      }

      await db.withTransaction(async (client) => {
        await client.query(
          'UPDATE scheduled_outfits SET status = $1 WHERE id = $2',
          [parsed.data.status, entry.id]
        );

        if (entry.status !== 'worn' && parsed.data.status === 'worn') {
          const itemsRes = await client.query<{ garment_id: string }>(
            'SELECT garment_id FROM outfit_items WHERE outfit_id = $1',
            [entry.outfit_id]
          );

          for (const item of itemsRes.rows) {
            await client.query(
              `UPDATE garments
               SET wear_count = wear_count + 1,
                   last_worn_at = NOW(),
                   updated_at = NOW()
               WHERE id = $1 AND user_id = $2`,
              [item.garment_id, userId]
            );
          }
        }
      });

      return { ok: true, id: entry.id, status: parsed.data.status };
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/schedule/:id',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const res = await db.query(
        'DELETE FROM scheduled_outfits WHERE id = $1 AND user_id = $2',
        [request.params.id, request.authUser!.id]
      );
      if ((res.rowCount || 0) === 0) {
        return reply.code(404).send({ error: 'Pianificazione non trovata' });
      }
      return { ok: true };
    }
  );
}
