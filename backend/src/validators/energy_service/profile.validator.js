const { z } = require('zod');
const { requestSchema } = require('./common');
const { fullNameSchema, emailSchema, phoneSchema } = require('./auth.validator');
const { ROLE_NAMES } = require('../../constants/energy_service/roles');

const profileDetailsSchema = z.object({
  firstName: z.string().max(80).optional(),
  middleName: z.string().max(80).optional(),
  lastName: z.string().max(80).optional(),
  mobile: z.string().max(24).optional(),
  email: z.string().max(255).optional(),
  gender: z.string().max(24).optional(),
  dob: z.string().max(32).optional(),
  address: z.string().max(500).optional(),
  city: z.string().max(80).optional(),
  state: z.string().max(80).optional(),
  pincode: z.string().max(12).optional(),
  profession: z.string().max(120).optional(),
  experience: z.string().max(24).optional(),
  companyName: z.string().max(200).optional(),
  industry: z.string().max(80).optional(),
  designation: z.string().max(120).optional(),
  workAddress: z.string().max(500).optional(),
  workTimeFrom: z.string().max(32).optional(),
  workTimeTo: z.string().max(32).optional(),
  businessType: z.string().max(32).optional(),
  gstNumber: z.string().max(15).optional(),
  panNumber: z.string().max(10).optional(),
  businessEmail: z.string().max(255).optional(),
  businessPhone: z.string().max(24).optional(),
  businessAddress: z.string().max(500).optional(),
  accountHolderName: z.string().max(120).optional(),
  bankName: z.string().max(100).optional(),
  accountNumber: z.string().max(18).optional(),
  confirmAccountNumber: z.string().max(18).optional(),
  ifscCode: z.string().max(11).optional(),
  branchName: z.string().max(120).optional(),
  upiId: z.string().max(120).optional(),
  aadhaarNumber: z.string().max(12).optional(),
  siteName: z.string().max(160).optional(),
  siteAddress: z.string().max(500).optional(),
  siteCity: z.string().max(80).optional(),
  sitePincode: z.string().max(12).optional(),
  siteType: z.string().max(24).optional(),
  siteLandmark: z.string().max(160).optional(),
  siteLatitude: z.number().finite().gte(-90).lte(90).nullable().optional(),
  siteLongitude: z.number().finite().gte(-180).lte(180).nullable().optional(),
  siteContactPerson: z.string().max(120).optional(),
  siteContactNumber: z.string().max(24).optional(),
  expertise: z.array(z.string().max(100)).max(20).optional(),
  aadhaarFile: z.string().max(900_000).nullable().optional(),
  panFile: z.string().max(900_000).nullable().optional(),
  addressFile: z.string().max(900_000).nullable().optional(),
  licenseFile: z.string().max(900_000).nullable().optional(),
}).strict();

const createProfileSchema = requestSchema(z.object({
  name: fullNameSchema.optional(),
  fullName: fullNameSchema.optional(),
  email: emailSchema.optional(),
  secondaryPhone: phoneSchema.nullable().optional(),
  role: z.enum(ROLE_NAMES).optional(),
  profileDetails: profileDetailsSchema.optional(),
  submitProfile: z.boolean().optional(),
}).strict().refine((data) => data.name || data.fullName, {
  message: 'Name is required.',
  path: ['name'],
}));

const patchProfileSchema = requestSchema(z.object({
  name: fullNameSchema.optional(),
  fullName: fullNameSchema.optional(),
  email: emailSchema.optional(),
  secondaryPhone: phoneSchema.nullable().optional(),
  role: z.enum(ROLE_NAMES).optional(),
  profileDetails: profileDetailsSchema.optional(),
  submitProfile: z.boolean().optional(),
}).strict().refine((data) => data.name || data.fullName || data.email || data.secondaryPhone !== undefined
  || data.role || data.profileDetails || data.submitProfile !== undefined, {
  message: 'Provide at least one field to update.',
}));

const avatarSchema = requestSchema(z.object({
  image: z.string().min(80, 'Choose a photo first.').max(1_200_000, 'Photo must be under 700 KB.'),
}).strict());

module.exports = {
  createProfileSchema,
  patchProfileSchema,
  profileDetailsSchema,
  avatarSchema,
};
