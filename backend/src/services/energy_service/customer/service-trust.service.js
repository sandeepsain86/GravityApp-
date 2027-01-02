const AppError = require('../../../utils/energy_service/AppError');
const { withTransaction } = require('../../../utils/energy_service/transaction');
const serviceModel = require('../../../models/energy_service/customer/service.model');
const notificationModel = require('../../../models/energy_service/notification.model');
const support = require('./support');
const customerOtpService = require('../otp.service');
const auditModel = require('../../../models/energy_service/audit.model');
const { visitAmount, roundedKm } = require('../../energy_provider/tripFees');
const JobModel = require('../../../models/energy_provider/JobModel');
const ServiceRequestSyncModel = require('../../../models/energy_provider/ServiceRequestSyncModel');

const WARRANTY_DAYS = 7;
const MANAGE = 'customer.services.manage';

function assertJobId(jobId) {
  const value = String(jobId);
  const parsed = Number(value);
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(parsed)) {
    throw new AppError('Job ID must be a positive integer.', 422, 'VALIDATION_ERROR');
  }
  return parsed;
}

function coordinates(location) {
  const latitude = Number(location && location.latitude);
  const longitude = Number(location && location.longitude);
  const accuracyM = Number(location && location.accuracyM);
  const capturedAt = Number(location && location.capturedAt);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new AppError('A valid GPS location is required.', 422, 'VALIDATION_ERROR');
  }
  if (!Number.isSafeInteger(capturedAt) || Date.now() - capturedAt > 30000 || capturedAt - Date.now() > 5000) {
    throw new AppError('A fresh GPS timestamp is required.', 409, 'STALE_LOCATION');
  }
  return {
    latitude,
    longitude,
    accuracyM: Number.isFinite(accuracyM) ? accuracyM : null,
    capturedAt,
  };
}

async function loadAssignedJob(user, jobId) {
  const job = await JobModel.findById(assertJobId(jobId));
  if (!job) throw new AppError('Job not found.', 404, 'NOT_FOUND');
  if (String(job.assigned_partner_id) !== String(user.id)) {
    throw new AppError('You are not assigned to this job.', 403, 'FORBIDDEN');
  }
  return job;
}

async function requestStartOtp(user, jobId, req) {
  const job = await loadAssignedJob(user, jobId);
  if (!ServiceRequestSyncModel.isRequestReference(job.reference_id)) {
    throw new AppError('Start OTP is only required for Quick Service jobs.', 409, 'UNSUPPORTED_JOB_TYPE');
  }
  if (job.stage !== 'checked_in' && job.stage !== 'diagnosed') {
    throw new AppError('Check in at the site before requesting the start OTP.', 409, 'INVALID_STATUS_TRANSITION');
  }
  if (job.start_otp_verified_at) {
    return { alreadyVerified: true, startOtpVerifiedAt: job.start_otp_verified_at };
  }
  const identifier = job.customer_phone || job.customer_email;
  if (!identifier) throw new AppError('No customer phone number or email is available.', 422, 'CUSTOMER_CONTACT_REQUIRED');
  const channel = job.customer_phone ? 'sms' : 'email';
  const result = await customerOtpService.sendOtp({
    identifier,
    channel,
    purpose: customerOtpService.serviceStartPurpose(job.reference_id),
    req,
  });
  if (result.devOtp) {
    const request = await ServiceRequestSyncModel.findRequestByReference(job.reference_id);
    if (request) {
      await auditModel.create({
        userId: job.customer_user_id,
        companyId: request.company_id,
        action: 'customer.service.start_otp',
        entityType: 'service_request',
        entityId: request.id,
        description: 'Your work-start OTP is ready.',
        metadata: { startCode: result.devOtp, requestNumber: job.reference_id },
      });
    }
  }
  return { ...result, deliveryChannel: channel };
}

async function verifyStartOtp(user, jobId, body, req) {
  const job = await loadAssignedJob(user, jobId);
  if (!ServiceRequestSyncModel.isRequestReference(job.reference_id)) {
    throw new AppError('Start OTP is only required for Quick Service jobs.', 409, 'UNSUPPORTED_JOB_TYPE');
  }
  if (job.stage !== 'checked_in' && job.stage !== 'diagnosed') {
    throw new AppError('Check in at the site before verifying the start OTP.', 409, 'INVALID_STATUS_TRANSITION');
  }
  const proof = coordinates(body.location);
  const identifier = job.customer_phone || job.customer_email;
  await customerOtpService.verifyOtp({
    identifier,
    purpose: customerOtpService.serviceStartPurpose(job.reference_id),
    otp: String(body.otp || ''),
    req,
  });
  const verifiedAt = new Date().toISOString();
  await JobModel.updateById(job.id, {
    start_otp_verified_at: verifiedAt,
    start_otp_latitude: proof.latitude,
    start_otp_longitude: proof.longitude,
    start_otp_accuracy_m: proof.accuracyM,
  });
  return {
    startOtpVerifiedAt: verifiedAt,
    location: proof,
  };
}

