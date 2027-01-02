const { buildLimiter } = require('./energy_service/rateLimit.middleware');

const userApiLimiter = buildLimiter({
  windowMs: 60 * 1000,
  max: 100,
  keyGenerator: (req) => req.rateLimitUserKey || req.ip,
});

function userRateLimit(req, res, next) {
  const userId = req.user && (req.user.id || req.user.userId);
  if (!userId) return next();
  req.rateLimitUserKey = `user:${userId}`;
  return userApiLimiter(req, res, next);
}

module.exports = { userRateLimit, userApiLimiter };
