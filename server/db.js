import pg from 'pg';

const { Pool } = pg;
if (!process.env.DATABASE_URL) {
  console.error('Falta DATABASE_URL');
  process.exit(1);
}
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 8,
  idleTimeoutMillis: 30000,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

export async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS settings (
      key text PRIMARY KEY,
      value jsonb NOT NULL
    );
    CREATE TABLE IF NOT EXISTS participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name text NOT NULL,
      name_norm text NOT NULL,
      token_hash text NOT NULL,
      device_hash text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS participants_norm_idx ON participants(name_norm);
    CREATE TABLE IF NOT EXISTS votes (
      participant_id uuid PRIMARY KEY REFERENCES participants(id) ON DELETE CASCADE,
      movie_id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS conflicts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name text NOT NULL,
      name_norm text NOT NULL,
      movie_id text NOT NULL,
      secret_hash text NOT NULL,
      device_hash text,
      status text NOT NULL DEFAULT 'pending',
      participant_token text,
      participant_id uuid,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
}

export async function getSetting(key, fallback = null) {
  const r = await pool.query('SELECT value FROM settings WHERE key=$1', [key]);
  return r.rows.length ? r.rows[0].value : fallback;
}
export async function setSetting(key, value) {
  await pool.query(
    `INSERT INTO settings(key,value) VALUES($1,$2::jsonb)
     ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`,
    [key, JSON.stringify(value)]
  );
}
