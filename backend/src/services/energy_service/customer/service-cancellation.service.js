const crypto = require('crypto');
const AppError = require('../../../utils/energy_service/AppError');
const { withTransaction } = require('../../../utils/energy_service/transaction');
const { db } = require('../../../db/energy_provider');
const JobModel = require('../../../models/energy_provider/JobModel');
const serviceModel = require('../../../models/energy_service/customer/service.model');
const customerModel = require('../../../models/energy_service/customer/customer.model');
const support = require('./support');
const policy = require('../../../config/energy_provider/workflowPolicy');
const { isDemoModeEnabled } = require('../../../utils/demo-mode');
const { cancellationAmount, travelAmount } = require('../../energy_provider/tripFees');
const {
  calculateCancellationSettlement,
  presentSettlement,
  rupeesFromPaise,
} = require('../../energy_provider/cancellationSettlement');

const MANAGE = 'customer.services.manage';
const SERVICE_REFERENCE = /^QS-\d{4}-\d{6}$/;
const RECOVERY_INSTALLMENT_PAISE = 2000;

function assertProviderJobId(jobId) {
  const value = String(jobId);
  const parsed = Number(value);
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(parsed)) {
    throw new AppError('Job ID must be a positive integer.', 422, 'VALIDATION_ERROR');
  }
  return parsed;
}

function parseJson(value, fallback = {}) {
  if (value && typeof value === 'object') return value;
  if (typeof value !== 'string') return fallback;
  try {
    return JSON.parse(value);
  } catch (error) {
    return fallback;
  }
}

function text(value, label, maximum = 500) {
  const result = String(value || '').trim();
  if (result.length < 3 || result.length > maximum) {
    throw new AppError(`${label} must be between 3 and ${maximum} characters.`, 422, 'VALIDATION_ERROR');
  }
  return result;
}

