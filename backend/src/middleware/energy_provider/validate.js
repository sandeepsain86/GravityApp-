const { ApiError } = require('../../utils/energy_provider/apiError');

function validate(schema) {
  return function validateProviderRequest(req, _res, next) {
    const parsed = schema.safeParse({
      body: req.body ?? {},
      query: req.query ?? {},
      params: req.params ?? {},
    });
    if (!parsed.success) {
      const details = parsed.error.issues.slice(0, 20).map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(ApiError.badRequest('Check the submitted fields and try again.', details));
    }
    req.body = parsed.data.body;
    if (parsed.data.params) req.params = parsed.data.params;
    return next();
  };
}

module.exports = { validate };
