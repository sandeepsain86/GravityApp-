const guard = require('../../services/energy_service/otpGuard.service');

function sendGuard(req, res, next) {
  const identifier = req.body && (req.body.phone || req.body.email);
  const deviceId = req.body && req.body.deviceId;
  guard.checkSend('customer', identifier, deviceId).then(() => next()).catch(next);
}

function verifyGuard(req, res, next) {
  const identifier = req.body && (req.body.phone || req.body.email);
  const deviceId = req.body && req.body.deviceId;
  guard.checkBlocked('customer', identifier, deviceId).then(() => next()).catch(next);
}

module.exports = { sendGuard, verifyGuard };
