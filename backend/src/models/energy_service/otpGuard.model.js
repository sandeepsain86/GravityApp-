const { pool } = require('../../config/energy_service/db');

async function read(key, client) {
  const result = await (client || pool).query(
    `SELECT key,count,reset_at,blocked_until FROM otp_guards WHERE key=$1${client ? ' FOR UPDATE' : ''}`,
    [key],
  );
  return result.rows[0] || null;
}

async function upsert(key, count, resetAt, blockedUntil, client) {
  await (client || pool).query(
    `INSERT INTO otp_guards (key,count,reset_at,blocked_until,updated_at)
     VALUES ($1,$2,$3,$4,NOW())
     ON CONFLICT(key) DO UPDATE SET count=EXCLUDED.count,reset_at=EXCLUDED.reset_at,
       blocked_until=EXCLUDED.blocked_until,updated_at=NOW()`,
    [key, count, resetAt, blockedUntil],
  );
}

module.exports = { read, upsert };
