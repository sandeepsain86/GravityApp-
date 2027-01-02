const notFound = (req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.originalUrl} not found`,
  });
};

/**
 * Global error handler.
 *
 * `ApiError` carries the HTTP status it should be reported with; anything else
 * is treated as an unexpected failure and reported as a 500 without leaking
 * internals to the client.
 */
const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  const databaseUnavailable = /ECONNREFUSED|ETIMEDOUT|ECONNRESET|57P01|57014|53300|connection timeout|statement timeout|canceling statement|database.*unavailable/i.test(
    `${err.code || ''} ${err.message || ''}`,
  );
  const status = databaseUnavailable ? 503 : (Number(err.status) || 500);
  if (status >= 500) {
    console.error('Unhandled error:', err);
  }

  return res.status(status).json({
    success: false,
    error: {
      code: databaseUnavailable ? 'DATABASE_UNAVAILABLE' : (err.code || 'ERROR'),
      message: databaseUnavailable
        ? 'Database is temporarily unavailable. Try again.'
        : (err.message || 'Internal server error'),
      requestId: req.requestId,
      ...(err.details ? { details: err.details } : {}),
    },
  });
};

module.exports = { notFound, errorHandler };
