const { test } = require('node:test');
const assert = require('node:assert/strict');
const { env } = require('../../../src/config/energy_service/env');
const otpModel = require('../../../src/models/energy_service/otp.model');
const smsService = require('../../../src/services/energy_service/sms.service');
const auditService = require('../../../src/services/energy_service/audit.service');
const otpService = require('../../../src/services/energy_service/otp.service');

test('returns OTP in development and only for allowlisted production demo accounts', async () => {
  const originalEnv = {
    nodeEnv: env.nodeEnv,
    devMailbox: env.devMailbox,
    demoModeEnabled: env.demoModeEnabled,
    demoOtpAllowlist: env.demoOtpAllowlist,
  };
  const originalConsoleInfo = console.info;
  const otpLogs = [];
  let smsDeliveries = 0;
  let otpCreates = 0;
  const originalMethods = {
    findLatest: otpModel.findLatest,
    countRecentSends: otpModel.countRecentSends,
    invalidateActive: otpModel.invalidateActive,
    create: otpModel.create,
    sendOtp: smsService.sendOtp,
    createAuditLog: auditService.createAuditLog,
  };

  otpModel.findLatest = async () => null;
  otpModel.countRecentSends = async () => 0;
  otpModel.invalidateActive = async () => {};
  otpModel.create = async () => { otpCreates += 1; };
  smsService.sendOtp = async () => { smsDeliveries += 1; };
  auditService.createAuditLog = async () => {};
  console.info = (...args) => otpLogs.push(args.join(' '));

  try {
    env.nodeEnv = 'development';
    env.devMailbox = true;
    const development = await otpService.sendOtp({
      identifier: 'dev@example.test',
      channel: 'sms',
      purpose: 'login',
    });
    assert.match(development.devOtp, /^\d{6}$/);
    assert.match(otpLogs[0], /^\[DEV OTP\] purpose=login code=\d{6}$/);

    env.devMailbox = false;
    const developmentWithoutMailbox = await otpService.sendOtp({
      identifier: 'dev@example.test',
      channel: 'sms',
      purpose: 'login',
    });
    assert.match(developmentWithoutMailbox.devOtp, /^\d{6}$/);

    env.nodeEnv = 'test';
    env.devMailbox = true;
    const testEnvironment = await otpService.sendOtp({
      identifier: 'dev@example.test',
      channel: 'sms',
      purpose: 'login',
    });
    assert.equal(testEnvironment.devOtp, undefined);
    assert.equal(otpLogs.length, 1);

    env.nodeEnv = 'production';
    env.demoModeEnabled = true;
    env.demoOtpAllowlist = ['9000000001'];
    const deliveriesBeforeDemo = smsDeliveries;
    const allowlistedDemo = await otpService.sendOtp({
      identifier: '9000000001',
      channel: 'sms',
      purpose: 'login',
    });
    assert.match(allowlistedDemo.devOtp, /^\d{6}$/);
    assert.equal(smsDeliveries, deliveriesBeforeDemo);

    const completionOtp = await otpService.sendOtp({
      identifier: '+91 90000 00001',
      channel: 'sms',
      purpose: 'svc_completion:QS-2026-000123',
    });
    assert.match(completionOtp.devOtp, /^\d{6}$/);
    assert.equal(smsDeliveries, deliveriesBeforeDemo);

    const createsBeforeUnlisted = otpCreates;
    await assert.rejects(
      otpService.sendOtp({
        identifier: '9000000002',
        channel: 'sms',
        purpose: 'login',
      }),
      { statusCode: 403, code: 'DEMO_OTP_NOT_ALLOWLISTED' },
    );
    assert.equal(smsDeliveries, deliveriesBeforeDemo);
    assert.equal(otpCreates, createsBeforeUnlisted);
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
    auditService.createAuditLog = originalMethods.createAuditLog;
  }
});
