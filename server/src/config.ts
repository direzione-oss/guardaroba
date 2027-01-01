import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

function parseIntEnv(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export interface AppConfig {
  nodeEnv: string;
  isProd: boolean;
  port: number;
  host: string;
  databaseUrl: string;
  jwtSecret: string;
  cookieSecure: boolean;
  cookieName: string;
  sessionTtlDays: number;
  inviteCode: string | undefined;
  maxGarmentsPerUser: number;
  uploadDir: string;
  maxUploadMb: number;
  maxUploadBytes: number;
  allowedOrigin: string | undefined;
  bgRemovalUrl: string | undefined;
  bgRemovalApiKey: string | undefined;
  aiVisionEndpoint: string | undefined;
  aiVisionApiKey: string | undefined;
  aiVisionModel: string;
  clientDistDir: string;
  nginxAccelPrefix: string | undefined;
  publicBaseUrl: string | undefined;
  mobileUploadTtlMinutes: number;
  superAdminEmail: string | undefined;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';
  const maxUploadMb = parseIntEnv(process.env.MAX_UPLOAD_MB, 10);

  const defaultDataRoot = path.resolve(process.cwd(), 'data');
  const uploadDir =
    process.env.UPLOAD_DIR || path.join(defaultDataRoot, 'uploads');

  const clientDistDir =
    process.env.CLIENT_DIST_DIR ||
    path.resolve(process.cwd(), 'client', 'dist');

  const defaultDevSecret =
    'dev-only-insecure-secret-change-me-in-production-32bytes';
  const jwtSecret =
    overrides.jwtSecret ?? (process.env.JWT_SECRET || defaultDevSecret);

  if (isProd && (!process.env.JWT_SECRET && !overrides.jwtSecret)) {
    throw new Error(
      'JWT_SECRET obbligatoria in produzione (imposta almeno 32 caratteri casuali).'
    );
  }
  if (isProd && (jwtSecret === defaultDevSecret || jwtSecret.length < 32)) {
    throw new Error(
      'JWT_SECRET troppo debole in produzione (minimo 32 caratteri casuali).'
    );
  }

  return {
    nodeEnv,
    isProd,
    port: parseIntEnv(process.env.PORT, 3001),
    host: process.env.HOST || '0.0.0.0',
    databaseUrl:
      process.env.DATABASE_URL ||
      'postgresql://guardaroba:guardaroba@localhost:5432/guardaroba',
    jwtSecret,
    cookieSecure:
      process.env.COOKIE_SECURE !== undefined
        ? process.env.COOKIE_SECURE === 'true'
        : isProd,
    cookieName: process.env.COOKIE_NAME || 'guardaroba_session',
    sessionTtlDays: parseIntEnv(process.env.SESSION_TTL_DAYS, 30),
    inviteCode: process.env.INVITE_CODE?.trim() || undefined,
    maxGarmentsPerUser: parseIntEnv(process.env.MAX_GARMENTS_PER_USER, 500),
    uploadDir,
    maxUploadMb,
    maxUploadBytes: maxUploadMb * 1024 * 1024,
    allowedOrigin: process.env.ALLOWED_ORIGIN || undefined,
    bgRemovalUrl: process.env.BG_REMOVAL_URL || undefined,
    bgRemovalApiKey: process.env.BG_REMOVAL_API_KEY || undefined,
    aiVisionEndpoint:
      process.env.AI_VISION_ENDPOINT ||
      'https://api.openai.com/v1/chat/completions',
    aiVisionApiKey: process.env.AI_VISION_API_KEY || undefined,
    aiVisionModel: process.env.AI_VISION_MODEL || 'gpt-4o-mini',
    clientDistDir,
    nginxAccelPrefix: process.env.NGINX_ACCEL_PREFIX || undefined,
    publicBaseUrl: process.env.PUBLIC_BASE_URL?.replace(/\/$/, '') || undefined,
    mobileUploadTtlMinutes: parseIntEnv(process.env.MOBILE_UPLOAD_TTL_MINUTES, 45),
    superAdminEmail: process.env.SUPERADMIN_EMAIL?.trim().toLowerCase() || undefined,
    ...overrides,
  };
}
