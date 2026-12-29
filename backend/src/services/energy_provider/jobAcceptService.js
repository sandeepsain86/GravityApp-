/**
 * Job acceptance / decline service.
 *
 * Acceptance is a transaction:
 *  1. lock the partner into "busy" so no second job can be assigned
 *  2. claim the job with a conditional UPDATE (`status = 'open'`)
 *  3. seed the five step field workflow
 *  4. write stage history, partner response and audit log
 *
 * Because step 2 is a conditional UPDATE, exactly one partner wins a job even
 * if several accept it simultaneously - the losers see affectedRows === 0.
 */

const { db, nowIso } = require('../../db/energy_provider/index');
const JobModel = require('../../models/energy_provider/JobModel');
const JobCoreService = require('./jobCoreService');
const { PartnerResponseModel, NotificationModel, AuditLogModel } =
  require('../../models/energy_provider/MarketplaceModels');
const { ApiError, maskPhone } = require('../../utils/energy_provider/apiError');
const { FIELD_WORKFLOW_STEPS } = require('../../utils/energy_provider/constants');
const ServiceRequestSyncModel = require('../../models/energy_provider/ServiceRequestSyncModel');
const {
  LOCATION_FRESHNESS_MS,
  distanceKm,
  isWithinDispatchRadius,
  validCoordinate,
} = require('./serviceOfferDispatch');

const TRIP_LOCATION_FRESHNESS_MS = 2 * 60 * 1000;
const MAX_TRIP_LOCATION_ACCURACY_M = 100;

function acceptedTripOrigin(location) {
  const updatedAt = new Date(location && location.location_updated_at).getTime();
  const age = Date.now() - updatedAt;
  const accuracy = Number(location && location.location_accuracy_m);
  const latitude = Number(location && location.current_latitude);
  const longitude = Number(location && location.current_longitude);
  const available = Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180
    && Number.isFinite(age) && age >= 0 && age <= TRIP_LOCATION_FRESHNESS_MS
    && Number.isFinite(accuracy) && accuracy > 0 && accuracy <= MAX_TRIP_LOCATION_ACCURACY_M;
  return available ? { latitude, longitude, accuracy } : null;
}

