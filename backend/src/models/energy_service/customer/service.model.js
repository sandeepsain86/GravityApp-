const { db, addEq, addLike, selectPaged } = require('./query');
const AppError = require('../../../utils/energy_service/AppError');

const REQUEST_COLUMNS = `
  r.id, r.customer_id, r.company_id, r.site_id, r.category_id, r.request_number,
  r.status, r.priority, r.priority_level, r.priority_offer, r.requested_within_hours,
  r.preferred_date, r.preferred_time, r.assigned_engineer_name,
  r.assigned_at, r.submitted_at, r.cancelled_at, r.completed_at, r.created_at, r.updated_at,
  c.code AS category_code, c.name AS category_name,
  s.site_name, s.address AS site_address, s.city AS site_city, s.site_type,
  s.latitude AS site_latitude, s.longitude AS site_longitude,
  co.company_name,
  st.name AS status_label
`;

function lockSql(forUpdate) {
  return forUpdate ? ' FOR UPDATE OF r' : '';
}

async function listCategories(client) {
  const result = await db(client).query(
    `SELECT id, code, name, summary, intro, icon_key, sort_order, status
     FROM service_categories
     WHERE status = 'active'
     ORDER BY sort_order ASC, name ASC`,
  );
  return result.rows;
}

async function findCategory(id, client) {
  const result = await db(client).query(
    `SELECT id, code, name, summary, intro, icon_key, sort_order, status
     FROM service_categories
     WHERE id = $1 AND status = 'active'`,
    [id],
  );
  return result.rows[0] || null;
}

async function listSteps(categoryId, client) {
  const result = await db(client).query(
    `SELECT id, category_id, parent_option_id, follows_step_id, code, title, summary,
            step_kind, sort_order, status
     FROM service_steps
     WHERE category_id = $1 AND status = 'active'
     ORDER BY sort_order ASC, code ASC`,
    [categoryId],
  );
  return result.rows;
}

async function listOptions(stepIds, client) {
  if (!stepIds.length) return [];
  const result = await db(client).query(
    `SELECT id, step_id, code, name, summary, icon_key, sort_order, status, next_action, next_action_label
     FROM service_options
     WHERE step_id = ANY($1::uuid[]) AND status = 'active'
     ORDER BY sort_order ASC, name ASC`,
    [stepIds],
  );
  return result.rows;
}

async function listFields(stepIds, client) {
  if (!stepIds.length) return [];
  const result = await db(client).query(
    `SELECT id, step_id, field_key, label, field_type, required, placeholder, help_text, sort_order, status
     FROM service_form_fields
     WHERE step_id = ANY($1::uuid[]) AND status = 'active'
     ORDER BY sort_order ASC, label ASC`,
    [stepIds],
  );
  return result.rows;
}

async function listFieldOptions(fieldIds, client) {
  if (!fieldIds.length) return [];
  const result = await db(client).query(
    `SELECT id, field_id, value, label, summary, sort_order, status
     FROM service_field_options
     WHERE field_id = ANY($1::uuid[]) AND status = 'active'
     ORDER BY sort_order ASC, label ASC`,
    [fieldIds],
  );
  return result.rows;
}

async function listStatuses(client) {
  const result = await db(client).query(
    `SELECT code, name, sort_order
     FROM service_request_statuses
     ORDER BY sort_order ASC`,
  );
  return result.rows;
}

async function insertRequest(record, client) {
  const result = await db(client).query(
    `INSERT INTO service_requests (
       customer_id, company_id, site_id, category_id, request_number, status, priority,
       priority_level, priority_offer, requested_within_hours,
       preferred_date, preferred_time, submitted_at
     )
     VALUES (
       $1, $2, $3, $4,
       'QS-' || to_char(NOW() AT TIME ZONE 'UTC', 'YYYY') || '-' || lpad(nextval('service_request_number_seq')::text, 6, '0'),
       $5, $6, $7, $8, $9, $10, $11, NOW()
     )
     RETURNING id`,
    [
      record.customerId,
      record.companyId,
      record.siteId,
      record.categoryId,
      record.status,
      record.priority,
      record.priorityLevel,
      record.priorityOffer,
      record.requestedWithinHours,
      record.preferredDate,
      record.preferredTime,
    ],
  );
  return findRequest(result.rows[0].id, record.companyId, client);
}

