const { Pool } = require('pg');
const { getDatabaseConfig } = require('./shared');

const poolMax = Number(process.env.DB_POOL_MAX || 15);
const pool = new Pool({
  ...getDatabaseConfig(),
  max: Number.isInteger(poolMax) && poolMax >= 10 && poolMax <= 20 ? poolMax : 15,
  query_timeout: 10000,
  statement_timeout: 10000,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL idle-client error:', error.code || error.name || 'unknown');
});

async function connectDatabase() {
  const client = await pool.connect();
  try {
    await client.query('SELECT 1');
  } finally {
    client.release();
  }
}

module.exports = { pool, connectDatabase };
