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

const originalJwt = {
  signAccessToken: jwt.signAccessToken,
  signRefreshToken: jwt.signRefreshToken,
};
jwt.signAccessToken = () => 'test-access-token';
jwt.signRefreshToken = () => 'test-refresh-token';
const AuthService = require('./authService');
Object.assign(jwt, originalJwt);

test('login continues to a pending application when no partner role is approved', async () => {
  const originals = {
    query: db.query,
    findLatestForMobile: OtpModel.findLatestForMobile,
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
    OtpModel.findLatestForMobile = async () => ({
      id: 9,
      purpose: 'login',
      consumed_at: null,
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      attempts: 0,
      code: '482910',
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

test('production demo partner OTPs are shown only for allowlisted test accounts', async () => {
  const originalConfig = {
    nodeEnv: config.NODE_ENV,
    demoModeEnabled: config.DEMO_MODE_ENABLED,
    demoOtpAllowlist: config.DEMO_OTP_ALLOWLIST,
  };
  const originalMethods = {
    assertMobileNotCustomer: identityRoleGuard.assertMobileNotCustomer,
    findByMobile: UserModel.findByMobile,
    findLatestForMobile: OtpModel.findLatestForMobile,
    create: OtpModel.create,
  };
  const originalFetch = global.fetch;
  let otpRecordsCreated = 0;
  let providerCalls = 0;

  try {
    config.NODE_ENV = 'production';
    config.DEMO_MODE_ENABLED = true;
    config.DEMO_OTP_ALLOWLIST = ['9000000001'];
    identityRoleGuard.assertMobileNotCustomer = async () => {};
    UserModel.findByMobile = async () => ({ id: 1, mobile: '9000000001' });
    OtpModel.findLatestForMobile = async () => null;
    OtpModel.create = async () => {
      otpRecordsCreated += 1;
      return { expires_at: new Date(Date.now() + 60_000).toISOString() };
    };
    global.fetch = async () => {
      providerCalls += 1;
      throw new Error('Production demo OTPs must not call an SMS provider');
    };

    const allowed = await AuthService.requestOtp({ mobile: '9000000001' });
    assert.match(allowed.devOtp, /^\d{6}$/);
    assert.equal(otpRecordsCreated, 1);
    assert.equal(providerCalls, 0);

    await assert.rejects(
      AuthService.requestOtp({ mobile: '9000000002' }),
      /allowlisted test accounts/,
    );
    assert.equal(otpRecordsCreated, 1);
    assert.equal(providerCalls, 0);
  } finally {
    Object.assign(config, {
      NODE_ENV: originalConfig.nodeEnv,
      DEMO_MODE_ENABLED: originalConfig.demoModeEnabled,
      DEMO_OTP_ALLOWLIST: originalConfig.demoOtpAllowlist,
    });
    Object.assign(OtpModel, {
      findLatestForMobile: originalMethods.findLatestForMobile,
      create: originalMethods.create,
    });
    UserModel.findByMobile = originalMethods.findByMobile;
    identityRoleGuard.assertMobileNotCustomer = originalMethods.assertMobileNotCustomer;
    global.fetch = originalFetch;
  }
});
