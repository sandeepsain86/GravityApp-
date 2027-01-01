const { pool } = require('../../config/energy_service/db');
const model = require('../../models/energy_service/otpGuard.model');
const AppError = require('../../utils/energy_service/AppError');

const HOUR = 60 * 60 * 1000;
const NUMBER_BLOCK = 5 * 60 * 1000;
const DEVICE_BLOCK = 15 * 60 * 1000;

function key(role, kind, value) {
  return `otp:${role}:${kind}:${String(value || '').trim()}`;
}

async function withRow(keyName, action) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let row = await model.read(keyName, client);
    if (!row) {
      await client.query(
        'INSERT INTO otp_guards(key,count,reset_at,updated_at) VALUES($1,0,NOW()+INTERVAL \'1 hour\',NOW()) ON CONFLICT(key) DO NOTHING',
        [keyName],
      );
      row = await model.read(keyName, client);
    }
    const result = await action(row, client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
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
    const row = await model.read(keyName);
    if (blocked(row)) throw new AppError('Too many attempts. Try again later.', 429, 'OTP_BLOCKED');
  }
}

async function checkSend(role, identifier, deviceId) {
  await checkBlocked(role, identifier, deviceId);
  for (const item of [
    { keyName: key(role, 'number', identifier), block: NUMBER_BLOCK },
    ...(deviceId ? [{ keyName: key(role, 'device', deviceId), block: DEVICE_BLOCK }] : []),
  ]) {
    await withRow(item.keyName, async (row, client) => {
      const now = Date.now();
      let count = Number(row.count || 0);
      let resetAt = new Date(row.reset_at).getTime();
      if (blocked(row)) throw new AppError('Too many attempts. Try again later.', 429, 'OTP_BLOCKED');
      if (resetAt <= now) {
        count = 0;
        resetAt = now + HOUR;
      }
      if (count >= 5) {
        await model.upsert(item.keyName, 0, new Date(now + HOUR), new Date(now + item.block), client);
        throw new AppError('Too many attempts. Try again later.', 429, 'OTP_BLOCKED');
      }
      await model.upsert(item.keyName, count + 1, new Date(resetAt), row.blocked_until, client);
    });
  }
}

async function recordWrong(role, identifier, deviceId) {
  for (const item of [
    { keyName: key(role, 'wrong-number', identifier), block: NUMBER_BLOCK },
    ...(deviceId ? [{ keyName: key(role, 'wrong-device', deviceId), block: DEVICE_BLOCK }] : []),
  ]) {
    await withRow(item.keyName, async (row, client) => {
      const now = Date.now();
      let count = Number(row.count || 0);
      if (new Date(row.reset_at).getTime() <= now) {
        count = 0;
      }
      count += 1;
      if (count >= 5) {
        await model.upsert(item.keyName, 0, new Date(now + HOUR), new Date(now + item.block), client);
      } else {
        await model.upsert(item.keyName, count, row.reset_at, row.blocked_until, client);
      }
    });
  }
}

module.exports = { checkSend, checkBlocked, recordWrong };