async function insertMarketplaceJob(record, client) {
  const result = await db(client).query(
    `INSERT INTO energy_provider.jobs (
       reference_id, job_type, target_role, title, description, category, equipment,
       equipment_model, brand, issue_tags, urgency, customer_name, customer_company,
       customer_phone, customer_email, customer_user_id, site_address, site_area, latitude, longitude,
       base_pay, service_charge, priority_surcharge, cancellation_recovery_amount,
       status, scheduled_at, customer_otp, preferred_partner_id, parent_job_id, booking_kind,
       created_at, updated_at
     )
     VALUES (
       $1, 'service', 'service_partner', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
       $12, $13, $14, $15, $16, $17, $18, 0, $21, $19, $22, 'open', $20, NULL, $23, $24, $25, NOW(), NOW()
     )
     RETURNING id`,
    [
      record.referenceId,
      record.title,
      record.description,
      record.category,
      record.equipment || '',
      record.equipmentModel || '',
      record.brand || '',
      JSON.stringify(record.issueTags || []),
      record.urgency,
      record.customerName || '',
      record.customerCompany || '',
      record.customerPhone || '',
      record.customerEmail || '',
      record.customerUserId,
      record.siteAddress || '',
      record.siteArea || '',
      record.latitude,
      record.longitude,
      record.prioritySurcharge,
      record.scheduledAt,
      record.serviceCharge || 0,
      record.cancellationRecoveryAmount || 0,
      record.preferredPartnerId || null,
      record.parentJobId || null,
      record.bookingKind || 'standard',
    ],
  );
  return result.rows[0];
}

async function findMarketplaceJob(referenceId, client) {
  const result = await db(client).query(
    `SELECT j.id, j.status AS job_status, j.stage AS job_stage,
            j.assigned_partner_id, j.service_charge, j.parts_total,
            j.priority_surcharge, j.cancellation_recovery_amount,
            j.total_bill, j.latitude AS site_latitude, j.longitude AS site_longitude,
            j.trip_distance_km, j.trip_tracking_status, j.trip_tracking_quality,
            j.trip_tracking_accuracy_m, j.trip_tracking_updated_at, j.trip_fee_amount,
            j.trip_fee_status, j.start_otp_verified_at, j.customer_unreachable_at,
            j.preferred_partner_id, j.parent_job_id, j.booking_kind, j.warranty_until,
            q.id AS quote_id, q.revision AS quote_revision,
            q.service_charge AS quote_service_charge, q.parts_total AS quote_parts_total,
            q.diagnosis_charge AS quote_diagnosis_charge,
            q.additional_charges AS quote_additional_charges,
            q.priority_surcharge AS quote_priority_surcharge,
            q.cancellation_recovery_amount AS quote_cancellation_recovery_amount,
            q.total_amount AS quote_total_amount, q.gst_rate AS quote_gst_rate,
            q.gst_amount AS quote_gst_amount, q.parts AS quote_parts,
            q.status AS quote_status, q.decision_note AS quote_decision_note,
            q.created_at AS quote_created_at, q.decided_at AS quote_decided_at
     FROM energy_provider.jobs j
     LEFT JOIN LATERAL (
       SELECT *
       FROM energy_provider.job_quotes
       WHERE job_id = j.id
       ORDER BY revision DESC
       LIMIT 1
     ) q ON TRUE
     WHERE j.reference_id = $1`,
    [referenceId],
  );
  return result.rows[0] || null;
}

async function listPendingMarketplaceQuotesForCompany(companyId, client) {
  if (!companyId) return [];
  const result = await db(client).query(
    `SELECT r.id AS request_id, r.request_number,
            pending_quote.id AS quote_id, pending_quote.revision,
            pending_quote.total_amount, pending_quote.created_at
     FROM service_requests r
     JOIN energy_provider.jobs j ON j.reference_id = r.request_number
     JOIN LATERAL (
       SELECT id, revision, total_amount, created_at, status
       FROM energy_provider.job_quotes
       WHERE job_id = j.id
       ORDER BY revision DESC
       LIMIT 1
     ) pending_quote ON TRUE
     WHERE r.company_id = $1 AND pending_quote.status = 'pending_customer'
     ORDER BY pending_quote.created_at DESC
     LIMIT 50`,
    [companyId],
  );
  return result.rows;
}