function caseApi(row, paymentRows = []) {
  if (!row) return null;
  const snapshot = parseJson(row.settlement_snapshot);
  return {
    id: Number(row.id),
    serviceRequestId: row.service_request_id,
    jobId: Number(row.job_id),
    type: row.case_type,
    initiatedBy: row.case_type === 'provider' ? 'provider' : 'customer',
    reason: row.reason,
    status: row.status,
    paymentStatus: row.payment_status,
    deferredAmount: rupeesFromPaise(Number(row.deferred_amount_paise || 0)),
    preCheckInTravelRecovery: Boolean(snapshot.preCheckInTravelRecovery),
    workCompletionPercent: row.work_completion_percent == null ? null : Number(row.work_completion_percent),
    requiresCompletionPercent: Boolean(snapshot.requiresCompletionPercent),
    completionPercentRange: snapshot.completionPercentRange || null,
    settlement: snapshot.breakdown || null,
    quoteSnapshot: snapshot.acceptedQuote || null,
    submittedEstimate: snapshot.submittedEstimate || null,
    responseDeadlineAt: row.response_deadline_at,
    disputeReason: row.dispute_reason || null,
    customerSatisfactionRating: row.customer_satisfaction_rating == null
      ? null
      : Number(row.customer_satisfaction_rating),
    customerFeedback: row.customer_feedback || '',
    providerSatisfactionRating: row.provider_satisfaction_rating == null
      ? null
      : Number(row.provider_satisfaction_rating),
    providerFeedback: row.provider_feedback || '',
    providerPenaltyPoints: Number(row.provider_penalty_points || 0),
    resolvedAt: row.resolved_at,
    payments: paymentRows.map((payment) => ({
      id: Number(payment.id),
      transactionReference: payment.transaction_reference,
      amount: rupeesFromPaise(Number(payment.amount_paise)),
      status: payment.status,
      createdAt: payment.created_at,
      processedAt: payment.processed_at,
    })),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function loadRequestAndJob(client, requestId, companyId, { lock = true } = {}) {
  const request = await serviceModel.findRequest(requestId, companyId, client, lock);
  if (!request) support.notFound('Service request');
  const jobResult = await client.query(
    `SELECT * FROM energy_provider.jobs
     WHERE reference_id = $1
     ${lock ? 'FOR UPDATE' : ''}`,
    [request.request_number],
  );
  const job = jobResult.rows[0] || null;
  if (!job || !SERVICE_REFERENCE.test(String(job.reference_id || ''))) {
    throw new AppError('The linked Energy Hub job could not be found.', 404, 'MARKETPLACE_JOB_NOT_FOUND');
  }
  return { request, job };
}

async function assertCustomerAccess(user, request, client) {
  if (support.actorKind(user, MANAGE) === 'manage') return;
  const customer = await customerModel.findByUserAndCompany(user.id, request.company_id, client);
  if (!customer || String(customer.id) !== String(request.customer_id)) {
    throw new AppError('Only the requester or a company manager can manage this cancellation.', 403, 'FORBIDDEN');
  }
}

async function latestQuote(client, jobId) {
  const result = await client.query(
    `SELECT *
     FROM energy_provider.job_quotes
     WHERE job_id = $1
     ORDER BY revision DESC
     LIMIT 1`,
    [jobId],
  );
  return result.rows[0] || null;
}

function quoteSnapshot(quote) {
  if (!quote) return null;
  return {
    id: Number(quote.id),
    revision: Number(quote.revision),
    status: quote.status,
    serviceCharge: Number(quote.service_charge || 0),
    diagnosisCharge: Number(quote.diagnosis_charge || 0),
    partsTotal: Number(quote.parts_total || 0),
    prioritySurcharge: Number(quote.priority_surcharge || 0),
    additionalCharges: parseJson(quote.additional_charges, []),
    gstRate: Number(quote.gst_rate || 0),
    gstAmount: Number(quote.gst_amount || 0),
    totalAmount: Number(quote.total_amount || 0),
    parts: parseJson(quote.parts, []),
  };
}

function workStage(job) {
  return job.stage === 'cancellation_pending' || job.stage === 'cancellation_disputed'
    ? job.cancellation_previous_stage || 'accepted'
    : job.stage;
}

function hasCheckedIn(job) {
  return Boolean(job.checked_in_at)
    || ['checked_in', 'diagnosed', 'parts_used', 'photos_done', 'completed'].includes(workStage(job));
}

function buildPreCheckInSettlement(job) {
  const travelVerified = job.trip_tracking_quality === 'verified';
  const travelExpense = travelVerified
    ? travelAmount(Number(job.trip_distance_km || 0))
    : 0;
  return presentSettlement(calculateCancellationSettlement({
    travelExpense,
    travelVerified,
  }));
}

function buildSettlement(job, request, quote, caseType, completionPercent) {
  const stage = workStage(job);
  const acceptedQuote = quote && quote.status === 'approved' ? quote : null;
  const travelVerified = job.trip_tracking_quality === 'verified';
  const travelExpense = travelVerified
    ? cancellationAmount(Number(job.trip_distance_km || 0), job.trip_tracking_status)
    : 0;
  const calculated = calculateCancellationSettlement({
    initiation: caseType,
    checkedIn: Boolean(job.checked_in_at)
      || ['checked_in', 'diagnosed', 'parts_used', 'photos_done'].includes(stage),
    acceptedQuote,
    requestServiceCharge: job.service_charge || 0,
    requestPrioritySurcharge: job.priority_surcharge || 0,
    travelExpense,
    travelVerified,
    completionPercent,
    diagnosisCompleted: ['diagnosed', 'parts_used', 'photos_done'].includes(stage),
  });
  return presentSettlement(calculated);
}

function databaseAmounts(settlement) {
  const components = settlement.componentsPaise;
  return {
    work: components.work,
    diagnosis: components.diagnosis,
    additional: components.approvedAdditional,
    travel: components.travel,
    gst: components.serviceGst + components.travelGst,
    total: components.total,
  };
}

async function insertEvent(client, caseId, actorType, actorId, eventType, note, metadata = {}) {
  await client.query(
    `INSERT INTO service_job_cancellation_events
       (cancellation_case_id, actor_type, actor_id, event_type, note, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [caseId, actorType, actorId == null ? null : String(actorId), eventType, note || null, JSON.stringify(metadata)],
  );
}

async function notifyCustomer(client, request, job, action, message, metadata = {}) {
  if (!job.customer_user_id) return;
  await client.query(
    `INSERT INTO public.audit_logs
       (user_id, company_id, site_id, action, entity_type, entity_id, description, metadata)
     VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 'service_request', $5, $6, $7::jsonb)`,
    [
      job.customer_user_id,
      request.company_id,
      request.site_id,
      action,
      request.id,
      message,
      JSON.stringify({ requestNumber: request.request_number, ...metadata }),
    ],
  );
}

async function notifyProvider(client, job, type, title, body) {
  if (!job.assigned_partner_id) return;
  await client.query(
    `INSERT INTO energy_provider.notifications
       (partner_id, job_id, type, title, body, created_at)
     VALUES ($1, $2, $3, $4, $5, NOW())`,
    [job.assigned_partner_id, job.id, type, title, body],
  );
}

async function recordRequestStatus(client, request, toStatus, note) {
  if (request.status === toStatus) return;
  await client.query(
    `INSERT INTO public.service_request_status_history
       (service_request_id, old_status, new_status, changed_by, remarks, changed_at)
     VALUES ($1::uuid, $2, $3, NULL, $4, NOW())`,
    [request.id, request.status, toStatus, note],
  );
}

async function insertCase(client, {
  request,
  job,
  type,
  initiatorId,
  reason,
  status = 'awaiting_customer',
  paymentStatus = 'pending',
  previousStage = job.stage,
  previousJobStatus = job.status,
  settlement,
  quote,
  submittedQuote,
  deadline,
  penaltyPoints = 0,
  preCheckInTravelRecovery = false,
}) {
  const amounts = settlement ? databaseAmounts(settlement) : {
    work: 0, diagnosis: 0, additional: 0, travel: 0, gst: 0, total: 0,
  };
  const snapshot = {
    breakdown: settlement || null,
    acceptedQuote: quoteSnapshot(quote && quote.status === 'approved' ? quote : null),
    submittedEstimate: quoteSnapshot(submittedQuote),
    requiresCompletionPercent: Boolean(quote && quote.status === 'approved' && !settlement),
    completionPercentRange: quote && quote.status === 'approved'
      ? (type === 'provider' ? { min: 0, max: 100 } : { min: 35, max: 95 })
      : null,
    travelQuality: job.trip_tracking_quality || 'unverified',
    travelDistanceKm: Number(job.trip_distance_km || 0),
    preCheckInTravelRecovery,
    gstTreatment: 'Service GST is recalculated only on settled service components; travel GST is separate. Existing estimate GST is not added again.',
  };
  const result = await client.query(
    `INSERT INTO service_job_cancellation_cases
       (service_request_id, job_id, case_type, initiator_id, reason, status,
        previous_job_stage, previous_job_status, previous_request_status,
        settlement_snapshot, work_amount_paise, diagnosis_amount_paise,
        additional_amount_paise, travel_amount_paise, gst_amount_paise,
        total_amount_paise, payment_status, response_deadline_at,
        provider_penalty_points)
     VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb,
             $11, $12, $13, $14, $15, $16, $17, $18, $19)
     RETURNING *`,
    [
      request.id,
      job.id,
      type,
      String(initiatorId),
      reason,
      status,
      previousStage,
      previousJobStatus,
      request.status,
      JSON.stringify(snapshot),
      amounts.work,
      amounts.diagnosis,
      amounts.additional,
      amounts.travel,
      amounts.gst,
      amounts.total,
      paymentStatus,
      deadline || null,
      penaltyPoints,
    ],
  );
  return result.rows[0];
}

async function latestCase(client, jobId, { lock = false } = {}) {
  const result = await client.query(
    `SELECT *
     FROM service_job_cancellation_cases
     WHERE job_id = $1
     ORDER BY created_at DESC, id DESC
     LIMIT 1
     ${lock ? 'FOR UPDATE' : ''}`,
    [jobId],
  );
  return result.rows[0] || null;
}

async function paymentRows(client, caseId) {
  const result = await client.query(
    `SELECT id, transaction_reference, amount_paise, status, created_at, processed_at
     FROM service_job_cancellation_payments
     WHERE cancellation_case_id = $1
     ORDER BY created_at, id`,
    [caseId],
  );
  return result.rows;
}

async function publicCase(client, row) {
  return caseApi(row, await paymentRows(client, row.id));
}

async function recoveryRows(client, companyId, lock = false) {
  const balances = await client.query(
    `SELECT id, amount_paise, provider_amount_paise,
            recovered_paise, provider_recovered_paise
     FROM service_cancellation_recovery_balances
     WHERE company_id = $1 AND recovered_paise < amount_paise
     ORDER BY created_at, id
     ${lock ? 'FOR UPDATE' : ''}`,
    [companyId],
  );
  if (!balances.rows.length) return [];
  const reservations = await client.query(
    `SELECT balance_id, SUM(amount_paise)::bigint AS reserved_paise,
            SUM(provider_amount_paise)::bigint AS provider_reserved_paise
     FROM service_cancellation_recovery_installments
     WHERE balance_id = ANY($1::bigint[]) AND status = 'reserved'
     GROUP BY balance_id`,
    [balances.rows.map((row) => row.id)],
  );
  const reservedByBalance = new Map(
    reservations.rows.map((row) => [String(row.balance_id), row]),
  );
  return balances.rows.map((row) => {
    const reservation = reservedByBalance.get(String(row.id));
    return {
      ...row,
      reserved_paise: Number(reservation && reservation.reserved_paise || 0),
      provider_reserved_paise: Number(reservation && reservation.provider_reserved_paise || 0),
    };
  });
}

function recoverySummary(rows) {
  const outstanding = rows.reduce(
    (sum, row) => sum + Number(row.amount_paise) - Number(row.recovered_paise),
    0,
  );
  const available = rows.reduce(
    (sum, row) => sum + Number(row.amount_paise) - Number(row.recovered_paise) - row.reserved_paise,
    0,
  );
  const installment = Math.min(RECOVERY_INSTALLMENT_PAISE, Math.max(0, available));
  return {
    outstandingBalance: rupeesFromPaise(outstanding),
    availableBalance: rupeesFromPaise(Math.max(0, available)),
    installmentAmount: rupeesFromPaise(installment),
    currency: 'INR',
  };
}

async function getCustomerCancellationRecoveryBalance(user) {
  const companyId = support.companyIdOf(user);
  return withTransaction(async (client) => ({
    recovery: recoverySummary(await recoveryRows(client, companyId)),
  }));
}

async function reserveCompanyRecoveryInstallment(client, companyId, requestId, expectedAmount) {
  await client.query(
    'SELECT id FROM public.companies WHERE id = $1 FOR UPDATE',
    [companyId],
  );
  const rows = await recoveryRows(client, companyId, true);
  const summary = recoverySummary(rows);
  const expectedPaise = expectedAmount == null ? 0 : Math.round(Number(expectedAmount) * 100);
  const installmentPaise = Math.round(summary.installmentAmount * 100);
  if (expectedPaise !== installmentPaise) {
    throw new AppError(
      'The outstanding cancellation recovery changed. Review the updated amount before submitting.',
      409,
      'CANCELLATION_RECOVERY_CHANGED',
    );
  }

  let remainingPaise = installmentPaise;
  for (const row of rows) {
    if (remainingPaise <= 0) break;
    const availablePaise = Number(row.amount_paise)
      - Number(row.recovered_paise)
      - row.reserved_paise;
    if (availablePaise <= 0) continue;
    const providerRemainingPaise = Number(row.provider_amount_paise)
      - Number(row.provider_recovered_paise)
      - row.provider_reserved_paise;
    const sourceRemainingPaise = Number(row.amount_paise)
      - Number(row.recovered_paise)
      - row.reserved_paise;
    const amountPaise = Math.min(remainingPaise, availablePaise);
    const providerAmountPaise = Math.min(
      Math.max(0, providerRemainingPaise),
      amountPaise === sourceRemainingPaise
        ? Math.max(0, providerRemainingPaise)
        : Math.round(amountPaise * Math.max(0, providerRemainingPaise) / sourceRemainingPaise),
    );
    await client.query(
      `INSERT INTO service_cancellation_recovery_installments
         (balance_id, service_request_id, amount_paise, provider_amount_paise)
       VALUES ($1, $2::uuid, $3, $4)`,
      [row.id, requestId, amountPaise, providerAmountPaise],
    );
    remainingPaise -= amountPaise;
  }
  if (remainingPaise !== 0) {
    throw new AppError(
      'The outstanding cancellation recovery changed. Review the updated amount before submitting.',
      409,
      'CANCELLATION_RECOVERY_CHANGED',
    );
  }
  return { installmentAmount: summary.installmentAmount };
}

async function releaseRecoveryInstallments(client, requestId) {
  await client.query(
    `UPDATE service_cancellation_recovery_installments
     SET status = 'released'
     WHERE service_request_id = $1::uuid AND status = 'reserved'`,
    [requestId],
  );
}

async function insertHistory(client, job, toStage, actorId, note) {
  await client.query(
    `INSERT INTO energy_provider.job_stage_history
       (job_id, from_stage, to_stage, actor_id, note, created_at)
     VALUES ($1, $2, $3, $4, $5, NOW())`,
    [job.id, job.stage || null, toStage, actorId || null, note],
  );
}

async function cancelJobAndSettle(
  client,
  request,
  job,
  cancellationCase,
  breakdown,
  paymentStatus,
  { deferredTravel = false, deferredAmountPaise = 0 } = {},
) {
  if (job.status === 'completed' || job.stage === 'completed') {
    throw new AppError('A completed service job cannot be cancelled.', 409, 'JOB_ALREADY_COMPLETED');
  }
  if (job.status === 'cancelled') {
    throw new AppError('This service job is already cancelled.', 409, 'JOB_ALREADY_CANCELLED');
  }

  await client.query(
    `UPDATE energy_provider.jobs
     SET status = 'cancelled',
         stage = 'cancelled',
         trip_tracking_status = 'cancelled',
         trip_tracking_stopped_at = NOW(),
         trip_fee_amount = $2,
         trip_fee_status = CASE WHEN $2 > 0 THEN $3 ELSE 'not_due' END,
         updated_at = NOW()
     WHERE id = $1`,
    [job.id, rupeesFromPaise(breakdown.componentsPaise.travel), deferredTravel ? 'deferred' : 'paid'],
  );
  if (job.assigned_partner_id) {
    await client.query(
      `UPDATE energy_provider.users SET is_busy = 0, updated_at = NOW() WHERE id = $1`,
      [job.assigned_partner_id],
    );
    await notifyProvider(
      client,
      job,
      'job_cancelled',
      'Service cancellation settled',
      `Cancellation settlement for ${job.reference_id} is complete. Settlement recorded: INR ${rupeesFromPaise(breakdown.componentsPaise.total).toFixed(2)}.`,
    );
  }
  await client.query(
    `UPDATE energy_provider.job_quotes
     SET status = 'cancelled', decided_at = NOW(), updated_at = NOW()
     WHERE job_id = $1 AND status = 'pending_customer'`,
    [job.id],
  );
  await insertHistory(client, job, 'cancelled', cancellationCase.case_type === 'provider'
    ? Number(cancellationCase.initiator_id)
    : null, 'Cancellation settlement completed.');
  await client.query(
    `UPDATE public.service_requests
     SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW()
     WHERE id = $1::uuid AND status NOT IN ('cancelled', 'completed')`,
    [request.id],
  );
  await recordRequestStatus(client, request, 'cancelled', 'Cancellation settlement completed.');

  if (!deferredTravel && job.assigned_partner_id && breakdown.componentsPaise.providerNet > 0) {
    await client.query(
      `INSERT INTO energy_provider.earnings
         (partner_id, job_id, cancellation_case_id, source, gross_amount,
          commission, deductions, net_amount, status, created_at)
       VALUES ($1, $2, $3, 'cancellation_settlement', $4, $5, 0, $6, 'pending', NOW())
       ON CONFLICT (cancellation_case_id) DO NOTHING`,
      [
        job.assigned_partner_id,
        job.id,
        cancellationCase.id,
        rupeesFromPaise(breakdown.componentsPaise.providerGross),
        rupeesFromPaise(breakdown.componentsPaise.platformCommission),
        rupeesFromPaise(breakdown.componentsPaise.providerNet),
      ],
    );
  }
  await client.query(
    `UPDATE service_job_cancellation_cases
     SET status = 'settled', payment_status = $2, deferred_amount_paise = $3,
         resolved_at = NOW(), updated_at = NOW()
     WHERE id = $1`,
    [cancellationCase.id, paymentStatus, deferredAmountPaise],
  );
  await releaseRecoveryInstallments(client, request.id);
  await insertEvent(
    client,
    cancellationCase.id,
    'system',
    null,
    deferredTravel ? 'travel_recovery_deferred' : 'settlement_completed',
    deferredTravel
      ? 'The service was cancelled without an immediate payment; verified travel was added to the company recovery balance.'
      : 'The service request was cancelled after the settlement was completed.',
    {
      totalAmountPaise: breakdown.componentsPaise.total,
      deferredAmountPaise,
      paymentStatus,
    },
  );
  await notifyCustomer(
    client,
    request,
    job,
    'customer.service.cancellation.settled',
    deferredTravel && deferredAmountPaise > 0
      ? 'The service was cancelled without immediate payment. Verified travel will be recovered transparently in ₹20 installments on future service requests.'
      : deferredTravel
        ? 'The service was cancelled. No verified travel charge was due.'
        : 'Cancellation settlement completed and the service request is cancelled.',
    { cancellationCaseId: Number(cancellationCase.id), paymentStatus, deferredAmountPaise },
  );
}

async function cancelUnassignedRequest(user, requestId, req) {
  const companyId = support.companyIdOf(user);
  return withTransaction(async (client) => {
    const { request, job } = await loadRequestAndJob(client, requestId, companyId);
    await assertCustomerAccess(user, request, client);
    if (request.status !== 'searching' || job.status !== 'open' || job.assigned_partner_id) {
      throw new AppError(
        'A provider has accepted this service. Request cancellation from Help & Support to review the settlement.',
        409,
        'CANCELLATION_HELP_REQUIRED',
      );
    }
    const existing = await latestCase(client, job.id, { lock: true });
    if (existing && ['awaiting_customer', 'awaiting_payment', 'disputed'].includes(existing.status)) {
      throw new AppError('A cancellation case is already open for this service.', 409, 'CANCELLATION_CASE_EXISTS');
    }
    const noCharge = presentSettlement(calculateCancellationSettlement({}));
    const cancellationCase = await insertCase(client, {
      request,
      job,
      type: 'customer',
      initiatorId: user.id,
      reason: text(req && req.body && req.body.note || 'Cancelled before a provider accepted the request.', 'Cancellation reason'),
      status: 'settled',
      paymentStatus: 'not_required',
      settlement: noCharge,
      previousStage: job.stage,
      previousJobStatus: job.status,
    });
    await client.query(
      `UPDATE energy_provider.jobs
       SET status = 'cancelled', stage = 'cancelled',
           trip_tracking_status = 'cancelled', trip_tracking_stopped_at = NOW(),
           updated_at = NOW()
       WHERE id = $1 AND status = 'open' AND assigned_partner_id IS NULL`,
      [job.id],
    );
    await client.query(
      `UPDATE public.service_requests
       SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW()
       WHERE id = $1::uuid AND status = 'searching'`,
      [request.id],
    );
    await releaseRecoveryInstallments(client, request.id);
    await recordRequestStatus(client, request, 'cancelled', 'Customer cancelled before a provider accepted.');
    await insertHistory(client, job, 'cancelled', null, 'Customer cancelled before provider acceptance; no fee charged.');
    await insertEvent(client, cancellationCase.id, 'customer', user.id, 'cancelled_free', cancellationCase.reason);
    await notifyCustomer(
      client,
      request,
      job,
      'customer.service.cancelled',
      'The request was cancelled before a provider accepted it. No payment was collected.',
      { cancellationCaseId: Number(cancellationCase.id) },
    );
    await support.audit(
      req,
      user,
      'customer.service.cancelled',
      'service_request',
      request.id,
      request.site_id,
      'Service request cancelled before provider acceptance; no fee charged.',
      client,
    );
    return { serviceRequest: { id: request.id, requestNumber: request.request_number, status: 'cancelled' }, cancellationCase: await publicCase(client, cancellationCase) };
  });
}

async function createCustomerCancellationCase(user, requestId, body = {}, req) {
  const companyId = support.companyIdOf(user);
  return withTransaction(async (client) => {
    const { request, job } = await loadRequestAndJob(client, requestId, companyId);
    await assertCustomerAccess(user, request, client);
    if (request.status === 'searching' && job.status === 'open' && !job.assigned_partner_id) {
      throw new AppError('No provider has accepted this request. Cancel it directly from tracking; no fee applies.', 409, 'CANCELLATION_CAN_BE_FREE');
    }
    if (!['assigned', 'scheduled', 'in_progress'].includes(request.status)
      || !job.assigned_partner_id
      || ['cancelled', 'completed'].includes(job.status)) {
      throw new AppError('This service can no longer be cancelled.', 409, 'INVALID_STATUS_TRANSITION');
    }
    const existing = await latestCase(client, job.id, { lock: true });
    if (existing && ['awaiting_customer', 'awaiting_payment', 'disputed'].includes(existing.status)) {
      return { cancellationCase: await publicCase(client, existing), alreadyOpen: true };
    }
    const reason = text(body.reason || 'Customer requested cancellation.', 'Cancellation reason');
    const quote = await latestQuote(client, job.id);
    const submittedQuote = quote;
    const preCheckInTravelRecovery = !hasCheckedIn(job);
    const requiresPercent = !preCheckInTravelRecovery && Boolean(quote && quote.status === 'approved');
    const settlement = preCheckInTravelRecovery
      ? buildPreCheckInSettlement(job)
      : requiresPercent ? null : buildSettlement(job, request, quote, 'customer', null);
    const deadline = new Date(Date.now() + policy.cancellationResponseTimeoutHours * 60 * 60 * 1000);
    const cancellationCase = await insertCase(client, {
      request,
      job,
      type: 'customer',
      initiatorId: user.id,
      reason,
      previousStage: job.stage,
      previousJobStatus: job.status,
      settlement,
      quote,
      submittedQuote,
      deadline,
      preCheckInTravelRecovery,
    });
    await client.query(
      `UPDATE energy_provider.jobs
       SET cancellation_previous_stage = stage,
           stage = 'cancellation_pending',
           updated_at = NOW()
       WHERE id = $1`,
      [job.id],
    );
    await insertHistory(client, job, 'cancellation_pending', null, 'Customer requested a cancellation settlement.');
    await insertEvent(client, cancellationCase.id, 'customer', user.id, 'cancellation_requested', reason, {
      responseDeadlineAt: deadline.toISOString(),
    });
    await notifyProvider(
      client,
      job,
      'customer_cancellation_requested',
      'Customer requested cancellation',
      `Pause work on ${job.reference_id}. The customer is reviewing the cancellation settlement.`,
    );
    await notifyCustomer(
      client,
      request,
      job,
      'customer.service.cancellation.requested',
      'Cancellation options are ready. The service will not be cancelled until the settlement is completed.',
      { cancellationCaseId: Number(cancellationCase.id) },
    );
    await support.audit(
      req,
      user,
      'customer.service.cancellation.requested',
      'service_request',
      request.id,
      request.site_id,
      'Customer requested a service cancellation settlement.',
      client,
    );
    return {
      cancellationCase: await publicCase(client, cancellationCase),
      alreadyOpen: false,
    };
  });
}

async function getCustomerCancellationCase(user, requestId) {
  const companyId = support.companyIdOf(user);
  return withTransaction(async (client) => {
    const { request, job } = await loadRequestAndJob(client, requestId, companyId, { lock: false });
    await assertCustomerAccess(user, request, client);
    const cancellationCase = await latestCase(client, job.id);
    if (!cancellationCase) return { cancellationCase: null, history: [] };
    const events = await client.query(
      `SELECT event_type, note, metadata, created_at
       FROM service_job_cancellation_events
       WHERE cancellation_case_id = $1
       ORDER BY created_at, id`,
      [cancellationCase.id],
    );
    return {
      cancellationCase: await publicCase(client, cancellationCase),
      history: events.rows.map((event) => ({
        type: event.event_type,
        note: event.note,
        metadata: parseJson(event.metadata),
        createdAt: event.created_at,
      })),
    };
  });
}

async function getCustomerCancellationEstimate(user, requestId) {
  const companyId = support.companyIdOf(user);
  return withTransaction(async (client) => {
    const { request, job } = await loadRequestAndJob(client, requestId, companyId, { lock: false });
    await assertCustomerAccess(user, request, client);
    if (!['searching', 'assigned', 'scheduled', 'in_progress'].includes(request.status)
      || ['completed', 'cancelled'].includes(job.status)) {
      throw new AppError('This service request can no longer be cancelled.', 409, 'INVALID_STATUS_TRANSITION');
    }
    const quote = await latestQuote(client, job.id);
    const hasDeferredTravelRecovery = Boolean(job.assigned_partner_id && !hasCheckedIn(job));
    const requiresCompletionPercent = Boolean(
      job.assigned_partner_id && !hasDeferredTravelRecovery && quote && quote.status === 'approved',
    );
    const breakdown = hasDeferredTravelRecovery
      ? buildPreCheckInSettlement(job)
      : requiresCompletionPercent
      ? null
      : buildSettlement(job, request, quote, 'customer', null);
    const stageLabels = {
      searching: 'Searching for a specialist',
      assigned: 'Specialist travelling to the site',
      scheduled: 'Service scheduled',
      in_progress: job.checked_in_at ? 'Provider checked in' : 'Service in progress',
    };
    return {
      cancellationEstimate: {
        amount: breakdown ? breakdown.components.total : null,
        currency: 'INR',
        stageLabel: stageLabels[request.status] || request.status,
        lifecycleStatus: request.status,
        requiresCompletionPercent,
        deferredAmount: hasDeferredTravelRecovery && breakdown
          ? breakdown.components.total
          : 0,
        paymentRequired: !hasDeferredTravelRecovery && Boolean(
          breakdown && breakdown.components.total > 0,
        ),
        preCheckInTravelRecovery: hasDeferredTravelRecovery,
        completionPercentRange: requiresCompletionPercent ? { min: 35, max: 95 } : null,
        breakdown,
        paymentStatus: 'not_collected',
      },
    };
  });
}

async function estimateCancellationCase(user, requestId, caseId, body = {}) {
  const companyId = support.companyIdOf(user);
  return withTransaction(async (client) => {
    const { request, job } = await loadRequestAndJob(client, requestId, companyId);
    await assertCustomerAccess(user, request, client);
    const result = await client.query(
      `SELECT * FROM service_job_cancellation_cases
       WHERE id = $1 AND service_request_id = $2::uuid AND job_id = $3
       FOR UPDATE`,
      [caseId, request.id, job.id],
    );
    const cancellationCase = result.rows[0];
    if (!cancellationCase || cancellationCase.status !== 'awaiting_customer') {
      throw new AppError('This cancellation case is no longer awaiting a customer decision.', 409, 'CANCELLATION_CASE_CLOSED');
    }
    const quote = await latestQuote(client, job.id);
    const completionPercent = body.workCompletionPercent == null
      ? null
      : Number(body.workCompletionPercent);
    const snapshot = parseJson(cancellationCase.settlement_snapshot);
    const breakdown = snapshot.preCheckInTravelRecovery
      ? buildPreCheckInSettlement(job)
      : buildSettlement(job, request, quote, cancellationCase.case_type, completionPercent);
    return { settlement: breakdown };
  });
}

async function insertDeferredRecoveryBalance(client, request, job, cancellationCase, breakdown) {
  const amountPaise = breakdown.componentsPaise.total;
  const providerAmountPaise = breakdown.componentsPaise.travel;
  if (amountPaise <= 0) return 0;
  if (!job.assigned_partner_id) {
    throw new AppError('Verified travel cannot be recovered without an assigned provider.', 409, 'RECOVERY_PROVIDER_MISSING');
  }
  await client.query(
    `INSERT INTO service_cancellation_recovery_balances
       (cancellation_case_id, company_id, customer_id, source_job_id, provider_id,
        amount_paise, provider_amount_paise)
     VALUES ($1, $2::uuid, $3::uuid, $4, $5, $6, $7)`,
    [
      cancellationCase.id,
      request.company_id,
      request.customer_id,
      job.id,
      job.assigned_partner_id,
      amountPaise,
      providerAmountPaise,
    ],
  );
  return amountPaise;
}

async function decideCancellationCase(user, requestId, caseId, body = {}, req) {
  const companyId = support.companyIdOf(user);
  return withTransaction(async (client) => {
    const { request, job } = await loadRequestAndJob(client, requestId, companyId);
    await assertCustomerAccess(user, request, client);
    const result = await client.query(
      `SELECT * FROM service_job_cancellation_cases
       WHERE id = $1 AND service_request_id = $2::uuid AND job_id = $3
       FOR UPDATE`,
      [caseId, request.id, job.id],
    );
    const cancellationCase = result.rows[0];
    if (!cancellationCase || cancellationCase.status !== 'awaiting_customer') {
      throw new AppError('This cancellation case is no longer awaiting a customer decision.', 409, 'CANCELLATION_CASE_CLOSED');
    }
    const action = String(body.action || '');
    if (action === 'continue') {
      if (cancellationCase.case_type !== 'customer') {
        throw new AppError('A provider-requested cancellation must be accepted or disputed.', 409, 'INVALID_CANCELLATION_DECISION');
      }
      const previousStage = cancellationCase.previous_job_stage || 'accepted';
      await client.query(
        `UPDATE energy_provider.jobs
         SET stage = $2, cancellation_previous_stage = NULL, updated_at = NOW()
         WHERE id = $1 AND stage = 'cancellation_pending'`,
        [job.id, previousStage],
      );
      await insertHistory(client, job, previousStage, null, 'Customer chose to continue service.');
      await client.query(
        `UPDATE service_job_cancellation_cases
         SET status = 'continued', resolved_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [cancellationCase.id],
      );
      await insertEvent(client, cancellationCase.id, 'customer', user.id, 'service_continued', 'Customer chose to continue the service.');
      await notifyProvider(client, job, 'cancellation_withdrawn', 'Customer continued the service', `Continue the approved workflow for ${job.reference_id}.`);
      await support.audit(
        req,
        user,
        'customer.service.cancellation.continued',
        'service_request',
        request.id,
        request.site_id,
        'Customer chose to continue the service.',
        client,
      );
      const updated = await latestCase(client, job.id);
      return { cancellationCase: await publicCase(client, updated) };
    }

    if (action === 'dispute') {
      const reason = text(body.reason, 'Dispute reason', 2000);
      await client.query(
        `UPDATE service_job_cancellation_cases
         SET status = 'disputed', dispute_reason = $2, updated_at = NOW()
         WHERE id = $1`,
        [cancellationCase.id, reason],
      );
      if (job.status !== 'cancelled') {
        await client.query(
          `UPDATE energy_provider.jobs
           SET stage = 'cancellation_disputed', cancellation_previous_stage = $2, updated_at = NOW()
           WHERE id = $1`,
          [job.id, cancellationCase.previous_job_stage || 'accepted'],
        );
        await insertHistory(client, job, 'cancellation_disputed', null, 'Customer disputed the proposed settlement; manual review required.');
      }
      await insertEvent(client, cancellationCase.id, 'customer', user.id, 'settlement_disputed', reason);
      await notifyProvider(client, job, 'cancellation_disputed', 'Cancellation settlement disputed', `The customer disputed the settlement for ${job.reference_id}. No cancellation payment was collected.`);
      await notifyCustomer(client, request, job, 'customer.service.cancellation.disputed', 'The settlement is under review. No cancellation was completed or charged.');
      const updated = await latestCase(client, job.id);
      return { cancellationCase: await publicCase(client, updated) };
    }

    if (action !== 'proceed' && action !== 'accept') {
      throw new AppError('Choose continue, proceed, accept, or dispute.', 422, 'VALIDATION_ERROR');
    }
    if (cancellationCase.case_type === 'provider' && action !== 'accept') {
      throw new AppError('Accept or dispute the provider cancellation request.', 422, 'VALIDATION_ERROR');
    }
    if (cancellationCase.case_type === 'customer' && action !== 'proceed') {
      throw new AppError('Choose continue or proceed with cancellation.', 422, 'VALIDATION_ERROR');
    }
    const snapshot = parseJson(cancellationCase.settlement_snapshot);
    if (cancellationCase.case_type === 'customer'
      && snapshot.preCheckInTravelRecovery
      && !hasCheckedIn(job)) {
      const breakdown = buildPreCheckInSettlement(job);
      const amounts = databaseAmounts(breakdown);
      snapshot.breakdown = breakdown;
      snapshot.requiresCompletionPercent = false;
      const deferredAmountPaise = await insertDeferredRecoveryBalance(
        client,
        request,
        job,
        cancellationCase,
        breakdown,
      );
      await client.query(
        `UPDATE service_job_cancellation_cases
         SET work_completion_percent = NULL,
             settlement_snapshot = $2::jsonb,
             work_amount_paise = $3,
             diagnosis_amount_paise = $4,
             additional_amount_paise = $5,
             travel_amount_paise = $6,
             gst_amount_paise = $7,
             total_amount_paise = $8,
             updated_at = NOW()
         WHERE id = $1`,
        [
          cancellationCase.id,
          JSON.stringify(snapshot),
          amounts.work,
          amounts.diagnosis,
          amounts.additional,
          amounts.travel,
          amounts.gst,
          amounts.total,
        ],
      );
      await cancelJobAndSettle(
        client,
        request,
        job,
        cancellationCase,
        breakdown,
        'not_required',
        { deferredTravel: true, deferredAmountPaise },
      );
      await support.audit(
        req,
        user,
        'customer.service.cancellation.travel_deferred',
        'service_request',
        request.id,
        request.site_id,
        'Pre-check-in cancellation completed without immediate payment; verified travel was added to the company balance.',
        client,
      );
      return {
        cancellationCase: await publicCase(client, await latestCase(client, job.id)),
        paymentRequired: false,
        deferredAmount: rupeesFromPaise(deferredAmountPaise),
      };
    }
    const quote = await latestQuote(client, job.id);
    const completionPercent = body.workCompletionPercent == null
      ? null
      : Number(body.workCompletionPercent);
    const breakdown = buildSettlement(job, request, quote, cancellationCase.case_type, completionPercent);
    const amounts = databaseAmounts(breakdown);
    snapshot.breakdown = breakdown;
    snapshot.requiresCompletionPercent = false;
    await client.query(
      `UPDATE service_job_cancellation_cases
       SET status = 'awaiting_payment',
           work_completion_percent = $2,
           settlement_snapshot = $3::jsonb,
           work_amount_paise = $4,
           diagnosis_amount_paise = $5,
           additional_amount_paise = $6,
           travel_amount_paise = $7,
           gst_amount_paise = $8,
           total_amount_paise = $9,
           updated_at = NOW()
       WHERE id = $1`,
      [
        cancellationCase.id,
        completionPercent,
        JSON.stringify(snapshot),
        amounts.work,
        amounts.diagnosis,
        amounts.additional,
        amounts.travel,
        amounts.gst,
        amounts.total,
      ],
    );
    await insertEvent(client, cancellationCase.id, 'customer', user.id, 'settlement_accepted', 'Customer accepted the cancellation settlement.', {
      completionPercent,
      totalAmountPaise: amounts.total,
    });
    if (amounts.total === 0) {
      await cancelJobAndSettle(client, request, job, cancellationCase, breakdown, 'not_required');
    }
    await support.audit(
      req,
      user,
      'customer.service.cancellation.accepted',
      'service_request',
      request.id,
      request.site_id,
      'Customer accepted the cancellation settlement.',
      client,
    );
    const updated = await latestCase(client, job.id);
    return {
      cancellationCase: await publicCase(client, updated),
      paymentRequired: amounts.total > 0,
    };
  });
}