const JobAcceptService = {
  /** Accept a job for the authenticated partner. */
  async acceptJob(user, jobId) {
    const job = await JobModel.findById(jobId);
    if (!job) throw ApiError.notFound('Job not found');
    if (job.job_type === 'delivery') {
      throw ApiError.badRequest('Use the delivery acceptance workflow for delivery jobs');
    }
    if (job.status !== 'open') {
      throw ApiError.conflict('This job has already been taken');
    }
    if (job.target_role !== user.role) {
      throw ApiError.forbidden('This job is not published to your marketplace');
    }
    if (!user.is_online) {
      throw ApiError.badRequest('Go online to accept jobs');
    }
    if (user.is_busy) {
      throw ApiError.conflict('You already have an active job. Complete it first.');
    }
    if (job.job_type === 'service') {
      const responses = await PartnerResponseModel.findByJob(job.id);
      const activeOffer = responses.find((row) =>
        String(row.partner_id) === String(user.id)
        && row.response === 'offered'
        && new Date(row.offer_expires_at).getTime() > Date.now()
      );
      if (!activeOffer) {
        throw ApiError.conflict('This offer is no longer assigned to you or has expired');
      }
    }
    const eligibleJobs = await JobCoreService.listOpenJobs(user);
    const eligibleJob = eligibleJobs.find((eligible) => String(eligible.id) === String(job.id));
    if (!eligibleJob) {
      throw ApiError.forbidden('This job does not match your approved expertise or service area');
    }

    const firstStage = (JobModel.STAGE_FLOWS[job.job_type] || JobModel.STAGE_FLOWS.service)[0];

    await db.transaction(async (handle) => {
        if (!await JobModel.lockOpenJob(job.id, handle)) {
          throw ApiError.conflict('This job has already been taken');
        }

        const partnerLocation = job.job_type === 'service'
          ? await handle.get(
            `SELECT current_latitude, current_longitude, location_accuracy_m, location_updated_at,
                    travel_radius_km
             FROM \`users\` WHERE \`id\` = ?`,
            [user.id],
          )
          : null;
        if (job.job_type === 'service') {
          const hasValidJobCoordinate = validCoordinate(job.latitude, job.longitude);
          const updatedAt = new Date(partnerLocation && partnerLocation.location_updated_at).getTime();
          const age = Date.now() - updatedAt;
          const accuracy = Number(partnerLocation && partnerLocation.location_accuracy_m);
          const freshEnough = hasValidJobCoordinate
            && Number.isFinite(age) && age >= 0 && age <= LOCATION_FRESHNESS_MS
            && (Number.isNaN(accuracy) || accuracy <= 200);
          const distance = hasValidJobCoordinate && partnerLocation
            ? distanceKm(
              Number(job.latitude),
              Number(job.longitude),
              Number(partnerLocation.current_latitude),
              Number(partnerLocation.current_longitude),
            )
            : null;
          console.log('[accept]', {
            jobId: job.id,
            partnerId: user.id,
            siteLatitude: job.latitude,
            siteLongitude: job.longitude,
            partnerLatitude: partnerLocation && partnerLocation.current_latitude,
            partnerLongitude: partnerLocation && partnerLocation.current_longitude,
            distanceKm: distance == null || !Number.isFinite(distance) ? null : Math.round(distance * 10) / 10,
            status: job.status,
          });
          if (hasValidJobCoordinate && (!freshEnough || !isWithinDispatchRadius({
            ...partnerLocation,
            travel_radius_km: partnerLocation.travel_radius_km != null
              ? partnerLocation.travel_radius_km
              : user.travel_radius_km,
            service_areas: user.service_areas,
          }, job))) {
            throw ApiError.conflict('You are too far from the service address, or your GPS is not recent enough, to accept this job.');
          }
        }
        const tripOrigin = acceptedTripOrigin(partnerLocation);
        const tripTrackingStatus = job.job_type !== 'service'
          ? 'not_started'
          : tripOrigin ? 'tracking' : 'awaiting_location';
        const busy = await handle.run(
          `UPDATE \`users\`
              SET \`is_busy\` = 1,
                  \`current_latitude\` = NULL,
                  \`current_longitude\` = NULL,
                  \`location_accuracy_m\` = NULL,
                  \`location_updated_at\` = NULL,
                  \`updated_at\` = ?
            WHERE \`id\` = ? AND \`is_busy\` = 0 AND \`is_online\` = 1
              AND \`role\` = ? AND \`status\` = 'approved'`,
          [nowIso(), user.id, job.target_role]
        );
        if (!busy.affectedRows) {
          throw ApiError.conflict('You already have an active job. Complete it first.');
        }

        const assignedAt = nowIso();
        const result = await handle.run(
          `UPDATE \`jobs\`
              SET \`status\` = 'accepted',
                  \`assigned_partner_id\` = ?,
                  \`stage\` = ?,
                  \`assigned_at\` = ?,
                  \`trip_start_latitude\` = ?,
                  \`trip_start_longitude\` = ?,
                  \`trip_last_latitude\` = ?,
                  \`trip_last_longitude\` = ?,
                  \`trip_distance_km\` = 0,
                  \`trip_tracking_status\` = ?,
                  \`trip_tracking_quality\` = ?,
                  \`trip_tracking_accuracy_m\` = ?,
                  \`trip_tracking_gap_detected\` = 0,
                  \`trip_tracking_started_at\` = ?,
                  \`trip_tracking_updated_at\` = ?,
                  \`trip_tracking_stopped_at\` = NULL,
                  \`trip_fee_amount\` = 0,
                  \`trip_fee_status\` = 'not_calculated',
                  \`updated_at\` = ?
            WHERE \`id\` = ? AND \`status\` = 'open' AND \`assigned_partner_id\` IS NULL`,
          [
            user.id,
            firstStage,
            assignedAt,
            tripOrigin ? tripOrigin.latitude : null,
            tripOrigin ? tripOrigin.longitude : null,
            tripOrigin ? tripOrigin.latitude : null,
            tripOrigin ? tripOrigin.longitude : null,
            tripTrackingStatus,
            tripOrigin ? 'verified' : 'unverified',
            tripOrigin ? tripOrigin.accuracy : null,
            assignedAt,
            tripOrigin ? assignedAt : null,
            assignedAt,
            job.id,
          ]
        );
        if (!result.affectedRows) {
          throw ApiError.conflict('This job has already been taken');
        }

        if (job.job_type === 'service') {
          await ServiceRequestSyncModel.transitionByReference(job.reference_id, {
            fromStatuses: ['searching'],
            toStatus: 'assigned',
            assignedEngineerName: user.name || user.full_name || user.mobile || 'Service partner',
            note: 'A service partner accepted the request.',
          }, handle);
        }

        // Seed the five step field workflow for service style jobs.
        if (job.job_type === 'service') {
          for (const step of FIELD_WORKFLOW_STEPS) {
            await handle.run(
              `INSERT INTO \`job_workflow_steps\`
                 (\`job_id\`, \`step_number\`, \`step_key\`, \`status\`, \`created_at\`, \`updated_at\`)
               VALUES (?, ?, ?, 'pending', ?, ?)`,
              [job.id, step.stepNumber, step.stepKey, nowIso(), nowIso()]
            );
          }
        }

        await handle.run(
          `INSERT INTO \`job_stage_history\`
             (\`job_id\`, \`from_stage\`, \`to_stage\`, \`actor_id\`, \`note\`, \`created_at\`)
           VALUES (?, NULL, ?, ?, ?, ?)`,
          [job.id, firstStage, user.id, 'Job accepted by partner', nowIso()]
        );

        // Keep the unique response row in sync with this accepted job.
        await handle.run(
          db.driver === 'postgres'
            ? `INSERT INTO job_partner_responses (job_id, partner_id, response, created_at)
               VALUES (?, ?, 'accepted', ?)
               ON CONFLICT (job_id, partner_id) DO UPDATE SET response = 'accepted', decline_reason = NULL, offer_expires_at = NULL, created_at = EXCLUDED.created_at`
            : db.driver === 'mysql'
              ? `INSERT INTO job_partner_responses (job_id, partner_id, response, created_at)
                 VALUES (?, ?, 'accepted', ?)
                 ON DUPLICATE KEY UPDATE response = 'accepted', decline_reason = NULL, offer_expires_at = NULL, created_at = VALUES(created_at)`
              : `INSERT INTO job_partner_responses (job_id, partner_id, response, created_at)
                 VALUES (?, ?, 'accepted', ?)
                 ON CONFLICT(job_id, partner_id) DO UPDATE SET response = 'accepted', decline_reason = NULL, offer_expires_at = NULL, created_at = excluded.created_at`,
          [job.id, user.id, nowIso()]
        );
    });

    await NotificationModel.create({
      partnerId: user.id,
      jobId: job.id,
      type: 'job_accepted',
      title: `Job ${job.reference_id} accepted`,
      body: job.title,
    });

    await AuditLogModel.create({
      actorId: user.id,
      entity: 'job',
      entityId: job.id,
      action: 'accepted',
      beforeState: { status: 'open' },
      afterState: { status: 'accepted', assignedPartnerId: user.id },
    });

    const updated = await JobModel.findById(job.id);
    return {
      ...JobModel.toApi(updated, { includePii: true }),
      customerPhoneMasked: maskPhone(updated.customer_phone),
    };
  },

  /** Decline an open job so it is hidden from this partner's feed. */
  async declineJob(user, jobId, { reason } = {}) {
    const job = await JobModel.findById(jobId);
    if (!job) throw ApiError.notFound('Job not found');
    if (job.target_role !== user.role) {
      throw ApiError.forbidden('This job is not published to your marketplace');
    }
    const eligibleJobs = await JobCoreService.listOpenJobs(user);
    if (!eligibleJobs.some((eligible) => String(eligible.id) === String(job.id))) {
      throw ApiError.forbidden('This job does not match your approved expertise or service area');
    }

    await db.transaction(async (handle) => {
      if (!await JobModel.lockOpenJob(job.id, handle)) {
        throw ApiError.conflict('This job is no longer open');
      }
      const responses = await PartnerResponseModel.findByJob(job.id, handle);
      const existing = responses.find((row) => String(row.partner_id) === String(user.id));
      if (existing) {
        await PartnerResponseModel.updateById(existing.id, {
          response: 'declined',
          declineReason: reason || existing.decline_reason,
          offerExpiresAt: null,
        }, handle);
      } else {
        await PartnerResponseModel.create({
          jobId: job.id,
          partnerId: user.id,
          response: 'declined',
          declineReason: reason || '',
        }, handle);
      }
    });

    await AuditLogModel.create({
      actorId: user.id,
      entity: 'job',
      entityId: job.id,
      action: 'declined',
      afterState: { reason: reason || '' },
    });

    return { jobId: job.id, referenceId: job.reference_id, response: 'declined' };
  },
};

module.exports = JobAcceptService;
