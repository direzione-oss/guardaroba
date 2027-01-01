import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';

export function registerHealthRoutes(
  app: FastifyInstance,
  db: DbPool,
  config: AppConfig
): void {
  app.get('/api/health', async () => {
    const res = await db.query<{ ok: number }>('SELECT 1 AS ok');
    return {
      status: res.rows[0]?.ok === 1 ? 'ok' : 'degraded',
      service: 'guardaroba-api',
      database: 'postgresql',
      timestamp: new Date().toISOString(),
      features: {
        aiVision: Boolean(config.aiVisionApiKey),
        serverBgRemoval: Boolean(config.bgRemovalUrl),
        inviteRequired: Boolean(config.inviteCode),
        maxUploadMb: config.maxUploadMb,
        maxGarmentsPerUser: config.maxGarmentsPerUser,
      },
    };
  });
}