async function findMarketplaceJobForUpdate(referenceId, client) {
  const result = await db(client).query(
    `SELECT id, reference_id, status, stage, assigned_partner_id,
            trip_distance_km, trip_tracking_status, trip_tracking_quality,
            trip_tracking_accuracy_m, trip_tracking_updated_at, trip_fee_amount,
            trip_fee_status
     FROM energy_provider.jobs
     WHERE reference_id = $1
     FOR UPDATE`,
    [referenceId],
  );
  return result.rows[0] || null;
}

async function findMarketplaceLiveLocation(referenceId, client) {
  const result = await db(client).query(
    `SELECT j.id, j.status AS job_status, j.stage AS job_stage,
            j.assigned_partner_id,
            j.latitude AS site_latitude, j.longitude AS site_longitude,
            COALESCE(live.latitude, j.trip_last_latitude) AS latitude,
            COALESCE(live.longitude, j.trip_last_longitude) AS longitude,
            COALESCE(live.accuracy_m, j.trip_tracking_accuracy_m) AS accuracy_m,
            live.heading_degrees, live.speed_mps,
            COALESCE(live.updated_at, j.trip_tracking_updated_at) AS updated_at,
            j.trip_distance_km, j.trip_tracking_status, j.trip_tracking_quality
     FROM energy_provider.jobs j
     LEFT JOIN energy_provider.job_live_locations live ON live.job_id = j.id
     WHERE j.reference_id = $1`,
    [referenceId],
  );
  return result.rows[0] || null;
}

async function findPendingMarketplaceQuote(jobId, client) {
  const result = await db(client).query(
    `SELECT *
     FROM energy_provider.job_quotes
     WHERE job_id = $1
     ORDER BY revision DESC
     LIMIT 1
     FOR UPDATE`,
    [jobId],
  );
  return result.rows[0] || null;
}

