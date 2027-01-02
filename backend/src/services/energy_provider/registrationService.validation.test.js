const test = require('node:test');
const assert = require('node:assert/strict');
const RegistrationModel = require('../../models/energy_provider/RegistrationModel');
const UserModel = require('../../models/energy_provider/UserModel');
const DocumentModel = require('../../models/energy_provider/DocumentModel');
const { AuditLogModel } = require('../../models/energy_provider/MarketplaceModels');
const { db } = require('../../db/energy_provider/index');
const RegistrationService = require('./registrationService');
const AuthService = require('./authService');

test('partner registration start allows mobile-only registration', async (t) => {
  t.mock.method(RegistrationModel, 'findUnsubmittedByMobile', async () => ({
    id: 81,
    status: 'draft',
    partner_role: 'service_partner',
  }));
  t.mock.method(UserModel, 'findByMobile', async () => null);
  t.mock.method(RegistrationModel, 'findByMobile', async () => []);
  t.mock.method(AuthService, 'requestOtp', async () => ({
    otpSent: true,
  }));

  const result = await RegistrationService.start({
    mobile: '9876543210',
    role: 'service_partner',
  });

  assert.equal(result.id, 81);
  assert.equal(result.mobile, '9876543210');
  assert.equal(result.email, '');
});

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

test('personal details require a profile photo before allowing progress', async (t) => {
  t.mock.method(RegistrationModel, 'findById', async () => ({
    id: 7,
    status: 'draft',
    mobile: '9876543210',
    current_step: 0,
  }));

  await assert.rejects(
    () => RegistrationService.savePersonalDetails(7, {
      fullName: 'Test Partner',
      dateOfBirth: '1990-01-01',
      address: 'Jaipur road',
      emergencyContactName: 'Emergency Contact',
      emergencyContact: '9876543201',
    }),
    /profile photo is required/,
  );
});

test('expertise can be submitted for review while the registration is still a draft', async (t) => {
  const application = {
    id: 9,
    user_id: 11,
    status: 'draft',
    partner_role: 'service_partner',
    categories: ['Electrician'],
    specializations: {},
    specialization_status: 'unsubmitted',
  };
  t.mock.method(RegistrationModel, 'findById', async () => application);
  t.mock.method(RegistrationModel, 'updateById', async (_id, updates) => ({ ...application, ...updates }));
  t.mock.method(UserModel, 'findById', async () => ({ id: 11, status: 'pending' }));
  t.mock.method(UserModel, 'updateById', async () => ({}));
  t.mock.method(db, 'transaction', async (callback) => callback({}));
  t.mock.method(AuditLogModel, 'create', async () => ({}));

  const result = await RegistrationService.saveSpecializations(9, {
    categories: { electrician: { enabled: true, skills: ['Wiring'] } },
  });

  assert.equal(result.specializationStatus, 'pending');
});

test('application submission blocks until required documents and expertise are ready', async (t) => {
  const application = {
    id: 21,
    status: 'draft',
    professional_details: { businessName: 'Test Services' },
    bank_details: { accountNumber: '1234567890', ifscCode: 'HDFC0001234' },
    specialization_status: 'unsubmitted',
    partner_role: 'service_partner',
  };
  t.mock.method(RegistrationModel, 'findById', async () => application);
  t.mock.method(DocumentModel, 'findByApplication', async () => []);
  const updateRegistration = t.mock.method(RegistrationModel, 'updateById', async (_id, updates) => ({ ...application, ...updates }));

  await assert.rejects(
    RegistrationService.submit(21, { consent: true }),
    (error) => {
      assert.match(error.message, /Complete your profile before submitting for approval/);
      assert.match(error.message, /Aadhaar Card \(ID Proof\)/);
      assert.match(error.message, /expertise submission for Super Admin review/);
      return true;
    },
  );
  assert.equal(updateRegistration.mock.callCount(), 0);
});

