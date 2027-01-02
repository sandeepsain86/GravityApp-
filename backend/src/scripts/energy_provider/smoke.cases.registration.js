const RegistrationService = require('../../services/energy_provider/registrationService');
const AuthService = require('../../services/energy_provider/authService');
const UserModel = require('../../models/energy_provider/UserModel');
const DocumentModel = require('../../models/energy_provider/DocumentModel');
const { check, expectError } = require('./smoke.harness');
const OtpModel = require('../../models/energy_provider/OtpModel');
const RegistrationModel = require('../../models/energy_provider/RegistrationModel');
const JobModel = require('../../models/energy_provider/JobModel');
const JobService = require('../../services/energy_provider/jobService');
const config = require('../../config/energy_provider/env');

const readStoredOtp = async (mobile) => AuthService.readTestOtp(mobile);

module.exports = async function registrationCases() {
  console.log('\nPartner registration');
  const mobile = '9000000021';
  const started = await RegistrationService.start({
    mobile,
    email: 'registration@example.com',
    role: 'service_partner',
  });
  const startedOtp = await OtpModel.findLatestForMobile(mobile);
  check(
    'registration start stores an OTP without exposing it in test-mode responses',
    started.otpSent && !started.devOtp && Boolean(startedOtp && startedOtp.code) && /^\d{6}$/.test(AuthService.readTestOtp(mobile) || ''),
  );
  await OtpModel.consume(startedOtp.id);
  const secondRoleStarted = await RegistrationService.start({
    mobile,
    email: 'registration@example.com',
    role: 'repairing_partner',
  });
  check('the same verified mobile can create a separate role application', String(secondRoleStarted.id) !== String(started.id));
  await OtpModel.consume((await OtpModel.findLatestForMobile(mobile)).id);
  const repeatedRoleStarted = await RegistrationService.start({
    mobile,
    email: 'registration@example.com',
    role: 'repairing_partner',
  });
  check('repeat registration for the same role resumes its draft', repeatedRoleStarted.id === secondRoleStarted.id);

  const verified = await AuthService.verifyOtp({
    mobile,
    otp: await readStoredOtp(mobile),
    purpose: 'registration',
  });
  check('registration OTP links the draft to the verified user', String(verified.registrationId) === String(secondRoleStarted.id));
  check('registration OTP opens onboarding', verified.requiresRegistration);

  const userId = verified.user.id;
  const photo = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64')}`;
  await RegistrationService.savePersonalDetails(secondRoleStarted.id, {
    fullName: 'Registration Partner',
    dateOfBirth: '1990-01-01',
    address: 'Jaipur',
    emergencyContactName: 'Registration Emergency Contact',
    emergencyContact: '9000000022',
    profilePhotoBase64: photo,
  });
  const savedUser = await UserModel.findById(userId);
  check('personal details store emergency contact and profile photo', savedUser.emergency_contact_phone === '9000000022' && savedUser.profile_photo === photo);

  const professionalDetails = {
    experience: '3 – 5 years',
    qualification: 'ITI — Electrician Trade',
    partnerType: 'service_partner',
    businessName: 'Registration Repairs',
    categories: ['PLC / SCADA', 'VFD / Drives'],
  };
  await RegistrationService.saveProfessionalDetails(secondRoleStarted.id, {
    ...professionalDetails,
    partnerType: 'repairing_partner',
    categories: ['VFD', 'PLC'],
  });
  check('role-specific professional details are accepted', true);
  await expectError(
    'professional categories cannot be submitted for another role',
    () => RegistrationService.saveProfessionalDetails(secondRoleStarted.id, {
      ...professionalDetails,
      partnerType: 'repairing_partner',
      categories: ['Lighting'],
    }),
    400
  );

  const checklist = await RegistrationService.getChecklist(secondRoleStarted.id);
  check('repairing-partner checklist includes required GST certificate', checklist.some((item) => item.type === 'gst' && item.required));
  await RegistrationService.saveBankDetails(secondRoleStarted.id, {
    accountNumber: '1234567890',
    ifscCode: 'HDFC0001234',
    accountHolderName: 'Registration Partner',
    bankName: 'Example Bank',
  });
  await RegistrationService.saveServiceArea(secondRoleStarted.id, { serviceAreas: ['Jaipur'] });

  for (const type of ['business_registration', 'gst', 'workshop_address', 'owner_id']) {
    await RegistrationService.uploadDocument(secondRoleStarted.id, {
      type,
      name: `${type}.pdf`,
      file: `smoke-${type}`,
    });
  }
  await RegistrationService.saveSpecializations(secondRoleStarted.id, {
    categories: { repairWork: { enabled: true, skills: ['VFD repair'] } },
  });
  const submitted = await RegistrationService.submit(secondRoleStarted.id, { consent: true });
  check('complete registration can be submitted for review', submitted.status === 'under_review');

  const expertiseMobile = '9000000024';
  const expertiseStart = await RegistrationService.start({ mobile: expertiseMobile, email: 'expertise@example.com', role: 'service_partner' });
  const expertiseVerified = await AuthService.verifyOtp({ mobile: expertiseMobile, otp: await readStoredOtp(expertiseMobile), purpose: 'registration' });
  const expertiseApplication = await RegistrationService.getById(expertiseVerified.registrationId);
  const expertisePhoto = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64')}`;
  await RegistrationService.savePersonalDetails(expertiseApplication.id, {
    fullName: 'Expertise Partner',
    dateOfBirth: '1990-01-01',
    address: 'Jaipur Road',
    emergencyContactName: 'Expertise Emergency Contact',
    emergencyContact: '9000000025',
    profilePhotoBase64: expertisePhoto,
  });
  await RegistrationService.saveProfessionalDetails(expertiseApplication.id, {
    experience: '3 – 5 years', qualification: 'ITI — Electrician Trade', partnerType: 'service_partner', businessName: 'Expertise Services', categories: ['VFD / Drives'],
  });
  await RegistrationService.saveBankDetails(expertiseApplication.id, { accountNumber: '1234567890', ifscCode: 'HDFC0001234', accountHolderName: 'Expertise Partner' });
  await RegistrationService.saveServiceArea(expertiseApplication.id, { serviceAreas: ['Jaipur'] });
  for (const type of ['id_proof', 'address_proof', 'educational_certificate', 'certification', 'cancelled_cheque']) {
    const extension = type === 'cancelled_cheque' || type === 'id_proof' ? 'png' : 'pdf';
    await RegistrationService.uploadDocument(expertiseApplication.id, { type, name: `${type}.${extension}`, file: `expertise-${type}` });
  }
  await RegistrationService.saveSpecializations(expertiseApplication.id, {
    categories: {
      vfdDrives: { enabled: true, skills: ['Siemens SINAMICS'], groups: { 'VFD parameter tuning': ['Siemens SINAMICS'] } },
    },
  });
  await RegistrationService.submit(expertiseApplication.id, { consent: true });
  await RegistrationModel.updateById(expertiseApplication.id, { status: 'approved', partner_role: 'service_partner', specializations: null, specialization_status: 'unsubmitted' });
  await UserModel.updateById(expertiseVerified.user.id, { status: 'approved' });
  await UserModel.updateById(expertiseVerified.user.id, { specializationStatus: 'unsubmitted' });
  const expertise = await RegistrationService.saveSpecializations(expertiseApplication.id, {
    categories: {
      vfdDrives: { enabled: true, skills: ['Siemens SINAMICS'], groups: { 'VFD parameter tuning': ['Siemens SINAMICS'] } },
    },
  });
  check('expertise selections are saved as pending admin review', expertise.specializationStatus === 'pending');
  const pendingExpertisePartner = await UserModel.findById(expertiseVerified.user.id);
  check('pending expertise blocks marketplace feed', (await JobService.listOpenJobs(pendingExpertisePartner)).length === 0);
  const expertiseQueues = await RegistrationService.listSpecializationReviews();
  check('admin review queue contains submitted expertise', expertiseQueues.some((item) => String(item.id) === String(expertiseApplication.id)));

  const expertiseAdmin = await UserModel.create({ mobile: '9000000990', role: 'admin', status: 'approved' });
  const reviewedExpertise = await RegistrationService.reviewSpecializations(expertiseAdmin, expertiseApplication.id, { decision: 'approved' });
  check('admin approval updates expertise approval status', reviewedExpertise.specializationStatus === 'approved');
  const expertisePartner = await UserModel.findById(expertiseVerified.user.id);
  const matchedJob = await JobModel.create({ referenceId: 'EXPERTISE-MATCH-01', jobType: 'service', targetRole: 'service_partner', title: 'Siemens SINAMICS repair', category: 'VFD / Drives', equipment: 'Siemens SINAMICS', brand: 'Siemens', siteArea: 'Jaipur', description: 'Matched skill test' });
  const unmatchedJob = await JobModel.create({ referenceId: 'EXPERTISE-MATCH-02', jobType: 'service', targetRole: 'service_partner', title: 'PLC fault check', category: 'PLC / SCADA', equipment: 'PLC', brand: 'Omron', siteArea: 'Jaipur', description: 'Unmatched skill test' });
  const matchedJobs = await JobService.listEligibleOpenJobs(expertisePartner);
  const roleJobCountBeforeWrongSkill = matchedJobs.length;

  check('approved expertise returns its selected-brand job', matchedJobs.some((item) => item.referenceId === matchedJob.reference_id));
  const wrongSkillJob = await JobModel.create({ referenceId: 'EXPERTISE-MATCH-03', jobType: 'service', targetRole: 'service_partner', title: 'Delta drive inspection', category: 'VFD / Drives', equipment: 'Delta VFD', brand: 'Delta', siteArea: 'Jaipur', equipmentModel: 'test model', description: 'Unselected brand skills test', issueTags: ['Delta drive inspection'] });
  const afterWrongSkillJob = await JobService.listEligibleOpenJobs(expertisePartner);
  check(
    'approved expertise omits unselected skills within the same category',
    afterWrongSkillJob.length === roleJobCountBeforeWrongSkill && !afterWrongSkillJob.some((item) => item.referenceId === wrongSkillJob.reference_id),
    {
      before: roleJobCountBeforeWrongSkill,
      after: afterWrongSkillJob.map((item) => item.referenceId),
      wrongSkill: wrongSkillJob.reference_id,
    },
  );
  await JobModel.updateById(matchedJob.id, { status: 'cancelled' });
  await JobModel.updateById(unmatchedJob.id, { status: 'cancelled' });
  await JobModel.updateById(wrongSkillJob.id, { status: 'cancelled' });

  const anotherMobile = expertiseMobile;
  await expectError(
    'login rejects an unregistered mobile',
    () => AuthService.requestOtp({ mobile: '9000000023', purpose: 'login' }),
    404
  );
  const anotherOtp = await AuthService.requestOtp({ mobile: anotherMobile, purpose: 'login' });
  const anotherOtpRecord = await OtpModel.findLatestForMobile(anotherMobile);
  check('partner test-mode OTP responses do not expose the code', !anotherOtp.devOtp);
  await expectError(
    'login OTP cannot be used to verify registration',
    () => AuthService.verifyOtp({ mobile: anotherMobile, otp: AuthService.readTestOtp(anotherMobile), purpose: 'registration' }),
    400
  );

  const concurrentMobile = '9000000025';
  await UserModel.create({
    mobile: concurrentMobile,
    email: 'concurrent-partner@example.com',
    role: 'service_partner',
    status: 'approved',
    fullName: 'Concurrent Test Partner',
    businessName: 'Concurrent Test Business',
  });
  const concurrentRequests = await Promise.allSettled([
    AuthService.requestOtp({ mobile: concurrentMobile, purpose: 'login' }),
    AuthService.requestOtp({ mobile: concurrentMobile, purpose: 'login' }),
  ]);
  const successfulRequests = concurrentRequests.filter((result) => result.status === 'fulfilled');
  const rejectedRequests = concurrentRequests.filter((result) => result.status === 'rejected');
  const latestOtp = await OtpModel.findLatestForMobile(concurrentMobile);
  check(
    'simultaneous OTP requests issue one code and enforce the resend cooldown',
    successfulRequests.length === 1 &&
      rejectedRequests.length === 1 &&
      [400, 429].includes(rejectedRequests[0].reason.status) &&
    !successfulRequests[0].value.devOtp &&
    Boolean(latestOtp && latestOtp.code) &&
    /^\d{6}$/.test(AuthService.readTestOtp(concurrentMobile) || '')
  );

  let invalidAttempts = 0;
  for (let attempt = 0; attempt < config.OTP_MAX_ATTEMPTS; attempt += 1) {
    try {
      await AuthService.verifyOtp({ mobile: concurrentMobile, otp: '000000', purpose: 'login' });
    } catch (error) {
      if (error.status === 400) invalidAttempts += 1;
    }
  }
  let attemptLimitApplied = false;
  try {
    await AuthService.verifyOtp({ mobile: concurrentMobile, otp: '000000', purpose: 'login' });
  } catch (error) {
    attemptLimitApplied = error.message.includes('Too many incorrect attempts');
  }
  check('wrong OTP attempts remain capped without locking out a newly issued code', invalidAttempts === config.OTP_MAX_ATTEMPTS && attemptLimitApplied);

  const originalCooldown = config.OTP_RESEND_COOLDOWN_MS;
  config.OTP_RESEND_COOLDOWN_MS = 0;
  try {
    const refreshedOtp = await AuthService.requestOtp({ mobile: concurrentMobile, purpose: 'login' });
    const refreshedLogin = await AuthService.verifyOtp({
      mobile: concurrentMobile,
      otp: await readStoredOtp(concurrentMobile),
      purpose: 'login',
    });
    check('a newly requested OTP verifies successfully after an earlier code is replaced', Boolean(refreshedLogin.token));
  } finally {
    config.OTP_RESEND_COOLDOWN_MS = originalCooldown;
  }
};
