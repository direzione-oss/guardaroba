import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';
import { createRequireAuth } from '../middleware/auth.js';
import { mapGarmentRow, type GarmentRow } from './garments.js';

const createShareSchema = z.object({
  label: z.string().trim().min(1).max(80).optional().default('Famiglia'),
  locations: z.array(z.string().trim().min(1).max(80)).min(1).max(20),
  permission: z.enum(['view', 'edit']).optional().default('view'),
});

interface LocationShareRow {
  id: string;
  owner_id: string;
  token: string;
  label: string;
  locations_json: string;
  permission: 'view' | 'edit';
  is_active: boolean;
  created_at: string | Date;
}

function parseLocationsJson(raw: string): string[] {
  try {
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr.map(String) : [];
  } catch {
    return [];
  }
}

export async function canUserAccessGarmentViaShare(
  db: DbPool,
  viewerUserId: string,
  ownerUserId: string,
  garmentLocation: string
): Promise<boolean> {
  const res = await db.query<{ locations_json: string }>(
    `SELECT ls.locations_json
     FROM location_shares ls
     JOIN location_share_members m ON m.share_id = ls.id
     WHERE ls.owner_id = $1
       AND m.user_id = $2
       AND ls.is_active = TRUE`,
    [ownerUserId, viewerUserId]
  );
  const target = (garmentLocation || '').toLowerCase();
  for (const row of res.rows) {
    const locs = parseLocationsJson(row.locations_json);
    if (locs.some((l) => l.toLowerCase() === target)) {
      return true;
    }
  }
  return false;
}

