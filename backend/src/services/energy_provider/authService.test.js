const test = require('node:test');
const assert = require('node:assert/strict');

const { db } = require('../../db/energy_provider');
const UserModel = require('../../models/energy_provider/UserModel');
const OtpModel = require('../../models/energy_provider/OtpModel');
const RegistrationModel = require('../../models/energy_provider/RegistrationModel');
const { AuditLogModel } = require('../../models/energy_provider/MarketplaceModels');
const config = require('../../config/energy_provider/env');
const identityRoleGuard = require('../identityRoleGuard');
const jwt = require('../../utils/energy_provider/jwt');
const crypto = require('crypto');
const otpGuard = require('./otpGuardService');
const partnerAuthSession = require('./partnerAuthSessionService');
const inflight = require('../energy_service/otpInflight.service');

const originalJwt = {
  signAccessToken: jwt.signAccessToken,
  signRefreshToken: jwt.signRefreshToken,
};
jwt.signAccessToken = () => 'test-access-token';
jwt.signRefreshToken = () => 'test-refresh-token';
const originalGuard = {
  checkSend: otpGuard.checkSend,
  checkBlocked: otpGuard.checkBlocked,
  recordWrong: otpGuard.recordWrong,
};
otpGuard.checkSend = async () => {};
otpGuard.checkBlocked = async () => {};
otpGuard.recordWrong = async () => {};
const originalIssueSession = partnerAuthSession.issue;
partnerAuthSession.issue = async (user) => ({
  token: 'test-access-token',
  refreshToken: 'test-refresh-token',
  user,
});
const AuthService = require('./authService');
Object.assign(jwt, originalJwt);

test('login continues to a pending application when no partner role is approved', async () => {
  const originals = {
    query: db.query,
    assertMobileNotCustomer: identityRoleGuard.assertMobileNotCustomer,
    findLatestForMobile: OtpModel.findLatestForMobile,
    invalidateActive: OtpModel.invalidateActive,
    consume: OtpModel.consume,
    findByMobile: UserModel.findByMobile,
    findRoleAccounts: UserModel.findRoleAccounts,
    findByMobileRegistrations: RegistrationModel.findByMobile,
    findUnsubmittedByMobile: RegistrationModel.findUnsubmittedByMobile,
    findLatestByUser: RegistrationModel.findLatestByUser,
    createAudit: AuditLogModel.create,
  };
  const user = {
    id: 21,
    mobile: '9000000015',
    email: 'partner@example.com',
    role: 'service_partner',
    status: 'pending',
    account_group_id: 21,
  };
  const accounts = [
    { ...user, status: 'pending' },
    { ...user, id: 22, role: 'repairing_partner', status: 'pending' },
  ];
  const application = {
    id: 43,
    user_id: 21,
    partner_role: 'service_partner',
    status: 'draft',
  };

  try {
    db.query = async () => accounts;
    identityRoleGuard.assertMobileNotCustomer = async () => {};
    OtpModel.findLatestForMobile = async () => ({
      id: 9,
      purpose: 'login',
      consumed_at: null,
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      attempts: 0,
      code: crypto.createHmac('sha256', config.JWT_SECRET).update(`9000000015:login:482910`).digest('hex'),
    });

    OtpModel.consume = async () => {};
    UserModel.findByMobile = async () => user;
    UserModel.findRoleAccounts = async () => accounts;
    RegistrationModel.findByMobile = async () => [application];
    RegistrationModel.findUnsubmittedByMobile = async () => application;
    RegistrationModel.findLatestByUser = async () => application;
    AuditLogModel.create = async () => {};

    const result = await AuthService.verifyOtp({
      mobile: user.mobile,
      otp: '482910',
      purpose: 'login',
    });

    assert.equal(result.requiresRoleSelection, undefined);
    assert.equal(result.requiresRegistration, true);
    assert.equal(result.registrationId, application.id);
    assert.equal(result.token, 'test-access-token');
    assert.equal(result.user.role, user.role);
  } finally {
    db.query = originals.query;
    identityRoleGuard.assertMobileNotCustomer = originals.assertMobileNotCustomer;
    OtpModel.findLatestForMobile = originals.findLatestForMobile;
    OtpModel.consume = originals.consume;
    UserModel.findByMobile = originals.findByMobile;
    UserModel.findRoleAccounts = originals.findRoleAccounts;
    RegistrationModel.findByMobile = originals.findByMobileRegistrations;
    RegistrationModel.findUnsubmittedByMobile = originals.findUnsubmittedByMobile;
    RegistrationModel.findLatestByUser = originals.findLatestByUser;
    AuditLogModel.create = originals.createAudit;
  }
});

