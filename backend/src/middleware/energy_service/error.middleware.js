const AppError = require('../../utils/energy_service/AppError');
const { ApiError } = require('../../utils/energy_provider/apiError');
const { logError } = require('../../utils/energy_service/logger');

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'The requested resource was not found.',
      requestId: req.requestId,
    },
  });
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const requestId = req && req.requestId ? req.requestId : undefined;
  logError(err, {
    requestId,
    method: req && req.method,
    path: req && req.originalUrl ? req.originalUrl.split('?')[0] : undefined,
    userId: req && (req.auth?.userId || req.user?.id),
    companyId: req && req.auth?.companyId,
  });

  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Request body must be valid JSON.',
        requestId,
      },
    });
  }

  if (err.type === 'entity.too.large' || err.status === 413) {
    return res.status(413).json({
      success: false,
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body is too large.',
        requestId,
      },
    });
  }

  if (err instanceof AppError || err instanceof ApiError || err.isOperational) {
    const body = {
      success: false,
      error: {
        code: err.code || 'ERROR',
        message: err.message,
        requestId,
      },
    };
    if (err.details) {
      body.error.details = err.details;
    }
    return res.status(err.statusCode || err.status || 400).json(body);
  }

  const databaseUnavailable = /ECONNREFUSED|ETIMEDOUT|ECONNRESET|57P01|57014|53300|connection timeout|statement timeout|canceling statement|database.*unavailable/i.test(
    `${err.code || ''} ${err.message || ''}`,
  );
  return res.status(databaseUnavailable ? 503 : 500).json({
    success: false,
    error: {
      code: databaseUnavailable ? 'DATABASE_UNAVAILABLE' : 'INTERNAL_ERROR',
      message: databaseUnavailable
        ? 'Database is temporarily unavailable. Try again.'
        : 'Something went wrong. Please try again.',
      requestId,
    },
  });
}

module.exports = { notFoundHandler, errorHandler };
