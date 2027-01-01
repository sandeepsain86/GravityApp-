const express = require('express');
const router = express.Router();
const { requestOtp, verifyOtp, selectRole, refreshToken, logout } = require('../../controllers/energy_provider/authController');
const rateLimit = require('express-rate-limit');
const { guard: inflightGuard } = require('../../middleware/energy_service/otpInflight.middleware');

const otpIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  handler(_req, res) {
    res.status(429).json({ success: false, message: 'Too many OTP requests. Please wait and try again.' });
  },
});

router.post('/otp/request', otpIpLimiter, inflightGuard('partner'), requestOtp);
router.post('/otp/verify', verifyOtp);
router.post('/role/select', selectRole);
router.post('/refresh', refreshToken);
router.post('/logout', logout);

module.exports = router;
