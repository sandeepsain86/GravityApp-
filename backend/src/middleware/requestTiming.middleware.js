const SLOW_MS = Number(process.env.SLOW_REQUEST_MS || 800);

function requestTiming(req, res, next) {
  const started = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - started;
    if (durationMs < SLOW_MS && res.statusCode < 500) return;
    const payload = {
      requestId: req.requestId,
      method: req.method,
      path: String(req.originalUrl || req.url || '').split('?')[0],
      status: res.statusCode,
      durationMs,
      userId: req.auth?.userId || req.user?.id,
    };
    if (res.statusCode >= 500) {
      console.error(JSON.stringify({ type: 'request_error', ...payload }));
      return;
    }
    console.warn(JSON.stringify({ type: 'slow_request', ...payload }));
  });
  next();
}

module.exports = { requestTiming };
