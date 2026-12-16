const assert = require('node:assert/strict');
const test = require('node:test');
const { marketplaceJobRecord } = require('./service.service');

test('Emergency marketplace job preserves the issue, response window, and billable surcharge', () => {
  const record = marketplaceJobRecord({
    row: { request_number: 'QS-2026-000001', company_name: 'Example Plant' },
    site: {
      address: '12 Industrial Road',
      city: 'Pune',
      latitude: 18.5204,
      longitude: 73.8567,
    },
    user: {
      id: 'customer-1',
      name: 'Customer',
      phone: '+919876543210',
      email: 'customer@example.com',
    },
    flow: {
      category: {
        code: 'emergency_marketplace',
        name: 'Emergency Service',
        summary: 'Urgent electrical response.',
      },
    },
    resolved: {
      choices: [{ option: { name: 'PLC Fault' } }],
    },
    details: { answers: [] },
    body: {
      requestTitle: 'Emergency: PLC Fault',
      requestDetails: 'PLC stopped at the north panel.',
      priorityLevel: 'urgent',
      priorityOffer: 180,
      requestedWithinHours: 2,
    },
  });

  assert.equal(record.title, 'Emergency: PLC Fault');
  assert.equal(record.category, 'Emergency Service');
  assert.equal(record.urgency, 'urgent');
  assert.equal(record.prioritySurcharge, 180);
  assert.equal(record.scheduledAt, null);
  assert.match(record.description, /PLC stopped at the north panel/);
  assert.match(record.description, /Requested within: 2 hours/);
  assert.deepEqual(record.issueTags, ['PLC Fault']);
});
