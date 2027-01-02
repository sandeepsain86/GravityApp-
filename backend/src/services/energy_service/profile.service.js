const fs = require('fs');
const path = require('path');
const AppError = require('../../utils/energy_service/AppError');
const { ONBOARDING, deriveOnboardingStatus, onboardingFlags } = require('../../constants/energy_service/onboarding');
const { toPublicUser } = require('../../utils/energy_service/publicUser');
const userModel = require('../../models/energy_service/user.model');
const roleModel = require('../../models/energy_service/role.model');
const siteModel = require('../../models/energy_service/site.model');
const companyModel = require('../../models/energy_service/company.model');
const { toPublicCompany } = require('./company.service');
const auditService = require('./audit.service');
const { withTransaction } = require('../../utils/energy_service/transaction');
const rbacService = require('./rbac.service');
const { getPublicUploadsDir } = require('../../config/shared');
const { isValidGstin, normalizeGstin } = require('../../utils/energy_service/gst');

const AVATAR_DIR = path.join(getPublicUploadsDir(), 'avatars');
const AVATAR_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function hasCompletePendingProfile(details) {
  if (!details || typeof details !== 'object') return false;
  const requiredText = [
    'firstName', 'lastName', 'mobile', 'email', 'gender', 'dob', 'address', 'city', 'state',
    'pincode', 'profession', 'experience', 'companyName', 'industry', 'businessType',
    'gstNumber', 'panNumber', 'aadhaarNumber', 'siteName', 'siteAddress', 'siteCity',
    'sitePincode', 'siteType',
  ];
  if (requiredText.some((key) => !String(details[key] || '').trim())) return false;
  const mobileDigits = String(details.mobile).replace(/\D/g, '');
  if (!/^\d{10}$/.test(mobileDigits.length === 12 && mobileDigits.startsWith('91')
    ? mobileDigits.slice(2)
    : mobileDigits)) return false;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(details.email).trim())) return false;
  if (!/^\d{6}$/.test(String(details.pincode).trim())
    || !/^\d{6}$/.test(String(details.sitePincode).trim())) return false;
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(details.panNumber).trim().toUpperCase())) return false;
  if (!isValidGstin(normalizeGstin(details.gstNumber))) return false;
  if (!/^\d{12}$/.test(String(details.aadhaarNumber).trim())) return false;
  if (!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(String(details.aadhaarFile || ''))) {
    return false;
  }
  if (!Array.isArray(details.expertise) || details.expertise.length === 0) return false;

  const hasLatitude = typeof details.siteLatitude === 'number'
    && Number.isFinite(details.siteLatitude) && details.siteLatitude >= -90 && details.siteLatitude <= 90;
  const hasLongitude = typeof details.siteLongitude === 'number'
    && Number.isFinite(details.siteLongitude) && details.siteLongitude >= -180 && details.siteLongitude <= 180;
  const latitudeProvided = details.siteLatitude !== null && details.siteLatitude !== undefined;
  const longitudeProvided = details.siteLongitude !== null && details.siteLongitude !== undefined;
  if (latitudeProvided !== longitudeProvided) return false;
  if (!(hasLatitude && hasLongitude) && String(details.siteLandmark || '').trim().length < 2) return false;

  const bankStarted = ['accountHolderName', 'bankName', 'accountNumber', 'confirmAccountNumber', 'ifscCode']
    .some((key) => String(details[key] || '').trim());
  if (bankStarted && (
    !String(details.accountHolderName || '').trim()
    || !String(details.bankName || '').trim()
    || !/^\d{9,18}$/.test(String(details.accountNumber || '').trim())
    || String(details.accountNumber) !== String(details.confirmAccountNumber)
    || !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(String(details.ifscCode || '').trim())
  )) return false;
  return true;
}

function parseAvatar(value) {
  const match = String(value || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new AppError('Use a JPEG, PNG, or WebP photo.', 422, 'INVALID_AVATAR');
  }
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (buffer.length < 64) {
    throw new AppError('That photo could not be read.', 422, 'INVALID_AVATAR');
  }
  if (buffer.length > 700 * 1024) {
    throw new AppError('Photo must be under 700 KB.', 422, 'AVATAR_TOO_LARGE');
  }
  return { ext: AVATAR_TYPES[match[1].toLowerCase()], buffer };
}

async function loadProfile(userId) {
  const user = await userModel.findById(userId);
  if (!user) throw new AppError('Unauthorized.', 401, 'UNAUTHORIZED');
  const siteCount = user.company_id ? await siteModel.countByCompany(user.company_id) : 0;
  const onboardingStatus = deriveOnboardingStatus(user, siteCount);
  const company = user.company_id ? await companyModel.findById(user.company_id) : null;
  const profileDetails = await userModel.getProfileDetails(userId);
  return {
    user: toPublicUser(user, { onboardingStatus }),
    onboardingStatus,
    onboarding: onboardingFlags(user, siteCount),
    company: company ? toPublicCompany(company) : null,
    profileDetails: profileDetails || {},
  };
}

