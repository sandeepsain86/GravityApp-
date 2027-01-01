const inflight = require('../../services/energy_service/otpInflight.service');

function guard(role) {
  return (req, res, next) => {
    const identifier = req.body && (role === 'partner' ? req.body.mobile : (req.body.phone || req.body.email));
    if (!identifier) return next();
    try {
      const release = inflight.begin(`${role}:${identifier}`);
      res.once('finish', release);
      res.once('close', release);
      return next();
    } catch (error) {
      error.status = error.status || 429;
      return next(error);
    }
  };
}

module.exports = { guard };
