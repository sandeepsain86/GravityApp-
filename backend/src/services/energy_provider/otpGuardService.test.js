const test = require('node:test');
const assert = require('node:assert/strict');
const OtpGuardModel = require('../../models/energy_provider/OtpGuardModel');
const guard = require('./otpGuardService');

test('one blocked number does not block another number or partner role', async () => {
  const originalFind = OtpGuardModel.find;
  const originalUpsert = OtpGuardModel.upsert;
  const rows = new Map();
  OtpGuardModel.find = async (key) => rows.get(key) || null;
  OtpGuardModel.upsert = async (key, count, resetAt, blockedUntil) => {
    rows.set(key, { count, reset_at: resetAt, blocked_until: blockedUntil });
  };
  try {
    const blockedNumber = '9000000001';
    const otherNumber = '9000000002';
    rows.set(`otp:partner:wrong-number:${blockedNumber}`, {
      count: 0,
      reset_at: new Date(Date.now() + 60_000).toISOString(),
      blocked_until: new Date(Date.now() + 5 * 60_000).toISOString(),
    });
    await assert.rejects(
      guard.checkSend('partner', blockedNumber),
      (error) => error.status === 400,
    );
    await assert.doesNotReject(guard.checkSend('partner', otherNumber));
    await assert.doesNotReject(guard.checkSend('customer', blockedNumber));
  } finally {
    OtpGuardModel.find = originalFind;
    OtpGuardModel.upsert = originalUpsert;
  }
});

test('five wrong attempts block only that number and expire automatically', async () => {
  const originalFind = OtpGuardModel.find;
  const originalUpsert = OtpGuardModel.upsert;
  const rows = new Map();
  OtpGuardModel.find = async (key) => rows.get(key) || null;
  OtpGuardModel.upsert = async (key, count, resetAt, blockedUntil) => {
    rows.set(key, { count, reset_at: resetAt, blocked_until: blockedUntil });
  };
  try {
    const number = '9000000003';
    rows.set(`otp:partner:wrong-number:${number}`, {
      count: 4,
      reset_at: new Date(Date.now() + 60_000).toISOString(),
      blocked_until: null,
    });
    await guard.recordWrong('partner', number);
    await assert.rejects(
      guard.checkSend('partner', number),
      (error) => error.status === 400,
    );
    const blocked = rows.get(`otp:partner:wrong-number:${number}`);
    assert.equal(blocked.count, 0);
    assert.ok(new Date(blocked.blocked_until).getTime() > Date.now());
    blocked.blocked_until = new Date(Date.now() - 1000).toISOString();
    await assert.doesNotReject(guard.checkSend('partner', number));
  } finally {
    OtpGuardModel.find = originalFind;
    OtpGuardModel.upsert = originalUpsert;
  }
});