async function upsertProfile(userId, input, req) {
  const existing = await userModel.findById(userId);
  if (!existing) throw new AppError('Unauthorized.', 401, 'UNAUTHORIZED');
  if (input.email) {
    const taken = await userModel.findByEmail(input.email);
    if (taken && taken.id !== userId) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_IN_USE');
    }
  }
  // Registered mobile number is sign-in identity and can only be updated via
  // support — an attempt to change it through the profile form is rejected.
  if (input.phone && existing.phone && String(input.phone).trim() !== String(existing.phone).trim()) {
    throw new AppError(
      'Registered mobile number cannot be changed from the app. Contact support to update it.',
      403,
      'PHONE_LOCKED',
    );
  }

  const emailChanged = Boolean(input.email)
    && String(input.email).toLowerCase() !== String(existing.email || '').toLowerCase();
  const profileDetails = input.profileDetails
    || (input.submitProfile ? await userModel.getProfileDetails(userId) : null);
  if (input.submitProfile && !hasCompletePendingProfile(profileDetails)) {
    throw new AppError('Complete all required profile details before submitting.', 422, 'PROFILE_DETAILS_INCOMPLETE');
  }

  let requestedRole;
  if (input.role && input.role !== existing.role) {
    requestedRole = await roleModel.findByName(input.role);
    if (!requestedRole || requestedRole.status !== 'active') {
      throw new AppError('The selected role is not available.', 422, 'INVALID_ROLE');
    }
    if (!rbacService.canSelfAssignRole(existing.role, requestedRole.name)) {
      throw new AppError('You cannot assign yourself a role with additional permissions.', 403, 'SELF_ROLE_ESCALATION');
    }
  }

  const user = await withTransaction(async (client) => {
    const updated = await userModel.updateProfile(userId, {
      name: input.fullName || input.name,
      email: input.email,
      secondaryPhone: input.secondaryPhone,
    }, client);
    if (profileDetails) {
      const mobileDigits = String(existing.phone || profileDetails.mobile || '').replace(/\D/g, '');
      const savedDetails = {
        ...profileDetails,
        mobile: mobileDigits.length === 12 && mobileDigits.startsWith('91')
          ? mobileDigits.slice(2)
          : mobileDigits,
        status: input.submitProfile ? 'submitted' : 'draft',
        updatedAt: new Date().toISOString(),
      };
      if (input.submitProfile) savedDetails.submittedAt = new Date().toISOString();
      else delete savedDetails.submittedAt;
      await userModel.updateProfileDetails(userId, savedDetails, client);
    }
    if (emailChanged) await userModel.setEmailVerified(userId, false, client);
    if (requestedRole) {
      await userModel.setRole(userId, requestedRole.id, client);
      return userModel.findById(userId, client);
    }
    return emailChanged || profileDetails ? userModel.findById(userId, client) : updated;
  });
  const siteCount = user.company_id ? await siteModel.countByCompany(user.company_id) : 0;
  const onboardingStatus = deriveOnboardingStatus(user, siteCount);
  if (emailChanged) {
    // New address must be re-verified; until then the user keeps a pending status
    // and a notification tells them verification is outstanding.
    await auditService.createAuditLog({
      userId,
      companyId: user.company_id,
      action: 'user.email_verification_pending',
      entityType: 'user',
      entityId: userId,
      description: `Email ${input.email} saved. Verification pending — confirm the new address to finish updating it.`,
      req,
    });
    try {
      const authService = require('./auth.service');
      await authService.resendVerification(userId);
    } catch (_error) {
      // Verification email is best-effort; the pending notification is the source of truth.
    }
  }
  await auditService.createAuditLog({
    userId,
    companyId: user.company_id,
    action: 'user.updated',
    entityType: 'user',
    entityId: userId,
    description: 'Profile updated',
    metadata: requestedRole ? { role: requestedRole.name } : undefined,
    req,
  });
  return {
    user: toPublicUser(user, { onboardingStatus }),
    onboardingStatus,
    onboarding: onboardingFlags(user, siteCount),
    message: onboardingStatus === ONBOARDING.ONBOARDING_COMPLETED
      ? 'Profile saved. Onboarding is complete.'
      : 'Profile saved.',
  };
}

async function setAvatar(userId, image, req) {
  const existing = await userModel.findById(userId);
  if (!existing) throw new AppError('Unauthorized.', 401, 'UNAUTHORIZED');
  const { ext, buffer } = parseAvatar(image);
  fs.mkdirSync(AVATAR_DIR, { recursive: true });
  const fileName = `${userId}.${ext}`;
  fs.writeFileSync(path.join(AVATAR_DIR, fileName), buffer);
  const avatarUrl = `/uploads/avatars/${fileName}?v=${Date.now()}`;
  const user = await userModel.updateProfile(userId, { avatarUrl });
  await auditService.createAuditLog({
    userId,
    companyId: user.company_id,
    action: 'user.updated',
    entityType: 'user',
    entityId: userId,
    description: 'Profile photo updated',
    req,
  });
  const siteCount = user.company_id ? await siteModel.countByCompany(user.company_id) : 0;
  const onboardingStatus = deriveOnboardingStatus(user, siteCount);
  return {
    user: toPublicUser(user, { onboardingStatus }),
    onboardingStatus,
    message: 'Profile photo saved.',
  };
}

module.exports = {
  hasCompletePendingProfile,
  loadProfile,
  upsertProfile,
  setAvatar,
};
