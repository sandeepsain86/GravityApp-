const test = require('node:test');
const assert = require('node:assert/strict');
const { apiEnvelope } = require('../../../src/middleware/apiEnvelope.middleware');

function response() {
  let body;
  return {
    json(value) { body = value; return this; },
    get body() { return body; },
  };
}

test('normalizes provider success and error to one envelope', () => {
  const req = { requestId: 'request-1' };
  const res = response();
  apiEnvelope(req, res, () => {});
  res.json({ success: true, message: 'ok', data: { id: 1 } });
  assert.deepEqual(res.body, { success: true, message: 'ok', data: { id: 1 } });
  res.json({ success: false, message: 'bad', code: 'BAD' });
  assert.deepEqual(res.body, {
    success: false,
    error: { code: 'BAD', message: 'bad', requestId: 'request-1' },
  });
});

test('normalizes nested provider error objects and keeps request IDs', () => {
  const req = { requestId: 'request-9' };
  const res = response();
  apiEnvelope(req, res, () => {});
  res.json({ success: false, error: { message: 'Denied' } });
  assert.deepEqual(res.body, {
    success: false,
    error: { code: 'ERROR', message: 'Denied', requestId: 'request-9' },
  });
});
