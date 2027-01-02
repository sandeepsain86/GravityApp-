const { z } = require('zod');

const jobId = z.object({
  id: z.string().regex(/^[1-9]\d{0,9}$/, 'Job ID must be a positive integer'),
});

const location = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracyM: z.number().finite().positive().max(100000).optional(),
  headingDegrees: z.number().finite().min(0).max(360).optional(),
  speedMps: z.number().finite().min(0).max(1000).optional(),
  capturedAt: z.number().int().positive().optional(),
}).passthrough();

function requestSchema(body, params = jobId) {
  return z.object({
    body: body || z.object({}).passthrough(),
    query: z.object({}).passthrough(),
    params,
  });
}

const emptyJob = requestSchema(z.object({}).passthrough());
const locationBody = requestSchema(z.object({
  location: location.optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  accuracyM: z.number().finite().positive().max(100000).optional(),
  capturedAt: z.number().int().positive().optional(),
}).passthrough());

const reasonBody = requestSchema(z.object({
  reason: z.string().trim().min(3).max(500),
}).passthrough());

const startOtpBody = requestSchema(z.object({
  otp: z.string().trim().regex(/^\d{6}$/),
  location: location,
}).passthrough());

const unreachableBody = requestSchema(z.object({
  reason: z.string().trim().min(3).max(500).optional(),
  location: location,
}).passthrough());

const partnerStatusBody = z.object({
  body: z.object({
    online: z.boolean().optional(),
    isOnline: z.boolean().optional(),
  }).passthrough(),
  query: z.object({}).passthrough(),
  params: z.object({}).passthrough(),
});

module.exports = {
  emptyJob,
  locationBody,
  reasonBody,
  startOtpBody,
  unreachableBody,
  partnerStatusBody,
};