async function finalizePayment(client, request, job, cancellationCase, breakdown, paymentStatus) {
  if (paymentStatus === 'successful' || paymentStatus === 'not_required') {
    await cancelJobAndSettle(client, request, job, cancellationCase, breakdown, paymentStatus);
  }
}

async function completeDemoCancellationPayment(user, requestId, caseId, body = {}, req) {
  if (!isDemoModeEnabled()) {
    throw new AppError('Cancellation demo payments are disabled on this server.', 403, 'DEMO_PAYMENT_DISABLED');
  }
  const idempotencyKey = String(body.idempotencyKey || '').trim();
  const simulatedResult = String(body.simulatedResult || '');
  if (!/^[A-Za-z0-9._:-]{8,100}$/.test(idempotencyKey)) {
    throw new AppError('A valid payment idempotency key is required.', 422, 'VALIDATION_ERROR');
  }
  if (!['success', 'failure'].includes(simulatedResult)) {
    throw new AppError('Choose a simulated payment success or failure.', 422, 'VALIDATION_ERROR');
  }
  const companyId = support.companyIdOf(user);
  return withTransaction(async (client) => {
    const { request, job } = await loadRequestAndJob(client, requestId, companyId);
    await assertCustomerAccess(user, request, client);
    const result = await client.query(
      `SELECT * FROM service_job_cancellation_cases
       WHERE id = $1 AND service_request_id = $2::uuid AND job_id = $3
       FOR UPDATE`,
      [caseId, request.id, job.id],
    );
    const cancellationCase = result.rows[0];
    if (!cancellationCase) throw new AppError('Cancellation case was not found.', 404, 'NOT_FOUND');
    const existingPayment = await client.query(
      `SELECT * FROM service_job_cancellation_payments
       WHERE cancellation_case_id = $1 AND idempotency_key = $2`,
      [cancellationCase.id, idempotencyKey],
    );
    if (existingPayment.rows[0]) {
      const payment = existingPayment.rows[0];
      if (payment.simulated_result !== simulatedResult) {
        throw new AppError('This idempotency key was already used for a different payment result.', 409, 'IDEMPOTENCY_KEY_REUSED');
      }
      return {
        cancellationCase: await publicCase(client, cancellationCase),
        payment: {
          transactionReference: payment.transaction_reference,
          amount: rupeesFromPaise(Number(payment.amount_paise)),
          status: payment.status,
          demo: true,
        },
        replayed: true,
      };
    }
    if (cancellationCase.status === 'settled') {
      const success = await client.query(
        `SELECT * FROM service_job_cancellation_payments
         WHERE cancellation_case_id = $1 AND status = 'successful'
         ORDER BY id DESC LIMIT 1`,
        [cancellationCase.id],
      );
      if (success.rows[0]) {
        const payment = success.rows[0];
        return {
          cancellationCase: await publicCase(client, cancellationCase),
          payment: {
            transactionReference: payment.transaction_reference,
            amount: rupeesFromPaise(Number(payment.amount_paise)),
            status: payment.status,
            demo: true,
          },
          replayed: true,
        };
      }
      throw new AppError('This cancellation settlement is already closed.', 409, 'CANCELLATION_CASE_CLOSED');
    }
    if (cancellationCase.status !== 'awaiting_payment' || Number(cancellationCase.total_amount_paise) <= 0) {
      throw new AppError('There is no cancellation payment due.', 409, 'CANCELLATION_PAYMENT_NOT_DUE');
    }

    const transactionReference = `DEMO-CNL-${crypto.randomUUID()}`;
    const inserted = await client.query(
      `INSERT INTO service_job_cancellation_payments
         (cancellation_case_id, idempotency_key, transaction_reference,
          amount_paise, status, simulated_result)
       VALUES ($1, $2, $3, $4, 'processing', $5)
       RETURNING *`,
      [
        cancellationCase.id,
        idempotencyKey,
        transactionReference,
        Number(cancellationCase.total_amount_paise),
        simulatedResult,
      ],
    );
    await client.query(
      `UPDATE service_job_cancellation_cases
       SET payment_status = 'processing', updated_at = NOW()
       WHERE id = $1`,
      [cancellationCase.id],
    );
    const paymentStatus = simulatedResult === 'success' ? 'successful' : 'failed';
    await client.query(
      `UPDATE service_job_cancellation_payments
       SET status = $2, processed_at = NOW()
       WHERE id = $1`,
      [inserted.rows[0].id, paymentStatus],
    );
    if (paymentStatus === 'successful') {
      const snapshot = parseJson(cancellationCase.settlement_snapshot);
      const breakdown = snapshot.breakdown;
      if (!breakdown || !breakdown.componentsPaise) {
        throw new AppError('The saved cancellation settlement is incomplete.', 500, 'CANCELLATION_SETTLEMENT_INVALID');
      }
      await finalizePayment(client, request, job, cancellationCase, breakdown, 'successful');
    } else {
      await client.query(
        `UPDATE service_job_cancellation_cases
         SET payment_status = 'failed', updated_at = NOW()
         WHERE id = $1`,
        [cancellationCase.id],
      );
    }
    await insertEvent(client, cancellationCase.id, 'customer', user.id, `payment_${paymentStatus}`, `Demo payment ${paymentStatus}.`, {
      transactionReference,
      amountPaise: Number(cancellationCase.total_amount_paise),
    });
    await support.audit(
      req,
      user,
      `customer.service.cancellation.payment.${paymentStatus}`,
      'service_request',
      request.id,
      request.site_id,
      `Cancellation demo payment ${paymentStatus}.`,
      client,
    );
    const updatedCase = await latestCase(client, job.id);
    return {
      cancellationCase: await publicCase(client, updatedCase),
      payment: {
        transactionReference,
        amount: rupeesFromPaise(Number(cancellationCase.total_amount_paise)),
        status: paymentStatus,
        demo: true,
      },
      replayed: false,
    };
  });
}