export function registerLocationShareRoutes(
  app: FastifyInstance,
  db: DbPool,
  config: AppConfig
): void {
  const requireAuth = createRequireAuth(db, config);

  const publicLimit = {
    rateLimit: {
      max: config.nodeEnv === 'test' ? 300 : 40,
      timeWindow: '1 minute',
    },
  };

  // Crea un link di condivisione per 1 o più ambienti da inviare a moglie/figli/parenti
  app.post(
    '/api/location-shares',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const parsed = createShareSchema.safeParse(request.body || {});
      if (!parsed.success) {
        return reply.code(400).send({
          error:
            parsed.error.issues[0]?.message ||
            'Seleziona almeno un ambiente da condividere',
        });
      }

      const id = crypto.randomUUID();
      const token = crypto.randomBytes(14).toString('base64url');
      const uniqueLocs = Array.from(new Set(parsed.data.locations));

      await db.query(
        `INSERT INTO location_shares (id, owner_id, token, label, locations_json, permission)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          id,
          request.authUser!.id,
          token,
          parsed.data.label,
          JSON.stringify(uniqueLocs),
          parsed.data.permission,
        ]
      );

      return reply.code(201).send({
        share: {
          id,
          token,
          joinPath: `/join/${token}`,
          label: parsed.data.label,
          locations: uniqueLocs,
          permission: parsed.data.permission,
          members: [],
        },
      });
    }
  );

  // Lista delle condivisioni create da me + ambienti condivisi con me da altri
  app.get(
    '/api/location-shares',
    { preHandler: [requireAuth] },
    async (request) => {
      const userId = request.authUser!.id;

      // 1. Condivisioni che HO CREATO io
      const mineRes = await db.query<LocationShareRow>(
        'SELECT * FROM location_shares WHERE owner_id = $1 AND is_active = TRUE ORDER BY created_at DESC',
        [userId]
      );

      const myShares = [];
      for (const s of mineRes.rows) {
        const memRes = await db.query<{
          id: string;
          name: string;
          email: string;
          joined_at: string | Date;
        }>(
          `SELECT u.id, u.name, u.email, m.joined_at
           FROM location_share_members m
           JOIN users u ON u.id = m.user_id
           WHERE m.share_id = $1
           ORDER BY m.joined_at DESC`,
          [s.id]
        );
        myShares.push({
          id: s.id,
          token: s.token,
          joinPath: `/join/${s.token}`,
          label: s.label,
          locations: parseLocationsJson(s.locations_json),
          permission: s.permission,
          createdAt:
            s.created_at instanceof Date
              ? s.created_at.toISOString()
              : String(s.created_at),
          members: memRes.rows.map((m) => ({
            id: m.id,
            name: m.name || m.email.split('@')[0],
            email: m.email,
          })),
        });
      }

      // 2. Ambienti CONDIVISI CON ME da altri utenti
      const incomingRes = await db.query<
        LocationShareRow & { owner_name: string; owner_email: string }
      >(
        `SELECT ls.*, u.name AS owner_name, u.email AS owner_email
         FROM location_share_members m
         JOIN location_shares ls ON ls.id = m.share_id
         JOIN users u ON u.id = ls.owner_id
         WHERE m.user_id = $1 AND ls.is_active = TRUE
         ORDER BY m.joined_at DESC`,
        [userId]
      );

      const sharedWithMe = [];
      for (const row of incomingRes.rows) {
        const locs = parseLocationsJson(row.locations_json);
        for (const locName of locs) {
          const countRes = await db.query<{ cnt: string }>(
            "SELECT COUNT(*)::text AS cnt FROM garments WHERE user_id = $1 AND LOWER(location) = LOWER($2) AND status != 'archiviato'",
            [row.owner_id, locName]
          );
          const coverRes = await db.query<{
            id: string;
            image_path: string;
            updated_at: string | Date;
          }>(
            'SELECT id, image_path, updated_at FROM wardrobe_locations WHERE user_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1',
            [row.owner_id, locName]
          );
          const cover = coverRes.rows[0];
          const ts = cover?.updated_at
            ? cover.updated_at instanceof Date
              ? cover.updated_at.getTime()
              : Date.parse(String(cover.updated_at)) || Date.now()
            : Date.now();

          sharedWithMe.push({
            shareId: row.id,
            ownerId: row.owner_id,
            ownerName: row.owner_name || row.owner_email.split('@')[0],
            locationName: locName,
            permission: row.permission,
            garmentCount: Number(countRes.rows[0]?.cnt || 0),
            coverUrl:
              cover && cover.image_path
                ? `/api/locations/${cover.id}/image?v=${ts}`
                : null,
          });
        }
      }

      return { myShares, sharedWithMe };
    }
  );

  // Dettaglio PUBBLICO dell'invito /join/:token (prima di registrarsi/accedere)
  app.get<{ Params: { token: string } }>(
    '/api/location-shares/invite/:token',
    { config: publicLimit },
    async (request, reply) => {
      const res = await db.query<
        LocationShareRow & { owner_name: string; owner_email: string }
      >(
        `SELECT ls.*, u.name AS owner_name, u.email AS owner_email
         FROM location_shares ls
         JOIN users u ON u.id = ls.owner_id
         WHERE ls.token = $1 AND ls.is_active = TRUE`,
        [request.params.token]
      );
      const row = res.rows[0];
      if (!row) {
        return reply
          .code(404)
          .send({ error: 'Link di invito non valido o revocato' });
      }
      return {
        invite: {
          ownerName: row.owner_name || row.owner_email.split('@')[0],
          label: row.label,
          locations: parseLocationsJson(row.locations_json),
          permission: row.permission,
        },
      };
    }
  );

  // Accetta un invito dopo login/registrazione
  app.post<{ Params: { token: string } }>(
    '/api/location-shares/invite/:token/accept',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const res = await db.query<LocationShareRow>(
        'SELECT * FROM location_shares WHERE token = $1 AND is_active = TRUE',
        [request.params.token]
      );
      const share = res.rows[0];
      if (!share) {
        return reply
          .code(404)
          .send({ error: 'Invito non valido o revocato' });
      }

      if (share.owner_id !== userId) {
        await db.query(
          'INSERT INTO location_share_members (share_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [share.id, userId]
        );
      }

      return {
        ok: true,
        locations: parseLocationsJson(share.locations_json),
      };
    }
  );

  // Leggi i capi di un ambiente condiviso con me
  app.get<{
    Params: { shareId: string };
    Querystring: { location?: string };
  }>(
    '/api/location-shares/:shareId/garments',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const res = await db.query<LocationShareRow & { owner_name: string }>(
        `SELECT ls.*, u.name AS owner_name
         FROM location_share_members m
         JOIN location_shares ls ON ls.id = m.share_id
         JOIN users u ON u.id = ls.owner_id
         WHERE ls.id = $1 AND m.user_id = $2 AND ls.is_active = TRUE`,
        [request.params.shareId, userId]
      );
      const share = res.rows[0];
      if (!share) {
        return reply
          .code(403)
          .send({ error: 'Non hai accesso a questo ambiente condiviso' });
      }

      const allowedLocs = parseLocationsJson(share.locations_json);
      const requestedLoc = (request.query.location || '').trim();
      const targetLocs = requestedLoc
        ? allowedLocs.filter(
            (l) => l.toLowerCase() === requestedLoc.toLowerCase()
          )
        : allowedLocs;

      if (targetLocs.length === 0) {
        return { garments: [], ownerName: share.owner_name, permission: share.permission };
      }

      const garmentsRes = await db.query<GarmentRow>(
        "SELECT * FROM garments WHERE user_id = $1 AND status != 'archiviato' ORDER BY created_at DESC",
        [share.owner_id]
      );
      const targetLower = new Set(targetLocs.map((l) => l.toLowerCase()));
      const filtered = garmentsRes.rows
        .filter((r) => targetLower.has((r.location || '').toLowerCase()))
        .map(mapGarmentRow);

      return {
        garments: filtered,
        ownerName: share.owner_name,
        permission: share.permission,
      };
    }
  );

  // Revoca una condivisione che ho creato
  app.delete<{ Params: { id: string } }>(
    '/api/location-shares/:id',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const res = await db.query(
        'DELETE FROM location_shares WHERE id = $1 AND owner_id = $2',
        [request.params.id, request.authUser!.id]
      );
      if ((res.rowCount || 0) === 0) {
        return reply.code(404).send({ error: 'Condivisione non trovata' });
      }
      return { ok: true };
    }
  );

  // Abbandona una condivisione ricevuta da un altro utente
  app.delete<{ Params: { id: string } }>(
    '/api/location-shares/:id/leave',
    { preHandler: [requireAuth] },
    async (request) => {
      await db.query(
        'DELETE FROM location_share_members WHERE share_id = $1 AND user_id = $2',
        [request.params.id, request.authUser!.id]
      );
      return { ok: true };
    }
  );
}
