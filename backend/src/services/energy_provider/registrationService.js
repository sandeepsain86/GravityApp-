/**
 * Partner onboarding service.
 *
 * Owns the 5 step registration flow (personal -> professional -> documents ->
 * service area -> review/submit) and the application status machine.
 */

const UserModel = require('../../models/energy_provider/UserModel');
const RegistrationModel = require('../../models/energy_provider/RegistrationModel');
const DocumentModel = require('../../models/energy_provider/DocumentModel');
const AuthService = require('./authService');
const { DeliveryVerificationModel, AuditLogModel } = require('../../models/energy_provider/MarketplaceModels');
const { normalizeIndianMobile } = require('../../utils/energy_provider/phone');
const { normalizeDateOfBirth } = require('../../utils/energy_provider/dateOfBirth');
const { ApiError, isValidEmail, isValidIfsc, isValidMobile } = require('../../utils/energy_provider/apiError');
const { isValidGstin, normalizeGstin } = require('../../utils/energy_service/gst');
const { db } = require('../../db/energy_provider/index');
const identityRoleGuard = require('../identityRoleGuard');
const {
  REQUIRED_DOCUMENTS,
  VALID_ROLES,
  EXPERIENCE_OPTIONS,
  QUALIFICATION_OPTIONS,
  ROLE_CATEGORIES,
  TRAVEL_RADII,
} = require('../../utils/energy_provider/constants');

function decodeObject(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value !== 'string') return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_error) {
    return {};
  }
}

const normalizeServiceArea = (area) => {
  const rawName = typeof area === 'string' ? area.trim() : String(area?.name || '').trim();
  const match = /^(.*?)\s+\((\d{6})\)$/.exec(rawName);
  const name = (match ? match[1] : rawName).trim();
  const pincode = String(
    typeof area === 'object' && area !== null ? area.pincode || (match && match[2]) || '' : (match && match[2]) || '',
  ).trim();
  return { name, pincode };
};

const missingSubmissionRequirements = (application, documents, savedProfilePhoto = '') => {
  const data = RegistrationModel.toApi(application);
  const personal = data.personalDetails || {};
  const professional = data.professionalDetails || {};
  const bank = data.bankDetails || {};
  const missing = [];
  const requiredDocuments = REQUIRED_DOCUMENTS[application.partner_role] || REQUIRED_DOCUMENTS.service_partner;
  const hasDocument = (type) => documents.some((document) => (
    document.doc_type === type && document.status !== 'rejected'
  ));

  if (!String(personal.profilePhoto || savedProfilePhoto || '').trim()) missing.push('profile photo');
  if (!String(personal.fullName || '').trim()) missing.push('full name');
  if (!String(personal.dateOfBirth || '').trim()) missing.push('date of birth');
  if (!String(personal.address || '').trim()) missing.push('address');
  if (!String(personal.emergencyContactName || '').trim()) missing.push('emergency contact name');
  if (!String(personal.emergencyContact || '').trim()) missing.push('emergency contact number');
  if (!String(professional.businessName || '').trim()) missing.push('business name');
  if (!String(professional.experience || '').trim()) missing.push('experience');
  if (!String(professional.qualification || '').trim()) missing.push('qualification');
  if (!['pending', 'approved'].includes(application.specialization_status)) {
    missing.push('expertise submission for Super Admin review');
  }
  if (!String(bank.accountHolderName || '').trim()
    || !String(bank.accountNumber || '').trim()
    || !String(bank.ifscCode || '').trim()) {
    missing.push('complete bank and payout details');
  }
  const serviceAreaDetails = Array.isArray(data.serviceAreaDetails) ? data.serviceAreaDetails : [];
  if (
    ['service_partner', 'repairing_partner'].includes(application.partner_role)
    && !serviceAreaDetails.some((area) => area && String(area.name || '').trim())
    && !String(data.serviceAreas || '').trim()
  ) {
    missing.push('at least one service area');
  }
  for (const document of requiredDocuments.filter((item) => item.required)) {
    if (!hasDocument(document.type)) missing.push(document.label);
  }
  return missing;
};

const MAX_PROFILE_PHOTO_BYTES = 2 * 1024 * 1024;
const MAX_SELECTED_CATEGORIES = 3;
const PERSON_NAME_PATTERN = /^[\p{L}\p{M}\s.'’-]+$/u;
const normalizedPersonName = (value) => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
const assertPersonName = (value, label) => {
  const name = String(value || '').trim();
  if (name.length < 2 || !PERSON_NAME_PATTERN.test(name)) {
    throw ApiError.badRequest(`${label} must use letters only`);
  }
  return name;
};

const validateProfilePhoto = (dataUrl) => {
  if (typeof dataUrl !== 'string') {
    throw ApiError.badRequest('Profile photo must be an image data URL');
  }

  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) {
    throw ApiError.badRequest('Profile photo must be a JPEG, PNG, or WebP image');
  }

  const image = Buffer.from(match[2], 'base64');
  if (!image.length || image.length > MAX_PROFILE_PHOTO_BYTES || image.toString('base64') !== match[2]) {
    throw ApiError.badRequest('Profile photo must be smaller than 2 MB');
  }

  const validSignature = match[1] === 'jpeg'
    ? image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff
    : match[1] === 'png'
      ? image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : image.subarray(0, 4).toString() === 'RIFF' && image.subarray(8, 12).toString() === 'WEBP';
  if (!validSignature) {
    throw ApiError.badRequest('Profile photo content does not match its image type');
  }

  return { dataUrl, mimeType: `image/${match[1]}` };
};