test('approved partners re-submit completed profile details for a second review', async (t) => {
  const application = {
    id: 22,
    user_id: 12,
    status: 'approved',
    consent: false,
    personal_details: {
      fullName: 'Test Partner',
      dateOfBirth: '1990-01-01',
      address: 'Jaipur Road',
      emergencyContactName: 'Emergency Contact',
      emergencyContact: '9876543210',
    },
    professional_details: { businessName: 'Test Services', experience: '3 years', qualification: 'Diploma' },
    bank_details: { accountHolderName: 'Test Partner', accountNumber: '1234567890', ifscCode: 'HDFC0001234' },
    specialization_status: 'approved',
    partner_role: 'service_partner',
    service_areas: 'Mansarovar',
  };
  t.mock.method(RegistrationModel, 'findById', async () => application);
  t.mock.method(UserModel, 'findById', async () => ({
    id: 12,
    profile_photo: 'data:image/png;base64,c2FtcGxl',
  }));
  t.mock.method(RegistrationModel, 'updateById', async (_id, updates) => ({ ...application, ...updates }));
  t.mock.method(UserModel, 'updateById', async () => ({}));
  t.mock.method(db, 'transaction', async (callback) => callback({}));
  t.mock.method(DocumentModel, 'findByApplication', async () => [
    { doc_type: 'id_proof' },
    { doc_type: 'address_proof' },
    { doc_type: 'educational_certificate' },
    { doc_type: 'certification' },
    { doc_type: 'cancelled_cheque' },
  ]);
  t.mock.method(AuditLogModel, 'create', async () => ({}));

  const result = await RegistrationService.submit(22, { consent: true });
  assert.equal(result.status, 'under_review');
});

test('online eligibility requires approved expertise and a complete approved application', async (t) => {
  let user = {
    id: 44,
    role: 'service_partner',
    status: 'approved',
    specialization_status: 'pending',
  };
  const application = {
    id: 45,
    user_id: 44,
    status: 'approved',
    partner_role: 'service_partner',
    specialization_status: 'approved',
    personal_details: {
      fullName: 'Test Partner',
      dateOfBirth: '1990-01-01',
      address: 'Jaipur Road',
      emergencyContactName: 'Emergency Contact',
      emergencyContact: '9876543210',
      profilePhoto: 'data:image/png;base64,c2FtcGxl',
    },
    professional_details: { businessName: 'Test Services', experience: '3 years', qualification: 'Diploma' },
    bank_details: { accountHolderName: 'Test Partner', accountNumber: '1234567890', ifscCode: 'HDFC0001234' },
    service_areas: 'Jaipur (302001)',
  };
  const requiredDocuments = [
    'id_proof',
    'address_proof',
    'educational_certificate',
    'certification',
    'cancelled_cheque',
  ].map((doc_type) => ({ doc_type, status: 'pending' }));
  t.mock.method(UserModel, 'findById', async () => user);
  t.mock.method(RegistrationModel, 'findLatestByUserAndRole', async () => application);
  t.mock.method(DocumentModel, 'findByApplication', async () => requiredDocuments);

  await assert.rejects(
    RegistrationService.assertCanGoOnline(44),
    /expertise must be approved by Super Admin/,
  );

  user = { ...user, specialization_status: 'approved' };
  assert.equal(await RegistrationService.assertCanGoOnline(44), user);
});

