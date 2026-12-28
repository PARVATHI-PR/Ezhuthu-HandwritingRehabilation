import pg from 'pg';
const { Pool } = pg;
export const pool = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false } }) : null;
export function requireDb(req,res,next){ if(!pool) return res.status(503).json({error:'Database is not configured. Set DATABASE_URL and run server/schema.sql.'}); next(); }