async function disputeCancellation(user, requestId, caseId, body = {}, req) {
  const companyId = support.companyIdOf(user);
  return withTransaction(async (client) => {
    const { request, job } = await loadRequestAndJob(client, requestId, companyId);
    await assertCustomerAccess(user, request, client);
    const result = await client.query(
      `SELECT * FROM service_job_cancellation_cases
       WHERE id = $1 AND service_request_id = $2::uuid AND job_id = $3
       FOR UPDATE`,
      [caseId, request.id, job.id],
    );
    const cancellationCase = result.rows[0];
    if (!cancellationCase || !['awaiting_customer', 'awaiting_payment', 'settled'].includes(cancellationCase.status)) {
      throw new AppError('This cancellation case cannot be disputed.', 409, 'CANCELLATION_CASE_CLOSED');
    }
    const reason = text(body.reason, 'Dispute reason', 2000);
    await client.query(
      `UPDATE service_job_cancellation_cases
       SET status = 'disputed', dispute_reason = $2, updated_at = NOW()
       WHERE id = $1`,
      [cancellationCase.id, reason],
    );
    if (job.status !== 'cancelled') {
      await client.query(
        `UPDATE energy_provider.jobs
         SET stage = 'cancellation_disputed',
             cancellation_previous_stage = $2,
             updated_at = NOW()
         WHERE id = $1`,
        [job.id, cancellationCase.previous_job_stage || 'accepted'],
      );
      await insertHistory(client, job, 'cancellation_disputed', null, 'Customer disputed the cancellation settlement; manual review required.');
      if (job.assigned_partner_id) {
        await client.query('UPDATE energy_provider.users SET is_busy = 0, updated_at = NOW() WHERE id = $1', [job.assigned_partner_id]);
      }
    }
    await insertEvent(client, cancellationCase.id, 'customer', user.id, 'settlement_disputed', reason);
    await notifyProvider(client, job, 'cancellation_disputed', 'Cancellation settlement disputed', `The settlement for ${job.reference_id} is under review.`);
    await notifyCustomer(client, request, job, 'customer.service.cancellation.disputed', 'Your cancellation dispute was submitted for review.', {
      cancellationCaseId: Number(cancellationCase.id),
    });
    await support.audit(
      req,
      user,
      'customer.service.cancellation.disputed',
      'service_request',
      request.id,
      request.site_id,
      'Customer disputed the cancellation settlement.',
      client,
    );
    return { cancellationCase: await publicCase(client, await latestCase(client, job.id)) };
  });
}

