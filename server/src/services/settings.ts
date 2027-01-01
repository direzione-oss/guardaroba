import type { AppConfig } from '../config.js';
import type { DbPool } from '../db/connection.js';

export interface RuntimeSettings {
  registrationsEnabled: boolean;
  inviteCode: string;
  maxGarmentsPerUser: number;
  aiVisionEndpoint: string;
  aiVisionModel: string;
  aiVisionApiKey: string;
  bgRemovalUrl: string;
}

export async function getRuntimeSettings(
  db: DbPool,
  config: AppConfig
): Promise<RuntimeSettings> {
  const res = await db.query<{ key: string; value: string }>(
    'SELECT key, value FROM app_settings'
  );
  const map = new Map<string, string>();
  for (const row of res.rows) {
    map.set(row.key, row.value);
  }

  const maxGarmentsRaw = Number.parseInt(
    map.get('max_garments_per_user') || '',
    10
  );

  return {
    registrationsEnabled:
      map.has('registrations_enabled')
        ? map.get('registrations_enabled') === 'true'
        : true,
    inviteCode: map.has('invite_code')
      ? map.get('invite_code') || ''
      : config.inviteCode || '',
    maxGarmentsPerUser:
      Number.isFinite(maxGarmentsRaw) && maxGarmentsRaw >= 10
        ? maxGarmentsRaw
        : config.maxGarmentsPerUser,
    aiVisionEndpoint:
      map.get('ai_vision_endpoint') ||
      config.aiVisionEndpoint ||
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    aiVisionModel:
      map.get('ai_vision_model') || config.aiVisionModel || 'gemini-2.5-flash',
    aiVisionApiKey: map.has('ai_vision_api_key')
      ? map.get('ai_vision_api_key') || ''
      : config.aiVisionApiKey || '',
    bgRemovalUrl: map.has('bg_removal_url')
      ? map.get('bg_removal_url') || ''
      : config.bgRemovalUrl || '',
  };
}

export async function upsertRuntimeSetting(
  db: DbPool,
  key: string,
  value: string
): Promise<void> {
  await db.query(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, value]
  );
}

export function applyRuntimeToConfig(
  config: AppConfig,
  settings: RuntimeSettings
): AppConfig {
  return {
    ...config,
    inviteCode: settings.inviteCode || undefined,
    maxGarmentsPerUser: settings.maxGarmentsPerUser,
    aiVisionEndpoint: settings.aiVisionEndpoint || undefined,
    aiVisionModel: settings.aiVisionModel,
    aiVisionApiKey: settings.aiVisionApiKey || undefined,
    bgRemovalUrl: settings.bgRemovalUrl || undefined,
  };
}
