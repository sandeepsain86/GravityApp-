function normalizeError(body, req) {
  if (!body || typeof body !== 'object') return body;
  if (body.error && typeof body.error === 'object') {
    const error = body.error;
    return {
      success: false,
      error: {
        code: error.code || 'ERROR',
        message: error.message || 'Request failed.',
        requestId: error.requestId || req.requestId || undefined,
        ...(error.details ? { details: error.details } : {}),
      },
    };
  }
  if (body.success === false) {
    return {
      success: false,
      error: {
        code: body.code || 'ERROR',
        message: body.message || 'Request failed.',
        requestId: body.requestId || req.requestId || undefined,
        ...(body.details ? { details: body.details } : {}),
      },
    };
  }
  return body;
}

function normalizeSuccess(body) {
  if (!body || typeof body !== 'object') return body;
  if (body.success === true) {
    return {
      success: true,
      message: body.message || undefined,
      data: body.data !== undefined ? body.data : (body.payload !== undefined ? body.payload : {}),
    };
  }
  return body;
}

function apiEnvelope(req, res, next) {
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    const normalized = body && body.success === false
      ? normalizeError(body, req)
      : normalizeSuccess(body);
    return originalJson(normalized);
  };
  next();
}

module.exports = { apiEnvelope };
