const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateCancellationSettlement,
  presentSettlement,
  toPaise,
} = require('./cancellationSettlement');

test('pre-arrival settlement charges only verified travel and applies GST once', () => {
  const settlement = calculateCancellationSettlement({
    checkedIn: false,
    travelExpense: '100.00',
    travelVerified: true,
  });

  assert.deepEqual(settlement.componentsPaise, {
    work: 0,
    diagnosis: 0,
    approvedAdditional: 0,
    travel: 10000,
    serviceGst: 0,
    travelGst: 1800,
    subtotal: 10000,
    total: 11800,
    providerGross: 10000,
    platformCommission: 0,
    providerNet: 10000,
  });
});

test('accepted estimate settlement prorates work and counts separate approved charges once', () => {
  const settlement = presentSettlement(calculateCancellationSettlement({
    checkedIn: true,
    acceptedQuote: {
      service_charge: '2000.00',
      parts_total: '0.00',
      priority_surcharge: '0.00',
      diagnosis_charge: '200.00',
      additional_charges: [{ description: 'Approved extra', amount: '100.00' }],
      gst_rate: 18,
    },
    diagnosisCompleted: true,
    completionPercent: 50,
    travelExpense: '100.00',
    travelVerified: true,
  }));

  assert.deepEqual(settlement.components, {
    work: 1000,
    diagnosis: 200,
    approvedAdditional: 100,
    travel: 100,
    serviceGst: 234,
    travelGst: 18,
    subtotal: 1400,
    total: 1652,
    providerGross: 1400,
    platformCommission: 130,
    providerNet: 1270,
  });
});

test('unverified travel is excluded and customer percentage is bounded', () => {
  const settlement = calculateCancellationSettlement({
    checkedIn: true,
    acceptedQuote: {
      service_charge: 1000,
      parts_total: 0,
      priority_surcharge: 0,
      diagnosis_charge: 0,
      additional_charges: [],
      gst_rate: 18,
    },
    completionPercent: 35,
    travelExpense: 500,
    travelVerified: false,
  });

  assert.equal(settlement.componentsPaise.travel, 0);
  assert.throws(() => calculateCancellationSettlement({
    acceptedQuote: { service_charge: 1000, gst_rate: 18 },
    completionPercent: 34,
  }), /between 35 and 95/);
  assert.equal(toPaise('12.34'), 1234);
  assert.throws(() => toPaise('12.345'), /at most two decimal places/);
});
