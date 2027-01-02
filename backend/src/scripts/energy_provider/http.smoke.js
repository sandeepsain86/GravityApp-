/**
 * HTTP smoke test - entry point.
 *
 * Run with:  node scripts/http.smoke.js
 */

const { state, check, request, seed, db, server, OtpModel } = require('./http.harness');
const AuthService = require('../../services/energy_provider/authService');
const UserModel = require('../../models/energy_provider/UserModel');
const JobModel = require('../../models/energy_provider/JobModel');
const JobCoreService = require('../../services/energy_provider/jobCoreService');
const { PartnerResponseModel } = require('../../models/energy_provider/MarketplaceModels');
const { advanceSequentialServiceOffers } = require('../../services/energy_provider/serviceOfferDispatch');

let listener = null;

const run = async () => {
  // The app boots and migrates the schema as soon as it is required.
  listener = await server;
  const fixtures = await seed();

  console.log('Health and auth');
  const otp = await request('POST', '/auth/otp/request', { body: { mobile: '9876543210' } });
  check('otp request succeeds', otp.status === 200, otp.body);

  const otpCode = AuthService.readTestOtp('9876543210');
  const storedOtp = await OtpModel.findLatestForMobile('9876543210');
  check(
    'test-mode OTP request stores the code without exposing it in the API response',
    otp.status === 200 && !otp.body?.data?.devOtp && Boolean(storedOtp && storedOtp.code) && /^\d{6}$/.test(otpCode || ''),
  );

  const verify = await request('POST', '/auth/otp/verify', {
    body: { mobile: '9876543210', otp: otpCode },
  });
  check('otp verification succeeds', verify.status === 200, verify.body);

  const token = verify.body?.data?.token;
  check('a token is issued', !!token);

  const unauthorised = await request('GET', '/jobs/open');
  check('protected routes need a token', unauthorised.status === 401);

  console.log('\nRegistration API access');
  const registration = await request('POST', '/registration/start', {
    body: { mobile: '9000000042', email: 'registration@example.com', role: 'service_partner' },
  });
  const registrationOtp = AuthService.readTestOtp('9000000042');
  const storedRegistrationOtp = await OtpModel.findLatestForMobile('9000000042');
  check('registration start creates a draft without exposing its OTP', registration.status === 200 && !registration.body?.data?.devOtp && Boolean(storedRegistrationOtp && storedRegistrationOtp.code) && /^\d{6}$/.test(registrationOtp || ''));
  const registrationId = registration.body?.data?.id;
  const registrationVerify = await request('POST', '/auth/otp/verify', {
    body: {
      mobile: '9000000042',
      otp: registrationOtp,
      purpose: 'registration',
    },
  });
  check(
    'registration OTP verifies and preserves the draft registration ID',
    registrationVerify.status === 200
      && String(registrationVerify.body?.data?.registrationId) === String(registrationId),
  );
  const registrationToken = registrationVerify.body?.data?.token;
  const pendingDashboard = await request('GET', '/dashboard', { token: registrationToken });
  check(
    'pending partners receive a clear approval response from dashboard API',
    pendingDashboard.status === 403
      && pendingDashboard.body?.error?.code === 'PARTNER_NOT_APPROVED'
      && pendingDashboard.body?.error?.message === 'Your partner application is pending approval.',
    pendingDashboard.body,
  );
  const publicChecklist = await request('GET', `/registration/${registrationId}/checklist`);
  check('registration details require authentication', publicChecklist.status === 401);
  const personalDetails = await request('PUT', `/registration/${registrationId}/personal-details`, {
    token: registrationToken,
    body: {
      fullName: 'Test Partner',
      dateOfBirth: '1990-01-01',
      address: 'Jaipur',
      emergencyContactName: 'Emergency Contact',
      emergencyContact: '9876543211',
      profilePhotoBase64: `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64')}`,
    },
  });
  check('owner can save personal details and profile photo', personalDetails.status === 200, personalDetails.body);
  const checklist = await request('GET', `/registration/${registrationId}/checklist`, { token: registrationToken });
  const checklistTypes = checklist.body?.data?.filter((item) => item.required).map((item) => item.type) || [];
  check(
    'owner can read the required documents checklist',
    checklist.status === 200
      && checklistTypes.includes('id_proof')
      && checklistTypes.includes('address_proof')
      && checklistTypes.includes('educational_certificate')
      && !checklistTypes.includes('gst'),
    checklist.body
  );

  const otherOtp = await request('POST', '/auth/otp/request', {
    body: { mobile: '9000000041', purpose: 'login' },
  });
  const otherOtpCode = AuthService.readTestOtp('9000000041');
  check('login OTP response omits the generated code in test mode', !otherOtp.body?.data?.devOtp);
  const otherLogin = await request('POST', '/auth/otp/verify', {
    body: { mobile: '9000000041', otp: otherOtpCode, purpose: 'login' },
  });
  const crossAccount = await request('GET', `/registration/${registrationId}/checklist`, {
    token: otherLogin.body?.data?.token,
  });
  check('another account cannot read a registration', crossAccount.status === 403);

  console.log('\nPartner status');
  const online = await request('POST', '/partner/status', { token, body: { online: true } });
  check('partner can go online', online.status === 200, online.body);
  check('partner is online', online.body?.data?.isOnline === true);
  const matchingLocation = await request('PUT', '/partner/location', {
    token,
    body: { latitude: 18.52, longitude: 73.85, accuracyM: 10 },
  });
  check('online partner can publish a foreground matching location', matchingLocation.status === 200, matchingLocation.body);
  const invalidMatchingLocation = await request('PUT', '/partner/location', {
    token,
    body: { latitude: 120, longitude: 73.85 },
  });
  check('matching location rejects invalid coordinates', invalidMatchingLocation.status === 400);

  console.log('\nDelivery partner verification');
  const currentVerification = await request('GET', '/partner/delivery-verification', { token });
  check('delivery verification endpoint returns the current status', currentVerification.status === 200 && currentVerification.body?.data === null, currentVerification.body);
  const licenseUpload = await request('POST', `/registration/${fixtures.partnerRegistrationId}/documents`, {
    token,
    body: {
      type: 'driving_license_photo',
      name: 'license.jpg',
      file: 'http-smoke-license',
    },
  });
  check('owner can upload a driving license photo', licenseUpload.status === 200 && !!licenseUpload.body?.data?.id, licenseUpload.body);
  const verificationSubmission = await request('POST', '/partner/delivery-verification', {
    token,
    body: {
      vehicleType: 'Bike / Scooter',
      vehicleNumber: 'RJ14 XX 1234',
      licenseDocumentId: licenseUpload.body?.data?.id,
    },
  });
  check('delivery verification is submitted over HTTP', verificationSubmission.status === 200, verificationSubmission.body);
  check('delivery verification is pending review', verificationSubmission.body?.data?.status === 'pending');
  const pendingDeliveryJobs = await request('GET', '/delivery/open', { token });
  check('pending service partners cannot access delivery requests', pendingDeliveryJobs.status === 403, pendingDeliveryJobs.body);

  console.log('\nJob marketplace');
  await advanceSequentialServiceOffers({
    db,
    jobModel: JobModel,
    userModel: UserModel,
    partnerResponseModel: PartnerResponseModel,
    listEligibleJobs: (partner) => JobCoreService.listEligibleOpenJobs(partner),
  });
  const open = await request('GET', '/jobs/open', { token });
  check('open jobs are listed', open.status === 200 && open.body.data.length === 1);
  const jobId = open.body?.data?.[0]?.id;

  const accept = await request('POST', `/jobs/${jobId}/accept`, { token });
  check('job is accepted over HTTP', accept.status === 200, accept.body);
  check('accepted job is assigned', accept.body?.data?.status === 'accepted');
  check('accepted job response does not expose customer phone', accept.body?.data?.customerPhone === null && accept.body?.data?.customerPhoneMasked === '******3210');
  const busyLocation = await request('PUT', '/partner/location', {
    token,
    body: { latitude: 18.52, longitude: 73.85 },
  });
  check('busy partner matching-location updates are rejected', busyLocation.status === 409);
  const offlineWhileBusy = await request('POST', '/partner/status', { token, body: { online: false } });
  check('busy partner cannot go offline', offlineWhileBusy.status === 409);

  const second = await request('POST', `/jobs/${jobId}/accept`, { token });
  check('a second acceptance is rejected', second.status === 409, second.body);

  const partnerScheduleDenied = await request('GET', '/admin/schedule', { token });
  check('partner accounts cannot access dispatcher schedule', partnerScheduleDenied.status === 403);

  const adminOtp = await request('POST', '/auth/otp/request', {
    body: { mobile: '9000000015', purpose: 'login' },
  });
  const adminOtpCode = AuthService.readTestOtp('9000000015');
  check('administrator OTP response omits the generated code in test mode', !adminOtp.body?.data?.devOtp);
  const adminLogin = await request('POST', '/auth/otp/verify', {
    body: {
      mobile: '9000000015',
      otp: adminOtpCode,
      purpose: 'login',
    },
  });
  const adminToken = adminLogin.body?.data?.token;
  check('pre-provisioned administrator can sign in over OTP', adminLogin.status === 200 && !!adminToken);
  const adminSchedule = await request('GET', '/admin/schedule', { token: adminToken });
  check('administrator can list assigned active jobs', adminSchedule.status === 200 && adminSchedule.body?.data?.length === 1);
  const scheduledAt = '2030-07-01T10:30:00+05:30';
  const scheduleUpdate = await request('PUT', `/admin/schedule/${jobId}`, {
    token: adminToken,
    body: { scheduledAt },
  });
  check('administrator can assign an appointment time', scheduleUpdate.status === 200 && scheduleUpdate.body?.data?.scheduledAt === scheduledAt);
  const scheduleNotices = await request('GET', '/marketplace/notifications', { token });
  check('partner is notified when the appointment changes', scheduleNotices.status === 200 && scheduleNotices.body.data.some((item) => item.type === 'schedule' && item.jobId === jobId));
  const invalidSchedule = await request('PUT', `/admin/schedule/${jobId}`, {
    token: adminToken,
    body: { scheduledAt: '2030-07-01T10:30' },
  });
  check('appointment time requires an explicit timezone', invalidSchedule.status === 400);
  const impossibleDate = await request('PUT', `/admin/schedule/${jobId}`, {
    token: adminToken,
    body: { scheduledAt: '2030-02-31T10:30:00Z' },
  });
  check('appointment time rejects impossible calendar dates', impossibleDate.status === 400);

  const mine = await request('GET', '/jobs/mine', { token });
  check('assigned jobs are listed with the dispatcher appointment', mine.status === 200 && mine.body.data.length === 1 && mine.body.data[0].scheduledAt === scheduledAt);

  const detail = await request('GET', `/jobs/${jobId}`, { token });
  check('job detail includes the workflow', detail.body?.data?.workflow?.length === 5);

  const steps = await request('GET', '/jobs/workflow/steps', { token });
  check('workflow steps endpoint responds', steps.status === 200 && steps.body.data.length === 5);

  console.log('\nFive step workflow');
  const checkin = await request('POST', `/jobs/${jobId}/workflow/check-in`, {
    token,
    body: {
      location: {
        latitude: 18.52,
        longitude: 73.85,
        accuracyM: 8,
        capturedAt: Date.now(),
      },
    },
  });
  check('check-in succeeds', checkin.status === 200, checkin.body);

  const locationUpdate = await request('POST', `/jobs/${jobId}/workflow/location`, {
    token,
    body: { latitude: 18.5204, longitude: 73.8567, accuracyM: 8, capturedAt: Date.now() },
  });
  check('active job accepts a valid live location', locationUpdate.status === 200, locationUpdate.body);
  const invalidLocation = await request('POST', `/jobs/${jobId}/workflow/location`, {
    token,
    body: { latitude: 91, longitude: 73.8567, capturedAt: Date.now() },
  });
  check('live location rejects invalid coordinates', invalidLocation.status === 400, invalidLocation.body);

  const diagnosis = await request('POST', `/jobs/${jobId}/workflow/diagnosis`, {
    token,
    body: { findings: 'Phase fault', issueTags: ['Overcurrent'] },
  });
  check('diagnosis succeeds', diagnosis.status === 200, diagnosis.body);

  const badPart = await request('POST', `/jobs/${jobId}/workflow/parts`, {
    token,
    body: { parts: [{ name: 'IGBT module', quantity: 1, unitCost: 5000 }] },
  });
  check('workshop-only parts are rejected over HTTP', badPart.status === 400, badPart.body);

  const parts = await request('POST', `/jobs/${jobId}/workflow/parts`, {
    token,
    body: { parts: [{ name: 'Cooling fan', quantity: 1, unitCost: 350 }] },
  });
  check('site replaceable parts are accepted', parts.status === 200, parts.body);

  const photos = await request('POST', `/jobs/${jobId}/workflow/photos`, {
    token,
    body: {
      photos: [
        { type: 'before', fileName: 'b.jpg' },
        { type: 'after', fileName: 'a.jpg' },
      ],
    },
  });
  check('photos are accepted', photos.status === 200, photos.body);

  const spoofedCompletion = await request('POST', `/jobs/${jobId}/workflow/complete`, {
    token,
    body: {
      customerOtp: '482193',
      partsTotal: 0,
      checklist: [
        { id: 'work_completed', checked: true },
        { id: 'customer_satisfied', checked: true },
        { id: 'site_cleaned', checked: true },
      ],
    },
  });
  check('completion rejects client-supplied parts totals', spoofedCompletion.status === 400, spoofedCompletion.body);

  const complete = await request('POST', `/jobs/${jobId}/workflow/complete`, {
    token,
    body: {
      customerOtp: '482193',
      checklist: [
        { id: 'work_completed', checked: true },
        { id: 'customer_satisfied', checked: true },
        { id: 'site_cleaned', checked: true },
      ],
    },
  });
  check('completion succeeds', complete.status === 200, complete.body);
  check('payout is returned', complete.body?.data?.payoutAmount === 1035);

  console.log('\nDashboard, earnings and notifications');
  const dashboard = await request('GET', '/dashboard', { token });
  check('dashboard responds', dashboard.status === 200, dashboard.body);
  check('dashboard counts the completed job', dashboard.body?.data?.stats?.completedJobs === 1);

  const earnings = await request('GET', '/marketplace/earnings', { token });
  check('earnings are listed', earnings.status === 200 && earnings.body.data.length === 1);

  const summary = await request('GET', '/marketplace/earnings/summary', { token });
  check('earnings summary responds', summary.status === 200);
  check('earnings summary totals the payout', summary.body?.data?.totalNet === 1035);

  const notifications = await request('GET', '/marketplace/notifications', { token });
  check(
    'notifications are listed',
    notifications.status === 200 && notifications.body.data.length >= 1
  );

  const products = await request('GET', '/marketplace/products', { token });
  check('product catalogue responds', products.status === 200 && products.body.data.length === 0);

  console.log('\nError handling');
  const missing = await request('GET', '/jobs/999999', { token });
  check('a missing job returns 404', missing.status === 404, missing.body);

  const unknown = await request('GET', '/does-not-exist', { token });
  check('an unknown route returns 404', unknown.status === 404);
};

run()
  .catch((err) => {
    console.error('\nHTTP smoke test crashed:', err);
    state.failed += 1;
  })
  .finally(async () => {
    if (listener) listener.close();
    await db.close();
    console.log(`\n${state.passed} passed, ${state.failed} failed`);
    if (state.failed > 0) process.exit(1);
  });
