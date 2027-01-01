const crypto = require('crypto');
const { pool } = require('../config/energy_service/db');
const { db } = require('../db/energy_provider');
const AppError = require('../utils/energy_service/AppError');
const { ApiError } = require('../utils/energy_provider/apiError');

function hash(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}

function requestKey(req) {
  const raw = req.get('x-request-id') || req.get('x-idempotency-key') || req.body?.requestId || req.body?.idempotencyKey;
  const id = String(raw || '').trim();
  if (!id || id.length > 100) return null;
  const user = req.auth?.userId || req.user?.id;
  const endpoint = req.originalUrl || req.url || '';
  const body = JSON.stringify(req.body || {});
  return `${user}:${endpoint}:${hash(body)}:${id}`;
}

async function customerInsert(key, endpoint, userId) {
  const result = await pool.query(
    `INSERT INTO request_idempotency (key, endpoint, user_id, status, created_at)
     VALUES ($1,$2,$3,'pending',NOW())
     ON CONFLICT(key) DO NOTHING
     RETURNING key`,
    [key, endpoint, userId],
  );
  return result.rows.length > 0;
}

async function providerInsert(key, endpoint, userId) {
  const timestamp = new Date().toISOString();
  if (db.driver === 'postgres') {
    const row = await db.get(
      `INSERT INTO request_idempotency (key,endpoint,user_id,status,created_at)
       VALUES (?,?,?,?,?) ON CONFLICT(key) DO NOTHING RETURNING key`,
      [key, endpoint, String(userId), 'pending', timestamp],
    );
    return Boolean(row);
  }
  const sql = db.driver === 'mysql'
    ? `INSERT IGNORE INTO request_idempotency (key,endpoint,user_id,status,created_at) VALUES (?,?,?,?,?)`
    : `INSERT OR IGNORE INTO request_idempotency (key,endpoint,user_id,status,created_at) VALUES (?,?,?,?,?)`;
  const result = await db.run(sql, [key, endpoint, String(userId), 'pending', timestamp]);
  return Number(result.affectedRows || 0) > 0;
}

async function existing(key, provider) {
  if (provider) {
    const row = await db.get(`SELECT status,response_json FROM request_idempotency WHERE key=?`, [key]);
    return row;
  }
  const result = await pool.query(`SELECT status,response_json FROM request_idempotency WHERE key=$1`, [key]);
  return result.rows[0];
}

async function finish(key, provider, status, response) {
  const json = JSON.stringify(response || {});
  if (provider) {
    await db.run(`UPDATE request_idempotency SET status=?,response_json=? WHERE key=?`, [status, json, key]);
  } else {
    await pool.query(`UPDATE request_idempotency SET status=$2,response_json=$3 WHERE key=$1`, [key, status, json]);
  }
}

async function remove(key, provider) {
  if (provider) await db.run(`DELETE FROM request_idempotency WHERE key=?`, [key]);
  else await pool.query(`DELETE FROM request_idempotency WHERE key=$1`, [key]);
}

async function idempotency(req, res, next) {
  if (req.method !== 'POST') return next();
  const key = requestKey(req);
  if (!key) return next();
  const provider = String(req.originalUrl || '').startsWith('/api/v1/');
  const endpoint = req.originalUrl || req.url || '';
  const userId = req.auth?.userId || req.user?.id;
  try {
    const inserted = provider
      ? await providerInsert(key, endpoint, userId)
      : await customerInsert(key, endpoint, userId);
    if (!inserted) {
      const row = await existing(key, provider);
      if (row?.status === 'done' && row.response_json) {
        const response = JSON.parse(row.response_json);
        return res.status(response.status || 200).json(response.body);
      }
      return next(provider
        ? ApiError.conflict('This request is already in progress')
        : new AppError('This request is already in progress.', 409, 'REQUEST_IN_PROGRESS'));
    }
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      const status = res.statusCode || 200;
      void finish(key, provider, 'done', { status, body }).catch(() => {});
      return originalJson(body);
    };
    res.on('finish', () => {
      if (res.statusCode >= 400) void remove(key, provider);
    });
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = { idempotency };
