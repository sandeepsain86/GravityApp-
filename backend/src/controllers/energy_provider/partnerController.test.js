const test = require('node:test');
const assert = require('node:assert/strict');

const UserModel = require('../../models/energy_provider/UserModel');
const RegistrationModel = require('../../models/energy_provider/RegistrationModel');
const DocumentModel = require('../../models/energy_provider/DocumentModel');
const { db } = require('../../db/energy_provider/index');
const { readPartnerSummary } = require('../../models/partner-rating-summary');
const RegistrationService = require('../../services/energy_provider/registrationService');
const { getProfile, setOnlineStatus } = require('./partnerController');

async function fetchProfile(t, user, personalDetails, applicationStatus = 'draft', professionalDetails = {}, bankDetails = {}) {
  const previousReady = db.ready;
  const previousPool = db.pool;
  db.ready = true;
  db.pool = {};
  t.after(() => {
    db.ready = previousReady;
    db.pool = previousPool;
  });

  const application = {
    id: 12,
    user_id: user.id,
    mobile: user.mobile,
    status: applicationStatus,
    personal_details: JSON.stringify(personalDetails),
    professional_details: JSON.stringify(professionalDetails),
    bank_details: JSON.stringify(bankDetails),
    specializations: '{}',
  };
  let responseBody;

  t.mock.method(UserModel, 'findById', async () => user);
  t.mock.method(UserModel, 'findRoleAccounts', async () => []);
  t.mock.method(RegistrationModel, 'findByMobile', async () => []);
  t.mock.method(RegistrationModel, 'findLatestByUserAndRole', async () => application);
  t.mock.method(RegistrationModel, 'findLatestByUser', async () => application);
  t.mock.method(DocumentModel, 'findByUser', async () => []);
  t.mock.method(db, 'query', async (sql) => {
    if (String(sql).includes('GROUP BY partner_id')) {
      return [{ average_rating: user.rating ?? 0, rating_count: user.rating_count ?? 0 }];
    }
    return [];
  });

  await getProfile(
    { user: { id: user.id } },
    { json: (body) => { responseBody = body; return body; } },
    (error) => { throw error; },
  );
  return responseBody.data;
}

test('partner rating summary accepts PostgreSQL client query results', async () => {
  const summary = await readPartnerSummary(7, {
    pool: {},
    query: async () => ({ rows: [{ average_rating: '4.5', rating_count: 3 }] }),
  });

  assert.deepEqual(summary, { rating: 4.5, rating_count: 3 });
});

test('partner profile returns mobile, date of birth, and emergency contact from the user record', async (t) => {
  const profile = await fetchProfile(t, {
    id: 7,
    mobile: '9876543210',
    rating: 4.5,
    rating_count: 3,
    jobs_completed: 7,
    date_of_birth: '1990-04-15',
    emergency_contact_phone: '9123456780',
    emergency_contact_name: 'Ravi Contact',
  }, {
    dateOfBirth: '1989-01-01',
    emergencyContact: '9000000000',
    emergencyContactName: 'Old Contact',
  });

  assert.equal(profile.mobile, '9876543210');
  assert.equal(profile.registrationStatus, 'draft');
  assert.equal(profile.rating, 4.5);
  assert.equal(profile.ratingCount, 3);
  assert.equal(profile.jobsCompleted, 7);
  assert.equal(profile.dateOfBirth, '1990-04-15');
  assert.equal(profile.emergencyContact, '9123456780');
  assert.equal(profile.emergencyContactName, 'Ravi Contact');
});

test('partner profile falls back to saved registration personal details', async (t) => {
  const profile = await fetchProfile(t, {
    id: 8,
    mobile: '9988776655',
    status: 'pending',
    date_of_birth: null,
    emergency_contact_phone: null,
    emergency_contact_name: null,
    full_name: '',
    address: '',
    profile_photo: '',
    qualification: '',
    qualification_details: '',
  }, {
    fullName: 'Saved Partner',
    dateOfBirth: '1988-09-10',
    address: '12 Sample Road',
    emergencyContact: '9112233445',
    emergencyContactName: 'Saved Contact',
    profilePhoto: 'data:image/png;base64,c2FtcGxl',
  }, 'under_review', {
    qualification: 'Diploma',
    qualificationDetails: 'Electrical engineering',
  });

  assert.equal(profile.mobile, '9988776655');
  assert.equal(profile.status, 'under_review');
  assert.equal(profile.dateOfBirth, '1988-09-10');
  assert.equal(profile.fullName, 'Saved Partner');
  assert.equal(profile.address, '12 Sample Road');
  assert.equal(profile.emergencyContact, '9112233445');
  assert.equal(profile.emergencyContactName, 'Saved Contact');
  assert.equal(profile.profilePhoto, 'data:image/png;base64,c2FtcGxl');
  assert.equal(profile.qualification, 'Diploma');
  assert.equal(profile.qualificationDetails, 'Electrical engineering');
});

