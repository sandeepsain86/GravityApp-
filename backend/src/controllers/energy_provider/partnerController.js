/**
 * Partner profile controller - the online / busy availability switch and the
 * partner's own profile record.
 */

const UserModel = require('../../models/energy_provider/UserModel');
const RegistrationModel = require('../../models/energy_provider/RegistrationModel');
const DocumentModel = require('../../models/energy_provider/DocumentModel');
const { db } = require('../../db/energy_provider/index');
const { readPartnerSummary } = require('../../models/partner-rating-summary');
const RegistrationService = require('../../services/energy_provider/registrationService');
const { asyncHandler, ok, ApiError } = require('../../utils/energy_provider/apiError');

const parseServiceAreaList = (value) => {
  let areas = Array.isArray(value) ? value : null;
  if (!areas && (typeof value !== 'string' || !value.trim())) return [];
  if (!areas) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) areas = parsed;
    } catch {}
  }
  if (!areas) {
    areas = value.split(',');
  }
  return areas.map((area) => {
    const rawName = typeof area === 'string' ? area.trim() : String(area?.name || '').trim();
    const match = /^(.*?)\s+\((\d{6})\)$/.exec(rawName);
    const name = (match ? match[1] : rawName).trim();
    return {
      name,
      pincode: String(
        typeof area === 'object' && area !== null ? area.pincode || (match && match[2]) || '' : (match && match[2]) || '',
      ).trim(),
    };
  }).filter((area) => area.name);
};

/** GET /api/v1/partner/profile */
const getProfile = asyncHandler(async (req, res) => {
  const user = await UserModel.findById(req.user.id);
  if (!user) throw ApiError.notFound('Account not found');
  const [roleAccounts, registrations] = await Promise.all([
    UserModel.findRoleAccounts(user.mobile),
    RegistrationModel.findByMobile(user.mobile),
  ]);
  const ratingSummary = await readPartnerSummary(user.id, db);
  const [roleApplication, legacyApplication, documents] = await Promise.all([
    RegistrationModel.findLatestByUserAndRole(user.id, user.role),
    RegistrationModel.findLatestByUser(user.id),
    DocumentModel.findByUser(user.id),
  ]);
  const application = roleApplication || legacyApplication;
  const applicationApi = application ? RegistrationModel.toApi(application) : null;
  const personalDetails = applicationApi?.personalDetails || {};
  const professionalDetails = applicationApi?.professionalDetails || {};
  const registeredBankDetails = applicationApi?.bankDetails || {};
  const applicationStatus = applicationApi?.status;
  const specializationStatus = [applicationApi?.specializations?.approvalStatus, applicationApi?.specializationStatus, user.specialization_status]
    .find((status) => status && status !== 'unsubmitted') || 'unsubmitted';
  const partnerRoleAccounts = roleAccounts.filter((account) => account.role !== 'admin');
  const availableRoles = [...new Map(partnerRoleAccounts.map((account) => [account.role, {
    role: account.role,
    status: account.status,
    userId: account.id,
    registrationId: registrations.find((registration) => String(registration.user_id) === String(account.id) && registration.partner_role === account.role)?.id || null,
  }])).values()];
  const bankAccount = String(user.bank_account_number || '');
  const userServiceAreaDetails = parseServiceAreaList(user.service_area_details);
  const applicationServiceAreaDetails = parseServiceAreaList(application?.service_area_details);
  const serviceAreaDetails = userServiceAreaDetails.length
    ? userServiceAreaDetails
    : applicationServiceAreaDetails.length
      ? applicationServiceAreaDetails
      : parseServiceAreaList(user.service_areas || application?.service_areas);
  const firstServiceArea = serviceAreaDetails[0];
  const derivedCity = String(firstServiceArea?.name || '').trim();
  const derivedState = '';
  return ok(res, 'Profile fetched', {
    id: user.id,
    accountGroupId: user.account_group_id || user.id,
    mobile: user.mobile || application?.mobile || null,
    email: user.email,
    role: user.role,
    roleAccounts: availableRoles,
    status: applicationStatus && applicationStatus !== 'draft' ? applicationStatus : user.status,
    registrationStatus: applicationApi?.status || null,
    fullName: user.full_name || personalDetails.fullName || '',
    businessName: user.business_name || professionalDetails.businessName || '',
    dateOfBirth: user.date_of_birth || personalDetails.dateOfBirth || null,
    address: user.address || personalDetails.address || '',
    city: derivedCity,
    state: derivedState,
    emergencyContact: user.emergency_contact_phone || personalDetails.emergencyContact || null,
    emergencyContactName: user.emergency_contact_name || personalDetails.emergencyContactName || null,
    yearsExperience: user.years_experience,
    qualification: user.qualification || professionalDetails.qualification || '',
    qualificationDetails: user.qualification_details || professionalDetails.qualificationDetails || '',
    specializationDetails: user.specialization_details || {},
    profilePhoto: user.profile_photo || personalDetails.profilePhoto || '',
    registrationId: application?.id || null,
    specializations: applicationApi?.specializations || {},
    specializationStatus,
    documents: documents.map((document) => ({
      type: document.doc_type,
      fileName: document.file_name,
      status: document.status,
      createdAt: document.created_at,
    })),
    bankDetails: {
      accountHolderName: user.bank_account_holder || registeredBankDetails.accountHolderName || '',
      accountNumberMasked: bankAccount
        ? `•••• ${bankAccount.slice(-4)}`
        : registeredBankDetails.accountNumber
          ? `•••• ${String(registeredBankDetails.accountNumber).slice(-4)}`
          : '',
      bankName: user.bank_name || registeredBankDetails.bankName || '',
      ifscCode: user.bank_ifsc || registeredBankDetails.ifscCode || '',
    },
    rating: Number(ratingSummary?.rating || user.rating || 0),
    ratingCount: Number(ratingSummary?.rating_count || 0),
    jobsCompleted: user.jobs_completed,
    isOnline: !!user.is_online,
    isBusy: !!user.is_busy,
    travelRadiusKm: user.travel_radius_km,
    serviceAreas: serviceAreaDetails.length
      ? serviceAreaDetails.map(({ name, pincode }) => pincode ? `${name} (${pincode})` : name)
      : (user.service_areas || '').split(',').map((area) => area.trim()).filter(Boolean),
    serviceAreaDetails,
    partnerSince: user.partner_since,
  });
});

