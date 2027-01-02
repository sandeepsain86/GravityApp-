const { Pool } = require('pg');
const { getDatabaseConfig } = require('../src/config/shared');

const pool = new Pool({ ...getDatabaseConfig(), max: 1 });

(async () => {
  const provider = await pool.query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema='energy_provider' AND table_name='users'
    ORDER BY ordinal_position
  `);
  const pub = await pool.query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='users' AND column_name='push_token'
  `);
  console.log(JSON.stringify({
    providerHasPush: provider.rows.some((row) => row.column_name === 'push_token'),
    publicHasPush: pub.rowCount > 0,
    providerCols: provider.rows.map((row) => row.column_name),
  }, null, 2));
  await pool.end();
})().catch(async (error) => {
  console.error(error.message);
  try { await pool.end(); } catch (_err) {}
  process.exit(1);
});
