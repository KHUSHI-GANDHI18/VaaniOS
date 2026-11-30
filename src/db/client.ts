import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

const { Pool } = pg;

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

type EngineKind = 'postgres' | 'pglite';

let engineKind: EngineKind = 'pglite';
let pool: pg.Pool | null = null;
let pglite: PGlite | null = null;
let initPromise: Promise<void> | null = null;

function getMigrationsDir(): string {
  return path.resolve(process.cwd(), 'src', 'db', 'migrations');
}

export async function initDatabase(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (databaseUrl && !databaseUrl.includes('MY_')) {
      engineKind = 'postgres';
      pool = new Pool({
        connectionString: databaseUrl,
        max: 12,
        idleTimeoutMillis: 30000,
      });
      await pool.query('SELECT 1');
    } else {
      engineKind = 'pglite';
      const dataDir = path.resolve(process.cwd(), 'data', 'pglite');
      fs.mkdirSync(dataDir, { recursive: true });
      pglite = new PGlite(dataDir);
      await pglite.waitReady;
    }

    await runMigrations();
  })();
  return initPromise;
}

export function getEngineKind(): EngineKind {
  return engineKind;
}

export async function query<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  await initDatabase();
  if (engineKind === 'postgres' && pool) {
    const res = await pool.query(sql, params);
    return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
  }
  if (!pglite) throw new Error('PGlite not initialized');
  const res = await pglite.query<T>(sql, params);
  return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
}

export async function withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
  await initDatabase();
  if (engineKind === 'postgres' && pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const executor: DbExecutor = {
        async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []) {
          const res = await client.query(sql, params);
          return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
        },
      };
      const out = await fn(executor);
      await client.query('COMMIT');
      return out;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  if (!pglite) throw new Error('PGlite not initialized');
  return pglite.transaction(async (pgTx) => {
    const executor: DbExecutor = {
      async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []) {
        const res = await pgTx.query<R>(sql, params);
        return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
      },
    };
    return fn(executor);
  });
}

async function execRawSql(sql: string): Promise<void> {
  if (engineKind === 'postgres' && pool) {
    await pool.query(sql);
    return;
  }
  if (!pglite) throw new Error('PGlite not initialized');
  await pglite.exec(sql);
}

async function runMigrations(): Promise<void> {
  const dir = getMigrationsDir();
  if (!fs.existsSync(dir)) return;

  await execRawSql(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    const existing =
      engineKind === 'postgres' && pool
        ? await pool.query('SELECT version FROM schema_migrations WHERE version = $1', [version])
        : await pglite!.query('SELECT version FROM schema_migrations WHERE version = $1', [version]);

    if (existing.rows.length === 0) {
      const sql = fs.readFileSync(path.join(dir, file), 'utf8');
      await execRawSql(sql);
      if (engineKind === 'postgres' && pool) {
        await pool.query('INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING', [version]);
      } else {
        await pglite!.query('INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING', [version]);
      }
    }
  }
}

export async function closeDatabase(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
  if (pglite) {
    await pglite.close();
    pglite = null;
  }
  initPromise = null;
}