test('login OTP rejects an unregistered partner mobile number', async () => {
  const originals = {
    assertMobileNotCustomer: identityRoleGuard.assertMobileNotCustomer,
    findByMobile: UserModel.findByMobile,
  };
  try {
    identityRoleGuard.assertMobileNotCustomer = async () => {};
    UserModel.findByMobile = async () => null;
    await assert.rejects(
      AuthService.requestOtp({ mobile: '9000000020', purpose: 'login' }),
      (error) => error.status === 404
        && error.message.includes('Please register first'),
    );
  } finally {
    identityRoleGuard.assertMobileNotCustomer = originals.assertMobileNotCustomer;
    UserModel.findByMobile = originals.findByMobile;
  }
});

test('partner OTP is returned only in explicit development mode and production always delivers it', async () => {
  const originalConfig = {
    nodeEnv: config.NODE_ENV,
    enableDevOtp: config.ENABLE_DEV_OTP,
    allowLiveDevOtp: config.ALLOW_LIVE_DEV_OTP,
    demoModeEnabled: config.DEMO_MODE_ENABLED,
    smsProviderUrl: config.SMS_PROVIDER_URL,
    smsProviderToken: config.SMS_PROVIDER_TOKEN,
    smsSenderId: config.SMS_SENDER_ID,
  };
  const originalMethods = {
    assertMobileNotCustomer: identityRoleGuard.assertMobileNotCustomer,
    findByMobile: UserModel.findByMobile,
    findRoleAccounts: UserModel.findRoleAccounts,
    findLatestForMobile: OtpModel.findLatestForMobile,
    create: OtpModel.create,
    consume: OtpModel.consume,
    findByMobileRegistrations: RegistrationModel.findByMobile,
    findUnsubmittedByMobile: RegistrationModel.findUnsubmittedByMobile,
    findLatestByUser: RegistrationModel.findLatestByUser,
    createAudit: AuditLogModel.create,
    countRecentSends: OtpModel.countRecentSends,
    invalidateActive: OtpModel.invalidateActive,
  };
  const originalFetch = global.fetch;
  let otpRecordsCreated = 0;
  let providerCalls = 0;
  const otpRecords = new Map();
  const testUser = {
    id: 1,
    mobile: '9000000001',
    email: 'partner@example.test',
    role: 'service_partner',
    status: 'approved',
  };

  try {
    config.NODE_ENV = 'development';
    config.ENABLE_DEV_OTP = true;
    config.ALLOW_LIVE_DEV_OTP = false;
    config.DEMO_MODE_ENABLED = false;
    identityRoleGuard.assertMobileNotCustomer = async () => {};
    UserModel.findByMobile = async () => testUser;
    UserModel.findRoleAccounts = async () => [testUser];
    OtpModel.findLatestForMobile = async (mobile) => otpRecords.get(mobile) || null;
    OtpModel.invalidateActive = async () => {};
    OtpModel.countRecentSends = async () => 0;
    OtpModel.invalidateActive = async () => {};
    OtpModel.create = async (mobile, otpData) => {
      otpRecordsCreated += 1;
      const record = {
        id: otpRecordsCreated,
        mobile,
        purpose: otpData.purpose,
        code: otpData.otp,
        consumed_at: null,
        attempts: 0,
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      };
      otpRecords.set(mobile, record);
      return record;
    };
    OtpModel.consume = async (id) => {
      const record = [...otpRecords.values()].find((item) => item.id === id);
      if (record) record.consumed_at = new Date().toISOString();
    };
    RegistrationModel.findByMobile = async () => [];
    RegistrationModel.findUnsubmittedByMobile = async () => null;
    RegistrationModel.findLatestByUser = async () => null;
    AuditLogModel.create = async () => {};
    global.fetch = async () => { providerCalls += 1; return { ok: true }; };

    const development = await AuthService.requestOtp({
      mobile: '9000000001',
      purpose: 'login',
    });

    assert.match(development.devOtp, /^\d{6}$/);
    assert.notEqual(otpRecords.get('9000000001').code, development.devOtp);
    assert.match(otpRecords.get('9000000001').code, /^[a-f0-9]{64}$/);
    assert.equal(otpRecordsCreated, 1);
    assert.equal(providerCalls, 0);
    const verifiedDevelopmentOtp = await AuthService.verifyOtp({
      mobile: '9000000001',
      otp: development.devOtp,
      purpose: 'login',
    });

    assert.equal(verifiedDevelopmentOtp.token, 'test-access-token');
    assert.equal(otpRecords.get('9000000001').consumed_at !== null, true);

    config.ENABLE_DEV_OTP = false;
    await assert.rejects(
      AuthService.requestOtp({ mobile: '9000000002', purpose: 'login' }),
      (error) => error.status === 503 && /ENABLE_DEV_OTP=true/.test(error.message),
    );
    assert.equal(otpRecordsCreated, 1);
    assert.equal(providerCalls, 0);

    config.NODE_ENV = 'production';
    config.DEMO_MODE_ENABLED = true;
    config.SMS_PROVIDER_URL = 'https://sms.example.test/send';
    config.SMS_PROVIDER_TOKEN = 'test-provider-token';
    config.SMS_SENDER_ID = 'TEST';
    const production = await AuthService.requestOtp({
      mobile: '9000000001',
      purpose: 'login',
    });

    assert.equal(Object.prototype.hasOwnProperty.call(production, 'devOtp'), false);
    assert.equal(otpRecordsCreated, 2);
    assert.equal(providerCalls, 1);

    config.ENABLE_DEV_OTP = true;
    config.ALLOW_LIVE_DEV_OTP = true;
    const liveDevelopment = await AuthService.requestOtp({
      mobile: '9000000003',
      purpose: 'login',
    });
    assert.equal(Object.prototype.hasOwnProperty.call(liveDevelopment, 'devOtp'), false);
    assert.equal(otpRecordsCreated, 3);
    assert.equal(providerCalls, 2);
  } finally {
    Object.assign(config, {
      NODE_ENV: originalConfig.nodeEnv,
      ENABLE_DEV_OTP: originalConfig.enableDevOtp,
      ALLOW_LIVE_DEV_OTP: originalConfig.allowLiveDevOtp,
      DEMO_MODE_ENABLED: originalConfig.demoModeEnabled,
      SMS_PROVIDER_URL: originalConfig.smsProviderUrl,
      SMS_PROVIDER_TOKEN: originalConfig.smsProviderToken,
      SMS_SENDER_ID: originalConfig.smsSenderId,
    });
    OtpModel.countRecentSends = originalMethods.countRecentSends;
    OtpModel.invalidateActive = originalMethods.invalidateActive;
    partnerAuthSession.issue = originalIssueSession;
    Object.assign(otpGuard, originalGuard);
    Object.assign(OtpModel, {
      findLatestForMobile: originalMethods.findLatestForMobile,
      create: originalMethods.create,
      consume: originalMethods.consume,
    });
    UserModel.findByMobile = originalMethods.findByMobile;
    UserModel.findRoleAccounts = originalMethods.findRoleAccounts;
    Object.assign(RegistrationModel, {
      findByMobile: originalMethods.findByMobileRegistrations,
      findUnsubmittedByMobile: originalMethods.findUnsubmittedByMobile,
      findLatestByUser: originalMethods.findLatestByUser,
    });
    AuditLogModel.create = originalMethods.createAudit;
    identityRoleGuard.assertMobileNotCustomer = originalMethods.assertMobileNotCustomer;
    global.fetch = originalFetch;
  }
});

test('shared OTP inflight lock rejects a second concurrent key', () => {
  const release = inflight.begin('partner:9000000040');
  assert.throws(
    () => inflight.begin('partner:9000000040'),
    (error) => error.status === 429,
  );
  release();
  assert.doesNotThrow(() => inflight.begin('partner:9000000040')());
});
