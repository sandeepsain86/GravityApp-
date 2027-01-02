const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { buildLimiter } = require('../../../src/middleware/energy_service/rateLimit.middleware');
const { userRateLimit } = require('../../../src/middleware/userRateLimit.middleware');
const { listen, api } = require('../helpers');

test('HTTP rate limiter returns the standard error envelope', async () => {
  const app = express();
  app.use(buildLimiter({ windowMs: 60000, max: 1 }));
  app.post('/ping', (_req, res) => res.json({ success: true, data: {} }));
  const harness = await listen(app);
  try {
    const first = await api(harness.base, '/ping', { method: 'POST', body: {} });
    assert.equal(first.status, 200);
    const second = await api(harness.base, '/ping', { method: 'POST', body: {} });
    assert.equal(second.status, 429);
    assert.equal(second.payload.success, false);
    assert.equal(second.payload.error.code, 'RATE_LIMITED');
  } finally {
    await harness.close();
  }
});

test('a user rate limit does not block another user from the same IP', async () => {
  const app = express();
  app.use((req, _res, next) => {
    req.user = { id: req.get('x-test-user') };
    next();
  });
  app.use(userRateLimit);
  app.get('/ping', (_req, res) => res.json({ success: true, data: {} }));
  const harness = await listen(app);
  try {
    for (let request = 0; request < 100; request += 1) {
      const response = await api(harness.base, '/ping', {
        headers: { 'x-test-user': 'user-one' },
      });
      assert.equal(response.status, 200);
    }

    const limitedUser = await api(harness.base, '/ping', {
      headers: { 'x-test-user': 'user-one' },
    });
    const unaffectedUser = await api(harness.base, '/ping', {
      headers: { 'x-test-user': 'user-two' },
    });

    assert.equal(limitedUser.status, 429);
    assert.equal(limitedUser.payload.error.code, 'RATE_LIMITED');
    assert.equal(unaffectedUser.status, 200);
  } finally {
    await harness.close();
  }
});