async function submitCustomerFeedback(user, requestId, caseId, body = {}) {
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new AppError('Choose a settlement satisfaction rating from 1 to 5.', 422, 'VALIDATION_ERROR');
  }
  const feedback = String(body.feedback || '').trim().slice(0, 1000);
  const companyId = support.companyIdOf(user);
  return withTransaction(async (client) => {
    const { request, job } = await loadRequestAndJob(client, requestId, companyId);
    await assertCustomerAccess(user, request, client);
    const result = await client.query(
      `UPDATE service_job_cancellation_cases
       SET customer_satisfaction_rating = COALESCE(customer_satisfaction_rating, $3),
           customer_feedback = CASE WHEN customer_satisfaction_rating IS NULL THEN $4 ELSE customer_feedback END,
           updated_at = NOW()
       WHERE id = $1 AND service_request_id = $2::uuid
         AND status IN ('settled', 'disputed') AND payment_status IN ('successful', 'not_required')
       RETURNING *`,
      [caseId, request.id, rating, feedback],
    );
    if (!result.rows[0]) throw new AppError('Feedback is available after the settlement is complete.', 409, 'CANCELLATION_FEEDBACK_NOT_READY');
    await insertEvent(client, caseId, 'customer', user.id, 'customer_feedback_submitted', feedback, { rating });
    return { cancellationCase: await publicCase(client, result.rows[0]) };
  });
}

