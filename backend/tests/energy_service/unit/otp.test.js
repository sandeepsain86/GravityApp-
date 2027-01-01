const { test } = require('node:test');
const assert = require('node:assert/strict');
const { env } = require('../../../src/config/energy_service/env');
const otpModel = require('../../../src/models/energy_service/otp.model');
const smsService = require('../../../src/services/energy_service/sms.service');
const emailService = require('../../../src/services/energy_service/email.service');
const auditService = require('../../../src/services/energy_service/audit.service');
const otpService = require('../../../src/services/energy_service/otp.service');

test('returns OTP only when the explicit development flag is enabled', async () => {
  const originalEnv = {
    nodeEnv: env.nodeEnv,
    devOtpEnabled: env.devOtpEnabled,
    allowLiveDevOtp: env.allowLiveDevOtp,
    devMailbox: env.devMailbox,
    smsProvider: env.smsProvider,
    demoModeEnabled: env.demoModeEnabled,
  };
  const originalConsoleInfo = console.info;
  const otpLogs = [];
  let smsDeliveries = 0;
  let emailDeliveries = 0;
  let otpCreates = 0;
  const originalMethods = {
    findLatest: otpModel.findLatest,
    countRecentSends: otpModel.countRecentSends,
    invalidateActive: otpModel.invalidateActive,
    create: otpModel.create,
    sendOtp: smsService.sendOtp,
    sendEmailOtp: emailService.sendOtp,
    createAuditLog: auditService.createAuditLog,
  };

  otpModel.findLatest = async () => null;
  otpModel.countRecentSends = async () => 0;
  otpModel.invalidateActive = async () => {};
  otpModel.create = async () => { otpCreates += 1; };
  smsService.sendOtp = async () => { smsDeliveries += 1; };
  emailService.sendOtp = async () => { emailDeliveries += 1; };
  auditService.createAuditLog = async () => {};
  console.info = (...args) => otpLogs.push(args.join(' '));

  try {
    env.nodeEnv = 'development';
    env.devOtpEnabled = true;
    env.allowLiveDevOtp = false;
    env.devMailbox = true;
    const development = await otpService.sendOtp({
      identifier: 'dev@example.test',
      channel: 'sms',
      purpose: 'login',
    });

    assert.match(development.devOtp, /^\d{6}$/);
    assert.equal(smsDeliveries, 0);
    assert.equal(emailDeliveries, 0);

    env.devOtpEnabled = false;
    env.devMailbox = false;
    await assert.rejects(
      otpService.sendOtp({
        identifier: 'dev@example.test',
        channel: 'sms',
        purpose: 'login',
      }),
      { code: 'DEV_OTP_DISABLED' },
    );
    env.smsProvider = 'twilio';
    const mailboxDisabled = await otpService.sendOtp({
      identifier: 'dev@example.test',
      channel: 'sms',
      purpose: 'login',
    });

    assert.equal(mailboxDisabled.devOtp, undefined);
    assert.equal(smsDeliveries, 1);

    env.devOtpEnabled = true;
    const developmentEmail = await otpService.sendOtp({
      identifier: 'dev@example.test',
      channel: 'email',
      purpose: 'signup',
    });
    assert.match(developmentEmail.devOtp, /^\d{6}$/);
    assert.equal(emailDeliveries, 0);

    env.nodeEnv = 'test';
    env.devOtpEnabled = true;
    env.devMailbox = true;
    const testEnvironment = await otpService.sendOtp({
      identifier: 'dev@example.test',
      channel: 'sms',
      purpose: 'login',
    });
    assert.equal(testEnvironment.devOtp, undefined);

    env.nodeEnv = 'production';
    env.devOtpEnabled = false;
    env.allowLiveDevOtp = false;
    env.devMailbox = false;
    env.demoModeEnabled = true;
    const deliveriesBeforeProduction = smsDeliveries;
    const production = await otpService.sendOtp({
      identifier: '9000000001',
      channel: 'sms',
      purpose: 'login',
    });
    assert.equal(production.devOtp, undefined);
    assert.equal(smsDeliveries, deliveriesBeforeProduction + 1);
    assert.deepEqual(otpLogs, []);

    env.nodeEnv = 'production';
    env.devOtpEnabled = true;
    env.allowLiveDevOtp = true;
    const liveDevelopment = await otpService.sendOtp({
      identifier: '9000000001',
      channel: 'sms',
      purpose: 'login',
    });
    assert.equal(liveDevelopment.devOtp, undefined);
    assert.equal(smsDeliveries, deliveriesBeforeProduction + 2);
  } finally {
    Object.assign(env, originalEnv);
    console.info = originalConsoleInfo;
    Object.assign(otpModel, {
      findLatest: originalMethods.findLatest,
      countRecentSends: originalMethods.countRecentSends,
      invalidateActive: originalMethods.invalidateActive,
      create: originalMethods.create,
    });
    smsService.sendOtp = originalMethods.sendOtp;
    emailService.sendOtp = originalMethods.sendEmailOtp;
    auditService.createAuditLog = originalMethods.createAuditLog;
  }
});