async function markCustomerUnreachable(user, jobId, body) {
  const job = await loadAssignedJob(user, jobId);
  if (!job.checked_in_at) {
    throw new AppError('Mark arrival with GPS check-in before reporting the customer unreachable.', 409, 'INVALID_STATUS_TRANSITION');
  }
  if (['completed', 'cancelled'].includes(job.status)) {
    throw new AppError('This job is already closed.', 409, 'JOB_ALREADY_CLOSED');
  }
  const proof = coordinates(body.location);
  const visitCharge = visitAmount(roundedKm(job.trip_distance_km));
  const recordedAt = new Date().toISOString();
  await JobModel.updateById(job.id, {
    customer_unreachable_at: recordedAt,
    customer_unreachable_latitude: proof.latitude,
    customer_unreachable_longitude: proof.longitude,
    customer_unreachable_accuracy_m: proof.accuracyM,
    trip_fee_amount: visitCharge,
    trip_fee_status: 'visit_due',
  });
  return {
    recordedAt,
    location: proof,
    visitCharge,
    message: 'Arrival and unreachable proof saved. The customer must pay the visit charge before this job can close.',
  };
}

async function getStartOtp(user, requestId) {
  const companyId = support.companyIdOf(user);
  const row = await serviceModel.findRequest(requestId, companyId);
  if (!row) support.notFound('Service request');
  const latest = await notificationModel.findLatestStartOtp(user.id, requestId);
  const startOtp = latest && latest.metadata && latest.metadata.startCode
    ? String(latest.metadata.startCode)
    : null;
  return { startOtp };
}

async function rebookRequest(user, requestId, body = {}) {
  support.assertIdentity(user, body);
  const companyId = support.companyIdOf(user);
  const original = await serviceModel.findRequest(requestId, companyId);
  if (!original) support.notFound('Service request');
  if (original.status !== 'completed') {
    throw new AppError('Only a completed service can be rebooked.', 409, 'INVALID_STATUS_TRANSITION');
  }
  const job = await serviceModel.findMarketplaceJob(original.request_number);
  if (!job || !job.assigned_partner_id) {
    throw new AppError('The original partner is not available for this booking.', 409, 'PARTNER_UNAVAILABLE');
  }
  const warranty = Boolean(body.warranty);
  if (warranty) {
    const completedAt = original.completed_at ? new Date(original.completed_at).getTime() : 0;
    if (!completedAt || Date.now() - completedAt > WARRANTY_DAYS * 24 * 60 * 60 * 1000) {
      throw new AppError('Free rework is available for 7 days after completion.', 409, 'WARRANTY_EXPIRED');
    }
  }
  const samePartner = body.samePartner !== false;
  const preferredPartnerId = samePartner ? Number(job.assigned_partner_id) : null;

  return withTransaction(async (client) => {
    const site = await support.assertSite(companyId, original.site_id, client);
    const customer = await support.ensureCustomer(user, client);
    const row = await serviceModel.insertRequest({
      customerId: customer.id,
      companyId,
      siteId: original.site_id,
      categoryId: original.category_id,
      status: 'searching',
      priority: original.priority,
      priorityLevel: original.priority_level || 'standard',
      priorityOffer: original.priority_offer || 0,
      requestedWithinHours: original.requested_within_hours || null,
      preferredDate: null,
      preferredTime: null,
    }, client);
    const selections = await serviceModel.listSelections(original.id, client);
    if (selections.length) {
      await serviceModel.insertSelections(row.id, selections.map((item) => ({
        step: { id: item.step_id },
        option: { id: item.option_id },
      })), client);
    }
    await serviceModel.insertMarketplaceJob({
      referenceId: row.request_number,
      title: warranty ? `Warranty rework: ${original.category_name}` : `Repeat booking: ${original.category_name}`,
      description: warranty
        ? `Free rework for completed request ${original.request_number}.`
        : `Repeat booking of ${original.request_number}.`,
      category: original.category_name,
      equipment: original.category_name,
      urgency: original.priority_level || 'standard',
      customerName: user.name || user.email || 'Customer',
      customerCompany: original.company_name,
      customerPhone: user.phone || '',
      customerEmail: user.email || '',
      customerUserId: user.id,
      siteAddress: site.address,
      siteArea: site.city,
      latitude: site.latitude,
      longitude: site.longitude,
      scheduledAt: null,
      serviceCharge: warranty ? 0 : Number(job.service_charge || 0),
      prioritySurcharge: 0,
      cancellationRecoveryAmount: 0,
      preferredPartnerId,
      parentJobId: job.id,
      bookingKind: warranty ? 'warranty' : 'rebook',
    }, client);
    await support.recordStatus(client, {
      companyId,
      entityType: 'service_request',
      entityId: row.id,
      toStatus: 'searching',
      user,
      note: warranty ? 'Warranty rework requested.' : 'Same partner rebook requested.',
    });
    return {
      serviceRequest: await serviceModel.findRequest(row.id, companyId, client),
      preferredPartnerId,
      bookingKind: warranty ? 'warranty' : 'rebook',
    };
  });
}

module.exports = {
  WARRANTY_DAYS,
  requestStartOtp,
  verifyStartOtp,
  markCustomerUnreachable,
  getStartOtp,
  rebookRequest,
};
