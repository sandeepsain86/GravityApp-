const assert = require('node:assert/strict');
const test = require('node:test');
const cancellations = require('./service-cancellation.service');

test('provider cancellation endpoints reject invalid job IDs before database access', async () => {
  const invalidIds = ['0', '-1', '1.5', '1e3', '9007199254740992', 'not-an-id'];
  const endpoints = [
    (id) => cancellations.requestProviderCancellation({ id: 1 }, id, { reason: 'Provider unavailable.' }),
    (id) => cancellations.requestExpertAssistance({ id: 1 }, id, { confirm: true }),
    (id) => cancellations.getProviderCancellationCase({ id: 1 }, id),
    (id) => cancellations.submitProviderFeedback({ id: 1 }, id, { rating: 5 }),
  ];

  for (const invalidId of invalidIds) {
    for (const endpoint of endpoints) {
      await assert.rejects(endpoint(invalidId), (error) => error.code === 'VALIDATION_ERROR');
    }
  }
});