test('partner profile falls back to registration business and bank details', async (t) => {
  const profile = await fetchProfile(t, {
    id: 10,
    mobile: '9988776655',
    business_name: '',
    bank_account_holder: '',
    bank_account_number: '',
    bank_name: '',
    bank_ifsc: '',
  }, {}, 'under_review', {
    businessName: 'Saved Electrical Works',
  }, {
    accountHolderName: 'Saved Partner',
    accountNumber: '12345678901234',
    bankName: 'Example Bank',
    ifscCode: 'ABCD0123456',
  });

  assert.equal(profile.businessName, 'Saved Electrical Works');
  assert.equal(profile.bankDetails.accountHolderName, 'Saved Partner');
  assert.equal(profile.bankDetails.accountNumberMasked, '•••• 1234');
  assert.equal(profile.bankDetails.bankName, 'Example Bank');
  assert.equal(profile.bankDetails.ifscCode, 'ABCD0123456');
});

test('partner profile restores PINs from legacy formatted service-area text', async (t) => {
  const profile = await fetchProfile(t, {
    id: 15,
    mobile: '9876543210',
    service_area_details: null,
    service_areas: 'Jaipur (302001), Ajmer',
  }, {});

  assert.deepEqual(profile.serviceAreaDetails, [
    { name: 'Jaipur', pincode: '302001' },
    { name: 'Ajmer', pincode: '' },
  ]);
  assert.deepEqual(profile.serviceAreas, ['Jaipur (302001)', 'Ajmer']);
});

test('online status controller refuses requests when approval checks fail', async (t) => {
  const approvalError = Object.assign(new Error('Expertise approval is required'), { status: 403 });
  t.mock.method(RegistrationService, 'assertCanGoOnline', async () => { throw approvalError; });
  const setOnline = t.mock.method(UserModel, 'setOnline', async () => ({}));
  let forwardedError;

  await setOnlineStatus(
    { user: { id: 17 }, body: { online: true } },
    { json: (body) => body },
    (error) => { forwardedError = error; },
  );

  assert.equal(forwardedError, approvalError);
  assert.equal(setOnline.mock.callCount(), 0);
});

test('partner profile update preserves parsed registration details', async (t) => {
  let registrationUpdates;
  t.mock.method(UserModel, 'updateById', async () => ({
    id: 9,
    full_name: 'Updated Partner',
    date_of_birth: '1990-01-01',
    address: '12 Sample Road',
    emergency_contact_phone: '9000000001',
    emergency_contact_name: 'Updated Contact',
    profile_photo: '',
    qualification_details: 'Updated qualification',
    specialization_details: {},
    service_area_details: [],
  }));
  t.mock.method(RegistrationModel, 'findByMobile', async () => [{
    id: 13,
    partner_role: 'service_partner',
    account_group_id: 9,
    status: 'draft',
    personal_details: JSON.stringify({
      fullName: 'Old Partner',
      dateOfBirth: '1990-01-01',
      address: '12 Sample Road',
    }),
    professional_details: JSON.stringify({
      qualification: 'Diploma',
      qualificationDetails: 'Old qualification',
    }),
  }]);
  t.mock.method(RegistrationModel, 'updateById', async (_id, updates) => {
    registrationUpdates = updates;
  });

  await RegistrationService.updateProfile({
    id: 9,
    mobile: '9876543210',
    role: 'service_partner',
    account_group_id: 9,
  }, {
    fullName: 'Updated Partner',
    qualificationDetails: 'Updated qualification',
  });

  assert.deepEqual(registrationUpdates.personal_details, {
    fullName: 'Updated Partner',
    dateOfBirth: '1990-01-01',
    address: '12 Sample Road',
  });
  assert.deepEqual(registrationUpdates.professional_details, {
    qualification: 'Diploma',
    qualificationDetails: 'Updated qualification',
  });
});

test('partner profile updates business and bank names in both profile and registration records', async (t) => {
  let userUpdates;
  let registrationUpdates;
  t.mock.method(UserModel, 'updateById', async (_id, updates) => {
    userUpdates = updates;
    return {
      id: 11,
      full_name: 'Partner Account',
      business_name: 'Updated Electrical Works',
      bank_account_holder: 'Partner Account',
      bank_account_number: '12345678901234',
      bank_name: 'Updated Bank',
      bank_ifsc: 'ABCD0123456',
    };
  });
  t.mock.method(RegistrationModel, 'findByMobile', async () => [{
    id: 14,
    partner_role: 'service_partner',
    account_group_id: 11,
    status: 'approved',
    personal_details: JSON.stringify({ fullName: 'Partner Account' }),
    professional_details: JSON.stringify({ qualification: 'Diploma' }),
    bank_details: JSON.stringify({ accountNumber: '12345678901234', ifscCode: 'ABCD0123456' }),
  }]);
  t.mock.method(RegistrationModel, 'updateById', async (_id, updates) => {
    registrationUpdates = updates;
  });

  const result = await RegistrationService.updateProfile({
    id: 11,
    mobile: '9876543210',
    role: 'service_partner',
    account_group_id: 11,
  }, {
    businessName: 'Updated Electrical Works',
    bankName: 'Updated Bank',
  });

  assert.equal(userUpdates.business_name, 'Updated Electrical Works');
  assert.equal(userUpdates.bank_name, 'Updated Bank');
  assert.deepEqual(registrationUpdates.professional_details, {
    qualification: 'Diploma',
    businessName: 'Updated Electrical Works',
  });
  assert.deepEqual(registrationUpdates.bank_details, {
    accountNumber: '12345678901234',
    ifscCode: 'ABCD0123456',
    bankName: 'Updated Bank',
  });
  assert.equal(result.businessName, 'Updated Electrical Works');
  assert.equal(result.bankDetails.accountNumberMasked, '•••• 1234');
});
