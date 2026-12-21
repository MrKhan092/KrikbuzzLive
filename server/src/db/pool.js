import pg from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;

function buildSslConfig(connectionString) {
  try {
    const url = new URL(connectionString);
    const sslMode = url.searchParams.get('sslmode');
    if (sslMode === 'disable') return false;
    const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (isLocal && sslMode !== 'require') return false;
    return { rejectUnauthorized: true };
  } catch {
    return false;
  }
}

let pool;

export function getPool() {
  if (!pool) {
    if (!env.databaseUrl) {
      throw new Error('DATABASE_URL is not set. Add your Neon PostgreSQL URL to server/.env.');
    }

    pool = new Pool({
      connectionString: env.databaseUrl,
      ssl: buildSslConfig(env.databaseUrl),
      max: 15,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });

    pool.on('error', (err) => {
      console.error('Unexpected PostgreSQL pool error:', err);
    });
  }

  return pool;
}

export async function query(text, params) {
  return getPool().query(text, params);
}

export async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}
