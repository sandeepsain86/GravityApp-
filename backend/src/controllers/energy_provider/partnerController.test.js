const test = require('node:test');
const assert = require('node:assert/strict');

const UserModel = require('../../models/energy_provider/UserModel');
const RegistrationModel = require('../../models/energy_provider/RegistrationModel');
const DocumentModel = require('../../models/energy_provider/DocumentModel');
const { db } = require('../../db/energy_provider');
const { readPartnerSummary } = require('../../models/partner-rating-summary');
const { getProfile } = require('./partnerController');

async function fetchProfile(t, user, personalDetails, applicationStatus = 'draft', professionalDetails = {}) {
  const application = {
    id: 12,
    user_id: user.id,
    mobile: user.mobile,
    status: applicationStatus,
    personal_details: JSON.stringify(personalDetails),
    professional_details: JSON.stringify(professionalDetails),
    specializations: '{}',
  };
  let responseBody;

  t.mock.method(UserModel, 'findById', async () => user);
  t.mock.method(UserModel, 'findRoleAccounts', async () => []);
  t.mock.method(RegistrationModel, 'findByMobile', async () => []);
  t.mock.method(RegistrationModel, 'findLatestByUserAndRole', async () => application);
  t.mock.method(RegistrationModel, 'findLatestByUser', async () => application);
  t.mock.method(DocumentModel, 'findByUser', async () => []);
  t.mock.method(db, 'query', async () => [{ average_rating: 4.5, rating_count: 3 }]);

  await getProfile(
    { user: { id: user.id } },
    { json: (body) => { responseBody = body; return body; } },
    (error) => { throw error; },
  );
  return responseBody.data;
}

test('partner rating summary accepts PostgreSQL client query results', async () => {
  const summary = await readPartnerSummary(7, {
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
  }, {
    dateOfBirth: '1989-01-01',
    emergencyContact: '9000000000',
  });

  assert.equal(profile.mobile, '9876543210');
  assert.equal(profile.registrationStatus, 'draft');
  assert.equal(profile.rating, 4.5);
  assert.equal(profile.ratingCount, 3);
  assert.equal(profile.jobsCompleted, 7);
  assert.equal(profile.dateOfBirth, '1990-04-15');
  assert.equal(profile.emergencyContact, '9123456780');
});

test('partner profile falls back to saved registration personal details', async (t) => {
  const profile = await fetchProfile(t, {
    id: 8,
    mobile: '9988776655',
    status: 'pending',
    date_of_birth: null,
    emergency_contact_phone: null,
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
  assert.equal(profile.profilePhoto, 'data:image/png;base64,c2FtcGxl');
  assert.equal(profile.qualification, 'Diploma');
  assert.equal(profile.qualificationDetails, 'Electrical engineering');
});
