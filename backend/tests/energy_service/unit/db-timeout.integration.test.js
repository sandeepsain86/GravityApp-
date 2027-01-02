const test = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../../../src/config/energy_service/db');
const { errorHandler } = require('../../../src/middleware/energy_service/error.middleware');

test('live PostgreSQL statement timeout maps to a safe 503 envelope', async () => {
  const client = await pool.connect();
  let caught;
  try {
    await client.query('SET statement_timeout = 50');
    await client.query('SELECT pg_sleep(1)');
  } catch (error) {
    caught = error;
  } finally {
    try { await client.query('SET statement_timeout = 10000'); } catch (_err) {}
    client.release();
  }
  assert.ok(caught, 'expected the sleeping query to time out');
  const res = {
    headersSent: false,
    status(code) { this.state.status = code; return this; },
    json(body) { this.state.body = body; return this; },
    state: {},
  };
  errorHandler(caught, { requestId: 'timeout-1', method: 'GET', originalUrl: '/api/health' }, res, () => {});
  assert.equal(res.state.status, 503);
  assert.equal(res.state.body.error.code, 'DATABASE_UNAVAILABLE');
  assert.equal(JSON.stringify(res.state.body).includes('pg_sleep'), false);
});
