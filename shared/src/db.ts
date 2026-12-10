import pg from 'pg';
import { addHealthCheck, env } from './http.ts';
import { log } from './mask.ts';

export type Db = {
  query<T = any>(text: string, params?: unknown[]): Promise<{ rows: T[]; rowCount: number | null }>;
};

// Return DATE columns as plain "YYYY-MM-DD" strings (no time-zone shifting).
pg.types.setTypeParser(1082, (v) => v);

/** Connects to this service's own database with this service's own user, and creates its tables. */
export async function connectDb(name: string, schema: string): Promise<pg.Pool> {
  const pool = new pg.Pool({
    host: env('DB_HOST'),
    port: Number(env('DB_PORT', '5432')),
    database: env('DB_NAME'),
    user: env('DB_USER'),
    password: env('DB_PASSWORD'),
    max: 8,
  });
  for (let attempt = 1; ; attempt++) {
    try {
      await pool.query(schema);
      addHealthCheck(() => pool.query('SELECT 1'));
      return pool;
    } catch (error) {
      if (attempt >= 30) throw error;
      log(name, `database not ready (${(error as Error).message}), retrying`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

/** Multi-row insert with parameterised values. */
export async function insertRows(db: Db, table: string, rows: Record<string, unknown>[]): Promise<void> {
  if (rows.length === 0) return;
  const columns = Object.keys(rows[0]);
  const params: unknown[] = [];
  const values = rows.map((row) => `(${columns.map((c) => `$${params.push(row[c])}`).join(',')})`);
  await db.query(`INSERT INTO ${table} (${columns.join(',')}) VALUES ${values.join(',')} ON CONFLICT DO NOTHING`, params);
}
