const jwt = require('jsonwebtoken');
const config = require('../../config/energy_provider/env');
const UserModel = require('../../models/energy_provider/UserModel');
const { enforceOwnership } = require('../ownership.middleware');
const { idempotency } = require('../idempotency.middleware');
const { userRateLimit } = require('../userRateLimit.middleware');

/**
 * Verify the bearer token and load the partner record.
 *
 * The JWT only carries the identity; the role and the busy/online flags are
 * read from the database on every request so a suspended partner or a newly
 * completed job is reflected immediately.
 */
const authenticate = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Authentication token required',
    });
  }

  const token = authHeader.split(' ')[1];

  let decoded;
  try {
    decoded = jwt.verify(token, config.JWT_SECRET);
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired token',
    });
  }

  try {
    const user = await UserModel.findById(decoded.userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Account no longer exists',
      });
    }
    const tokenRole = decoded.role || null;
    const userRole = user.role || null;
    if (tokenRole !== userRole) {
      return res.status(401).json({ success: false, message: 'Invalid or expired token' });
    }
    req.user = user;
    req.token = decoded;
    await enforceOwnership(req);
    return userRateLimit(req, res, (rateError) => {
      if (rateError) return next(rateError);
      return idempotency(req, res, next);
    });
  } catch (err) {
    return next(err);
  }
};

const requireApprovedPartner = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  if (req.user.status !== 'approved') {
    const reason = req.user.status === 'suspended'
      ? 'Your partner account has been suspended.'
      : req.user.status === 'rejected'
        ? 'Your partner application was rejected.'
        : req.user.status === 'needs_information'
          ? 'Additional information is required for your partner application.'
          : 'Your partner application is pending approval.';
    return res.status(403).json({
      success: false,
      code: 'PARTNER_NOT_APPROVED',
      message: reason,
    });
  }
  return next();
};

module.exports = { authenticate, requireApprovedPartner };