async function requestProviderCancellation(user, jobId, body = {}) {
  jobId = assertProviderJobId(jobId);
  const reason = text(body.reason, 'Cancellation reason');
  return withTransaction(async (client) => {
    const initial = await client.query('SELECT reference_id FROM energy_provider.jobs WHERE id = $1', [jobId]);
    if (!initial.rows[0]) throw new AppError('Job not found.', 404, 'NOT_FOUND');
    const referenceId = initial.rows[0].reference_id;
    if (!SERVICE_REFERENCE.test(String(referenceId || ''))) {
      throw new AppError('Provider cancellation settlement is only available for Quick Service jobs.', 409, 'UNSUPPORTED_JOB_TYPE');
    }
    const requestResult = await client.query(
      `SELECT * FROM public.service_requests WHERE request_number = $1 FOR UPDATE`,
      [referenceId],
    );
    const request = requestResult.rows[0];
    const jobResult = await client.query(
      `SELECT * FROM energy_provider.jobs WHERE id = $1 FOR UPDATE`,
      [jobId],
    );
    const job = jobResult.rows[0];
    if (!request || !job) throw new AppError('The linked service request could not be found.', 404, 'NOT_FOUND');
    if (String(job.assigned_partner_id) !== String(user.id)) {
      throw new AppError('You are not assigned to this job.', 403, 'FORBIDDEN');
    }
    if (['completed', 'cancelled'].includes(job.status)) {
      throw new AppError('This job is already closed.', 409, 'JOB_ALREADY_CLOSED');
    }
    const existing = await latestCase(client, job.id, { lock: true });
    if (existing && ['awaiting_customer', 'awaiting_payment', 'disputed'].includes(existing.status)) {
      throw new AppError('A cancellation case is already open for this job.', 409, 'CANCELLATION_CASE_EXISTS');
    }
    if (job.status === 'accepted' && job.stage === 'accepted' && !job.checked_in_at) {
      await client.query('SELECT id FROM energy_provider.users WHERE id = $1 FOR UPDATE', [user.id]);
      const countResult = await client.query(
        `SELECT COUNT(*)::int AS count
         FROM service_job_cancellation_cases
         WHERE case_type = 'provider'
           AND initiator_id = $1
           AND previous_job_stage = 'accepted'
           AND created_at >= date_trunc('month', NOW())`,
        [String(user.id)],
      );
      const previousCount = Number(countResult.rows[0].count);
      const penaltyPoints = previousCount >= policy.cancellationMonthlyFreeProviderLimit
        ? policy.cancellationPerformancePenaltyPoints
        : 0;
      const noCharge = presentSettlement(calculateCancellationSettlement({}));
      const cancellationCase = await insertCase(client, {
        request,
        job,
        type: 'provider',
        initiatorId: user.id,
        reason,
        status: 'settled',
        paymentStatus: 'not_required',
        settlement: noCharge,
        previousStage: 'accepted',
        previousJobStatus: 'accepted',
        penaltyPoints,
      });
      await client.query(
        `UPDATE energy_provider.job_partner_responses
         SET response = 'cancelled', decline_reason = $3
         WHERE job_id = $1 AND partner_id = $2 AND response = 'accepted'`,
        [job.id, user.id, reason],
      );
      await client.query(
        `UPDATE energy_provider.jobs
         SET status = 'open', stage = NULL, assigned_partner_id = NULL, assigned_at = NULL,
             trip_start_latitude = NULL, trip_start_longitude = NULL,
             trip_last_latitude = NULL, trip_last_longitude = NULL,
             trip_distance_km = 0, trip_tracking_status = 'awaiting_location',
             trip_tracking_quality = 'unverified', trip_tracking_accuracy_m = NULL,
             trip_tracking_gap_detected = 0, trip_tracking_started_at = NULL,
             trip_tracking_updated_at = NULL, trip_tracking_stopped_at = NULL,
             trip_fee_amount = 0, trip_fee_status = 'not_calculated',
             checked_in_latitude = NULL, checked_in_longitude = NULL,
             checked_in_accuracy_m = NULL, checked_in_at = NULL,
             updated_at = NOW()
         WHERE id = $1`,
        [job.id],
      );
      await client.query('DELETE FROM energy_provider.job_live_locations WHERE job_id = $1', [job.id]);
      await client.query('DELETE FROM energy_provider.job_workflow_steps WHERE job_id = $1', [job.id]);
      await client.query(
        `UPDATE energy_provider.users
         SET is_busy = 0,
             offer_penalty_points = COALESCE(offer_penalty_points, 0) + $2,
             updated_at = NOW()
         WHERE id = $1`,
        [user.id, penaltyPoints],
      );
      await client.query(
        `UPDATE public.service_requests
         SET status = 'searching', assigned_engineer_name = NULL, assigned_at = NULL, updated_at = NOW()
         WHERE id = $1::uuid AND status IN ('assigned', 'scheduled')`,
        [request.id],
      );
      await recordRequestStatus(client, request, 'searching', 'Provider cancelled before check-in; request returned to dispatch.');
      await insertHistory(client, job, 'provider_cancelled_pre_checkin', user.id, reason);
      await insertEvent(client, cancellationCase.id, 'provider', user.id, 'provider_cancelled_pre_checkin', reason, {
        monthlyCancellationCount: previousCount + 1,
        penaltyPoints,
      });
      await notifyCustomer(
        client,
        request,
        job,
        'customer.service.provider_cancelled',
        'Your provider cancelled before arriving. Your request is being matched with another available specialist.',
        { cancellationCaseId: Number(cancellationCase.id), penaltyPoints },
      );
      return {
        cancellationCase: await publicCase(client, cancellationCase),
        requeued: true,
        monthlyCancellationCount: previousCount + 1,
        performancePenaltyPoints: penaltyPoints,
        customerMessage: 'The service request has been returned to provider matching.',
      };
    }

    if (!job.checked_in_at || !['in_progress', 'accepted'].includes(job.status)) {
      throw new AppError('This job is not at a cancellable service stage.', 409, 'INVALID_STATUS_TRANSITION');
    }
    const quote = await latestQuote(client, job.id);
    const requiresPercent = Boolean(quote && quote.status === 'approved');
    const settlement = requiresPercent ? null : buildSettlement(job, request, quote, 'provider', null);
    const deadline = new Date(Date.now() + policy.cancellationResponseTimeoutHours * 60 * 60 * 1000);
    const cancellationCase = await insertCase(client, {
      request,
      job,
      type: 'provider',
      initiatorId: user.id,
      reason,
      previousStage: job.stage,
      previousJobStatus: job.status,
      settlement,
      quote,
      submittedQuote: quote,
      deadline,
    });
    await client.query(
      `UPDATE energy_provider.jobs
       SET cancellation_previous_stage = stage, stage = 'cancellation_pending', updated_at = NOW()
       WHERE id = $1`,
      [job.id],
    );
    await client.query('UPDATE energy_provider.users SET is_busy = 0, updated_at = NOW() WHERE id = $1', [user.id]);
    await insertHistory(client, job, 'cancellation_pending', user.id, 'Provider requested customer settlement and cancellation.');
    await insertEvent(client, cancellationCase.id, 'provider', user.id, 'provider_cancellation_requested', reason, {
      responseDeadlineAt: deadline.toISOString(),
    });
    await notifyCustomer(
      client,
      request,
      job,
      'customer.service.provider_cancellation_requested',
      'The provider requested cancellation after arrival. Review the work percentage and settlement; no payment is collected until you confirm.',
      { cancellationCaseId: Number(cancellationCase.id) },
    );
    return {
      cancellationCase: await publicCase(client, cancellationCase),
      requeued: false,
      released: true,
    };
  });
}

