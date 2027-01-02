/**
 * Field workflow service - the five step on-site process:
 *   1. check-in at site
 *   2. diagnosis
 *   3. site replaceable parts
 *   4. before / after photos
 *   5. completion & customer sign-off
 *
 * Step ordering is enforced server side: a step can only be recorded once the
 * previous one is done.  Parts that belong to the workshop (IGBT / PCB /
 * driver boards) are rejected here so they can never be fitted on site.
 */

const crypto = require('crypto');
const { db, nowIso } = require('../../db/energy_provider/index');
const JobModel = require('../../models/energy_provider/JobModel');
const {
  WorkflowStepModel,
  LiveLocationModel,
  PartModel,
  PhotoModel,
  StageHistoryModel,
  NotificationModel,
  AuditLogModel,
  JobQuoteModel,
} = require('../../models/energy_provider/MarketplaceModels');
const { ApiError } = require('../../utils/energy_provider/apiError');
const {
  FIELD_WORKFLOW_STEPS,
  ISSUE_TAGS,
  SITE_REPLACEABLE_PARTS,
  SERVICE_CENTRE_PARTS,
  REPAIR_CENTRE_EQUIPMENT,
} = require('../../utils/energy_provider/constants');
const ServiceRequestSyncModel = require('../../models/energy_provider/ServiceRequestSyncModel');
const customerOtpService = require('../energy_service/otp.service');
const servicePaymentService = require('../energy_service/customer/service-payment.service');
const auditModel = require('../../models/energy_service/audit.model');
const { distanceKm } = require('./serviceOfferDispatch');
const { presentTripEstimate, roundedKm, visitAmount } = require('./tripFees');
const { calculateServiceEstimate } = require('../../utils/energy_provider/serviceEstimate');
const serviceCancellations = require('../energy_service/customer/service-cancellation.service');
const workflowPolicy = require('../../config/energy_provider/workflowPolicy');

/** Platform commission taken from every completed service job. */
const PLATFORM_COMMISSION_RATE = 0.1;

async function providerCancellationAction(action, ...args) {
  try {
    return await action(...args);
  } catch (error) {
    if (Number.isInteger(error.statusCode)) {
      const mapped = new ApiError(error.statusCode, error.message, error.details);
      mapped.code = error.code;
      throw mapped;
    }
    throw error;
  }
}

