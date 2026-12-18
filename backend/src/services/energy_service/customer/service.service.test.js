const assert = require('node:assert/strict');
const test = require('node:test');
const {
  assertCancellationFeeConfirmation,
  cancellationEstimate,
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
      priorityOffer: 180,
      requestedWithinHours: 2,
    },
  });

  assert.equal(record.title, 'Emergency: PLC Fault');
  assert.equal(record.category, 'Emergency Service');
  assert.equal(record.urgency, 'urgent');
  assert.equal(record.prioritySurcharge, 180);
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
  assert.equal(assertClientServiceCharge(399, 399), undefined);
  assert.throws(() => assertClientServiceCharge(1, 399), {
    code: 'SERVICE_CHARGE_CHANGED',
  });
  assert.equal(priorityOfferAmount('urgent', 180), 180);
  assert.equal(priorityOfferAmount('critical', undefined), 200);
  assert.throws(() => priorityOfferAmount('urgent', 181), {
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

test('cancellation fee uses lifecycle percentage and server-held service base', () => {
  const assigned = cancellationEstimate({
    service_charge: 499,
    priority_surcharge: 200,
  }, 'assigned');
  assert.deepEqual(assigned, {
    amount: 140,
    baseAmount: 699,
    baseDescription: 'fixed service charge plus priority extra charge',
    lifecycleStatus: 'assigned',
    stageLabel: 'Specialist assigned',
    feePercent: 20,
    paymentStatus: 'not_collected_in_app',
    currency: 'INR',
  });

  const inProgress = cancellationEstimate({
    service_charge: 499,
    priority_surcharge: 200,
    quote_status: 'approved',
    quote_total_amount: 1500,
    quote_gst_amount: 270,
  }, 'in_progress');
  assert.equal(inProgress.baseAmount, 1770);
  assert.equal(inProgress.amount, 531);
  assert.equal(inProgress.feePercent, 30);
  assert.equal(cancellationEstimate({}, 'searching').amount, 0);

  assert.throws(() => assertCancellationFeeConfirmation({}, assigned), {
    code: 'CANCELLATION_FEE_CONFIRMATION_REQUIRED',
  });
  assert.throws(() => assertCancellationFeeConfirmation({
    confirmCancellationFee: true,
    expectedCancellationFee: 140,
    expectedCancellationFeePercent: 20,
    expectedCancellationBaseAmount: 699,
    expectedCancellationStatus: 'in_progress',
  }, assigned), {
    code: 'CANCELLATION_FEE_CHANGED',
  });
  assert.doesNotThrow(() => assertCancellationFeeConfirmation({
    confirmCancellationFee: true,
    expectedCancellationFee: 140,
    expectedCancellationFeePercent: 20,
    expectedCancellationBaseAmount: 699,
    expectedCancellationStatus: 'assigned',
  }, assigned));
});
