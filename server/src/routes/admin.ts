import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';
import {
  createRequireAuth,
  isSuperAdminEmail,
  requireSuperAdmin,
} from '../middleware/auth.js';
import {
  getRuntimeSettings,
  upsertRuntimeSetting,
} from '../services/settings.js';
import { deleteUserUploadDirectory } from '../services/storage.js';

const updateUserSchema = z.object({
  isActive: z.boolean().optional(),
  revokeSessions: z.boolean().optional(),
});

const updateSettingsSchema = z.object({
  registrationsEnabled: z.boolean().optional(),
  inviteCode: z.string().trim().max(120).optional(),
  maxGarmentsPerUser: z.number().int().min(10).max(50000).optional(),
  aiVisionEndpoint: z.string().trim().max(300).optional(),
  aiVisionModel: z.string().trim().max(120).optional(),
  aiVisionApiKey: z.string().trim().max(300).optional(),
  clearAiVisionApiKey: z.boolean().optional(),
  bgRemovalUrl: z.string().trim().max(300).optional(),
});

export function registerAdminRoutes(
  app: FastifyInstance,
  db: DbPool,
  config: AppConfig
): void {
  const requireAuth = createRequireAuth(db, config);
  const guards = { preHandler: [requireAuth, requireSuperAdmin] };

  // Panoramica completa SuperAdmin: utenti, sessioni QR mobile, link condivisi, connessioni & settings
  app.get('/api/admin/overview', guards, async () => {
    const [
      usersRes,
      garmentsByUserRes,
      outfitsByUserRes,
      mobileSessionsRes,
      sharedOutfitsRes,
      garmentsByLocRes,
      savedLocsRes,
      locationSharesRes,
      shareMembersRes,
      settings,
    ] = await Promise.all([
      db.query<{
        id: string;
        email: string;
        name: string;
        is_active: boolean;
        token_version: number;
        last_login_at: string | Date | null;
        created_at: string | Date;
      }>(
        'SELECT id, email, name, is_active, token_version, last_login_at, created_at FROM users ORDER BY created_at DESC'
      ),
      db.query<{ user_id: string; cnt: string }>(
        'SELECT user_id, COUNT(*)::text AS cnt FROM garments GROUP BY user_id'
      ),
      db.query<{ user_id: string; cnt: string }>(
        'SELECT user_id, COUNT(*)::text AS cnt FROM outfits GROUP BY user_id'
      ),
      db.query<{
        token: string;
        user_id: string;
        email: string;
        name: string;
        expires_at: string | Date;
        created_at: string | Date;
      }>(
        `SELECT t.token, t.user_id, u.email, u.name, t.expires_at, t.created_at
         FROM mobile_upload_tokens t
         JOIN users u ON u.id = t.user_id
         WHERE t.expires_at > NOW()
         ORDER BY t.created_at DESC`
      ),
      db.query<{
        id: string;
        name: string;
        share_token: string;
        mode: string;
        owner_email: string;
        owner_name: string;
        created_at: string | Date;
      }>(
        `SELECT o.id, o.name, o.share_token, o.mode, u.email AS owner_email, u.name AS owner_name, o.created_at
         FROM outfits o
         JOIN users u ON u.id = o.user_id
         WHERE o.share_token IS NOT NULL
         ORDER BY o.created_at DESC`
      ),
      db.query<{ user_id: string; location: string; cnt: string }>(
        "SELECT user_id, location, COUNT(*)::text AS cnt FROM garments WHERE status != 'archiviato' GROUP BY user_id, location"
      ),
      db.query<{ user_id: string; name: string }>(
        'SELECT user_id, name FROM wardrobe_locations'
      ),
      db.query<{
        id: string;
        owner_id: string;
        label: string;
        locations_json: string;
        permission: string;
        created_at: string | Date;
      }>(
        'SELECT id, owner_id, label, locations_json, permission, created_at FROM location_shares WHERE is_active = TRUE ORDER BY created_at DESC'
      ),
      db.query<{
        share_id: string;
        user_id: string;
        name: string;
        email: string;
        joined_at: string | Date;
      }>(
        `SELECT m.share_id, m.user_id, u.name, u.email, m.joined_at
         FROM location_share_members m
         JOIN users u ON u.id = m.user_id
         ORDER BY m.joined_at DESC`
      ),
      getRuntimeSettings(db, config),
    ]);

    const garmentMap = new Map(
      garmentsByUserRes.rows.map((r) => [r.user_id, Number(r.cnt)])
    );
    const outfitMap = new Map(
      outfitsByUserRes.rows.map((r) => [r.user_id, Number(r.cnt)])
    );

    let totalGarments = 0;
    let totalOutfits = 0;
    const users = usersRes.rows.map((u) => {
      const gc = garmentMap.get(u.id) || 0;
      const oc = outfitMap.get(u.id) || 0;
      totalGarments += gc;
      totalOutfits += oc;
      return {
        id: u.id,
        email: u.email,
        name: u.name,
        isActive: Boolean(u.is_active),
        isSuperAdmin: isSuperAdminEmail(u.email, config),
        tokenVersion: Number(u.token_version || 1),
        garmentCount: gc,
        outfitCount: oc,
        lastLoginAt:
          u.last_login_at instanceof Date
            ? u.last_login_at.toISOString()
            : u.last_login_at,
        createdAt:
          u.created_at instanceof Date
            ? u.created_at.toISOString()
            : String(u.created_at),
      };
    });

    const userById = new Map(users.map((u) => [u.id, u]));

    // Costruisci mappa ambienti -> proprietario + conteggio capi + account collegati tramite condivisioni
    const locMap = new Map<
      string,
      {
        ownerId: string;
        ownerName: string;
        ownerEmail: string;
        locationName: string;
        garmentCount: number;
        connectedAccounts: Array<{
          shareId: string;
          shareLabel: string;
          permission: string;
          userId: string;
          userName: string;
          userEmail: string;
          joinedAt: string;
        }>;
      }
    >();

    const ensureLocEntry = (ownerId: string, locName: string) => {
      const key = `${ownerId}::${locName.toLowerCase()}`;
      let entry = locMap.get(key);
      if (!entry) {
        const owner = userById.get(ownerId);
        entry = {
          ownerId,
          ownerName: owner?.name || owner?.email?.split('@')[0] || 'Utente',
          ownerEmail: owner?.email || '',
          locationName: locName,
          garmentCount: 0,
          connectedAccounts: [],
        };
        locMap.set(key, entry);
      }
      return entry;
    };

    for (const r of garmentsByLocRes.rows) {
      const entry = ensureLocEntry(r.user_id, r.location || 'Casa');
      entry.garmentCount += Number(r.cnt || 0);
    }
    for (const r of savedLocsRes.rows) {
      ensureLocEntry(r.user_id, r.name);
    }

    const membersByShare = new Map<
      string,
      Array<{
        userId: string;
        userName: string;
        userEmail: string;
        joinedAt: string;
      }>
    >();
    for (const m of shareMembersRes.rows) {
      const list = membersByShare.get(m.share_id) || [];
      list.push({
        userId: m.user_id,
        userName: m.name || m.email.split('@')[0],
        userEmail: m.email,
        joinedAt:
          m.joined_at instanceof Date
            ? m.joined_at.toISOString()
            : String(m.joined_at),
      });
      membersByShare.set(m.share_id, list);
    }

    const locationShares = locationSharesRes.rows.map((s) => {
      let locs: string[] = [];
      try {
        locs = JSON.parse(s.locations_json || '[]');
      } catch {
        locs = [];
      }
      const members = membersByShare.get(s.id) || [];
      const owner = userById.get(s.owner_id);

      for (const locName of locs) {
        const entry = ensureLocEntry(s.owner_id, locName);
        for (const mem of members) {
          if (
            !entry.connectedAccounts.some(
              (c) => c.userId === mem.userId && c.shareId === s.id
            )
          ) {
            entry.connectedAccounts.push({
              shareId: s.id,
              shareLabel: s.label,
              permission: s.permission,
              ...mem,
            });
          }
        }
      }

      return {
        id: s.id,
        label: s.label,
        ownerName: owner?.name || owner?.email?.split('@')[0] || 'Utente',
        ownerEmail: owner?.email || '',
        locations: locs,
        permission: s.permission,
        members,
        createdAt:
          s.created_at instanceof Date
            ? s.created_at.toISOString()
            : String(s.created_at),
      };
    });

    const locationsOverview = Array.from(locMap.values()).sort(
      (a, b) =>
        b.connectedAccounts.length - a.connectedAccounts.length ||
        b.garmentCount - a.garmentCount
    );

    return {
      stats: {
        totalUsers: users.length,
        activeUsers: users.filter((u) => u.isActive).length,
        totalGarments,
        totalOutfits,
        activeMobileSessions: mobileSessionsRes.rows.length,
        activeSharedLinks: sharedOutfitsRes.rows.length,
        activeLocationShares: locationShares.length,
      },
      users,
      locationsOverview,
      locationShares,
      mobileSessions: mobileSessionsRes.rows.map((s) => ({
        token: s.token,
        tokenPreview: `${s.token.slice(0, 6)}...${s.token.slice(-4)}`,
        userId: s.user_id,
        userEmail: s.email,
        userName: s.name,
        expiresAt:
          s.expires_at instanceof Date
            ? s.expires_at.toISOString()
            : String(s.expires_at),
        createdAt:
          s.created_at instanceof Date
            ? s.created_at.toISOString()
            : String(s.created_at),
      })),
      sharedOutfits: sharedOutfitsRes.rows.map((o) => ({
        id: o.id,
        name: o.name,
        shareToken: o.share_token,
        sharePath: `/share/${o.share_token}`,
        mode: o.mode,
        ownerEmail: o.owner_email,
        ownerName: o.owner_name,
        createdAt:
          o.created_at instanceof Date
            ? o.created_at.toISOString()
            : String(o.created_at),
      })),
      settings: {
        registrationsEnabled: settings.registrationsEnabled,
        inviteCode: settings.inviteCode,
        maxGarmentsPerUser: settings.maxGarmentsPerUser,
        aiVisionEndpoint: settings.aiVisionEndpoint,
        aiVisionModel: settings.aiVisionModel,
        hasAiVisionApiKey: Boolean(settings.aiVisionApiKey),
        bgRemovalUrl: settings.bgRemovalUrl,
      },
    };
  });

  // Sospendi/riattiva utente o revoca forzatamente tutte le sue sessioni attive
  app.patch<{ Params: { id: string } }>(
    '/api/admin/users/:id',
    guards,
    async (request, reply) => {
      const parsed = updateUserSchema.safeParse(request.body || {});
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Parametri non validi' });
      }

      const targetId = request.params.id;
      if (targetId === request.authUser!.id && parsed.data.isActive === false) {
        return reply
          .code(400)
          .send({ error: 'Non puoi sospendere il tuo account SuperAdmin' });
      }

      const updates: string[] = [];
      const params: unknown[] = [];
      let idx = 1;

      if (parsed.data.isActive !== undefined) {
        updates.push(`is_active = $${idx++}`);
        params.push(parsed.data.isActive);
      }
      if (parsed.data.revokeSessions || parsed.data.isActive === false) {
        updates.push('token_version = token_version + 1');
      }

      if (updates.length === 0) {
        return { ok: true };
      }

      params.push(targetId);
      const res = await db.query(
        `UPDATE users SET ${updates.join(', ')} WHERE id = $${idx}`,
        params
      );
      if ((res.rowCount || 0) === 0) {
        return reply.code(404).send({ error: 'Utente non trovato' });
      }

      // Se revocate sessioni o sospeso, revoca anche eventuali sessioni QR mobile dell'utente
      if (parsed.data.revokeSessions || parsed.data.isActive === false) {
        await db.query('DELETE FROM mobile_upload_tokens WHERE user_id = $1', [
          targetId,
        ]);
      }

      return { ok: true };
    }
  );

  // Elimina utente e tutti i suoi file su disco
  app.delete<{ Params: { id: string } }>(
    '/api/admin/users/:id',
    guards,
    async (request, reply) => {
      const targetId = request.params.id;
      if (targetId === request.authUser!.id) {
        return reply
          .code(400)
          .send({ error: 'Non puoi eliminare il tuo account SuperAdmin da qui' });
      }

      const res = await db.query('DELETE FROM users WHERE id = $1', [targetId]);
      if ((res.rowCount || 0) === 0) {
        return reply.code(404).send({ error: 'Utente non trovato' });
      }
      await deleteUserUploadDirectory(config.uploadDir, targetId);
      return { ok: true };
    }
  );

  // Revoca sessione QR mobile attiva
  app.delete<{ Params: { token: string } }>(
    '/api/admin/mobile-sessions/:token',
    guards,
    async (request, reply) => {
      const res = await db.query(
        'DELETE FROM mobile_upload_tokens WHERE token = $1',
        [request.params.token]
      );
      if ((res.rowCount || 0) === 0) {
        return reply.code(404).send({ error: 'Sessione mobile non trovata' });
      }
      return { ok: true };
    }
  );

  // Revoca link condiviso pubblico di qualsiasi outfit
  app.delete<{ Params: { id: string } }>(
    '/api/admin/shared-outfits/:id',
    guards,
    async (request, reply) => {
      const res = await db.query(
        'UPDATE outfits SET share_token = NULL WHERE id = $1',
        [request.params.id]
      );
      if ((res.rowCount || 0) === 0) {
        return reply.code(404).send({ error: 'Outfit non trovato' });
      }
      return { ok: true };
    }
  );

  // Revoca una condivisione ambienti famiglia
  app.delete<{ Params: { id: string } }>(
    '/api/admin/location-shares/:id',
    guards,
    async (request, reply) => {
      const res = await db.query('DELETE FROM location_shares WHERE id = $1', [
        request.params.id,
      ]);
      if ((res.rowCount || 0) === 0) {
        return reply.code(404).send({ error: 'Condivisione non trovata' });
      }
      return { ok: true };
    }
  );

  // Scollega un singolo account da una condivisione ambiente
  app.delete<{ Params: { shareId: string; userId: string } }>(
    '/api/admin/location-shares/:shareId/members/:userId',
    guards,
    async (request) => {
      await db.query(
        'DELETE FROM location_share_members WHERE share_id = $1 AND user_id = $2',
        [request.params.shareId, request.params.userId]
      );
      return { ok: true };
    }
  );

  // Aggiorna impostazioni di accesso e connessioni (AI Vision, BG removal, inviti, quote)
  app.patch('/api/admin/settings', guards, async (request, reply) => {
    const parsed = updateSettingsSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: parsed.error.issues[0]?.message || 'Impostazioni non valide' });
    }

    const d = parsed.data;
    if (d.registrationsEnabled !== undefined) {
      await upsertRuntimeSetting(
        db,
        'registrations_enabled',
        String(d.registrationsEnabled)
      );
    }
    if (d.inviteCode !== undefined) {
      await upsertRuntimeSetting(db, 'invite_code', d.inviteCode);
    }
    if (d.maxGarmentsPerUser !== undefined) {
      await upsertRuntimeSetting(
        db,
        'max_garments_per_user',
        String(d.maxGarmentsPerUser)
      );
    }
    if (d.aiVisionEndpoint !== undefined) {
      await upsertRuntimeSetting(db, 'ai_vision_endpoint', d.aiVisionEndpoint);
    }
    if (d.aiVisionModel !== undefined) {
      await upsertRuntimeSetting(db, 'ai_vision_model', d.aiVisionModel);
    }
    if (d.clearAiVisionApiKey) {
      await upsertRuntimeSetting(db, 'ai_vision_api_key', '');
    } else if (d.aiVisionApiKey !== undefined && d.aiVisionApiKey.length > 0) {
      await upsertRuntimeSetting(db, 'ai_vision_api_key', d.aiVisionApiKey);
    }
    if (d.bgRemovalUrl !== undefined) {
      await upsertRuntimeSetting(db, 'bg_removal_url', d.bgRemovalUrl);
    }

    const updated = await getRuntimeSettings(db, config);
    return {
      ok: true,
      settings: {
        registrationsEnabled: updated.registrationsEnabled,
        inviteCode: updated.inviteCode,
        maxGarmentsPerUser: updated.maxGarmentsPerUser,
        aiVisionEndpoint: updated.aiVisionEndpoint,
        aiVisionModel: updated.aiVisionModel,
        hasAiVisionApiKey: Boolean(updated.aiVisionApiKey),
        bgRemovalUrl: updated.bgRemovalUrl,
      },
    };
  });
}
