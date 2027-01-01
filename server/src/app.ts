import fs from 'node:fs';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { loadConfig, type AppConfig } from './config.js';
import { createPgPool, type DbPool } from './db/connection.js';
import { runMigrations } from './db/migrations.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerGarmentRoutes } from './routes/garments.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerMediaRoutes } from './routes/media.js';
import { registerMobileUploadRoutes } from './routes/mobileUpload.js';
import { registerOutfitRoutes } from './routes/outfits.js';
import { registerScheduleRoutes } from './routes/schedule.js';

export interface BuiltApp {
  app: FastifyInstance;
  db: DbPool;
  config: AppConfig;
}

export async function buildApp(
  configOverrides: Partial<AppConfig> = {},
  customDb?: DbPool
): Promise<BuiltApp> {
  const config = loadConfig(configOverrides);
  fs.mkdirSync(config.uploadDir, { recursive: true });

  const db = customDb || createPgPool(config.databaseUrl);
  await runMigrations(db);

  const app = Fastify({
    logger: config.nodeEnv !== 'test',
    trustProxy: true,
    bodyLimit: config.maxUploadBytes + 1024 * 1024,
  });

  await app.register(cookie);

  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: (_req, context) => ({
      error: `Troppe richieste. Riprova tra ${Math.ceil(context.ttl / 1000)} secondi.`,
    }),
  });

  if (config.allowedOrigin) {
    await app.register(cors, {
      origin: config.allowedOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    });
  } else if (!config.isProd) {
    await app.register(cors, {
      origin: true,
      credentials: true,
    });
  }

  await app.register(multipart, {
    limits: {
      fileSize: config.maxUploadBytes,
      files: 10,
      fields: 30,
    },
  });

  registerHealthRoutes(app, db, config);
  registerAuthRoutes(app, db, config);
  registerGarmentRoutes(app, db, config);
  registerMediaRoutes(app, db, config);
  registerOutfitRoutes(app, db, config);
  registerScheduleRoutes(app, db, config);
  registerMobileUploadRoutes(app, db, config);

  if (fs.existsSync(config.clientDistDir)) {
    await app.register(fastifyStatic, {
      root: config.clientDistDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler(async (request, reply) => {
      if (request.url.startsWith('/api/')) {
        return reply.code(404).send({ error: 'Endpoint API non trovato' });
      }
      return reply.sendFile('index.html');
    });
  }

  app.addHook('onClose', async () => {
    await db.close();
  });

  return { app, db, config };
}