test('switching to an approved role keeps the partner offline until every submission requirement is met', async (t) => {
  const application = {
    id: 46,
    user_id: 45,
    account_group_id: 44,
    partner_role: 'service_partner',
    status: 'approved',
    specialization_status: 'approved',
    personal_details: {
      fullName: 'Test Partner',
      dateOfBirth: '1990-01-01',
      address: 'Jaipur Road',
      emergencyContactName: 'Emergency Contact',
      emergencyContact: '9876543210',
      profilePhoto: 'data:image/png;base64,c2FtcGxl',
    },
    professional_details: {
      businessName: 'Test Services',
      experience: '3 years',
      qualification: 'Diploma',
    },
    bank_details: {
      accountHolderName: 'Test Partner',
      accountNumber: '1234567890',
      ifscCode: 'HDFC0001234',
    },
    service_areas: 'Jaipur',
  };
  const user = {
    id: 45,
    mobile: '9876543210',
    role: 'service_partner',
    status: 'approved',
    specialization_status: 'approved',
    is_online: 0,
  };
  t.mock.method(RegistrationModel, 'findByMobile', async () => [application]);
  t.mock.method(UserModel, 'findById', async () => user);
  t.mock.method(DocumentModel, 'findByApplication', async () => []);
  const setOnline = t.mock.method(UserModel, 'setOnline', async () => user);

  const result = await RegistrationService.switchApprovedRole(
    { ...user, account_group_id: 44, is_busy: false },
    'service_partner',
  );

  assert.equal(setOnline.mock.calls[0].arguments[1], false);
  assert.equal(result.isOnline, false);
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

test('professional details reject an invalid GSTIN', async (t) => {
  t.mock.method(RegistrationModel, 'findById', async () => ({
    id: 4,
    status: 'draft',
    partner_role: 'service_partner',
    current_step: 1,
  }));

  await assert.rejects(
    () => RegistrationService.saveProfessionalDetails(4, {
      partnerType: 'service_partner',
      experience: '1 – 3 years',
      qualification: 'ITI — Electrician Trade',
      categories: ['Electrician'],
      gstNumber: 'NOT-A-GSTIN',
    }),
    /valid GSTIN/,
  );
});

test('service-area registration saves PINs as structured details for the application and partner', async (t) => {
  const application = {
    id: 33,
    user_id: 14,
    status: 'draft',
    current_step: 3,
  };
  let registrationUpdates;
  let userUpdates;
  t.mock.method(RegistrationModel, 'findById', async () => application);
  t.mock.method(RegistrationModel, 'updateById', async (_id, updates) => {
    registrationUpdates = updates;
    return { ...application, ...updates };
  });
  t.mock.method(UserModel, 'updateById', async (_id, updates) => {
    userUpdates = updates;
  });
  t.mock.method(db, 'transaction', async (callback) => callback({}));

  const saved = await RegistrationService.saveServiceArea(33, {
    serviceAreas: [{ name: 'Jaipur', pincode: '302001' }],
    travelRadiusKm: 15,
  });

  assert.deepEqual(registrationUpdates.service_area_details, [{ name: 'Jaipur', pincode: '302001' }]);
  assert.equal(registrationUpdates.service_areas, 'Jaipur (302001)');
  assert.deepEqual(userUpdates.service_area_details, [{ name: 'Jaipur', pincode: '302001' }]);
  assert.deepEqual(saved.serviceAreaDetails, [{ name: 'Jaipur', pincode: '302001' }]);
});

test('cancelled cheque uploads reject non-image formats', async (t) => {
  t.mock.method(RegistrationModel, 'findById', async () => ({
    id: 5,
    status: 'draft',
    current_step: 2,
  }));

  await assert.rejects(
    () => RegistrationService.uploadDocument(5, {
      type: 'cancelled_cheque',
      name: 'cancelled-cheque.pdf',
      mimeType: 'application/pdf',
      file: 'encoded-document',
    }),
    /PNG, JPG or JPEG/,
  );
});

test('Aadhaar ID proof rejects PDF uploads', async (t) => {
  t.mock.method(RegistrationModel, 'findById', async () => ({
    id: 6,
    status: 'draft',
    current_step: 2,
  }));

  await assert.rejects(
    () => RegistrationService.uploadDocument(6, {
      type: 'id_proof',
      name: 'aadhaar.pdf',
      mimeType: 'application/pdf',
      file: 'encoded-document',
    }),
    /must be uploaded as an image/,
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
