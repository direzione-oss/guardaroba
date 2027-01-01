import type { DbPool } from './connection.js';

interface Migration {
  version: number;
  name: string;
  statements: string[];
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_postgres_schema',
    statements: [
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS garments (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('top', 'shirt', 'trousers', 'skirt', 'outerwear', 'dress', 'jumpsuit', 'shoes', 'accessory', 'bottom', 'one_piece')),
        subcategory TEXT NOT NULL DEFAULT '',
        colors_json TEXT NOT NULL DEFAULT '[]',
        pattern TEXT NOT NULL DEFAULT 'solido' CHECK (pattern IN ('solido', 'righe', 'quadri', 'stampa', 'pois', 'melange')),
        fabric TEXT NOT NULL DEFAULT 'cotone',
        weight TEXT NOT NULL DEFAULT 'medio' CHECK (weight IN ('leggero', 'medio', 'pesante')),
        formality INTEGER NOT NULL DEFAULT 3 CHECK (formality BETWEEN 1 AND 5),
        seasons_json TEXT NOT NULL DEFAULT '["primavera","autunno"]',
        occasions_json TEXT NOT NULL DEFAULT '["casual"]',
        status TEXT NOT NULL DEFAULT 'disponibile' CHECK (status IN ('disponibile', 'in_lavaggio', 'prestato', 'archiviato')),
        notes TEXT NOT NULL DEFAULT '',
        image_path TEXT NOT NULL,
        thumb_path TEXT NOT NULL,
        image_hash TEXT NOT NULL DEFAULT '',
        wear_count INTEGER NOT NULL DEFAULT 0,
        last_worn_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_garments_user ON garments(user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_garments_user_cat_status ON garments(user_id, category, status)`,
      `CREATE INDEX IF NOT EXISTS idx_garments_user_hash ON garments(user_id, image_hash)`,
      `CREATE TABLE IF NOT EXISTS outfits (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('intonato', 'moda')),
        occasion TEXT NOT NULL DEFAULT 'casual',
        score REAL NOT NULL DEFAULT 0,
        explanation TEXT NOT NULL DEFAULT '',
        is_favorite BOOLEAN NOT NULL DEFAULT TRUE,
        share_token TEXT UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_outfits_user ON outfits(user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_outfits_share_token ON outfits(share_token)`,
      `CREATE TABLE IF NOT EXISTS outfit_items (
        outfit_id TEXT NOT NULL REFERENCES outfits(id) ON DELETE CASCADE,
        garment_id TEXT NOT NULL REFERENCES garments(id) ON DELETE CASCADE,
        slot TEXT NOT NULL CHECK (slot IN ('top', 'shirt', 'trousers', 'skirt', 'outerwear', 'dress', 'jumpsuit', 'shoes', 'accessory', 'bottom', 'one_piece')),
        PRIMARY KEY (outfit_id, garment_id)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_outfit_items_garment ON outfit_items(garment_id)`,
      `CREATE TABLE IF NOT EXISTS outfit_feedback (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        outfit_id TEXT REFERENCES outfits(id) ON DELETE SET NULL,
        garment_ids_json TEXT NOT NULL DEFAULT '[]',
        mode TEXT NOT NULL DEFAULT 'intonato',
        action TEXT NOT NULL CHECK (action IN ('like', 'save', 'skip', 'hide')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_feedback_user ON outfit_feedback(user_id, action)`,
      `CREATE TABLE IF NOT EXISTS scheduled_outfits (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        outfit_id TEXT NOT NULL REFERENCES outfits(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'worn', 'skipped')),
        notes TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, date)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_scheduled_user_date ON scheduled_outfits(user_id, date)`,
      `CREATE TABLE IF NOT EXISTS mobile_upload_tokens (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_mobile_tokens_user ON mobile_upload_tokens(user_id)`,
    ],
  },
  {
    version: 2,
    name: 'superadmin_sessions_and_settings',
    statements: [
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ`,
      `CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
    ],
  },
  {
    version: 3,
    name: 'split_garment_categories',
    statements: [
      `ALTER TABLE garments DROP CONSTRAINT IF EXISTS garments_category_check`,
      `UPDATE garments SET category = 'skirt' WHERE category = 'bottom' AND (LOWER(title || ' ' || subcategory) LIKE '%gonna%' OR LOWER(title || ' ' || subcategory) LIKE '%skirt%')`,
      `UPDATE garments SET category = 'trousers' WHERE category = 'bottom'`,
      `UPDATE garments SET category = 'jumpsuit' WHERE category = 'one_piece' AND (LOWER(title || ' ' || subcategory) LIKE '%tuta%' OR LOWER(title || ' ' || subcategory) LIKE '%jumpsuit%')`,
      `UPDATE garments SET category = 'dress' WHERE category = 'one_piece'`,
      `UPDATE garments SET category = 'shirt' WHERE category = 'top' AND (LOWER(title || ' ' || subcategory) LIKE '%camici%' OR LOWER(title || ' ' || subcategory) LIKE '%shirt%') AND LOWER(title || ' ' || subcategory) NOT LIKE '%t-shirt%' AND LOWER(title || ' ' || subcategory) NOT LIKE '%tshirt%'`,
      `ALTER TABLE garments ADD CONSTRAINT garments_category_check CHECK (category IN ('top', 'shirt', 'trousers', 'skirt', 'outerwear', 'dress', 'jumpsuit', 'shoes', 'accessory'))`,
      `ALTER TABLE outfit_items DROP CONSTRAINT IF EXISTS outfit_items_slot_check`,
      `UPDATE outfit_items SET slot = 'trousers' WHERE slot = 'bottom'`,
      `UPDATE outfit_items SET slot = 'dress' WHERE slot = 'one_piece'`,
      `ALTER TABLE outfit_items ADD CONSTRAINT outfit_items_slot_check CHECK (slot IN ('top', 'shirt', 'trousers', 'skirt', 'outerwear', 'dress', 'jumpsuit', 'shoes', 'accessory'))`,
    ],
  },
  {
    version: 4,
    name: 'add_garment_location',
    statements: [
      `ALTER TABLE garments ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT 'Casa'`,
      `CREATE INDEX IF NOT EXISTS idx_garments_user_location ON garments(user_id, location)`,
      `ALTER TABLE mobile_upload_tokens ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT 'Casa'`,
    ],
  },
  {
    version: 5,
    name: 'add_wardrobe_locations',
    statements: [
      `CREATE TABLE IF NOT EXISTS wardrobe_locations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        image_path TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, name)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_wardrobe_locations_user ON wardrobe_locations(user_id)`,
    ],
  },
  {
    version: 6,
    name: 'add_location_sharing',
    statements: [
      `CREATE TABLE IF NOT EXISTS location_shares (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token TEXT NOT NULL UNIQUE,
        label TEXT NOT NULL DEFAULT 'Condivisione famiglia',
        locations_json TEXT NOT NULL DEFAULT '[]',
        permission TEXT NOT NULL DEFAULT 'view' CHECK (permission IN ('view', 'edit')),
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_location_shares_owner ON location_shares(owner_id)`,
      `CREATE TABLE IF NOT EXISTS location_share_members (
        share_id TEXT NOT NULL REFERENCES location_shares(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (share_id, user_id)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_location_share_members_user ON location_share_members(user_id)`,
    ],
  },
];

export async function runMigrations(db: DbPool): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const res = await db.query<{ version: number }>(
    'SELECT version FROM schema_migrations'
  );
  const applied = new Set(res.rows.map((r) => Number(r.version)));

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;

    await db.withTransaction(async (client) => {
      for (const stmt of migration.statements) {
        await client.query(stmt);
      }
      await client.query(
        'INSERT INTO schema_migrations (version, name) VALUES ($1, $2)',
        [migration.version, migration.name]
      );
    });
  }
}
