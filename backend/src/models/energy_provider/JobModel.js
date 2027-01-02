const { db, nowIso } = require('../../db/energy_provider/index');
const { insertInto, updateTable, parseJson } = require('./helpers');
const { presentTripEstimate } = require('../../services/energy_provider/tripFees');

const TABLE = 'jobs';
const JOB_COLUMNS = `id, reference_id, job_type, target_role, title, description, category, equipment,
  equipment_model, brand, issue_tags, urgency, customer_name, customer_company, customer_phone,
  customer_email, customer_user_id, site_address, site_area, latitude, longitude,
  trip_start_latitude, trip_start_longitude, trip_last_latitude, trip_last_longitude,
  trip_distance_km, trip_tracking_status, trip_tracking_quality, trip_tracking_accuracy_m,
  trip_tracking_gap_detected, trip_tracking_started_at, trip_tracking_updated_at, trip_tracking_stopped_at,
  trip_fee_amount, trip_fee_status, checked_in_latitude, checked_in_longitude, checked_in_accuracy_m,
  checked_in_at, cancellation_previous_stage, start_otp_verified_at, start_otp_latitude, start_otp_longitude,
  start_otp_accuracy_m, customer_unreachable_at, customer_unreachable_latitude, customer_unreachable_longitude,
  customer_unreachable_accuracy_m, preferred_partner_id, parent_job_id, booking_kind, warranty_until,
  distance_km, estimated_drive_minutes, base_pay, service_charge, priority_surcharge,
  cancellation_recovery_amount, service_gst_amount, status, stage, assigned_partner_id, assigned_at,
  scheduled_at, estimated_duration_hours, schedule_revision, schedule_status, work_paused_at, pause_reason,
  sla_due_at, sla_paused, repair_center_recommended, customer_otp, checklist, total_bill, parts_total,
  payout_amount, completed_at, created_at, updated_at`;

/** Stage machines per job type (documented in db/schema.js). */
const STAGE_FLOWS = {
  service: ['accepted', 'checked_in', 'diagnosed', 'parts_used', 'photos_done', 'completed'],
  repair: ['received', 'diagnosing', 'repairing', 'ready', 'dispatched'],
  panel: ['received', 'design_quote', 'fabricating', 'qc', 'dispatched'],
  delivery: ['pickup', 'to_workshop', 'delivered'],
};

