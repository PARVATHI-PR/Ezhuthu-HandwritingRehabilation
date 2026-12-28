import '../server/config.js';
import { pool } from '../server/db.js';

if (!pool) {
  console.error('DATABASE_URL is not configured in the process environment, .env.local, or .env.');
  process.exitCode = 1;
} else {
  try {
    const identity = await pool.query('SELECT current_user AS db_role, current_database() AS db_name');
    const columns = await pool.query(
      `SELECT table_name, column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = ANY($1::text[])
       ORDER BY table_name, ordinal_position`,
      [['users', 'samples', 'exercise_sessions', 'therapist_assignments']],
    );
    const rls = await pool.query(
      `SELECT c.relname AS table_name,
              c.relrowsecurity AS rls_enabled,
              c.relforcerowsecurity AS rls_forced,
              has_table_privilege(current_user, c.oid, 'SELECT') AS select_allowed,
              has_table_privilege(current_user, c.oid, 'INSERT') AS insert_allowed,
              has_table_privilege(current_user, c.oid, 'UPDATE') AS update_allowed
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relname = ANY($1::text[])
       ORDER BY c.relname`,
      [['users', 'samples', 'exercise_sessions', 'therapist_assignments']],
    );
    const policies = await pool.query(
      `SELECT tablename, policyname, cmd, roles
       FROM pg_policies
       WHERE schemaname = 'public'
       ORDER BY tablename, policyname`,
    );

    console.log(JSON.stringify({
      connected: true,
      identity: identity.rows[0],
      columns: columns.rows,
      rls: rls.rows,
      policies: policies.rows,
    }, null, 2));
  } catch (error) {
    console.error(JSON.stringify({ connected: false, code: error.code || error.name || 'unknown' }));
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
