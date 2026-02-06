import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export async function query<T>(text: string, params?: unknown[]): Promise<T[]> {
  const result = await pool.query(text, params);
  return result.rows as T[];
}

export async function queryOne<T>(text: string, params?: unknown[]): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function initDb(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS monitored_messages (
      id SERIAL PRIMARY KEY,
      address VARCHAR(42) NOT NULL,
      chain_id VARCHAR(20) NOT NULL,
      message_hash VARCHAR(66) NOT NULL,
      webhook_id VARCHAR(255) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'pending',
      order_uid VARCHAR(255),
      added_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      posted_at TIMESTAMP WITH TIME ZONE,
      UNIQUE(message_hash)
    )
  `);

  // Add new columns if they don't exist (for existing databases)
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_name = 'monitored_messages' AND column_name = 'status') THEN
        ALTER TABLE monitored_messages ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'pending';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_name = 'monitored_messages' AND column_name = 'order_uid') THEN
        ALTER TABLE monitored_messages ADD COLUMN order_uid VARCHAR(255);
      END IF;
      IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_name = 'monitored_messages' AND column_name = 'posted_at') THEN
        ALTER TABLE monitored_messages ADD COLUMN posted_at TIMESTAMP WITH TIME ZONE;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_name = 'monitored_messages' AND column_name = 'expires_at') THEN
        ALTER TABLE monitored_messages ADD COLUMN expires_at TIMESTAMP WITH TIME ZONE;
      END IF;
    END $$;
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_monitored_messages_expires
    ON monitored_messages(expires_at)
    WHERE status = 'pending'
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_monitored_messages_lookup
    ON monitored_messages(LOWER(address), chain_id, message_hash)
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_monitored_messages_status
    ON monitored_messages(status)
  `);

  console.log("[DB] Database initialized");
}

export async function closeDb(): Promise<void> {
  await pool.end();
}

export { pool };
