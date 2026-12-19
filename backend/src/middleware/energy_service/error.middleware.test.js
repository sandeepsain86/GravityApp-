const { test } = require('node:test');
const assert = require('node:assert/strict');
const { errorHandler } = require('./error.middleware');

function responseCapture() {
  return {
    statusCode: null,
    headers: {},
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('error responses and logs share a request id with sanitized request path', () => {
  const req = {
    requestId: 'profile-save-123',
    method: 'PATCH',
    originalUrl: '/api/profile?private=value',
  };
  const res = responseCapture();
  const previousError = console.error;
  let logged;
  console.error = (message) => { logged = JSON.parse(message); };
  try {
    errorHandler(new Error('database failure'), req, res, (error) => { throw error; });
  } finally {
    console.error = previousError;
  }

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.error.requestId, req.requestId);
  assert.equal(logged.requestId, req.requestId);
  assert.equal(logged.method, 'PATCH');
  assert.equal(logged.path, '/api/profile');
});
