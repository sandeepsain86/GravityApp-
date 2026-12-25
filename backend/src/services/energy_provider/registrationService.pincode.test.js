const assert = require('node:assert/strict');
const { test } = require('node:test');
const RegistrationService = require('./registrationService');

test('PIN lookup rejects invalid codes without calling the postal service', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch');

  await assert.rejects(
    RegistrationService.lookupPincode('30201'),
    { status: 400, message: 'Enter a valid 6-digit PIN code' },
  );
  assert.equal(fetch.mock.callCount(), 0);
});

test('PIN lookup returns clean location names from postal records', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => [{
      Status: 'Success',
      PostOffice: [
        { Name: 'Devi Nagar', District: 'Jaipur', State: 'Rajasthan' },
        { Name: '  Raven Gate ', District: ' Jaipur ', State: 'Rajasthan' },
      ],
    }],
  }));

  assert.deepEqual(await RegistrationService.lookupPincode('302012'), {
    pincode: '302012',
    locations: [
      { name: 'Devi Nagar', district: 'Jaipur', state: 'Rajasthan', pincode: '302012' },
      { name: 'Raven Gate', district: 'Jaipur', state: 'Rajasthan', pincode: '302012' },
    ],
  });
});

test('PIN lookup distinguishes missing locations from unavailable postal service', async (t) => {
  let unavailable = false;
  t.mock.method(globalThis, 'fetch', async () => {
    if (unavailable) throw new Error('network error');
    return {
      ok: true,
      json: async () => [{ Status: 'Error', PostOffice: null }],
    };
  });
  await assert.rejects(
    RegistrationService.lookupPincode('000000'),
    { status: 404, message: 'No location was found for this PIN code' },
  );

  unavailable = true;
  await assert.rejects(
    RegistrationService.lookupPincode('302012'),
    { status: 503, message: 'PIN-code lookup is temporarily unavailable' },
  );
});