async function decideMarketplaceQuote({ job, quote, decision, note, tripFeeAmount }, client) {
  const quoteStatus = decision === 'approve' ? 'approved' : 'rejected';
  await db(client).query(
    `UPDATE energy_provider.job_quotes
     SET status = $2, decision_note = $3, decided_at = NOW(), updated_at = NOW()
     WHERE id = $1 AND status = 'pending_customer'`,
    [quote.id, quoteStatus, note || null],
  );

  if (decision !== 'approve') {
    await db(client).query(
      `UPDATE energy_provider.jobs
       SET stage = 'customer_declined',
           trip_fee_amount = $2,
           trip_fee_status = 'payment_due',
           updated_at = NOW()
       WHERE id = $1 AND stage = 'diagnosed'`,
      [job.id, tripFeeAmount],
    );
    await db(client).query(
      `INSERT INTO energy_provider.notifications
         (partner_id, job_id, type, title, body, created_at)
       VALUES ($1, $2, 'estimate_declined', 'Customer declined the estimate', $3, NOW())`,
      [job.assigned_partner_id, job.id, `The customer declined the estimate for ${job.reference_id}. Complete the visit-fee payment flow before closing this job.`],
    );
    await db(client).query(
      `INSERT INTO energy_provider.job_stage_history
         (job_id, from_stage, to_stage, actor_id, note, created_at)
       VALUES ($1, 'diagnosed', 'customer_declined', NULL, 'Customer declined the service estimate', NOW())`,
      [job.id],
    );
    return;
  }

  const parts = typeof quote.parts === 'string' ? JSON.parse(quote.parts) : quote.parts;
  for (const part of parts || []) {
    await db(client).query(
      `INSERT INTO energy_provider.job_parts
         (job_id, part_name, quantity, unit_cost, line_total, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [job.id, part.name, part.quantity, part.unitCost, part.lineTotal],
    );
  }

  const serviceCharge = Number(quote.service_charge || 0);
  const partsTotal = Number(quote.parts_total || 0);
  const prioritySurcharge = Number(quote.priority_surcharge || job.priority_surcharge || 0);
  const serviceGstAmount = Number(quote.gst_amount || 0);
  const serviceSubtotal = serviceCharge + partsTotal + prioritySurcharge;
  const partnerPayout = Math.round(serviceSubtotal * 0.9 * 100) / 100;
  await db(client).query(
    `UPDATE energy_provider.jobs
     SET service_charge = $2, parts_total = $3, priority_surcharge = $4,
         service_gst_amount = $5, base_pay = $6,
         stage = 'parts_used', status = 'in_progress', updated_at = NOW()
     WHERE id = $1 AND stage = 'diagnosed'`,
    [job.id, serviceCharge, partsTotal, prioritySurcharge, serviceGstAmount, partnerPayout],
  );
  await db(client).query(
    `UPDATE energy_provider.job_workflow_steps
     SET status = 'done', completed_at = NOW(), updated_at = NOW()
     WHERE job_id = $1 AND step_number = 3`,
    [job.id],
  );
  await db(client).query(
    `INSERT INTO energy_provider.job_stage_history
       (job_id, from_stage, to_stage, actor_id, note, created_at)
     VALUES ($1, 'diagnosed', 'parts_used', $2, 'Customer approved the estimate', NOW())`,
    [job.id, job.assigned_partner_id],
  );
}

async function cancelMarketplaceJob(referenceId, client, tripFeeAmount = 0) {
  const result = await db(client).query(
    `SELECT id, status, stage, assigned_partner_id
     FROM energy_provider.jobs
     WHERE reference_id = $1
     FOR UPDATE`,
    [referenceId],
  );
  const job = result.rows[0];
  if (!job || job.status === 'cancelled') return;
  if (job.status === 'completed') {
    throw new AppError('A completed marketplace job cannot be cancelled.', 409, 'JOB_ALREADY_COMPLETED');
  }

  await db(client).query(
    `UPDATE energy_provider.jobs
     SET status = 'cancelled', stage = 'cancelled',
         trip_tracking_status = 'cancelled',
         trip_tracking_stopped_at = NOW(),
         trip_fee_amount = $2,
         trip_fee_status = CASE WHEN $2 > 0 THEN 'cancellation_estimate' ELSE 'not_due' END,
         updated_at = NOW()
     WHERE id = $1 AND status <> 'completed'`,
    [job.id, tripFeeAmount],
  );
  if (job.assigned_partner_id) {
    await db(client).query(
      `UPDATE energy_provider.users SET is_busy = 0, updated_at = NOW()
       WHERE id = $1`,
      [job.assigned_partner_id],
    );
    await db(client).query(
      `INSERT INTO energy_provider.notifications
         (partner_id, job_id, type, title, body, created_at)
       VALUES ($1, $2, 'job_cancelled', 'Customer cancelled the job', $3, NOW())`,
      [job.assigned_partner_id, job.id, `Job ${referenceId} was cancelled by the customer.`],
    );
  }
  await db(client).query(
    `UPDATE energy_provider.job_quotes
     SET status = 'cancelled', decided_at = NOW(), updated_at = NOW()
     WHERE job_id = $1 AND status = 'pending_customer'`,
    [job.id],
  );
  await db(client).query(
    `INSERT INTO energy_provider.job_stage_history
       (job_id, from_stage, to_stage, actor_id, note, created_at)
     VALUES ($1, $2, 'cancelled', NULL, 'Customer cancelled the request', NOW())`,
    [job.id, job.stage],
  );
}

async function markMarketplaceTripFeePaid(referenceId, client) {
  await db(client).query(
    `UPDATE energy_provider.jobs
     SET trip_fee_status = 'paid', updated_at = NOW()
     WHERE reference_id = $1 AND status = 'cancelled' AND stage = 'cancelled'`,
    [referenceId],
  );
}

async function insertSelections(requestId, choices, client) {
  for (let index = 0; index < choices.length; index += 1) {
    const choice = choices[index];
    await db(client).query(
      `INSERT INTO service_request_selections (request_id, step_id, option_id, sort_order)
       VALUES ($1, $2, $3, $4)`,
      [requestId, choice.step.id, choice.option.id, index + 1],
    );
  }
}

async function insertAnswers(requestId, answers, client) {
  for (const answer of answers) {
    await db(client).query(
      `INSERT INTO service_request_answers (request_id, field_id, value_text)
       VALUES ($1, $2, $3)`,
      [requestId, answer.fieldId, answer.valueText],
    );
  }
}

async function findRequest(id, companyId, client, forUpdate = false) {
  const result = await db(client).query(
    `SELECT ${REQUEST_COLUMNS}
     FROM service_requests r
     JOIN service_categories c ON c.id = r.category_id
     JOIN sites s ON s.id = r.site_id
     JOIN companies co ON co.id = r.company_id
     JOIN service_request_statuses st ON st.code = r.status
     WHERE r.id = $1 AND r.company_id = $2${lockSql(forUpdate)}`,
    [id, companyId],
  );
  return result.rows[0] || null;
}

async function listSelections(requestId, client) {
  const result = await db(client).query(
    `SELECT sel.sort_order, sel.step_id, sel.option_id,
            step.title AS step_title, step.code AS step_code,
            opt.name AS option_name, opt.summary AS option_summary, opt.code AS option_code,
            opt.next_action, opt.next_action_label
     FROM service_request_selections sel
     JOIN service_steps step ON step.id = sel.step_id
     JOIN service_options opt ON opt.id = sel.option_id
     WHERE sel.request_id = $1
     ORDER BY sel.sort_order ASC`,
    [requestId],
  );
  return result.rows;
}

async function listAnswers(requestId, client) {
  const result = await db(client).query(
    `SELECT a.field_id, a.value_text, f.field_key, f.label, f.field_type, f.sort_order
     FROM service_request_answers a
     JOIN service_form_fields f ON f.id = a.field_id
     WHERE a.request_id = $1
     ORDER BY f.sort_order ASC, f.label ASC`,
    [requestId],
  );
  return result.rows;
}

async function listRequests(filters, client) {
  const where = ['r.company_id = $1'];
  const values = [filters.companyId];
  addEq(where, values, 'r.status', filters.status);
  addEq(where, values, 'r.site_id', filters.siteId);
  addEq(where, values, 'r.category_id', filters.categoryId);
  addLike(where, values, ['r.request_number', 'c.name', 's.site_name'], filters.q);
  return selectPaged(db(client), {
    select: REQUEST_COLUMNS,
    from: `service_requests r
      JOIN service_categories c ON c.id = r.category_id
      JOIN sites s ON s.id = r.site_id
      JOIN companies co ON co.id = r.company_id
      JOIN service_request_statuses st ON st.code = r.status`,
    where,
    values,
    order: 'r.created_at DESC',
    limit: filters.limit,
    offset: filters.offset,
  });
}

async function setStatus(id, companyId, record, client) {
  const result = await db(client).query(
    `UPDATE service_requests
     SET status = $3,
         assigned_engineer_name = CASE WHEN $4::boolean THEN $5 ELSE assigned_engineer_name END,
         assigned_at = CASE WHEN $3 = 'assigned' THEN NOW() ELSE assigned_at END,
         cancelled_at = CASE WHEN $3 = 'cancelled' THEN NOW() ELSE cancelled_at END,
         completed_at = CASE WHEN $3 = 'completed' THEN NOW() ELSE completed_at END
     WHERE id = $1 AND company_id = $2
     RETURNING id`,
    [id, companyId, record.status, record.setEngineer === true, record.assignedEngineerName || null],
  );
  if (!result.rows[0]) return null;
  return findRequest(id, companyId, client);
}

module.exports = {
  listCategories,
  findCategory,
  listSteps,
  listOptions,
  listFields,
  listFieldOptions,
  listStatuses,
  insertRequest,
  insertMarketplaceJob,
  findMarketplaceJob,
  listPendingMarketplaceQuotesForCompany,
  findMarketplaceJobForUpdate,
  findMarketplaceLiveLocation,
  findPendingMarketplaceQuote,
  decideMarketplaceQuote,
  cancelMarketplaceJob,
  markMarketplaceTripFeePaid,
  insertSelections,
  insertAnswers,
  findRequest,
  listSelections,
  listAnswers,
  listRequests,
  setStatus,
};