const RegistrationService = {
  REQUIRED_DOCUMENTS,
  VALID_ROLES,

  async lookupPincode(value) {
    const pincode = String(value || '').trim();
    if (!/^\d{6}$/.test(pincode)) {
      throw ApiError.badRequest('Enter a valid 6-digit PIN code');
    }

    let response;
    try {
      response = await fetch(`https://api.postalpincode.in/pincode/${pincode}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
    } catch (error) {
      throw ApiError.serviceUnavailable('PIN-code lookup is temporarily unavailable');
    }
    if (!response.ok) {
      throw ApiError.serviceUnavailable('PIN-code lookup is temporarily unavailable');
    }

    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      throw ApiError.serviceUnavailable('PIN-code lookup returned an invalid response');
    }

    if (!Array.isArray(payload) || !payload[0] || payload[0].Status !== 'Success') {
      throw ApiError.notFound('No location was found for this PIN code');
    }

    const locations = (Array.isArray(payload[0].PostOffice) ? payload[0].PostOffice : [])
      .filter((office) => office && typeof office.Name === 'string' && office.Name.trim())
      .map((office) => ({
        name: office.Name.trim(),
        district: typeof office.District === 'string' ? office.District.trim() : '',
        state: typeof office.State === 'string' ? office.State.trim() : '',
        pincode,
      }));
    if (!locations.length) {
      throw ApiError.notFound('No location was found for this PIN code');
    }

    return { pincode, locations };
  },

  /** Start (or resume) a registration for a mobile number. */
  async start({ mobile, email, role }) {
    if (!isValidMobile(mobile)) throw ApiError.badRequest('Please enter a valid 10 digit mobile number');
    if (email && !isValidEmail(email)) {
      throw ApiError.badRequest('Please enter a valid email address');
    }
    if (role && !VALID_ROLES.includes(role)) {
      throw ApiError.badRequest('Invalid partner role');
    }
    try {
      await identityRoleGuard.assertMobileNotCustomer(mobile);
    } catch (error) {
      if (error.code === 'CUSTOMER_ROLE_ACCOUNT') {
        throw ApiError.conflict(error.message);
      }
      throw error;
    }

    let application = await RegistrationModel.findUnsubmittedByMobile(mobile, role);
    const existingUser = await UserModel.findByMobile(mobile);
    const roleAccounts = existingUser ? await UserModel.findRoleAccounts(mobile) : [];
    let accountGroupId = existingUser?.account_group_id || existingUser?.id || null;
    if (!accountGroupId && existingUser) {
      accountGroupId = existingUser.id;
      await UserModel.updateById(existingUser.id, { account_group_id: accountGroupId });
    }

    const roleApplications = role ? await RegistrationModel.findByMobile(mobile) : [];
    const submittedRoleApplication = roleApplications.find(
      (item) => item.partner_role === role
        && !['draft', 'needs_information'].includes(item.status)
    );
    if (submittedRoleApplication) {
      throw ApiError.conflict('This partner role is already registered for this mobile number. Please log in instead.');
    }
    const existingRoleApplication = roleApplications.find(
      (item) => item.partner_role === role
        && ['draft', 'needs_information'].includes(item.status)
    );
    const existingRoleAccount = roleAccounts.find((account) => account.role === role);
    if (existingRoleAccount && existingRoleAccount.status === 'approved') {
      throw ApiError.conflict('This partner role is already registered for this mobile number. Please log in instead.');
    }

    if (role && existingRoleApplication) {
      application = existingRoleApplication;
    } else if (!role) {
      application = await RegistrationModel.findUnsubmittedByMobile(mobile);
    }

    if (!application) {
      const userId = existingUser?.role && role && !existingRoleAccount
        ? await UserModel.nextAccountId()
        : existingUser?.id || null;
      application = await RegistrationModel.create({
        userId,
        accountGroupId,
        mobile,
        email: email || (existingUser ? existingUser.email : ''),
        role: role || null,
        status: 'draft',
      });
    } else if (email && application.email !== email) {
      application = await RegistrationModel.updateById(application.id, { email });
    }
    if (accountGroupId && application.account_group_id !== accountGroupId) {
      application = await RegistrationModel.updateById(application.id, { account_group_id: accountGroupId });
    }

    const otp = await AuthService.requestOtp({ mobile, email, purpose: 'registration' });
    return {
      id: application.id,
      mobile,
      email: email || '',
      role: application.partner_role,
      status: application.status,
      currentStep: application.current_step,
      otpSent: otp.otpSent,
      ...(otp.devOtp ? { devOtp: otp.devOtp } : {}),
    };
  },

  async getById(id) {
    const application = await RegistrationModel.findById(id);
    if (!application) throw ApiError.notFound('Registration not found');
    return RegistrationModel.toApi(application);
  },

  /** Personal details - step 1. */
  async savePersonalDetails(id, details) {
    const application = await RegistrationModel.findById(id);
    if (!application) throw ApiError.notFound('Registration not found');
    if (!['draft', 'needs_information', 'approved'].includes(application.status)) {
      throw ApiError.conflict('Submitted role registrations cannot be changed');
    }

    const emergencyContact = normalizeIndianMobile(details.emergencyContact || details.emergencyContactPhone);
    const dateOfBirth = normalizeDateOfBirth(details.dateOfBirth);
    const address = String(details.address || '').trim();
    if (!details.fullName || !details.dateOfBirth || !details.address || !details.emergencyContactName) {
      throw ApiError.badRequest('Full name, date of birth, address and emergency contact name are required');
    }
    const fullName = assertPersonName(details.fullName, 'Full name');
    const emergencyContactName = assertPersonName(details.emergencyContactName, 'Emergency contact name');
    if (normalizedPersonName(emergencyContactName) === normalizedPersonName(fullName)) {
      throw ApiError.badRequest('Emergency contact name must be different from your profile name');
    }
    if (!dateOfBirth) throw ApiError.badRequest('Enter a valid date of birth in DD/MM/YYYY or YYYY-MM-DD format');
    if (address.length < 5) throw ApiError.badRequest('Enter a complete current address');
    if (!emergencyContact) {
      throw ApiError.badRequest('Alternative (emergency contact) number is required. Enter a valid 10-digit Indian mobile number');
    }
    if (application.mobile && emergencyContact === normalizeIndianMobile(application.mobile)) {
      throw ApiError.badRequest('Alternative number cannot be the same as your registered mobile number. Enter a different number');
    }

    const profilePhoto = details.profilePhotoBase64
      ? validateProfilePhoto(details.profilePhotoBase64)
      : null;
    if (!profilePhoto) {
      const existingUser = application.user_id ? await UserModel.findById(application.user_id) : null;
      if (!existingUser?.profile_photo) {
        throw ApiError.badRequest('A profile photo is required');
      }
    }
    const personalDetails = {
      fullName,
      dateOfBirth,
      address,
      emergencyContactName,
      emergencyContact,
    };
    const updated = await RegistrationModel.updateById(id, {
      personal_details: personalDetails,
      current_step: Math.max(application.current_step, 1),
    });
    if (application.user_id) {
      const userUpdates = {
        full_name: personalDetails.fullName,
        date_of_birth: personalDetails.dateOfBirth,
        address: personalDetails.address,
        emergency_contact_name: personalDetails.emergencyContactName,
        emergency_contact_phone: emergencyContact,
      };
      if (profilePhoto) userUpdates.profile_photo = profilePhoto.dataUrl;
      await UserModel.updateById(application.user_id, userUpdates);
    }

    return RegistrationModel.toApi(updated);
  },

  /** Professional details - step 2. */
  async saveProfessionalDetails(id, details) {
    const application = await RegistrationModel.findById(id);
    if (!application) throw ApiError.notFound('Registration not found');

    const role = details.partnerType || details.partnerRole;
    if (!VALID_ROLES.includes(role)) {
      throw ApiError.badRequest('Please select a valid partner type');
    }
    if (!EXPERIENCE_OPTIONS.includes(details.experience)) {
      throw ApiError.badRequest('Select a valid experience range');
    }
    if (!QUALIFICATION_OPTIONS.includes(details.qualification)) {
      throw ApiError.badRequest('Select a valid qualification');
    }
    if (!Array.isArray(details.categories) || !details.categories.length) {
      throw ApiError.badRequest('Select at least one service category');
    }
    if (details.categories.length > MAX_SELECTED_CATEGORIES) {
      throw ApiError.badRequest(`Select no more than ${MAX_SELECTED_CATEGORIES} service categories`);
    }
    if (
      details.categories.some(
        (category) => typeof category !== 'string' || !ROLE_CATEGORIES[role].includes(category)
      )
    ) {
      throw ApiError.badRequest('One or more categories are invalid for the selected partner type');
    }
    if (details.businessName !== undefined && typeof details.businessName !== 'string') {
      throw ApiError.badRequest('Business name must be text');
    }
    const businessName = String(details.businessName || '').trim();
    if (businessName.length > 120) {
      throw ApiError.badRequest('Business name must be 120 characters or fewer');
    }
    if (details.gstNumber !== undefined && typeof details.gstNumber !== 'string') {
      throw ApiError.badRequest('GST number must be text');
    }
    const gstNumber = normalizeGstin(details.gstNumber);
    if (gstNumber && !isValidGstin(gstNumber)) {
      throw ApiError.badRequest('Enter a valid GSTIN');
    }

    if (application.partner_role && application.partner_role !== role) {
      throw ApiError.badRequest('The selected partner type must match this role-specific registration');
    }
    if (!['draft', 'needs_information', 'approved'].includes(application.status)) {
      throw ApiError.conflict('Submitted role registrations cannot be changed; start a separate role application');
    }
    const updated = await RegistrationModel.updateById(id, {
      professional_details: { ...details, businessName, gstNumber },
      role,
      categories: details.categories,
      current_step: Math.max(application.current_step, 2),
    });

    if (application.user_id) {
      const professionalUser = await UserModel.findById(application.user_id);
      if (professionalUser) {
        await UserModel.updateById(application.user_id, {
          role,
          years_experience: details.experience,
          qualification: details.qualification,
          business_name: businessName,
        });
      }
    }

    return RegistrationModel.toApi(updated);
  },

  /** Bank details - collected together with the documents step. */
  async saveBankDetails(id, details) {
    const application = await RegistrationModel.findById(id);
    if (!application) throw ApiError.notFound('Registration not found');
    if (!['draft', 'needs_information', 'approved'].includes(application.status)) {
      throw ApiError.conflict('Submitted role registrations cannot be changed');
    }

    if (!details.accountNumber || !details.ifscCode) {
      throw ApiError.badRequest('Account number and IFSC code are required');
    }
    if (details.bankName !== undefined && typeof details.bankName !== 'string') {
      throw ApiError.badRequest('Bank name must be text');
    }
    const bankName = String(details.bankName || '').trim();
    if (bankName.length > 100) {
      throw ApiError.badRequest('Bank name must be 100 characters or fewer');
    }
    if (!/^\d{9,18}$/.test(String(details.accountNumber).trim())) {
      throw ApiError.badRequest('Account number must contain 9 to 18 digits');
    }
    if (!isValidIfsc(details.ifscCode)) {
      throw ApiError.badRequest('Please enter a valid IFSC code');
    }
    const applicationApi = RegistrationModel.toApi(application);
    const profileName = String(applicationApi?.personalDetails?.fullName || '').trim();
    const accountHolderName = String(details.accountHolderName || profileName).trim();
    if (!accountHolderName) {
      throw ApiError.badRequest('Account holder name is required');
    }
    if (profileName && normalizedPersonName(accountHolderName) !== normalizedPersonName(profileName)) {
      throw ApiError.badRequest('Account holder name must match your profile name');
    }

    const updated = await RegistrationModel.updateById(id, {
      bank_details: { ...details, bankName, accountHolderName: profileName || accountHolderName },
      current_step: Math.max(application.current_step, 3),
    });

    if (application.user_id) {
      await UserModel.updateById(application.user_id, {
        bank_account_holder: profileName || accountHolderName,
        bank_account_number: details.accountNumber,
        bank_ifsc: String(details.ifscCode).toUpperCase(),
        bank_name: bankName,
      });
    }

    return RegistrationModel.toApi(updated);
  },

  /** Service areas + travel radius - step 4. */
  async saveServiceArea(id, { serviceAreas, serviceArea, travelRadiusKm }) {
    const application = await RegistrationModel.findById(id);
    if (!application) throw ApiError.notFound('Registration not found');
    if (!['draft', 'needs_information', 'approved'].includes(application.status)) {
      throw ApiError.conflict('Submitted role registrations cannot be changed');
    }

    const rawAreas = Array.isArray(serviceAreas)
      ? serviceAreas
      : String(serviceArea || '')
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean);
    if (rawAreas.length > 50) throw ApiError.badRequest('Select no more than 50 service areas');
    const uniqueAreaMap = new Map();
    for (const rawArea of rawAreas) {
      const area = normalizeServiceArea(rawArea);
      if (!area.name) continue;
      if (area.pincode && !/^\d{6}$/.test(area.pincode)) {
        throw ApiError.badRequest('Every service area PIN code must contain 6 digits');
      }
      uniqueAreaMap.set(`${area.name.toLowerCase()}|${area.pincode}`, area);
    }
    const areaDetails = [...uniqueAreaMap.values()];

    if (!areaDetails.length) {
      throw ApiError.badRequest('Please select at least one service area');
    }

    const radius = Number(travelRadiusKm || 0);
    if (!TRAVEL_RADII.includes(radius)) {
      throw ApiError.badRequest('Invalid maximum travel radius');
    }

    const serviceAreasText = areaDetails
      .map(({ name, pincode }) => pincode ? `${name} (${pincode})` : name)
      .join(', ');
    const updated = await db.transaction(async (handle) => {
      const registration = await RegistrationModel.updateById(id, {
        service_areas: serviceAreasText,
        service_area_details: areaDetails,
        travel_radius_km: radius,
        current_step: Math.max(application.current_step, 4),
      }, handle);

      if (application.user_id) {
        await UserModel.updateById(application.user_id, {
          service_areas: serviceAreasText,
          service_area_details: areaDetails,
          travel_radius_km: radius,
        }, handle);
      }
      return registration;
    });

    return RegistrationModel.toApi(updated);
  },

  /** Upload a document for the application. */
  async uploadDocument(id, { type, name, file, mimeType, sizeBytes }) {
    const application = await RegistrationModel.findById(id);
    if (!application) throw ApiError.notFound('Registration not found');
    if (!['draft', 'needs_information', 'approved'].includes(application.status)) {
      throw ApiError.conflict('Submitted role registrations cannot be changed');
    }
    if (!type || !file) {
      throw ApiError.badRequest('Document type and file are required');
    }
    if (type === 'id_proof') {
      const isImage = mimeType
        ? String(mimeType).toLowerCase().startsWith('image/')
        : /\.(png|jpe?g|webp|heic)$/i.test(String(name || ''));
      if (!isImage) {
        throw ApiError.badRequest('Aadhaar ID proof must be uploaded as an image');
      }
    }
    if (type === 'cancelled_cheque') {
      const supportedTypes = ['image/png', 'image/jpeg'];
      const validImage = mimeType
        ? supportedTypes.includes(String(mimeType).toLowerCase())
        : /\.(png|jpe?g)$/i.test(String(name || ''));
      if (!validImage) {
        throw ApiError.badRequest('Cancelled cheque must be uploaded as a PNG, JPG or JPEG image');
      }
    }

    const existing = await DocumentModel.findByTypeAndApplication(id, type);
    if (existing) {
      await DocumentModel.deleteById(existing.id);
    }

    const document = await DocumentModel.create({
      applicationId: id,
      userId: application.user_id,
      docType: type,
      fileName: name || type,
      fileRef: file,
      mimeType: mimeType || '',
      sizeBytes: sizeBytes || 0,
      status: 'pending',
    });

    await RegistrationModel.updateById(id, {
      current_step: Math.max(application.current_step, 3),
    });

    return DocumentModel.toApi(document);
  },

  async listDocuments(id) {
    const application = await RegistrationModel.findById(id);
    if (!application) throw ApiError.notFound('Registration not found');
    const documents = await DocumentModel.findByApplication(id);
    return documents.map(DocumentModel.toApi);
  },

  async deleteDocument(id, docId) {
    const application = await RegistrationModel.findById(id);
    if (!application) throw ApiError.notFound('Registration not found');
    if (!['draft', 'needs_information', 'approved'].includes(application.status)) {
      throw ApiError.conflict('Submitted role registrations cannot be changed');
    }
    const documents = await DocumentModel.findByApplication(id);
    const found = documents.find((doc) => String(doc.id) === String(docId));
    if (!found) throw ApiError.notFound('Document not found');
    await DocumentModel.deleteById(found.id);
    return DocumentModel.toApi(found);
  },

  /** Required document checklist for the application's role. */
  async getChecklist(id) {
    const application = await RegistrationModel.findById(id);
    if (!application) throw ApiError.notFound('Registration not found');
    const required = REQUIRED_DOCUMENTS[application.partner_role] || REQUIRED_DOCUMENTS.service_partner;
    const documents = await DocumentModel.findByApplication(id);

    return required.map((item) => {
      const uploaded = documents.find((doc) => doc.doc_type === item.type);
      return {
        type: item.type,
        label: item.label,
        required: item.required,
        uploaded: !!uploaded,
        status: uploaded ? uploaded.status : 'missing',
      };
    });
  },

  /** Submit the application - step 5. */
  async submit(id, { consent }) {
    const application = await RegistrationModel.findById(id);
    if (!application) throw ApiError.notFound('Registration not found');
    if (!consent) throw ApiError.badRequest('Consent is required to submit the application');
    if (application.status === 'under_review') {
      throw ApiError.conflict('Application has already been submitted');
    }
    if (application.status === 'rejected' || application.status === 'suspended') {
      throw ApiError.conflict('This application cannot be resubmitted');
    }
    if (!application.professional_details) {
      throw ApiError.badRequest('Professional details are required before submitting');
    }
    const uploadedDocuments = await DocumentModel.findByApplication(id);
    const applicant = application.user_id ? await UserModel.findById(application.user_id) : null;
    const missingRequirements = missingSubmissionRequirements(
      application,
      uploadedDocuments,
      applicant?.profile_photo,
    );
    if (missingRequirements.length) {
      throw ApiError.badRequest(
        `Complete your profile before submitting for approval: ${missingRequirements.join(', ')}`,
      );
    }

    const referenceId = application.reference_id || `EN-PARTNER-${10000 + Number(id)}`;

    const updated = await db.transaction(async (handle) => {
      const submitted = await RegistrationModel.updateById(id, {
        status: 'under_review',
        consent: true,
        reference_id: referenceId,
        submitted_at: new Date().toISOString(),
      }, handle);

      if (application.user_id) {
        await UserModel.updateById(application.user_id, {
          status: 'under_review',
          role: application.partner_role,
          partner_since: new Date().toISOString(),
          reference_id: referenceId,
          is_online: false,
        }, handle);
      }
      return submitted;
    });

    await AuditLogModel.create({
      actorId: application.user_id,
      entity: 'partner_application',
      entityId: Number(id),
      action: 'submitted',
      afterState: { status: 'under_review', referenceId },
    });

    return RegistrationModel.toApi(updated);
  },

  async assertCanGoOnline(userId) {
    const user = await UserModel.findById(userId);
    if (!user) throw ApiError.notFound('Account not found');
    if (user.status !== 'approved') {
      throw ApiError.forbidden('Your partner application must be approved before going online');
    }
    if (user.specialization_status !== 'approved') {
      throw ApiError.forbidden('Your expertise must be approved by Super Admin before going online');
    }
    const application = await RegistrationModel.findLatestByUserAndRole(user.id, user.role);
    if (!application || application.status !== 'approved') {
      throw ApiError.forbidden('Your partner application must be approved before going online');
    }
    const documents = await DocumentModel.findByApplication(application.id);
    const missingRequirements = missingSubmissionRequirements(application, documents, user.profile_photo);
    if (missingRequirements.length) {
      throw ApiError.forbidden(
        `Complete your profile before going online: ${missingRequirements.join(', ')}`,
      );
    }
    return user;
  },

  /** Application status with a human readable message. */
  async getStatus(id) {
    const application = await RegistrationModel.findById(id);
    if (!application) throw ApiError.notFound('Registration not found');

    const status = application.status || 'under_review';
    const messages = {
      draft: 'Your application is not submitted yet.',
      under_review: 'Your application is under review. Review usually takes 24-48 hours.',
      needs_information: 'Additional information is required to continue the review.',
      approved: 'Your application has been approved.',
      rejected: 'Your application was rejected.',
      suspended: 'Your account has been suspended.',
    };

    return {
      status,
      message: messages[status] || messages.under_review,
      reason: application.rejection_reason || null,
      referenceId: application.reference_id || null,
      specializationStatus: application.specialization_status || 'unsubmitted',
    };
  },

  /** Save expertise as a pending admin review; only approved skills match jobs. */
  async saveSpecializations(id, specializations) {
    const application = await RegistrationModel.findById(id);
    if (!application) throw ApiError.notFound('Registration not found');
    if (!specializations || typeof specializations !== 'object' || Array.isArray(specializations)) {
      throw ApiError.badRequest('Specializations must be submitted as a category selection');
    }
    // Older app builds wrapped the request as { specializations: { categories: ... } }.
    // Accept that shape while storing the same canonical structure as current clients.
    if (
      Object.keys(specializations).length === 1
      && specializations.specializations
      && typeof specializations.specializations === 'object'
      && !Array.isArray(specializations.specializations)
    ) {
      specializations = specializations.specializations;
    }
    const owner = application.user_id ? await UserModel.findById(application.user_id) : null;
    if (!['draft', 'needs_information', 'under_review', 'approved'].includes(application.status)
      || ['rejected', 'suspended'].includes(owner?.status)) {
      throw ApiError.forbidden('Partner registration is not eligible for expertise review');
    }
    if (application.specialization_status === 'pending' || owner?.specialization_status === 'pending') {
      throw ApiError.conflict('Expertise is already waiting for administrator approval');
    }
    const current = RegistrationModel.toApi(application).specializations || {};
    const hasNestedCategories = !!specializations.categories;
    const currentCategories = decodeObject(specializations.categories || specializations);
    const previousCategories = current.approvedCategories || current.categories || current;
    const previousCategoriesApproved = current.approvalStatus === 'approved';
    const normalized = {
      ...current,
      ...(hasNestedCategories ? { categories: currentCategories } : currentCategories),
      profileCategories: application.categories,
      approvedCategories: previousCategoriesApproved ? previousCategories : null,
      approvedProfileCategories: previousCategoriesApproved ? (current.approvedProfileCategories || application.categories) : application.categories,
      approvedSkillsExplicit: previousCategoriesApproved ? current.approvedSkillsExplicit || false : false,
      approvalStatus: 'pending',
      submittedAt: new Date().toISOString(),
    };
    if (!Object.entries(currentCategories).some(([key, value]) => !['approvalStatus', 'submittedAt', 'reviewedAt', 'reviewedBy', 'reviewReason'].includes(key) && value && typeof value === 'object')) {
      throw ApiError.badRequest('Select at least one expertise category or skill');
    }
    const updated = await db.transaction(async (handle) => {
      const saved = await RegistrationModel.updateById(id, {
        specializations: normalized,
        specialization_status: 'pending',
      }, handle);
      if (application.user_id) {
        await UserModel.updateById(application.user_id, {
          specializationStatus: 'pending',
          specializationDetails: {},
          is_online: false,
        }, handle);
      }
      return saved;
    });
    await AuditLogModel.create({
      actorId: application.user_id,
      entity: 'partner_application',
      entityId: Number(id),
      action: 'specializations_submitted',
      beforeState: { specializationStatus: current.approvalStatus || 'unsubmitted' },
      afterState: { specializationStatus: 'pending' },
    });
    return RegistrationModel.toApi(updated);
  },

  async reviewSpecializations(admin, id, { decision, reason = '' } = {}) {
    const application = await RegistrationModel.findById(id);
    if (!application) throw ApiError.notFound('Registration not found');
    if (!['approved', 'rejected'].includes(decision)) {
      throw ApiError.badRequest('Review decision must be approved or rejected');
    }
    if (application.specialization_status !== 'pending') {
      throw ApiError.conflict('This expertise submission is not awaiting review');
    }
    const current = RegistrationModel.toApi(application).specializations || {};
    if (!current || !Object.keys(current).length) {
      throw ApiError.conflict('No expertise selection is awaiting review');
    }
    const hasNestedCategories = !!current.categories;
    const currentCategories = decodeObject(current.categories || current);
    const previousCategories = current.approvedCategories || null;
    const reviewCategories = decodeObject(current.categories || current);
    const savedExplicitSkillSnapshot = Object.entries(reviewCategories).some(([key, value]) =>
      !['approvedCategories', 'approvedProfileCategories', 'approvedSkillsExplicit', 'approvalStatus', 'submittedAt', 'reviewedAt', 'reviewedBy', 'reviewReason'].includes(key)
      && value && typeof value === 'object' && ((Array.isArray(value.skills) && value.skills.length > 0) || value.groups && Object.values(value.groups).some((skills) => Array.isArray(skills) && skills.length > 0))
    );
    const updatedSpecializations = {
      ...(hasNestedCategories ? { ...current, categories: currentCategories } : currentCategories),
      approvedCategories: decision === 'approved' ? currentCategories : previousCategories,
      approvedProfileCategories: decision === 'approved'
        ? (current.approvalStatus === 'approved' ? current.approvedProfileCategories || application.categories : application.categories)
        : current.approvedProfileCategories || [],
      approvedSkillsExplicit: decision === 'approved' ? !!savedExplicitSkillSnapshot : current.approvedSkillsExplicit || false,
      approvalStatus: decision,
      reviewedAt: new Date().toISOString(),
      reviewedBy: admin.id,
      reviewReason: String(reason || '').trim(),
    };
    const updated = await RegistrationModel.updateById(id, {
      specializations: updatedSpecializations,
      specialization_status: decision,
    });
    if (application.user_id) {
      await UserModel.updateById(application.user_id, {
        specializationStatus: decision,
        specializationDetails: decision === 'approved' ? currentCategories : {},
      });
    }
    await AuditLogModel.create({
      actorId: admin.id,
      entity: 'partner_application',
      entityId: Number(id),
      action: `specializations_${decision}`,
      beforeState: { specializationStatus: current.approvalStatus || 'pending' },
      afterState: { specializationStatus: decision, reason: String(reason || '').trim() },
    });
    return RegistrationModel.toApi(updated);
  },

  async listSpecializationReviews() {
    const rows = await RegistrationModel.findPendingSpecializationReviews();
    return rows
      .map((row) => RegistrationModel.toApi(row))
      .filter((application) => application.specializations?.approvalStatus === 'pending');
  },

  async switchApprovedRole(currentUser, role) {
    if (!VALID_ROLES.includes(role)) throw ApiError.badRequest('Choose a valid partner role');
    if (currentUser.is_busy) throw ApiError.conflict('Complete the current job before switching partner role');
    const accountGroupId = currentUser.account_group_id || currentUser.id;
    const registrations = await RegistrationModel.findByMobile(currentUser.mobile);
    const application = registrations.find((record) => String(record.account_group_id || record.user_id) === String(accountGroupId) && record.partner_role === role && record.status === 'approved');
    if (!application) throw ApiError.forbidden('No approved account exists for this partner role on your mobile number');
    let nextUser = await UserModel.findById(application.user_id);
    if (!nextUser || nextUser.status !== 'approved' || nextUser.role !== role) {
      const existingAccount = (await UserModel.findRoleAccounts(currentUser.mobile)).find((account) => account.role === role && account.status === 'approved');
      if (existingAccount) nextUser = existingAccount;
      else {
        nextUser = await UserModel.create({
          mobile: currentUser.mobile,
          email: application.email || currentUser.email,
          role,
          status: 'approved',
          accountGroupId,
          fullName: application.personal_details?.fullName || currentUser.full_name,
          businessName: application.professional_details?.businessName || '',
        });
        await UserModel.updateById(nextUser.id, {
          account_group_id: accountGroupId,
          years_experience: application.professional_details?.experience || '',
          qualification: application.professional_details?.qualification || '',
          qualification_details: application.professional_details?.qualificationDetails || '',
          service_areas: application.service_areas || '',
          service_area_details: application.service_area_details || [],
          partner_since: application.submitted_at || new Date().toISOString(),
        });
        await RegistrationModel.updateById(application.id, { user_id: nextUser.id, account_group_id: accountGroupId });
        nextUser = await UserModel.findById(nextUser.id);
      }
    }
    if (currentUser.id !== nextUser.id) await UserModel.setOnline(currentUser.id, false);
    const requiredDocuments = await DocumentModel.findByApplication(application.id);
    const canGoOnline = nextUser.status === 'approved'
      && nextUser.specialization_status === 'approved'
      && application.specialization_status === 'approved'
      && missingSubmissionRequirements(
        application,
        requiredDocuments,
        nextUser.profile_photo || currentUser.profile_photo,
      ).length === 0;
    await UserModel.setOnline(nextUser.id, canGoOnline);
    nextUser = await UserModel.findById(nextUser.id);
    const token = require('../../utils/energy_provider/jwt').signAccessToken(
      { userId: nextUser.id, mobile: nextUser.mobile, role: nextUser.role },
      require('../../config/energy_provider/env').JWT_SECRET,
      require('../../config/energy_provider/env').JWT_EXPIRES_IN
    );
    return {
      token,
      user: { id: nextUser.id, mobile: nextUser.mobile, email: nextUser.email, role: nextUser.role, status: nextUser.status },
      registrationId: application?.id || null,
      isOnline: !!nextUser.is_online,
    };
  },

  async updateProfile(user, updates) {
    const editableKeys = ['fullName', 'businessName', 'bankName', 'accountNumber', 'ifscCode', 'dateOfBirth', 'address', 'emergencyContact', 'emergencyContactName', 'qualificationDetails', 'specializationDetails', 'serviceAreaDetails', 'profilePhoto'];
    if (!updates || typeof updates !== 'object' || Array.isArray(updates)) throw ApiError.badRequest('Profile updates are required');
    if (Object.keys(updates).some((key) => !editableKeys.includes(key))) throw ApiError.badRequest('Mobile, role and protected fields cannot be changed here');
    const dbUpdates = {};
    if (updates.fullName !== undefined) {
      const fullName = assertPersonName(updates.fullName, 'Full name');
      const contactName = updates.emergencyContactName !== undefined
        ? updates.emergencyContactName
        : user.emergency_contact_name;
      if (contactName && normalizedPersonName(fullName) === normalizedPersonName(contactName)) {
        throw ApiError.badRequest('Emergency contact name must be different from your profile name');
      }
      dbUpdates.full_name = fullName;
      dbUpdates.bank_account_holder = fullName;
    }
    if (updates.businessName !== undefined) {
      if (typeof updates.businessName !== 'string') throw ApiError.badRequest('Business name must be text');
      const businessName = String(updates.businessName).trim();
      if (businessName.length > 120) throw ApiError.badRequest('Business name must be 120 characters or fewer');
      dbUpdates.business_name = businessName;
    }
    if (updates.bankName !== undefined) {
      if (typeof updates.bankName !== 'string') throw ApiError.badRequest('Bank name must be text');
      const bankName = String(updates.bankName).trim();
      if (bankName.length > 100) throw ApiError.badRequest('Bank name must be 100 characters or fewer');
      dbUpdates.bank_name = bankName;
    }
    if (updates.accountNumber !== undefined || updates.ifscCode !== undefined) {
      const currentAccountNumber = String(user.bank_account_number || '').trim();
      const currentIfsc = String(user.bank_ifsc || '').trim();
      if (currentAccountNumber || currentIfsc) {
        throw ApiError.conflict('Bank account number and IFSC code cannot be changed after they are added');
      }
      if (!updates.accountNumber || !updates.ifscCode) {
        throw ApiError.badRequest('Account number and IFSC code are required together');
      }
      const accountNumber = String(updates.accountNumber).trim();
      const ifscCode = String(updates.ifscCode).trim().toUpperCase();
      if (!/^\d{9,18}$/.test(accountNumber)) {
        throw ApiError.badRequest('Account number must contain 9 to 18 digits');
      }
      if (!isValidIfsc(ifscCode)) {
        throw ApiError.badRequest('Please enter a valid IFSC code');
      }
      dbUpdates.bank_account_number = accountNumber;
      dbUpdates.bank_ifsc = ifscCode;
      dbUpdates.bank_account_holder = String(updates.fullName || user.full_name || user.bank_account_holder || '').trim();
    }
    if (updates.dateOfBirth !== undefined) {
      const dateOfBirth = normalizeDateOfBirth(updates.dateOfBirth);
      if (!dateOfBirth) throw ApiError.badRequest('Enter a valid date of birth in DD/MM/YYYY or YYYY-MM-DD format');
      dbUpdates.date_of_birth = dateOfBirth;
    }
    if (updates.address !== undefined) {
      const address = String(updates.address).trim();
      if (address.length < 5) throw ApiError.badRequest('Enter a complete address');
      dbUpdates.address = address;
    }
    if (updates.profilePhoto !== undefined) {
      const profilePhoto = validateProfilePhoto(updates.profilePhoto);
      dbUpdates.profile_photo = profilePhoto.dataUrl;
    }
    if (updates.emergencyContact !== undefined) {
      dbUpdates.emergency_contact_phone = normalizeIndianMobile(updates.emergencyContact);
      if (!dbUpdates.emergency_contact_phone) {
        throw ApiError.badRequest('Enter a valid 10-digit Indian alternative mobile number');
      }
      if (user.mobile && dbUpdates.emergency_contact_phone === normalizeIndianMobile(user.mobile)) {
        throw ApiError.badRequest('Alternative number cannot be the same as your registered mobile number. Enter a different number');
      }
    }
    if (updates.emergencyContactName !== undefined) {
      const emergencyContactName = assertPersonName(updates.emergencyContactName, 'Emergency contact name');
      const profileName = dbUpdates.full_name || user.full_name || '';
      if (profileName && normalizedPersonName(emergencyContactName) === normalizedPersonName(profileName)) {
        throw ApiError.badRequest('Emergency contact name must be different from your profile name');
      }
      dbUpdates.emergency_contact_name = emergencyContactName;
    }
    if (updates.qualificationDetails !== undefined) dbUpdates.qualification_details = String(updates.qualificationDetails).trim();
    if (updates.specializationDetails !== undefined) {
      if (!updates.specializationDetails || typeof updates.specializationDetails !== 'object' || Array.isArray(updates.specializationDetails)) throw ApiError.badRequest('Expertise selections must be a category map');
      const selected = Object.values(updates.specializationDetails).some((value) => value && typeof value === 'object' && value.enabled && ((Array.isArray(value.skills) && value.skills.length) || Object.values(value.groups || {}).some((skills) => Array.isArray(skills) && skills.length)));
      if (!selected) throw ApiError.badRequest('Select at least one expertise skill before saving');
      dbUpdates.specialization_details = updates.specializationDetails;
    }
    let serviceAreaDetails;
    if (updates.serviceAreaDetails !== undefined) {
      serviceAreaDetails = updates.serviceAreaDetails;
      if (!Array.isArray(serviceAreaDetails) || serviceAreaDetails.length < 1 || serviceAreaDetails.length > 50) throw ApiError.badRequest('Select between 1 and 50 service areas');
      const uniqueServiceAreas = new Map();
      for (const area of serviceAreaDetails) {
        if (!area || typeof area.name !== 'string' || !area.name.trim() || !/^\d{6}$/.test(String(area.pincode || ''))) throw ApiError.badRequest('Every service area needs a name and a valid 6-digit PIN code');
        const name = area.name.trim();
        const pincode = String(area.pincode).trim();
        uniqueServiceAreas.set(`${name.toLowerCase()}|${pincode}`, { name, pincode });
      }
      serviceAreaDetails = [...uniqueServiceAreas.values()];
      dbUpdates.service_area_details = serviceAreaDetails;
      dbUpdates.service_areas = serviceAreaDetails.map((area) => `${area.name} (${area.pincode})`).join(', ');
    }
    const registrations = await RegistrationModel.findByMobile(user.mobile);
    const registration = registrations.find((entry) => entry.partner_role === user.role && String(entry.account_group_id || entry.user_id) === String(user.account_group_id || user.id));
    let updated;
    if (registration && ['draft', 'approved'].includes(registration.status)) {
      const registrationUpdates = {};
      const registrationApi = RegistrationModel.toApi(registration);
      const personalDetails = { ...(registrationApi?.personalDetails || {}) };
      const professionalDetails = { ...(registrationApi?.professionalDetails || {}) };
      const bankDetails = { ...(registrationApi?.bankDetails || {}) };
      if (updates.businessName !== undefined) {
        professionalDetails.businessName = dbUpdates.business_name;
      }
      if (updates.bankName !== undefined) {
        bankDetails.bankName = dbUpdates.bank_name;
      }
      if (dbUpdates.bank_account_number !== undefined) {
        bankDetails.accountNumber = dbUpdates.bank_account_number;
      }
      if (dbUpdates.bank_ifsc !== undefined) {
        bankDetails.ifscCode = dbUpdates.bank_ifsc;
      }
      if (updates.fullName !== undefined) {
        bankDetails.accountHolderName = dbUpdates.bank_account_holder;
      }
      if (updates.qualificationDetails !== undefined) {
        professionalDetails.qualificationDetails = dbUpdates.qualification_details;
      }
      if (updates.fullName !== undefined) personalDetails.fullName = dbUpdates.full_name;
      if (updates.dateOfBirth !== undefined) personalDetails.dateOfBirth = dbUpdates.date_of_birth;
      if (updates.address !== undefined) personalDetails.address = dbUpdates.address;
      if (updates.emergencyContact !== undefined) personalDetails.emergencyContact = dbUpdates.emergency_contact_phone;
      if (updates.emergencyContactName !== undefined) personalDetails.emergencyContactName = dbUpdates.emergency_contact_name;
      if (updates.profilePhoto !== undefined) personalDetails.profilePhoto = dbUpdates.profile_photo;
      if (['fullName', 'dateOfBirth', 'address', 'emergencyContact', 'emergencyContactName', 'profilePhoto'].some((key) => updates[key] !== undefined)) {
        registrationUpdates.personal_details = personalDetails;
      }
      if (updates.qualificationDetails !== undefined) {
        registrationUpdates.professional_details = professionalDetails;
      }
      if (updates.businessName !== undefined) {
        registrationUpdates.professional_details = professionalDetails;
      }
      if (updates.bankName !== undefined || updates.fullName !== undefined
        || dbUpdates.bank_account_number !== undefined || dbUpdates.bank_ifsc !== undefined) {
        registrationUpdates.bank_details = bankDetails;
      }
      if (serviceAreaDetails) {
        registrationUpdates.service_area_details = serviceAreaDetails;
        registrationUpdates.service_areas = dbUpdates.service_areas;
      }
      if (serviceAreaDetails) {
        updated = await db.transaction(async (handle) => {
          const savedUser = await UserModel.updateById(user.id, dbUpdates, handle);
          if (Object.keys(registrationUpdates).length) {
            await RegistrationModel.updateById(registration.id, registrationUpdates, handle);
          }
          return savedUser;
        });
      } else {
        updated = await UserModel.updateById(user.id, dbUpdates);
        if (Object.keys(registrationUpdates).length) {
          await RegistrationModel.updateById(registration.id, registrationUpdates);
        }
      }
    } else {
      updated = await UserModel.updateById(user.id, dbUpdates);
    }
    return {
      id: updated.id,
      fullName: updated.full_name,
      businessName: updated.business_name,
      dateOfBirth: updated.date_of_birth,
      address: updated.address,
      emergencyContact: updated.emergency_contact_phone,
      emergencyContactName: updated.emergency_contact_name || '',
      profilePhoto: updated.profile_photo || '',
      qualificationDetails: updated.qualification_details,
      bankDetails: {
        accountHolderName: updated.bank_account_holder || '',
        accountNumberMasked: updated.bank_account_number
          ? `•••• ${String(updated.bank_account_number).slice(-4)}`
          : '',
        bankName: updated.bank_name || '',
        ifscCode: updated.bank_ifsc || '',
      },
      specializationDetails: updated.specialization_details || {},
      serviceAreas: updated.service_area_details || [],
      serviceAreaDetails: updated.service_area_details || [],
    };
  },

  /** Delivery partner opt-in verification. */
  async getDeliveryVerification(userId) {
    const user = await UserModel.findById(userId);
    if (!user) throw ApiError.notFound('Account not found');
    if (user.role !== 'service_partner') {
      throw ApiError.forbidden('Only service partners can apply for delivery work');
    }
    return DeliveryVerificationModel.toApi(await DeliveryVerificationModel.findByUser(userId));
  },

  async submitDeliveryVerification(userId, { vehicleType, vehicleNumber, licenseDocumentId }) {
    const user = await UserModel.findById(userId);
    if (!user) throw ApiError.notFound('Account not found');
    if (user.role !== 'service_partner') {
      throw ApiError.forbidden('Only service partners can apply for delivery work');
    }
    const allowedVehicleTypes = ['Bike / Scooter', 'Car', 'Van / Tempo'];
    const normalizedVehicleNumber = String(vehicleNumber || '').trim().toUpperCase();
    if (!allowedVehicleTypes.includes(vehicleType) || !normalizedVehicleNumber) {
      throw ApiError.badRequest('Select a vehicle type and enter the vehicle number');
    }
    if (!licenseDocumentId) {
      throw ApiError.badRequest('Upload a driving license photo before submitting');
    }
    const licenseDocument = await DocumentModel.findById(licenseDocumentId);
    if (
      !licenseDocument
      || String(licenseDocument.user_id) !== String(userId)
      || licenseDocument.doc_type !== 'driving_license_photo'
    ) {
      throw ApiError.badRequest('The uploaded driving license could not be verified');
    }
    const existing = await DeliveryVerificationModel.findByUser(userId);
    if (existing && existing.status === 'approved') {
      throw ApiError.conflict('Delivery partner verification already approved');
    }
    if (existing && existing.status === 'pending') {
      throw ApiError.conflict('Delivery partner verification is already pending');
    }
    const verification = await DeliveryVerificationModel.create({
      userId,
      vehicleType,
      vehicleNumber: normalizedVehicleNumber,
      licenseDocumentId,
    });
    return DeliveryVerificationModel.toApi(verification);
  },
};

module.exports = RegistrationService;