async function requestExpertAssistance(user, jobId, body = {}) {
  jobId = assertProviderJobId(jobId);
  if (body.confirm !== true) {
    throw new AppError('Confirm the expert-help request before submitting it.', 409, 'EXPERT_HELP_CONFIRMATION_REQUIRED', {
      fee: rupeesFromPaise(policy.expertAssistanceFeePaise),
      payer: 'Platform sponsor in demo mode; no customer or provider is charged.',
    });
  }
  const reason = text(body.reason || 'Provider requested expert assistance.', 'Assistance reason');
  return withTransaction(async (client) => {
    const jobResult = await client.query(
      `SELECT * FROM energy_provider.jobs WHERE id = $1 FOR UPDATE`,
      [jobId],
    );
    const job = jobResult.rows[0];
    if (!job) throw new AppError('Job not found.', 404, 'NOT_FOUND');
    if (String(job.assigned_partner_id) !== String(user.id)) {
      throw new AppError('You are not assigned to this job.', 403, 'FORBIDDEN');
    }
    if (job.status !== 'in_progress' || !job.checked_in_at
      || !['checked_in', 'diagnosed', 'parts_used', 'photos_done'].includes(job.stage)) {
      throw new AppError('Expert assistance is only available during active on-site work.', 409, 'INVALID_STATUS_TRANSITION');
    }
    const requestResult = await client.query('SELECT * FROM public.service_requests WHERE request_number = $1', [job.reference_id]);
    const request = requestResult.rows[0];
    if (!request) throw new AppError('The linked service request could not be found.', 404, 'NOT_FOUND');
    const result = await client.query(
      `INSERT INTO service_job_expert_assistance
         (job_id, provider_id, fee_paise, payer, status)
       VALUES ($1, $2, $3, 'platform_demo', 'requested')
       RETURNING *`,
      [job.id, user.id, policy.expertAssistanceFeePaise],
    );
    await notifyCustomer(
      client,
      request,
      job,
      'customer.service.expert_assistance',
      'The provider requested expert assistance. This demo fee is sponsored by the platform; no customer charge applies.',
      { assistanceId: Number(result.rows[0].id), fee: rupeesFromPaise(policy.expertAssistanceFeePaise), payer: 'platform_demo' },
    );
    return {
      assistance: {
        id: Number(result.rows[0].id),
        status: result.rows[0].status,
        fee: rupeesFromPaise(Number(result.rows[0].fee_paise)),
        payer: 'Platform-sponsored demo; neither customer nor provider is charged.',
        reason,
        createdAt: result.rows[0].created_at,
      },
    };
  });
}

