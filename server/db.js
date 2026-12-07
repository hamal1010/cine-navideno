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
    ALTER TABLE participants ADD COLUMN IF NOT EXISTS voted_updated_at timestamptz;
    CREATE TABLE IF NOT EXISTS votes (
      participant_id uuid NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      movie_id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (participant_id, movie_id)
    );
    DO $$ BEGIN
      IF (SELECT count(*) FROM information_schema.key_column_usage WHERE table_name='votes' AND constraint_name='votes_pkey') = 1 THEN
        ALTER TABLE votes DROP CONSTRAINT votes_pkey;
        ALTER TABLE votes ADD PRIMARY KEY (participant_id, movie_id);
      END IF;
    END $$;
    CREATE TABLE IF NOT EXISTS conflicts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name text NOT NULL,
      name_norm text NOT NULL,
      movie_id text,
      movie_ids text[],
      secret_hash text NOT NULL,
      device_hash text,
      status text NOT NULL DEFAULT 'pending',
      participant_token text,
      participant_id uuid,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE conflicts ADD COLUMN IF NOT EXISTS movie_ids text[];
    ALTER TABLE conflicts ALTER COLUMN movie_id DROP NOT NULL;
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