/**
 * POST /api/v1/partner/status - go online / offline.
 *
 * A busy partner cannot go offline, because that would strand the job they
 * are currently working on.
 */
const setOnlineStatus = asyncHandler(async (req, res) => {
  const { online } = req.body || {};
  if (typeof online !== 'boolean') {
    throw ApiError.badRequest('Online status must be true or false');
  }
  const currentUser = online
    ? await RegistrationService.assertCanGoOnline(req.user.id)
    : await UserModel.findById(req.user.id);
  if (!currentUser) throw ApiError.notFound('Account not found');
  if (!online && currentUser.is_busy) {
    throw ApiError.conflict('Complete your active job before going offline');
  }

  const user = await UserModel.setOnline(currentUser.id, online);
  if (!user) throw ApiError.notFound('Account not found');
  if (!online && user.is_busy) {
    throw ApiError.conflict('Complete your active job before going offline');
  }
  return ok(res, online ? 'You are now online' : 'You are now offline', {
    isOnline: !!user.is_online,
    isBusy: !!user.is_busy,
    offerDispatchStatus: user.role === 'service_partner' ? 'marketplace_open' : 'not_applicable',
  });
});

/** PUT /api/v1/partner/location - update foreground matching location. */
const updateMatchingLocation = asyncHandler(async (req, res) => {
  const { latitude, longitude, accuracyM } = req.body || {};
  const lat = Number(latitude);
  const lon = Number(longitude);
  const accuracy = accuracyM === undefined || accuracyM === null ? null : Number(accuracyM);
  if (latitude === undefined || latitude === null || String(latitude).trim() === ''
    || longitude === undefined || longitude === null || String(longitude).trim() === ''
    || !Number.isFinite(lat) || lat < -90 || lat > 90
    || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw ApiError.badRequest('A valid latitude and longitude are required');
  }
  if (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 50000)) {
    throw ApiError.badRequest('Location accuracy must be between 0 and 50000 metres');
  }

  const currentUser = await UserModel.findById(req.user.id);
  if (!currentUser) throw ApiError.notFound('Account not found');
  if (currentUser.role !== 'service_partner') {
    throw ApiError.forbidden('Location matching is only available for service partners');
  }
  if (currentUser.status !== 'approved' || !currentUser.is_online || currentUser.is_busy) {
    throw ApiError.conflict('Go online and finish any active job before sharing your matching location');
  }

  const user = await UserModel.updateMatchingLocation(currentUser.id, {
    latitude: lat,
    longitude: lon,
    accuracyM: accuracy,
  });
  if (!user) throw ApiError.conflict('Your availability changed; refresh and try again');

  return ok(res, 'Matching location updated', {
    locationUpdated: true,
    offerDispatchStatus: 'marketplace_open',
  });
});

const switchRoleAccount = asyncHandler(async (req, res) => {
  const role = String((req.body || {}).role || '');
  if (!role) throw ApiError.badRequest('Partner role is required');
  const account = await RegistrationService.switchApprovedRole(req.user, role);
  return ok(res, 'Partner role switched', account);
});

const updateProfileDetails = asyncHandler(async (req, res) => {
  const updated = await RegistrationService.updateProfile(req.user, req.body || {});
  return ok(res, 'Profile details saved', updated);
});

/** GET /api/v1/partner/delivery-verification */
const getDeliveryVerification = asyncHandler(async (req, res) =>
  ok(res, 'Delivery verification fetched', await RegistrationService.getDeliveryVerification(req.user.id))
);

/** POST /api/v1/partner/delivery-verification */
const submitDeliveryVerification = asyncHandler(async (req, res) =>
  ok(
    res,
    'Delivery verification submitted',
    await RegistrationService.submitDeliveryVerification(req.user.id, req.body || {})
  )
);

module.exports = {
  getProfile,
  setOnlineStatus,
  updateMatchingLocation,
  switchRoleAccount,
  updateProfileDetails,
  getDeliveryVerification,
  submitDeliveryVerification,
};