async function getProviderCancellationCase(user, jobId) {
  jobId = assertProviderJobId(jobId);
  const job = await JobModel.findById(jobId);
  if (!job) throw new AppError('Job not found.', 404, 'NOT_FOUND');
  if (String(job.assigned_partner_id) !== String(user.id)) {
    throw new AppError('You are not assigned to this job.', 403, 'FORBIDDEN');
  }
  if (db.driver !== 'postgres') {
    return { cancellationCase: null, expertAssistance: null };
  }
  return withTransaction(async (client) => {
    const cancellationCase = await latestCase(client, jobId);
    const assistance = await client.query(
      `SELECT id, fee_paise, payer, status, confirmed_at, resolved_at
       FROM service_job_expert_assistance
       WHERE job_id = $1
       ORDER BY id DESC
       LIMIT 1`,
      [jobId],
    );
    return {
      cancellationCase: cancellationCase ? await publicCase(client, cancellationCase) : null,
      expertAssistance: assistance.rows[0] ? {
        id: Number(assistance.rows[0].id),
        fee: rupeesFromPaise(Number(assistance.rows[0].fee_paise)),
        payer: assistance.rows[0].payer,
        status: assistance.rows[0].status,
        confirmedAt: assistance.rows[0].confirmed_at,
        resolvedAt: assistance.rows[0].resolved_at,
      } : null,
    };
  });
}

async function submitProviderFeedback(user, jobId, body = {}) {
  jobId = assertProviderJobId(jobId);
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new AppError('Choose a settlement satisfaction rating from 1 to 5.', 422, 'VALIDATION_ERROR');
  }
  const feedback = String(body.feedback || '').trim().slice(0, 1000);
  return withTransaction(async (client) => {
    const jobResult = await client.query('SELECT * FROM energy_provider.jobs WHERE id = $1 FOR UPDATE', [jobId]);
    const job = jobResult.rows[0];
    if (!job) throw new AppError('Job not found.', 404, 'NOT_FOUND');
    if (String(job.assigned_partner_id) !== String(user.id)) {
      throw new AppError('You are not assigned to this job.', 403, 'FORBIDDEN');
    }
    const cancellationCase = await latestCase(client, job.id, { lock: true });
    if (!cancellationCase || !['settled', 'disputed'].includes(cancellationCase.status)
      || cancellationCase.payment_status !== 'successful') {
      throw new AppError('Provider feedback is available after successful customer settlement.', 409, 'CANCELLATION_FEEDBACK_NOT_READY');
    }
    if (cancellationCase.provider_satisfaction_rating != null) {
      return { cancellationCase: await publicCase(client, cancellationCase), alreadySubmitted: true };
    }
    const updated = await client.query(
      `UPDATE service_job_cancellation_cases
       SET provider_satisfaction_rating = $2, provider_feedback = $3, updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [cancellationCase.id, rating, feedback],
    );
    await insertEvent(client, cancellationCase.id, 'provider', user.id, 'provider_feedback_submitted', feedback, { rating });
    return { cancellationCase: await publicCase(client, updated.rows[0]), alreadySubmitted: false };
  });
}

async function expireOverdueCancellationCases() {
  const due = await withTransaction(async (client) => {
    const result = await client.query(
      `SELECT id, service_request_id, job_id
       FROM service_job_cancellation_cases
       WHERE status = 'awaiting_customer' AND response_deadline_at <= NOW()
       ORDER BY response_deadline_at
       LIMIT 50`,
    );
    return result.rows;
  });
  let expiredCount = 0;
  for (const dueCase of due) {
    const expired = await withTransaction(async (client) => {
      const requestResult = await client.query(
        `SELECT * FROM public.service_requests WHERE id = $1::uuid FOR UPDATE`,
        [dueCase.service_request_id],
      );
      const request = requestResult.rows[0];
      const jobResult = await client.query(
        `SELECT * FROM energy_provider.jobs WHERE id = $1 FOR UPDATE`,
        [dueCase.job_id],
      );
      const job = jobResult.rows[0];
      const caseResult = await client.query(
        `SELECT * FROM service_job_cancellation_cases
         WHERE id = $1 AND status = 'awaiting_customer' AND response_deadline_at <= NOW()
         FOR UPDATE`,
        [dueCase.id],
      );
      const cancellationCase = caseResult.rows[0];
      if (!request || !job || !cancellationCase) return false;
      await client.query(
        `UPDATE service_job_cancellation_cases
         SET status = 'disputed',
             dispute_reason = 'Customer did not respond before the cancellation review deadline.',
             updated_at = NOW()
         WHERE id = $1`,
        [cancellationCase.id],
      );
      if (job.status !== 'cancelled') {
        await client.query(
          `UPDATE energy_provider.jobs
           SET stage = 'cancellation_disputed',
               cancellation_previous_stage = $2,
               updated_at = NOW()
           WHERE id = $1`,
          [job.id, cancellationCase.previous_job_stage || 'accepted'],
        );
        await insertHistory(client, job, 'cancellation_disputed', null, 'Customer response timed out; manual review required. No payment was collected.');
        if (job.assigned_partner_id) {
          await client.query('UPDATE energy_provider.users SET is_busy = 0, updated_at = NOW() WHERE id = $1', [job.assigned_partner_id]);
        }
      }
      await insertEvent(client, cancellationCase.id, 'system', null, 'response_timeout', 'Customer did not respond before the deadline. No automatic charge or cancellation was made.');
      await notifyProvider(client, job, 'cancellation_timeout', 'Cancellation request escalated', `The cancellation settlement for ${job.reference_id} timed out and requires review.`);
      await notifyCustomer(client, request, job, 'customer.service.cancellation.timeout', 'The cancellation request timed out and was escalated. No payment was collected.');
      return true;
    });
    if (expired) expiredCount += 1;
  }
  return { expiredCount };
}

module.exports = {
  cancelUnassignedRequest,
  completeDemoCancellationPayment,
  createCustomerCancellationCase,
  decideCancellationCase,
  disputeCancellation,
  estimateCancellationCase,
  expireOverdueCancellationCases,
  getCustomerCancellationRecoveryBalance,
  getCustomerCancellationCase,
  getCustomerCancellationEstimate,
  getProviderCancellationCase,
  hasCheckedIn,
  buildPreCheckInSettlement,
  reserveCompanyRecoveryInstallment,
  requestExpertAssistance,
  requestProviderCancellation,
  submitCustomerFeedback,
  submitProviderFeedback,
};
