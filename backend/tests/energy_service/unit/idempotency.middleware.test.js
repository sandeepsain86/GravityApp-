const test = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../../../src/config/energy_service/db');
const { idempotency } = require('../../../src/middleware/idempotency.middleware');

function request() {
  return {
    method: 'POST',
    originalUrl: '/api/customer/service-requests',
    body: { title: 'test' },
    auth: { userId: '11111111-1111-4111-8111-111111111111' },
    get(name) {
      return name.toLowerCase() === 'x-request-id' ? 'request-1' : undefined;
    },
  };
}

function response() {
  const state = { statusCode: 200, body: null };
  return {
    statusCode: 200,
    status(code) { state.statusCode = code; this.statusCode = code; return this; },
    json(body) { state.body = body; return this; },
    on() {},
    get state() { return state; },
  };
}

test('same request id replays the stored response', async () => {
  const originalQuery = pool.query;
  let inserted = false;
  pool.query = async (sql) => {
    if (sql.includes('INSERT INTO request_idempotency')) {
      if (!inserted) {
        inserted = true;
        return { rows: [{ key: 'key' }] };
      }
      return { rows: [] };
    }
    if (sql.includes('SELECT status,response_json')) {
      return { rows: [{ status: 'done', response_json: JSON.stringify({ status: 201, body: { success: true, data: { id: '1' } } }) }] };
    }
    return { rows: [] };
  };
  try {
    const first = response();
    await idempotency(request(), first, () => {});
    first.json({ success: true, data: { id: '1' } });
    const second = response();
    await idempotency(request(), second, () => {});
    assert.deepEqual(second.state.body, { success: true, data: { id: '1' } });
    assert.equal(second.state.statusCode, 201);
  } finally {
    pool.query = originalQuery;
  }
});
