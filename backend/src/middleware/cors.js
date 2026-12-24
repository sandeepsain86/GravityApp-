const cors = require('cors');

const superadminFrontendOrigin = 'https://gravityapp-1.onrender.com';

function createCorsMiddleware(primaryOrigin, additionalOrigins = []) {
  const allowedOrigins = new Set([
    primaryOrigin,
    ...additionalOrigins,
    superadminFrontendOrigin,
  ]);

  return cors({
    origin(origin, callback) {
      if (origin && allowedOrigins.has(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 600,
  });
}

module.exports = { createCorsMiddleware };
