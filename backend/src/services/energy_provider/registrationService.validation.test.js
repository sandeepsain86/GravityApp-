const test = require('node:test');
const assert = require('node:assert/strict');
const RegistrationModel = require('../../models/energy_provider/RegistrationModel');
const RegistrationService = require('./registrationService');

test('personal details reject digits in names and matching emergency names', async (t) => {
  t.mock.method(RegistrationModel, 'findById', async () => ({
    id: 1,
    status: 'draft',
    mobile: '9876543210',
    current_step: 0,
  }));

  await assert.rejects(
    () => RegistrationService.savePersonalDetails(1, {
      fullName: 'Partner 1',
      dateOfBirth: '1990-01-01',
      address: 'Jaipur road',
      emergencyContactName: 'Ravi Kumar',
      emergencyContact: '9876543201',
    }),
    /letters only/,
  );

  await assert.rejects(
    () => RegistrationService.savePersonalDetails(1, {
      fullName: 'Asha Partner',
      dateOfBirth: '1990-01-01',
      address: 'Jaipur road',
      emergencyContactName: 'Asha Partner',
      emergencyContact: '9876543201',
    }),
    /different from your profile name/,
  );
});

test('professional details reject more than three categories', async (t) => {
  t.mock.method(RegistrationModel, 'findById', async () => ({
    id: 2,
    status: 'draft',
    partner_role: 'service_partner',
    current_step: 1,
  }));

  await assert.rejects(
    () => RegistrationService.saveProfessionalDetails(2, {
      partnerType: 'service_partner',
      experience: '1 – 3 years',
      qualification: 'ITI — Electrician Trade',
      categories: ['Electrician', 'PLC / SCADA', 'VFD / Drives', 'Panel / MCC'],
    }),
    /no more than 3/,
  );
});

test('bank details require the account holder name to match the profile name', async (t) => {
  t.mock.method(RegistrationModel, 'findById', async () => ({
    id: 3,
    status: 'draft',
    current_step: 2,
    personal_details: { fullName: 'Profile Partner' },
  }));

  await assert.rejects(
    () => RegistrationService.saveBankDetails(3, {
      accountNumber: '1234567890',
      ifscCode: 'HDFC0001234',
      accountHolderName: 'Someone Else',
      bankName: 'HDFC',
    }),
    /must match your profile name/,
  );
});
