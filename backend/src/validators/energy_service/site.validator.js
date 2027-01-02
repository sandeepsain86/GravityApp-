const { z } = require('zod');
const { requestSchema, uuidParam } = require('./common');
const { citySchema } = require('./company.validator');

const siteTypeSchema = z.string().trim().transform((value, ctx) => {
  const normalized = value.toLowerCase();
  if (!['factory', 'plant', 'warehouse', 'office', 'other'].includes(normalized)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Site type must be Factory, Plant, Warehouse, Office, or Other.' });
    return z.NEVER;
  }
  return normalized;
});

const latitudeSchema = z.coerce.number().gte(-90, 'Latitude must be between -90 and 90.')
  .lte(90, 'Latitude must be between -90 and 90.');
const longitudeSchema = z.coerce.number().gte(-180, 'Longitude must be between -180 and 180.')
  .lte(180, 'Longitude must be between -180 and 180.');
const optionalLatitudeSchema = z.preprocess(
  (value) => value === null || value === '' ? undefined : value,
  latitudeSchema.optional(),
);
const optionalLongitudeSchema = z.preprocess(
  (value) => value === null || value === '' ? undefined : value,
  longitudeSchema.optional(),
);

const addressSchema = z.string().trim().min(5).max(500);
const landmarkSchema = z.string().trim().min(2).max(160).optional();
const pincodeSchema = z.string().trim().regex(/^[A-Za-z0-9 -]{4,12}$/, 'Enter a valid pincode.').optional();

function validateCoordinatePair(data, ctx) {
  const hasLatitude = data.latitude !== undefined;
  const hasLongitude = data.longitude !== undefined;
  if (hasLatitude !== hasLongitude) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Enter both latitude and longitude.',
      path: [hasLatitude ? 'longitude' : 'latitude'],
    });
  }
}

const createSiteSchema = requestSchema(
  z.object({
    siteName: z.string().trim().min(2).max(160),
    address: addressSchema.optional(),
    fullAddress: addressSchema.optional(),
    city: citySchema,
    state: z.string().trim().min(2).max(80).optional(),
    country: z.string().trim().min(2).max(80).optional(),
    pincode: pincodeSchema,
    latitude: optionalLatitudeSchema,
    longitude: optionalLongitudeSchema,
    landmark: landmarkSchema,
    siteContactName: z.string().trim().max(120).optional(),
    siteContactPhone: z.string().trim().max(24).optional(),
    siteType: siteTypeSchema,
    isPrimary: z.boolean().optional(),
    status: z.enum(['active', 'inactive']).optional(),
  }).strict().refine((data) => data.address || data.fullAddress, {
    message: 'Address is required.',
    path: ['address'],
  }).superRefine((data, ctx) => {
    validateCoordinatePair(data, ctx);
    if (data.latitude === undefined && data.longitude === undefined && !data.landmark) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Use GPS coordinates or add a nearby landmark.',
        path: ['landmark'],
      });
    }
  }),
  uuidParam('companyId'),
);

const listSitesSchema = requestSchema(z.object({}).strict(), uuidParam('companyId'));

const siteIdSchema = requestSchema(z.object({}).strict(), uuidParam('id'));

const updateSiteSchema = requestSchema(
  z.object({
    siteName: z.string().trim().min(2).max(160).optional(),
    address: addressSchema.optional(),
    fullAddress: addressSchema.optional(),
    city: citySchema.optional(),
    state: z.string().trim().min(2).max(80).optional(),
    country: z.string().trim().min(2).max(80).optional(),
    pincode: pincodeSchema,
    latitude: optionalLatitudeSchema,
    longitude: optionalLongitudeSchema,
    landmark: landmarkSchema,
    siteContactName: z.string().trim().max(120).optional(),
    siteContactPhone: z.string().trim().max(24).optional(),
    siteType: siteTypeSchema.optional(),
    isPrimary: z.boolean().optional(),
    status: z.enum(['active', 'inactive']).optional(),
  }).strict().superRefine(validateCoordinatePair),
  uuidParam('id'),
);

const siteStatusSchema = requestSchema(
  z.object({
    status: z.enum(['active', 'inactive']),
  }).strict(),
  uuidParam('id'),
);

module.exports = {
  createSiteSchema,
  listSitesSchema,
  siteIdSchema,
  updateSiteSchema,
  siteStatusSchema,
};
