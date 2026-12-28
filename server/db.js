import './config.js';
import pg from 'pg';

const { Pool } = pg;

function poolOptions(connectionString) {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  // node-postgres lets sslmode in the URL replace the explicit `ssl` object.
  // Remove only that option, then enforce TLS for Supabase and other remote DBs.
  const sslMode = url.searchParams.get('sslmode')?.toLowerCase();
  url.searchParams.delete('sslmode');
  const host = url.hostname.toLowerCase();
  const local = ['localhost', '127.0.0.1', '::1'].includes(host);
  const supabase = host.endsWith('.supabase.co') || host.endsWith('.pooler.supabase.com');
  const ssl = local && sslMode !== 'require'
    ? false
    : { rejectUnauthorized: sslMode === 'require' && !supabase ? false : true };

  return {
    connectionString: url.toString(),
    ssl,
    max: 8,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
    application_name: 'ezhuthu-rehabilitation-api',
  };
}

export const pool = process.env.DATABASE_URL
  ? new Pool(poolOptions(process.env.DATABASE_URL))
  : null;

pool?.on('error', (error) => {
  // Do not log the connection URL or credentials.
  console.error('PostgreSQL idle connection error:', error.code || error.name || 'unknown');
});

export async function checkDatabase() {
  if (!pool) return { configured: false, connected: false };
  try {
    await pool.query('SELECT 1');
    return { configured: true, connected: true };
  } catch (error) {
    return { configured: true, connected: false, code: error.code || 'DB_CONNECTION_FAILED' };
  }
}

export function requireDb(_req, res, next) {
  if (!pool) {
    return res.status(503).json({ error: 'Database is not configured. Set DATABASE_URL in .env or .env.local.' });
  }
  return next();
}
