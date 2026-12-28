import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

function shouldUseSsl(connectionString) {
  if (!connectionString) return false;
  if (/[?&]sslmode=disable(?:&|$)/i.test(connectionString)) return false;
  if (/[?&]sslmode=(?:require|verify-ca|verify-full)(?:&|$)/i.test(connectionString)) {
    return { rejectUnauthorized: false };
  }
  try {
    const { hostname } = new URL(connectionString);
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') {
      return false;
    }
  } catch {
    if (connectionString.includes('localhost') || connectionString.includes('127.0.0.1')) {
      return false;
    }
  }
  return { rejectUnauthorized: false };
}

const databaseUrl = (process.env.DATABASE_URL || '').trim();
export const pool = databaseUrl
  ? new Pool({ connectionString: databaseUrl, ssl: shouldUseSsl(databaseUrl) })
  : null;

if (pool) {
  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL client error:', err);
  });
}

export function requireDb(_req, res, next) {
  if (!pool) {
    return res.status(503).json({
      error: 'Database is not configured. Set DATABASE_URL and run server/schema.sql.',
    });
  }
  next();
}
