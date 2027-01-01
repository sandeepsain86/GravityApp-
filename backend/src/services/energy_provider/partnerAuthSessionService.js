const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../../config/energy_provider/env');
const AuthSessionModel = require('../../models/energy_provider/AuthSessionModel');
const { ApiError } = require('../../utils/energy_provider/apiError');

const REFRESH_MS = 30 * 24 * 60 * 60 * 1000;

function refreshHash(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signRefresh(userId, role, sessionId) {
  return jwt.sign({ userId, role, sessionId, typ: 'refresh' }, config.JWT_SECRET, {
    expiresIn: Math.floor(REFRESH_MS / 1000),
  });
}

function verifyRefresh(token) {
  try {
    const payload = jwt.verify(token, config.JWT_SECRET);
    if (payload.typ !== 'refresh' || !payload.userId || !payload.role || !payload.sessionId) throw new Error();
    return payload;
  } catch (_error) {
    throw ApiError.unauthorized('Invalid or expired refresh token');
  }
}

async function insert(user, revokeOld) {
  if (revokeOld) await AuthSessionModel.revokeAll(String(user.id));
  const id = crypto.randomUUID();
  const refreshToken = signRefresh(user.id, user.role, id);
  await AuthSessionModel.create({
    id,
    userId: String(user.id),
    role: user.role,
    refreshHash: refreshHash(refreshToken),
    expiresAt: new Date(Date.now() + REFRESH_MS).toISOString(),
  });
  return { sessionId: id, refreshToken };
}

async function issue(user) {
  const session = await insert(user, true);
  const accessToken = jwt.sign(
    { userId: user.id, mobile: user.mobile, role: user.role, typ: 'access' },
    config.JWT_SECRET,
    { expiresIn: config.JWT_EXPIRES_IN },
  );
  return { token: accessToken, refreshToken: session.refreshToken, user };
}

async function refresh(rawToken) {
  const payload = verifyRefresh(rawToken);
  const session = await AuthSessionModel.findByHash(refreshHash(rawToken));
  if (!session || session.id !== payload.sessionId || String(session.user_id) !== String(payload.userId) ||
      session.role !== payload.role || session.revoked_at || new Date(session.expires_at).getTime() <= Date.now()) {
    throw ApiError.unauthorized('Invalid or expired refresh token');
  }
  const next = await insert({ id: payload.userId, role: payload.role }, false);
  await AuthSessionModel.markRevoked(session.id);
  const accessToken = jwt.sign(
    { userId: payload.userId, role: payload.role, typ: 'access' },
    config.JWT_SECRET,
    { expiresIn: config.JWT_EXPIRES_IN },
  );
  return { token: accessToken, refreshToken: next.refreshToken };
}

async function logout(rawToken) {
  if (!rawToken) return;
  await AuthSessionModel.markRevokedByHash(refreshHash(rawToken));
}

module.exports = { issue, refresh, logout };
