const assert = require('node:assert/strict');
const test = require('node:test');
const {
  marketplaceJobRecord,
} = require('./service.service');
const {
  assertClientServiceCharge,
  priorityOfferAmount,
  standardTaskCharge,
} = require('./service-pricing');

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
      priorityOffer: 150,
      requestedWithinHours: 2,
    },
  });

  assert.equal(record.title, 'Emergency: PLC Fault');
  assert.equal(record.category, 'Emergency Service');
  assert.equal(record.urgency, 'urgent');
  assert.equal(record.prioritySurcharge, 150);
  assert.equal(record.serviceCharge, 1399);
  assert.equal(record.scheduledAt, null);
  assert.match(record.description, /PLC stopped at the north panel/);
  assert.match(record.description, /Requested within: 2 hours/);
  assert.deepEqual(record.issueTags, ['PLC Fault']);
});

test('server pricing maps electrician task choices and ignores client-supplied fixed prices', () => {
  const choices = [
    { option: { name: 'Electrician' } },
    { option: { name: 'Socket / switch repair' } },
  ];
  assert.equal(standardTaskCharge(choices), 399);
  assert.equal(standardTaskCharge([{ option: { name: 'MCB / DB work' } }]), 599);
  assert.equal(standardTaskCharge([
    { option: { name: 'Motor / Machine Wiring', summary: 'Motor not starting, burnt wiring' } },
    { option: { name: 'Wire cut' } },
  ], 'electrician'), 899);
  assert.equal(standardTaskCharge([
    { option: { name: 'VFD Panel / Control Panel', summary: 'Panel wiring, control circuit fault' } },
  ], 'panel_mcc'), 1499);
  assert.equal(assertClientServiceCharge(399, 399), undefined);
  assert.throws(() => assertClientServiceCharge(1, 399), {
    code: 'SERVICE_CHARGE_CHANGED',
  });
  assert.equal(priorityOfferAmount('urgent', 150), 150);
  assert.equal(priorityOfferAmount('critical', undefined), 200);
  assert.throws(() => priorityOfferAmount('urgent', 180), {
    code: 'VALIDATION_ERROR',
  });

  const record = marketplaceJobRecord({
    row: { request_number: 'QS-2026-000002', company_name: 'Example Plant' },
    site: { address: '12 Industrial Road', city: 'Pune', latitude: 18.5, longitude: 73.8 },
    user: { id: 'customer-1', phone: '+919876543210', email: 'customer@example.com' },
    flow: { category: { code: 'electrician', name: 'Electrician', summary: '' } },
    resolved: { choices },
    details: { answers: [] },
    body: { priorityLevel: 'standard', standardTaskCharge: 1 },
  });
  assert.equal(record.serviceCharge, 399);
});

