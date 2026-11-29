import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Pool, type PoolClient } from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let pgPool: Pool | null = null;

export function isPostgresConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function getPostgresPool(): Pool | null {
  if (!isPostgresConfigured()) return null;
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL?.includes('sslmode=require')
        ? { rejectUnauthorized: false }
        : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
    });
  }
  return pgPool;
}

export async function withPostgresRlsContext<T>(
  ctx: {
    schoolId?: number | null;
    portalRole?: string;
    linkedStudentIds?: number[];
    bypass?: boolean;
  },
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const pool = getPostgresPool();
  if (!pool) {
    throw new Error('PostgreSQL DATABASE_URL is not configured.');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.bypass_rls', $1, true)", [ctx.bypass ? 'on' : 'off']);
    await client.query("SELECT set_config('app.current_school_id', $1, true)", [
      ctx.schoolId != null ? String(ctx.schoolId) : '',
    ]);
    await client.query("SELECT set_config('app.current_portal_role', $1, true)", [ctx.portalRole || '']);
    await client.query("SELECT set_config('app.linked_student_ids', $1, true)", [
      (ctx.linkedStudentIds || []).join(','),
    ]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function ensureAndVerifyPostgresRls(): Promise<{
  connected: boolean;
  policiesApplied: number;
  rlsTables: string[];
  error?: string;
}> {
  const pool = getPostgresPool();
  if (!pool) {
    return { connected: false, policiesApplied: 0, rlsTables: [] };
  }
  const client = await pool.connect();
  try {
    const sqlPath = path.resolve(__dirname, '../../django_school/academics/sql/rls_policies.sql');
    if (fs.existsSync(sqlPath)) {
      const rlsSql = fs.readFileSync(sqlPath, 'utf8');
      await client.query(rlsSql);
    }
    const res = await client.query<{ tablename: string; policyname: string }>(
      `SELECT tablename, policyname
       FROM pg_policies
       WHERE schemaname = 'public' AND policyname LIKE 'tenant_isolation_%'
       ORDER BY tablename ASC`
    );
    const rlsTables = Array.from(new Set(res.rows.map((r) => r.tablename)));
    return {
      connected: true,
      policiesApplied: res.rows.length,
      rlsTables,
    };
  } catch (err: unknown) {
    return {
      connected: false,
      policiesApplied: 0,
      rlsTables: [],
      error: err instanceof Error ? err.message : 'Unable to verify PostgreSQL RLS',
    };
  } finally {
    client.release();
  }
}