const JobModel = {
  TABLE,
  STAGE_FLOWS,

  findById: async (id, handle = db) =>
    handle.get(`SELECT ${JOB_COLUMNS} FROM \`${TABLE}\` WHERE \`id\` = ?`, [id]),

  findByReference: async (referenceId, handle = db) =>
    handle.get(`SELECT ${JOB_COLUMNS} FROM \`${TABLE}\` WHERE \`reference_id\` = ?`, [referenceId]),

  lockOpenJob: async (id, handle = db) =>
    handle.get(
      `SELECT ${JOB_COLUMNS} FROM \`${TABLE}\` WHERE \`id\` = ? AND \`status\` = 'open'${db.driver === 'sqlite' ? '' : ' FOR UPDATE'}`,
      [id]
    ),

  lockOpenServiceJob: async (id, handle = db) =>
    handle.get(
      `SELECT ${JOB_COLUMNS} FROM \`${TABLE}\`
        WHERE \`id\` = ? AND \`job_type\` = 'service'
          AND \`target_role\` = 'service_partner' AND \`status\` = 'open'${db.driver === 'sqlite' ? '' : ' FOR UPDATE'}`,
      [id]
    ),

  lockAssignedServiceJob: async (id, partnerId, handle = db) =>
    handle.get(
      `SELECT ${JOB_COLUMNS} FROM \`${TABLE}\`
        WHERE \`id\` = ? AND \`job_type\` = 'service'
          AND \`assigned_partner_id\` = ? AND \`status\` = 'accepted'
          AND \`stage\` = 'accepted'${db.driver === 'sqlite' ? '' : ' FOR UPDATE'}`,
      [id, partnerId]
    ),

  findAll: async (handle = db) => handle.query(`SELECT ${JOB_COLUMNS} FROM \`${TABLE}\` ORDER BY \`id\` DESC LIMIT 100`),

  /** Open jobs published to a marketplace; partner expertise is filtered per account in the service. */
  findOpenForRole: async (role, handle = db) =>
    handle.query(
      `SELECT ${JOB_COLUMNS} FROM \`${TABLE}\`
        WHERE \`target_role\` = ? AND \`status\` = 'open'
        ORDER BY \`id\` DESC
        LIMIT 100`,
      [role]
    ),

  findOpenServiceJobs: async (role, handle = db) =>
    handle.query(
      `SELECT ${JOB_COLUMNS} FROM \`${TABLE}\`
        WHERE \`target_role\` = ? AND \`status\` = 'open' AND \`job_type\` = 'service'
        ORDER BY \`id\` DESC
        LIMIT 100`,
      [role]
    ),

  findActiveScheduled: async (handle = db) =>
    handle.query(
      `SELECT id, assigned_partner_id, scheduled_at, status
         FROM \`${TABLE}\`
        WHERE \`assigned_partner_id\` IS NOT NULL
          AND \`status\` IN ('accepted', 'in_progress')
          AND \`scheduled_at\` IS NOT NULL
        ORDER BY \`id\` DESC
        LIMIT 500`,
    ),

  findOpenDelivery: async (handle = db) =>
    handle.query(
      `SELECT ${JOB_COLUMNS} FROM \`${TABLE}\` WHERE \`target_role\` = 'delivery_partner' AND \`status\` = 'open' ORDER BY \`id\` LIMIT 100`
    ),

  findAssignedTo: async (partnerId, handle = db) =>
    handle.query(
      `SELECT ${JOB_COLUMNS} FROM \`${TABLE}\` WHERE \`assigned_partner_id\` = ? ORDER BY \`id\` DESC LIMIT 50`,
      [partnerId]
    ),

  findActiveForPartner: async (partnerId, handle = db) =>
    handle.query(
      `SELECT ${JOB_COLUMNS} FROM \`${TABLE}\`
        WHERE \`assigned_partner_id\` = ?
          AND \`status\` IN ('accepted', 'in_progress')
        ORDER BY CASE WHEN \`scheduled_at\` IS NULL THEN 1 ELSE 0 END, \`scheduled_at\`, \`created_at\`, \`id\`
        LIMIT 20`,
      [partnerId]
    ),

  findCompletedForPartner: async (partnerId, handle = db) =>
    handle.query(
      `SELECT ${JOB_COLUMNS} FROM \`${TABLE}\` WHERE \`assigned_partner_id\` = ? AND \`status\` = 'completed' ORDER BY \`id\` DESC LIMIT 20`,
      [partnerId]
    ),

  create: async (jobData, handle = db) => {
    const id = await insertInto(
      TABLE,
      {
        reference_id: jobData.referenceId,
        job_type: jobData.jobType,
        target_role: jobData.targetRole,
        title: jobData.title,
        description: jobData.description || '',
        category: jobData.category || '',
        equipment: jobData.equipment || '',
        equipment_model: jobData.equipmentModel || '',
        brand: jobData.brand || '',
        issue_tags: jobData.issueTags || [],
        urgency: jobData.urgency || 'medium',
        customer_name: jobData.customerName || '',
        customer_company: jobData.customerCompany || '',
        customer_phone: jobData.customerPhone || '',
        customer_email: jobData.customerEmail || '',
        customer_user_id: jobData.customerUserId || null,
        customer_otp: jobData.customerOtp || null,
        site_address: jobData.siteAddress || '',
        site_area: jobData.siteArea || '',
        latitude: jobData.latitude ?? null,
        longitude: jobData.longitude ?? null,
        distance_km: jobData.distanceKm || 0,
        estimated_drive_minutes: jobData.estimatedDriveMinutes || 0,
        base_pay: jobData.basePay || 0,
        service_charge: jobData.serviceCharge || 0,
        priority_surcharge: jobData.prioritySurcharge || 0,
        status: jobData.status || 'open',
        stage: jobData.stage || null,
        scheduled_at: jobData.scheduledAt || null,
        sla_due_at: jobData.slaDueAt || null,
        preferred_partner_id: jobData.preferredPartnerId || null,
        parent_job_id: jobData.parentJobId || null,
        booking_kind: jobData.bookingKind || 'standard',
        created_at: nowIso(),
        updated_at: nowIso(),
      },
      handle
    );
    return JobModel.findById(id, handle);
  },

  updateById: async (id, updates, handle = db) => {
    await updateTable(TABLE, id, { ...updates, updated_at: nowIso() }, handle);
    return JobModel.findById(id, handle);
  },

  /**
   * Atomically claim an open job. The row-level busy lock ensures each partner
   * can accept only one active job; the conditional job update ensures exactly
   * one partner can claim a particular job.
   */
  claimOpenJob: async (id, partnerId, jobType = 'service', handle = db) => {
    const firstStage = (STAGE_FLOWS[jobType] || STAGE_FLOWS.service)[0];
    const assignedAt = nowIso();
    const result = await handle.run(
      `UPDATE \`${TABLE}\`
          SET \`status\` = 'accepted',
              \`assigned_partner_id\` = ?,
              \`stage\` = ?,
              \`assigned_at\` = ?,
              \`updated_at\` = ?
        WHERE \`id\` = ? AND \`status\` = 'open' AND \`assigned_partner_id\` IS NULL`,
      [partnerId, firstStage, assignedAt, assignedAt, id]
    );
    return result.affectedRows > 0;
  },

  deleteById: async (id, handle = db) => {
    const result = await handle.run(`DELETE FROM \`${TABLE}\` WHERE \`id\` = ?`, [id]);
    return result.affectedRows > 0;
  },

  toApi: (row, { includePii = true, includeCustomerPhone = false } = {}) => {
    if (!row) return null;
    const api = {
      id: row.id,
      referenceId: row.reference_id,
      jobType: row.job_type,
      targetRole: row.target_role,
      title: row.title,
      description: row.description,
      category: row.category,
      equipment: row.equipment,
      equipmentModel: row.equipment_model,
      brand: row.brand,
      issueTags: parseJson(row.issue_tags, []),
      trip: presentTripEstimate(row),
      urgency: row.urgency,
      customerCompany: row.customer_company,
      siteArea: row.site_area,
      siteAddress: row.site_address,
      distanceKm: row.distance_km,
      estimatedDriveMinutes: row.estimated_drive_minutes,
      basePay: row.base_pay,
      serviceCharge: row.service_charge,
      prioritySurcharge: Number(row.priority_surcharge || 0),
      cancellationRecoveryAmount: Number(row.cancellation_recovery_amount || 0),
      status: row.status,
      stage: row.stage,
      assignedPartnerId: row.assigned_partner_id,
      assignedAt: row.assigned_at || null,
      checkedInAt: row.checked_in_at || null,
      startOtpVerifiedAt: row.start_otp_verified_at || null,
      customerUnreachableAt: row.customer_unreachable_at || null,
      preferredPartnerId: row.preferred_partner_id || null,
      parentJobId: row.parent_job_id || null,
      bookingKind: row.booking_kind || 'standard',
      warrantyUntil: row.warranty_until || null,
      checkInLocation: row.checked_in_latitude == null || row.checked_in_longitude == null
        ? null
        : {
          latitude: Number(row.checked_in_latitude),
          longitude: Number(row.checked_in_longitude),
          accuracyM: row.checked_in_accuracy_m == null ? null : Number(row.checked_in_accuracy_m),
        },
      scheduledAt: row.scheduled_at || null,
      slaDueAt: row.sla_due_at,
      slaPaused: !!row.sla_paused,
      repairCenterRecommended: !!row.repair_center_recommended,
      checklist: parseJson(row.checklist, null),
      totalBill: row.total_bill,
      partsTotal: row.parts_total,
      payoutAmount: row.payout_amount,
      completedAt: row.completed_at,
      createdAt: row.created_at,
    };

    if (includePii) {
      api.customerName = row.customer_name;
      api.customerPhone = includeCustomerPhone ? row.customer_phone : null;
      api.siteLatitude = row.job_type === 'service' && row.latitude != null
        ? Number(row.latitude)
        : null;
      api.siteLongitude = row.job_type === 'service' && row.longitude != null
        ? Number(row.longitude)
        : null;
    } else {
      // Panel makers / workshop partners must not see customer contact details.
      api.customerName = 'Hidden';
      api.customerPhone = null;
    }

    return api;
  },
};

module.exports = JobModel;
