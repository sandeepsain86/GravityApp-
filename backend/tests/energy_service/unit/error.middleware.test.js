const test = require('node:test');
const assert = require('node:assert/strict');
const { errorHandler } = require('../../../src/middleware/energy_service/error.middleware');

function response() {
  const state = {};
  return {
    headersSent: false,
    status(code) { state.status = code; return this; },
    json(body) { state.body = body; return this; },
    state,
  };
}

test('database timeout returns a safe 503 envelope', () => {
  const res = response();
  const error = Object.assign(new Error('connection timeout'), { code: 'ETIMEDOUT' });
  errorHandler(error, { requestId: 'request-1', method: 'GET', originalUrl: '/api/test' }, res, () => {});
  assert.equal(res.state.status, 503);
  assert.equal(res.state.body.error.code, 'DATABASE_UNAVAILABLE');
  assert.equal(res.state.body.error.message, 'Database is temporarily unavailable. Try again.');
  assert.equal(res.state.body.error.requestId, 'request-1');
});

test('provider ApiError keeps its HTTP status on customer routes', () => {
  const { ApiError } = require('../../../src/utils/energy_provider/apiError');
  const res = response();
  errorHandler(ApiError.forbidden('This support chat does not belong to you'), { requestId: 'request-3' }, res, () => {});
  assert.equal(res.state.status, 403);
  assert.equal(res.state.body.error.message, 'This support chat does not belong to you');
});

test('unexpected error does not leak internals', () => {
  const res = response();
  errorHandler(new Error('SECRET_DATABASE_DETAIL'), { requestId: 'request-2' }, res, () => {});
  assert.equal(res.state.status, 500);
  assert.equal(res.state.body.error.code, 'INTERNAL_ERROR');
  assert.equal(res.state.body.error.message, 'Something went wrong. Please try again.');
  assert.equal(JSON.stringify(res.state.body).includes('SECRET_DATABASE_DETAIL'), false);
});