const WorkflowService = {
  PLATFORM_COMMISSION_RATE,

  /** The five step definitions, exposed so the app can render the checklist. */
  steps() {
    return FIELD_WORKFLOW_STEPS;
  },

  async requestCancellation(user, jobId, payload) {
    return providerCancellationAction(
      serviceCancellations.requestProviderCancellation,
      user,
      jobId,
      payload,
    );
  },

  async requestExpertAssistance(user, jobId, payload) {
    return providerCancellationAction(
      serviceCancellations.requestExpertAssistance,
      user,
      jobId,
      payload,
    );
  },

  async cancellationCase(user, jobId) {
    return providerCancellationAction(
      serviceCancellations.getProviderCancellationCase,
      user,
      jobId,
    );
  },

  async submitCancellationFeedback(user, jobId, payload) {
    return providerCancellationAction(
      serviceCancellations.submitProviderFeedback,
      user,
      jobId,
      payload,
    );
  },

  /** Load a job and make sure it belongs to this partner. */
  async assertAssigned(user, jobId) {
    const job = await JobModel.findById(jobId);
    if (!job) throw ApiError.notFound('Job not found');
    if (String(job.assigned_partner_id) !== String(user.id)) {
      throw ApiError.forbidden('You are not assigned to this job');
    }
    return job;
  },

  /** Only equipment in the repair-centre list may be recommended. */
  isRepairCentreEligible(job) {
    return REPAIR_CENTRE_EQUIPMENT.includes(String(job.equipment || '').toLowerCase());
  },

  /** Record a stage transition in the job history. */
  async advanceStage(job, toStage, actorId, note, handle = db) {
    await StageHistoryModel.create({
      jobId: job.id,
      fromStage: job.stage || null,
      toStage,
      actorId,
      note: note || '',
    }, handle);
    await JobModel.updateById(job.id, {
      stage: toStage,
      status: toStage === 'completed' ? 'completed' : 'in_progress',
    }, handle);
    return toStage;
  },

  /** Update one workflow step row, creating it when missing. */
  async updateStep(jobId, stepNumber, updates, handle = db) {
    const steps = await WorkflowStepModel.findByJob(jobId, handle);
    const existing = steps.find((step) => step.step_number === stepNumber);
    if (existing) {
      return WorkflowStepModel.updateById(existing.id, updates, handle);
    }
    const definition = FIELD_WORKFLOW_STEPS.find((step) => step.stepNumber === stepNumber);
    return WorkflowStepModel.create({
      jobId,
      stepNumber,
      stepKey: definition ? definition.stepKey : `step${stepNumber}`,
      ...updates,
    }, handle);
  },

  assertFreshCoordinates(location) {
    const capturedAt = Number(location && location.capturedAt);
    if (!Number.isSafeInteger(capturedAt)) {
      throw ApiError.badRequest('A fresh GPS timestamp is required');
    }
    const ageMs = Date.now() - capturedAt;
    if (ageMs < -5000 || ageMs > workflowPolicy.arrivalLocationMaxAgeMs) {
      throw ApiError.conflict('Your GPS location is stale. Refresh your current location and try again.');
    }
  },

  arrivalReadiness(job, coordinates) {
    const hasSiteCoordinates = job.latitude != null && job.longitude != null
      && Number.isFinite(Number(job.latitude)) && Number.isFinite(Number(job.longitude))
      && Number(job.latitude) >= -90 && Number(job.latitude) <= 90
      && Number(job.longitude) >= -180 && Number(job.longitude) <= 180;
    if (!hasSiteCoordinates) {
      return { canCheckIn: false, distanceMeters: null, reason: 'The customer site does not have a valid map pin.' };
    }
    if (!Number.isFinite(coordinates.accuracyM)
      || coordinates.accuracyM <= 0
      || coordinates.accuracyM > workflowPolicy.arrivalMaxAccuracyMeters) {
      return {
        canCheckIn: false,
        distanceMeters: null,
        reason: `Improve GPS accuracy to ${workflowPolicy.arrivalMaxAccuracyMeters}m or better before checking in.`,
      };
    }
    const distanceMeters = distanceKm(
      coordinates.latitude,
      coordinates.longitude,
      Number(job.latitude),
      Number(job.longitude),
    ) * 1000;
    console.log('[checkin]', {
      jobId: job.id,
      siteLatitude: job.latitude,
      siteLongitude: job.longitude,
      partnerLatitude: coordinates.latitude,
      partnerLongitude: coordinates.longitude,
      distanceMeters: Math.round(distanceMeters),
      status: job.status,
      stage: job.stage,
    });
    return {
      canCheckIn: distanceMeters <= workflowPolicy.arrivalRadiusMeters,
      distanceMeters: Math.round(distanceMeters),
      radiusMeters: workflowPolicy.arrivalRadiusMeters,
      accuracyMeters: coordinates.accuracyM,
      reason: distanceMeters <= workflowPolicy.arrivalRadiusMeters
        ? null
        : `You are ${Math.round(distanceMeters)}m from the site. Check-in is enabled within ${workflowPolicy.arrivalRadiusMeters}m.`,
    };
  },

  async arrivalEligibility(user, jobId, payload = {}) {
    const job = await this.assertAssigned(user, jobId);
    if (job.status !== 'accepted' || job.stage !== 'accepted' || job.checked_in_at) {
      throw ApiError.conflict('This job is no longer waiting for arrival check-in');
    }
    const coordinates = this.validateCoordinates(payload.location || payload);
    this.assertFreshCoordinates(coordinates);
    const readiness = this.arrivalReadiness(job, coordinates);
    return { jobId: job.id, ...readiness };
  },

  /** Step 1 - a fresh, accurate GPS fix must independently pass the server geofence. */
  async checkIn(user, jobId, payload = {}) {
    const job = await this.assertAssigned(user, jobId);
    const coordinates = this.validateCoordinates(payload.location);
    this.assertFreshCoordinates(coordinates);
    const checkedInAt = nowIso();
    let tripEstimate = null;
    let arrival = null;
    await db.transaction(async (handle) => {
      const currentJob = await handle.get(
        `SELECT * FROM \`jobs\` WHERE \`id\` = ?${db.driver === 'sqlite' ? '' : ' FOR UPDATE'}`,
        [job.id],
      );
      if (!currentJob || String(currentJob.assigned_partner_id) !== String(user.id)) {
        throw ApiError.forbidden('You are not assigned to this job');
      }
      if (currentJob.status !== 'accepted' || currentJob.stage !== 'accepted' || currentJob.checked_in_at) {
        throw ApiError.conflict('This job can only be checked in once, before work begins');
      }
      if (currentJob.job_type === 'service') {
        arrival = this.arrivalReadiness(currentJob, coordinates);
        if (!arrival.canCheckIn) {
          throw ApiError.conflict(arrival.reason || 'Reach the customer site before checking in');
        }
      }

      let latestTrip = currentJob;
      if (currentJob.job_type === 'service' && currentJob.trip_tracking_status !== 'arrived') {
        if (coordinates.accuracyM <= 100) {
          latestTrip = await this.appendTripPoint(currentJob, coordinates, handle);
        }
      }
      await this.updateStep(job.id, 1, {
        status: 'done',
        checkedInAt,
        completedAt: checkedInAt,
      }, handle);
      await this.advanceStage(currentJob, 'checked_in', user.id, 'Checked in at site', handle);
      await LiveLocationModel.upsert(job.id, coordinates, handle);
      if (currentJob.job_type === 'service') {
        const trackingQuality = latestTrip.trip_tracking_quality === 'verified'
          ? 'verified'
          : 'incomplete';
        const travelledKm = roundedKm(latestTrip.trip_distance_km);
        await JobModel.updateById(job.id, {
          checked_in_latitude: coordinates.latitude,
          checked_in_longitude: coordinates.longitude,
          checked_in_accuracy_m: coordinates.accuracyM,
          checked_in_at: checkedInAt,
          trip_tracking_status: 'arrived',
          trip_tracking_quality: trackingQuality,
          trip_tracking_stopped_at: checkedInAt,
          trip_tracking_updated_at: checkedInAt,
          trip_tracking_accuracy_m: coordinates.accuracyM,
          trip_fee_amount: visitAmount(travelledKm),
          trip_fee_status: trackingQuality === 'verified' ? 'estimate' : 'unverified_estimate',
        }, handle);
        tripEstimate = presentTripEstimate(await JobModel.findById(job.id, handle));
      }
      await ServiceRequestSyncModel.transitionByReference(job.reference_id, {
        fromStatuses: ['assigned', 'scheduled'],
        toStatus: 'in_progress',
        note: 'The service partner checked in at the customer site.',
      }, handle);
    });

    return {
      stepNumber: 1,
      status: 'done',
      checkedInAt,
      liveTracking: true,
      arrival,
      trip: tripEstimate,
    };
  },

  validateCoordinates(location) {
    if (!location || typeof location !== 'object' ||
        typeof location.latitude !== 'number' || !Number.isFinite(location.latitude) ||
        location.latitude < -90 || location.latitude > 90 ||
        typeof location.longitude !== 'number' || !Number.isFinite(location.longitude) ||
        location.longitude < -180 || location.longitude > 180) {
      throw ApiError.badRequest('A valid GPS latitude and longitude are required');
    }
    const optionalMetrics = [
      ['accuracyM', 0, 100000],
      ['headingDegrees', 0, 360],
      ['speedMps', 0, 1000],
    ];
    const coordinates = { latitude: location.latitude, longitude: location.longitude };
    for (const [key, minimum, maximum] of optionalMetrics) {
      const value = location[key];
      if (value === undefined || value === null) continue;
      if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
        throw ApiError.badRequest(`A valid ${key} value is required`);
      }
      coordinates[key] = value;
    }
    if (location.capturedAt !== undefined && location.capturedAt !== null) {
      if (!Number.isSafeInteger(location.capturedAt) || location.capturedAt <= 0) {
        throw ApiError.badRequest('A valid capturedAt GPS timestamp is required');
      }
      coordinates.capturedAt = location.capturedAt;
    }
    return coordinates;
  },

  async recordLiveLocation(user, jobId, location) {
    const coordinates = this.validateCoordinates(location);
    this.assertFreshCoordinates(coordinates);
    const job = await this.assertAssigned(user, jobId);
    if (
      job.status !== 'in_progress' ||
      !['checked_in', 'diagnosed', 'parts_used', 'photos_done'].includes(job.stage)
    ) {
      throw ApiError.conflict('Live location is only accepted during checked-in active work');
    }
    const record = await LiveLocationModel.upsert(job.id, coordinates);
    return {
      jobId: job.id,
      updatedAt: record.updated_at,
      accuracyM: record.accuracy_m,
    };
  },

  async appendTripPoint(job, coordinates, handle) {
    const timestamp = new Date(coordinates.capturedAt).toISOString();
    const accuracy = coordinates.accuracyM;
    const updates = {
      trip_last_latitude: coordinates.latitude,
      trip_last_longitude: coordinates.longitude,
      trip_tracking_accuracy_m: accuracy,
      trip_tracking_updated_at: timestamp,
      trip_tracking_status: 'tracking',
    };
    const hasLastPoint = job.trip_last_latitude != null && job.trip_last_longitude != null;

    if (!hasLastPoint) {
      updates.trip_start_latitude = coordinates.latitude;
      updates.trip_start_longitude = coordinates.longitude;
      updates.trip_distance_km = 0;
      const locationWasAlreadyAvailableAtAcceptance = job.trip_tracking_status === 'tracking';
      updates.trip_tracking_quality = locationWasAlreadyAvailableAtAcceptance && accuracy <= 100
        ? 'verified'
        : 'incomplete';
      updates.trip_tracking_gap_detected = !locationWasAlreadyAvailableAtAcceptance || accuracy > 100;
      await JobModel.updateById(job.id, updates, handle);
      return { ...job, ...updates };
    }

    const elapsedMs = Date.now() - new Date(job.trip_tracking_updated_at).getTime();
    const segmentKm = distanceKm(
      Number(job.trip_last_latitude),
      Number(job.trip_last_longitude),
      coordinates.latitude,
      coordinates.longitude,
    );
    const plausible = accuracy <= 100
      && Number.isFinite(elapsedMs)
      && elapsedMs > 0
      && elapsedMs <= 2 * 60 * 1000
      && segmentKm <= Math.max(0.1, (elapsedMs / 1000) * 0.06);
    const existingQuality = job.trip_tracking_quality || 'unverified';
    const previousAccuracy = Number(job.trip_tracking_accuracy_m || accuracy);
    const noiseAllowanceKm = (previousAccuracy + accuracy) / 2000;
    const measuredSegmentKm = plausible ? Math.max(0, segmentKm - noiseAllowanceKm) : 0;
    updates.trip_distance_km = roundedKm(Number(job.trip_distance_km || 0) + measuredSegmentKm);
    updates.trip_tracking_quality = plausible && existingQuality === 'verified'
      ? 'verified'
      : 'incomplete';
    updates.trip_tracking_gap_detected = plausible && !job.trip_tracking_gap_detected ? 0 : 1;
    await JobModel.updateById(job.id, updates, handle);
    return { ...job, ...updates };
  },

  async recordTripLocation(user, jobId, location) {
    const coordinates = this.validateCoordinates(location);
    this.assertFreshCoordinates(coordinates);
    if (coordinates.accuracyM == null) {
      throw ApiError.badRequest('Location accuracy is required for trip tracking');
    }
    return db.transaction(async (handle) => {
      const job = await JobModel.lockAssignedServiceJob(jobId, user.id, handle);
      if (!job) throw ApiError.conflict('Trip tracking is only available before site check-in');
      await this.appendTripPoint(job, coordinates, handle);
      const saved = await JobModel.findById(job.id, handle);
      return {
        jobId: job.id,
        trip: presentTripEstimate(saved),
      };
    });
  },

  /** Step 2 - diagnosis with issue tags. */
  async saveDiagnosis(user, jobId, { findings, issueTags = [], diagnosis, recommendServiceCenter } = {}) {
    const job = await this.assertAssigned(user, jobId);
    if (job.stage !== 'checked_in' && job.stage !== 'diagnosed') {
      throw ApiError.conflict('Check in at the site before saving a diagnosis');
    }
    if (ServiceRequestSyncModel.isRequestReference(job.reference_id) && !job.start_otp_verified_at) {
      throw ApiError.conflict('Verify the customer start OTP, with GPS proof, before saving a diagnosis');
    }
    const trimmedFindings = String(findings || '').trim();
    if (!trimmedFindings) {
      throw ApiError.badRequest('Describe what you found on site');
    }

    const allowed = ISSUE_TAGS;
    const cleanedTags = issueTags.filter((tag) => allowed.includes(tag));
    const eligible = this.isRepairCentreEligible(job);

    const step = await this.updateStep(job.id, 2, {
      status: 'done',
      findings: trimmedFindings,
      issueTags: cleanedTags,
      diagnosis: diagnosis || '',
      recommendServiceCenter: !!recommendServiceCenter && eligible,
      completedAt: nowIso(),
    });
    await JobModel.updateById(job.id, {
      repair_center_recommended: !!recommendServiceCenter && eligible,
    });
    await this.advanceStage(job, 'diagnosed', user.id, 'Diagnosis saved');

    return {
      stepNumber: step.step_number,
      status: step.status,
      repairCentreEligible: eligible,
      recommendServiceCenter: !!recommendServiceCenter && eligible,
    };
  },

  /**
   * Step 3 - site replaceable parts.  Parts that must go to the workshop
   * (IGBT / PCB / driver board / capacitor board) are rejected server side.
   */
  async saveParts(user, jobId, { parts = [] } = {}) {
    const job = await this.assertAssigned(user, jobId);
    if (ServiceRequestSyncModel.isRequestReference(job.reference_id)) {
      throw ApiError.conflict('Submit a customer-approved estimate before recording parts');
    }
    if (job.stage !== 'diagnosed' && job.stage !== 'parts_used') {
      throw ApiError.conflict('Save the diagnosis before recording parts');
    }
    if (!Array.isArray(parts) || !parts.length) {
      throw ApiError.badRequest('Add at least one part');
    }

    const cleaned = parts.map((part) => {
      const name = String(part.name || '').trim();
      if (!name) throw ApiError.badRequest('Every part needs a name');
      const lower = name.toLowerCase();
      if (SERVICE_CENTRE_PARTS.some((blocked) => lower.includes(blocked))) {
        throw ApiError.badRequest(
          `${name} cannot be replaced on site - it must go to the service centre`
        );
      }
      const quantity = Math.max(1, parseInt(part.quantity, 10) || 1);
      const unitCost = Math.max(0, Number(part.unitCost) || 0);
      return { name, quantity, unitCost, lineTotal: quantity * unitCost };
    });

    const existing = await PartModel.findByJob(job.id);
    for (const part of existing) {
      await PartModel.deleteById(part.id);
    }
    for (const part of cleaned) {
      await PartModel.create({
        jobId: job.id,
        partName: part.name,
        quantity: part.quantity,
        unitCost: part.unitCost,
        lineTotal: part.lineTotal,
      });
    }

    const partsTotal = cleaned.reduce((sum, part) => sum + part.lineTotal, 0);
    await this.updateStep(job.id, 3, { status: 'done', completedAt: nowIso() });
    await this.advanceStage(job, 'parts_used', user.id, 'Parts recorded');
    await JobModel.updateById(job.id, { parts_total: partsTotal });

    return { parts: cleaned, partsTotal };
  },

  async submitEstimate(user, jobId, {
    serviceCharge,
    diagnosisCharge = 0,
    additionalCharges = [],
    parts = [],
    materialPhotoRef,
    materialBillRef,
  } = {}) {
    const job = await this.assertAssigned(user, jobId);
    if (!ServiceRequestSyncModel.isRequestReference(job.reference_id)) {
      throw ApiError.badRequest('Estimates are only available for customer service requests');
    }
    if (job.status !== 'in_progress' || job.stage !== 'diagnosed') {
      throw ApiError.conflict('Save the diagnosis before submitting an estimate');
    }
    if (!Array.isArray(parts) || parts.length > 50) {
      throw ApiError.badRequest('Estimate parts must be a list of no more than 50 items');
    }
    const charge = Number(serviceCharge);
    if (serviceCharge === undefined || serviceCharge === null
      || !Number.isFinite(charge) || charge < 0 || charge > 10000000) {
      throw ApiError.badRequest('Enter a valid service charge');
    }
    const visitCharge = Number(diagnosisCharge);
    if (!Number.isFinite(visitCharge) || visitCharge < 0 || visitCharge > 1000000) {
      throw ApiError.badRequest('Enter a valid fixed diagnosis or visit charge');
    }
    if (!Array.isArray(additionalCharges) || additionalCharges.length > 20) {
      throw ApiError.badRequest('Add no more than 20 additional estimate charges');
    }
    const cleanedAdditionalCharges = additionalCharges.map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw ApiError.badRequest('Additional estimate charges must be valid objects');
      }
      const description = String(item.description || '').trim();
      const amount = Number(item.amount);
      if (!description || description.length > 160) {
        throw ApiError.badRequest('Every additional charge needs a description of at most 160 characters');
      }
      if (!Number.isFinite(amount) || amount < 0 || amount > 1000000) {
        throw ApiError.badRequest('Enter a valid additional charge amount');
      }
      return { description, amount: Math.round(amount * 100) / 100 };
    });
    const cleanedParts = parts.map((part) => {
      if (!part || typeof part !== 'object' || Array.isArray(part)) {
        throw ApiError.badRequest('Estimate parts must be valid objects');
      }
      const name = String(part.name || '').trim();
      const quantity = Number(part.quantity);
      const unitCost = Number(part.unitCost);
      if (!name || name.length > 160) throw ApiError.badRequest('Every estimate part needs a valid name');
      if (SERVICE_CENTRE_PARTS.some((blocked) => name.toLowerCase().includes(blocked))) {
        throw ApiError.badRequest(`${name} must be handled at the service centre`);
      }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
        throw ApiError.badRequest('Part quantities must be whole numbers between 1 and 1000');
      }
      if (!Number.isFinite(unitCost) || unitCost < 0 || unitCost > 1000000) {
        throw ApiError.badRequest('Enter a valid part unit cost');
      }
      return {
        name,
        quantity,
        unitCost: Math.round(unitCost * 100) / 100,
        lineTotal: Math.round(quantity * unitCost * 100) / 100,
      };
    });
    const partsTotal = Math.round(cleanedParts.reduce((sum, part) => sum + part.lineTotal, 0) * 100) / 100;
    const materialPhoto = String(materialPhotoRef || '').trim();
    const materialBill = String(materialBillRef || '').trim();
    if (cleanedParts.length && (!materialPhoto || !materialBill)) {
      throw ApiError.badRequest('Upload a material photo and bill before sending a parts estimate');
    }
    const prioritySurcharge = Number(job.priority_surcharge || 0);
    const cancellationRecoveryAmount = Number(job.cancellation_recovery_amount || 0);
    const estimate = calculateServiceEstimate(
      charge,
      partsTotal,
      prioritySurcharge,
      visitCharge,
      cleanedAdditionalCharges,
    );
    if (estimate.totalAmount <= 0) throw ApiError.badRequest('The estimate total must be greater than zero');

    const quote = await db.transaction(async (handle) => {
      const lockedJob = await handle.get('SELECT * FROM `jobs` WHERE `id` = ? FOR UPDATE', [job.id]);
      if (!lockedJob || String(lockedJob.assigned_partner_id) !== String(user.id)) {
        throw ApiError.forbidden('You are not assigned to this job');
      }
      if (lockedJob.status !== 'in_progress' || lockedJob.stage !== 'diagnosed') {
        throw ApiError.conflict('This job is no longer ready for an estimate');
      }
      const latest = await JobQuoteModel.findLatestByJob(job.id, handle);
      if (latest && latest.status === 'pending_customer') {
        throw ApiError.conflict('The customer already has an estimate awaiting review');
      }
      if (latest && latest.status === 'approved') {
        throw ApiError.conflict('The customer has already approved an estimate');
      }
      return JobQuoteModel.create({
        jobId: job.id,
        revision: latest ? Number(latest.revision) + 1 : 1,
        serviceCharge: Math.round(charge * 100) / 100,
        diagnosisCharge: Math.round(visitCharge * 100) / 100,
        additionalCharges: cleanedAdditionalCharges,
        partsTotal,
        prioritySurcharge,
        cancellationRecoveryAmount,
        totalAmount: estimate.subtotal + cancellationRecoveryAmount,
        gstRate: estimate.gstRate,
        gstAmount: estimate.gstAmount,
        parts: cleanedParts,
        materialPhotoRef: materialPhoto || null,
        materialBillRef: materialBill || null,
        status: 'pending_customer',
        submittedBy: user.id,
      }, handle);
    });
    return { quote: JobQuoteModel.toApi(quote) };
  },

  async requestCompletionOtp(user, jobId, req) {
    const job = await this.assertAssigned(user, jobId);
    if (!ServiceRequestSyncModel.isRequestReference(job.reference_id)) {
      throw ApiError.badRequest('This legacy job does not use customer-delivered sign-off codes');
    }
    if (job.status !== 'in_progress' || job.stage !== 'photos_done') {
      throw ApiError.conflict('Save the required work photos before requesting customer sign-off');
    }
    const payment = await servicePaymentService.getPartnerPaymentStatus(user, job.id);
    if (payment.status !== 'paid') {
      throw ApiError.conflict(
        'Wait for the customer to pay the approved service amount before requesting sign-off',
      );
    }
    const identifier = job.customer_phone || job.customer_email;
    if (!identifier) throw ApiError.badRequest('No customer phone number or email is available');
    const channel = job.customer_phone ? 'sms' : 'email';
    const result = await customerOtpService.sendOtp({
      identifier,
      channel,
      purpose: customerOtpService.serviceCompletionPurpose(job.reference_id),
      req,
    });
    if (result.devOtp) {
      const request = await ServiceRequestSyncModel.findRequestByReference(job.reference_id);
      if (request) {
        await auditModel.create({
          userId: job.customer_user_id,
          companyId: request.company_id,
          action: 'customer.service.signoff_otp',
          entityType: 'service_request',
          entityId: request.id,
          description: 'Your customer sign-off OTP is ready.',
          metadata: {
            signoffCode: result.devOtp,
            requestNumber: job.reference_id,
          },
        });
      }
    }
    return { ...result, deliveryChannel: channel };
  },

  /** Step 4 - before / after photos. */
  async savePhotos(user, jobId, { photos = [] } = {}) {
    const job = await this.assertAssigned(user, jobId);
    const isLinkedRequest = ServiceRequestSyncModel.isRequestReference(job.reference_id);
    const quote = isLinkedRequest
      ? JobQuoteModel.toApi(await JobQuoteModel.findLatestByJob(job.id))
      : null;
    const canSkipParts = job.stage === 'diagnosed'
      && (!isLinkedRequest || (quote && quote.status === 'approved'));
    if (job.stage !== 'parts_used' && job.stage !== 'photos_done' && !canSkipParts) {
      throw ApiError.conflict(
        isLinkedRequest && (!quote || quote.status !== 'approved')
          ? 'Wait for the customer to approve the estimate before saving photos'
          : 'Save the diagnosis before saving completion photos',
      );
    }
    if (!Array.isArray(photos) || !photos.length) {
      throw ApiError.badRequest('At least one photo is required');
    }

    const types = photos.map((photo) => String(photo.type || '').toLowerCase());
    if (!types.includes('before') || !types.includes('after')) {
      throw ApiError.badRequest('Both a before and an after photo are required');
    }
    if (quote && Array.isArray(quote.parts) && quote.parts.length && !types.includes('material')) {
      throw ApiError.badRequest('Upload a material photo with the bill before completing photos');
    }

    const existing = await PhotoModel.findByJob(job.id);
    for (const photo of existing) {
      await PhotoModel.deleteById(photo.id);
    }
    for (const photo of photos) {
      await PhotoModel.create({
        jobId: job.id,
        photoType: String(photo.type || '').toLowerCase(),
        fileName: photo.fileName || photo.type,
        fileRef: photo.fileRef || '',
      });
    }

    await this.updateStep(job.id, 4, { status: 'done', completedAt: nowIso() });
    await this.advanceStage(job, 'photos_done', user.id, 'Photos uploaded');

    return { photoCount: photos.length };
  },


  /**
   * Step 5 - completion & sign-off.  Requires the checklist, a customer OTP
   * and a previously saved diagnosis.  Produces the bill and the earnings.
   */
  async completeJob(user, jobId, { customerOtp, checklist = [], partsTotal } = {}, req) {
    const job = await this.assertAssigned(user, jobId);

    if (job.status === 'completed') {
      throw ApiError.conflict('This job is already completed');
    }
    if (job.stage !== 'photos_done') {
      throw ApiError.conflict('Save both before and after photos before completing the job');
    }
    const submittedOtp = String(customerOtp || '');
    const linkedRequest = ServiceRequestSyncModel.isRequestReference(job.reference_id);
    if (linkedRequest) {
      if (!/^\d{6}$/.test(submittedOtp)) throw ApiError.badRequest('Enter the six-digit customer OTP');
    } else {
      const expectedOtp = String(job.customer_otp || '');
      if (!/^\d{4,6}$/.test(expectedOtp)) {
        throw ApiError.conflict('Customer sign-off OTP is not configured for this job');
      }
      if (
        !/^\d{4,6}$/.test(submittedOtp) ||
        submittedOtp.length !== expectedOtp.length ||
        !crypto.timingSafeEqual(Buffer.from(submittedOtp), Buffer.from(expectedOtp))
      ) {
        throw ApiError.badRequest('Customer OTP is invalid');
      }
    }
    if (partsTotal !== undefined) {
      throw ApiError.badRequest('Parts total is calculated from the parts recorded for this job');
    }

    const requiredChecks = ['work_completed', 'customer_satisfied', 'site_cleaned'];
    const missing = requiredChecks.filter(
      (check) => !checklist.some((item) => item.id === check && item.checked)
    );
    if (missing.length) {
      throw ApiError.badRequest(`Checklist incomplete: ${missing.join(', ')}`);
    }

    const steps = await WorkflowStepModel.findByJob(job.id);
    const diagnosisStep = steps.find((step) => step.step_number === 2);
    if (!diagnosisStep || diagnosisStep.status !== 'done') {
      throw ApiError.conflict('Save the diagnosis before completing the job');
    }
    const photos = await PhotoModel.findByJob(job.id);
    const photoTypes = photos.map((photo) => String(photo.photo_type || '').toLowerCase());
    if (!photoTypes.includes('before') || !photoTypes.includes('after')) {
      throw ApiError.badRequest('Both a before and an after photo are required');
    }

    const parts = await PartModel.findByJob(job.id);
    const computedPartsTotal = parts.reduce((sum, part) => sum + Number(part.line_total || 0), 0);
    const serviceCharge = Number(job.service_charge || 0);
    const prioritySurcharge = Number(job.priority_surcharge || 0);
    const serviceSubtotal = serviceCharge + computedPartsTotal + prioritySurcharge;
    const cancellationRecoveryAmount = Number(job.cancellation_recovery_amount || 0);
    const gstAmount = Number(job.service_gst_amount || 0);
    const totalBill = serviceSubtotal + cancellationRecoveryAmount + gstAmount;

    if (linkedRequest) {
      const payment = await servicePaymentService.getPartnerPaymentStatus(user, job.id);
      if (payment.status !== 'paid' || Math.round(Number(payment.amount) * 100) !== Math.round(totalBill * 100)) {
        throw ApiError.conflict(
          'The approved service amount must be paid before customer sign-off',
        );
      }
      await customerOtpService.verifyOtp({
        identifier: job.customer_phone || job.customer_email,
        purpose: customerOtpService.serviceCompletionPurpose(job.reference_id),
        otp: submittedOtp,
        req,
      });
    }

    const commission = Math.round(serviceSubtotal * PLATFORM_COMMISSION_RATE * 100) / 100;
    const payout = Math.round((serviceSubtotal - commission) * 100) / 100;

    await db.transaction(async (handle) => {
      const result = await handle.run(
        `UPDATE \`jobs\`
            SET \`status\` = 'completed',
                \`stage\` = 'completed',
                \`checklist\` = ?,
                \`total_bill\` = ?,
                \`parts_total\` = ?,
                \`payout_amount\` = ?,
                \`completed_at\` = ?,
                \`warranty_until\` = ?,
                \`updated_at\` = ?
          WHERE \`id\` = ? AND \`assigned_partner_id\` = ? AND \`status\` != 'completed'`,
        [
          JSON.stringify(checklist),
          totalBill,
          computedPartsTotal,
          payout,
          nowIso(),
          new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          nowIso(),
          job.id,
          user.id,
        ]
      );
      if (!result.affectedRows) {
        throw ApiError.conflict('This job could not be completed');
      }

      await handle.run(
        `UPDATE \`users\`
            SET \`is_busy\` = 0,
                \`jobs_completed\` = \`jobs_completed\` + 1,
                \`updated_at\` = ?
          WHERE \`id\` = ?`,
        [nowIso(), user.id]
      );

      await handle.run(
        'DELETE FROM `job_live_locations` WHERE `job_id` = ?',
        [job.id]
      );

      await handle.run(
        `INSERT INTO \`earnings\`
           (\`partner_id\`, \`job_id\`, \`source\`, \`gross_amount\`, \`commission\`,
            \`deductions\`, \`net_amount\`, \`status\`, \`created_at\`)
         VALUES (?, ?, 'service', ?, ?, ?, ?, 'pending', ?)`,
        [user.id, job.id, serviceSubtotal + gstAmount, commission, gstAmount, payout, nowIso()]
      );
      await this.updateStep(job.id, 5, { status: 'done', completedAt: nowIso() }, handle);
      await StageHistoryModel.create({
        jobId: job.id,
        fromStage: job.stage,
        toStage: 'completed',
        actorId: user.id,
        note: 'Job completed and signed off',
      }, handle);
      await ServiceRequestSyncModel.transitionByReference(job.reference_id, {
        fromStatuses: ['in_progress'],
        toStatus: 'completed',
        note: 'The service partner completed the work and customer sign-off.',
      }, handle);
    });

    await NotificationModel.create({
      partnerId: user.id,
      jobId: job.id,
      type: 'job_completed',
      title: `Job ${job.reference_id} completed`,
      body: `Payout ${payout.toFixed(2)} for ${job.title}`,
    });

    await AuditLogModel.create({
      actorId: user.id,
      entity: 'job',
      entityId: job.id,
      action: 'completed',
      beforeState: { status: job.status, stage: job.stage },
      afterState: { status: 'completed', totalBill, payout },
    });

    const updated = await JobModel.findById(job.id);
    return {
      jobId: job.id,
      referenceId: job.reference_id,
      status: 'completed',
      totalBill,
      partsTotal: computedPartsTotal,
      commission,
      payoutAmount: payout,
    };
  },

  async customerPaymentStatus(user, jobId) {
    const job = await this.assertAssigned(user, jobId);
    if (!ServiceRequestSyncModel.isRequestReference(job.reference_id)) {
      throw ApiError.badRequest('Customer payment status is only available for Quick Service jobs');
    }
    return servicePaymentService.getPartnerPaymentStatus(user, job.id);
  },

  async completeDemoCustomerPayment(user, jobId) {
    const job = await this.assertAssigned(user, jobId);
    if (!ServiceRequestSyncModel.isRequestReference(job.reference_id)) {
      throw ApiError.badRequest('Demo customer payment is only available for Quick Service jobs');
    }
    if (job.status !== 'in_progress' || job.stage !== 'photos_done') {
      throw ApiError.conflict('Complete the work photo step before simulating customer payment');
    }
    return servicePaymentService.completePartnerDemoPayment(user, job.id);
  },
};

module.exports = WorkflowService;
