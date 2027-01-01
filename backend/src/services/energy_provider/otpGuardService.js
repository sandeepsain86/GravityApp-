const OtpGuardModel = require('../../models/energy_provider/OtpGuardModel');
const { ApiError } = require('../../utils/energy_provider/apiError');

const HOUR = 60 * 60 * 1000;
const NUMBER_BLOCK = 5 * 60 * 1000;
const DEVICE_BLOCK = 15 * 60 * 1000;

function key(role, kind, value) {
  return `otp:${role}:${kind}:${String(value || '').trim()}`;
}

function blocked(row) {
  return row && row.blocked_until && new Date(row.blocked_until).getTime() > Date.now();
}

async function checkBlocked(role, identifier, deviceId) {
  for (const keyName of [
    key(role, 'number', identifier),
    key(role, 'wrong-number', identifier),
    deviceId ? key(role, 'device', deviceId) : null,
    deviceId ? key(role, 'wrong-device', deviceId) : null,
  ]) {
    if (!keyName) continue;
    const row = await OtpGuardModel.find(keyName);
    if (blocked(row)) throw ApiError.badRequest('Too many attempts. Try again later.');
  }
}

async function checkSend(role, identifier, deviceId) {
  await checkBlocked(role, identifier, deviceId);
  for (const item of [
    { keyName: key(role, 'number', identifier), block: NUMBER_BLOCK },
    ...(deviceId ? [{ keyName: key(role, 'device', deviceId), block: DEVICE_BLOCK }] : []),
  ]) {
    const row = await OtpGuardModel.find(item.keyName);
    const now = Date.now();
    let count = Number(row && row.count || 0);
    let resetAt = row ? new Date(row.reset_at).getTime() : now + HOUR;
    if (blocked(row)) throw ApiError.badRequest('Too many attempts. Try again later.');
    if (resetAt <= now) {
      count = 0;
      resetAt = now + HOUR;
    }
    if (count >= 5) {
      await OtpGuardModel.upsert(item.keyName, 0, new Date(now + HOUR).toISOString(), new Date(now + item.block).toISOString());
      throw ApiError.badRequest('Too many attempts. Try again later.');
    }
    await OtpGuardModel.upsert(item.keyName, count + 1, new Date(resetAt).toISOString(), row && row.blocked_until,);
  }
}

async function recordWrong(role, identifier, deviceId) {
  for (const item of [
    { keyName: key(role, 'wrong-number', identifier), block: NUMBER_BLOCK },
    ...(deviceId ? [{ keyName: key(role, 'wrong-device', deviceId), block: DEVICE_BLOCK }] : []),
  ]) {
    const row = await OtpGuardModel.find(item.keyName);
    const now = Date.now();
    let count = Number(row && row.count || 0);
    if (!row || new Date(row.reset_at).getTime() <= now) count = 0;
    count += 1;
    if (count >= 5) {
      await OtpGuardModel.upsert(item.keyName, 0, new Date(now + HOUR).toISOString(), new Date(now + item.block).toISOString());
    } else {
      await OtpGuardModel.upsert(item.keyName, count, row && row.reset_at, row && row.blocked_until);
    }
  }
}

module.exports = { checkSend, checkBlocked, recordWrong };
