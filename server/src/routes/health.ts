import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';
import { getRuntimeSettings } from '../services/settings.js';

export function registerHealthRoutes(
  app: FastifyInstance,
  db: DbPool,
  config: AppConfig
): void {
  app.get('/api/health', async () => {
    const [res, settings] = await Promise.all([
      db.query<{ ok: number }>('SELECT 1 AS ok'),
      getRuntimeSettings(db, config),
    ]);
    return {
      status: res.rows[0]?.ok === 1 ? 'ok' : 'degraded',
      service: 'guardaroba-api',
      database: 'postgresql',
      timestamp: new Date().toISOString(),
      features: {
        aiVision: Boolean(settings.aiVisionApiKey),
        serverBgRemoval: Boolean(settings.bgRemovalUrl),
        inviteRequired: Boolean(settings.inviteCode),
        registrationsEnabled: settings.registrationsEnabled,
        maxUploadMb: config.maxUploadMb,
        maxGarmentsPerUser: settings.maxGarmentsPerUser,
        publicBaseUrl: config.publicBaseUrl || null,
      },
    };
  });
}
