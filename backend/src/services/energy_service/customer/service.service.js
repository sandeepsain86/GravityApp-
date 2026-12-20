const { normalizePhone } = require('../../../utils/energy_service/phone');
const AppError = require('../../../utils/energy_service/AppError');
const { withTransaction } = require('../../../utils/energy_service/transaction');
const { assertStatusChange } = require('../../../domain/energy_service/customerStatus');
const { resolveSubmission, validateAnswers } = require('../../../domain/energy_service/serviceFlow');
const serviceModel = require('../../../models/energy_service/customer/service.model');
const customerModel = require('../../../models/energy_service/customer/customer.model');
const attachmentModel = require('../../../models/energy_service/customer/attachment.model');
const historyModel = require('../../../models/energy_service/customer/history.model');
const notificationModel = require('../../../models/energy_service/notification.model');
const presenters = require('./presenters');
const support = require('./support');
const JobService = require('../../energy_provider/jobService');
const JobCommunicationService = require('../../energy_provider/jobCommunicationService');
const serviceRatings = require('./service-rating.service');
const { isDemoModeEnabled } = require('../../../utils/demo-mode');
const {
  cancellationFeeAmount,
  cancellationFeePercent,
  presentTripEstimate,
  roundedKm,
  visitAmount,
} = require('../../energy_provider/tripFees');
const servicePayments = require('./service-payment.service');
const {
  assertClientServiceCharge,
  priorityOfferAmount,
  standardTaskCharge,
} = require('./service-pricing');

const MANAGE = 'customer.services.manage';
const MARKETPLACE_CATEGORIES = {
  electrician: 'Electrician',
  panel_mcc: 'Panel / MCC',
  cabling: 'Cabling',
  electrical_safety_audit: 'Compliance & Audit',
  vfd_servo: 'VFD / Drives',
  plc: 'PLC / SCADA',
  hmi: 'PLC / SCADA',
  scada: 'PLC / SCADA',
  emergency_marketplace: 'Emergency Service',
};

function answerValue(answers, keys) {
  const answer = answers.find((item) => keys.includes(String(item.field.key || '').toLowerCase()));
  return answer ? String(answer.valueText || '').trim() : '';
}

function marketplaceSchedule(date, time) {
  if (!date || !time) return null;
  const iso = new Date(`${support.asDateString(date)}T${time}:00+05:30`);
  return Number.isNaN(iso.getTime()) ? null : iso.toISOString();
}

function marketplaceJobRecord({ row, site, user, flow, resolved, details, body }) {
  const phone = user.phone ? normalizePhone(user.phone) : '';
  const email = String(user.email || '').trim().toLowerCase();
  if (!phone && !email) {
    throw new AppError(
      'Add a verified phone number or email before requesting a service partner.',
      422,
      'CUSTOMER_CONTACT_REQUIRED',
    );
  }

  const answers = details.answers;
  const equipment = answerValue(answers, ['equipment', 'equipment_type', 'device', 'device_type']);
  const brand = answerValue(answers, ['brand', 'make', 'manufacturer']);
  const equipmentModel = answerValue(answers, ['model', 'equipment_model']);
  const selections = resolved.choices.map((choice) => choice.option.name).filter(Boolean);
  const generatedTitle = `${flow.category.name}: ${selections.slice(0, 2).join(' / ') || 'Service request'}`;
  const title = String(body.requestTitle || generatedTitle).slice(0, 160);
  const priorityLevel = body.priorityLevel || 'standard';
  const priorityOffer = priorityOfferAmount(priorityLevel, body.priorityOffer);
  const fixedServiceCharge = standardTaskCharge(resolved.choices);
  const description = [
    flow.category.summary,
    body.requestDetails ? `Request details: ${body.requestDetails}` : '',
    `Service priority: ${priorityLevel}`,
    priorityOffer ? `Priority extra charge: INR ${priorityOffer}` : '',
    body.requestedWithinHours ? `Requested within: ${body.requestedWithinHours} hours` : '',
    ...selections.map((selection) => `Selected service: ${selection}`),
    ...answers.map((answer) => `${answer.field.label}: ${answer.valueText}`),
  ].filter(Boolean).join('\n').slice(0, 4000);
  const issueTags = selections.concat(
    answers
      .filter((answer) => /issue|fault|work_type|service_type/i.test(answer.field.key || ''))
      .map((answer) => answer.valueText),
  );

  return {
    referenceId: row.request_number,
    title,
    description,
    category: MARKETPLACE_CATEGORIES[flow.category.code] || flow.category.name,
    equipment: equipment || flow.category.name,
    equipmentModel,
    brand,
    issueTags: [...new Set(issueTags)].slice(0, 30),
    urgency: priorityLevel,
    prioritySurcharge: priorityOffer,
    serviceCharge: fixedServiceCharge || 0,
    customerName: user.name || user.email || 'Customer',
    customerCompany: row.company_name,
    customerPhone: phone,
    customerEmail: email,
    customerUserId: user.id,
    siteAddress: site.address,
    siteArea: site.city,
    latitude: site.latitude,
    longitude: site.longitude,
    scheduledAt: marketplaceSchedule(row.preferred_date, row.preferred_time),
  };
}

function marketplaceQuote(job) {
  if (!job || !job.quote_id) return null;
  let parts = [];
  try {
    parts = Array.isArray(job.quote_parts) ? job.quote_parts : JSON.parse(job.quote_parts || '[]');
  } catch (_err) {
    throw new AppError('The partner estimate could not be read.', 500, 'INVALID_PARTNER_QUOTE');
  }
  return {
    id: job.quote_id,
    revision: job.quote_revision,
    serviceCharge: Number(job.quote_service_charge || 0),
    partsTotal: Number(job.quote_parts_total || 0),
    prioritySurcharge: Number(job.quote_priority_surcharge || 0),
    subtotalAmount: Number(job.quote_service_charge || 0)
      + Number(job.quote_parts_total || 0)
      + Number(job.quote_priority_surcharge || 0),
    gstRate: Number(job.quote_gst_rate || 0),
    gstAmount: Number(job.quote_gst_amount || 0),
    totalAmount: Number(job.quote_service_charge || 0)
      + Number(job.quote_parts_total || 0)
      + Number(job.quote_priority_surcharge || 0)
      + Number(job.quote_gst_amount || 0),
    parts,
    status: job.quote_status,
    decisionNote: job.quote_decision_note || '',
    createdAt: job.quote_created_at,
    decidedAt: job.quote_decided_at,
  };
}

function categoryJson(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    summary: row.summary,
    intro: row.intro || '',
    iconKey: row.icon_key,
    sortOrder: row.sort_order,
  };
}

function assembleSteps(stepRows, optionRows, fieldRows, choiceRows) {
  const optionsByStep = new Map();
  optionRows.forEach((row) => {
    const list = optionsByStep.get(row.step_id) || [];
    list.push({
      id: row.id,
      code: row.code,
      name: row.name,
      summary: row.summary,
      iconKey: row.icon_key,
      sortOrder: row.sort_order,
      status: row.status,
      nextAction: row.next_action,
      nextActionLabel: row.next_action_label,
    });
    optionsByStep.set(row.step_id, list);
  });
  const choicesByField = new Map();
  choiceRows.forEach((row) => {
    const list = choicesByField.get(row.field_id) || [];
    list.push({
      id: row.id,
      value: row.value,
      label: row.label,
      summary: row.summary,
      sortOrder: row.sort_order,
      status: row.status,
    });
    choicesByField.set(row.field_id, list);
  });
  const fieldsByStep = new Map();
  fieldRows.forEach((row) => {
    const list = fieldsByStep.get(row.step_id) || [];
    list.push({
      id: row.id,
      key: row.field_key,
      label: row.label,
      type: row.field_type,
      required: row.required,
      placeholder: row.placeholder,
      helpText: row.help_text,
      sortOrder: row.sort_order,
      status: row.status,
      options: choicesByField.get(row.id) || [],
    });
    fieldsByStep.set(row.step_id, list);
  });
  return stepRows.map((row) => ({
    id: row.id,
    code: row.code,
    title: row.title,
    summary: row.summary,
    kind: row.step_kind,
    sortOrder: row.sort_order,
    status: row.status,
    parentOptionId: row.parent_option_id,
    followsStepId: row.follows_step_id,
    options: optionsByStep.get(row.id) || [],
    fields: fieldsByStep.get(row.id) || [],
  }));
}

async function loadFlow(categoryId, client) {
  const category = await serviceModel.findCategory(categoryId, client);
  if (!category) return null;
  const stepRows = await serviceModel.listSteps(categoryId, client);
  const stepIds = stepRows.map((row) => row.id);
  const optionRows = await serviceModel.listOptions(stepIds, client);
  const fieldRows = await serviceModel.listFields(stepIds, client);
  const choiceRows = await serviceModel.listFieldOptions(fieldRows.map((row) => row.id), client);
  return {
    category: categoryJson(category),
    steps: assembleSteps(stepRows, optionRows, fieldRows, choiceRows),
  };
}

function parseStored(fieldType, valueText) {
  if (fieldType !== 'multiselect') return valueText;
  try {
    const parsed = JSON.parse(valueText);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_err) {
    return [];
  }
}

async function shapeAnswers(rows, client) {
  const fieldIds = rows.map((row) => row.field_id);
  const choices = await serviceModel.listFieldOptions(fieldIds, client);
  const labels = new Map();
  choices.forEach((choice) => {
    labels.set(`${choice.field_id}:${choice.value}`, choice.label);
  });
  return rows.map((row) => {
    const value = parseStored(row.field_type, row.value_text);
    let displayValue = row.value_text;
    if (row.field_type === 'select') {
      displayValue = labels.get(`${row.field_id}:${row.value_text}`) || row.value_text;
    } else if (row.field_type === 'multiselect') {
      displayValue = value.map((item) => labels.get(`${row.field_id}:${item}`) || item).join(', ');
    }
    return {
      fieldId: row.field_id,
      fieldKey: row.field_key,
      label: row.label,
      fieldType: row.field_type,
      value,
      displayValue,
    };
  });
}

function shapeSelections(rows) {
  let nextAction = null;
  let nextActionLabel = null;
  const selections = rows.map((row) => {
    if (row.next_action) {
      nextAction = row.next_action;
      nextActionLabel = row.next_action_label;
    }
    return {
      stepId: row.step_id,
      stepCode: row.step_code,
      stepTitle: row.step_title,
      optionId: row.option_id,
      optionCode: row.option_code,
      optionName: row.option_name,
      optionSummary: row.option_summary,
      nextAction: row.next_action,
      nextActionLabel: row.next_action_label,
      sortOrder: row.sort_order,
    };
  });
  return { selections, nextAction, nextActionLabel };
}

async function presentRequest(companyId, row, client, withHistory) {
  const [attachments, history, selectionRows, answerRows, statuses, marketplaceJob] = await Promise.all([
    attachmentModel.listByEntity(companyId, 'service_request', row.id, client),
    withHistory ? historyModel.list(companyId, 'service_request', row.id, client) : Promise.resolve(null),
    serviceModel.listSelections(row.id, client),
    serviceModel.listAnswers(row.id, client),
    withHistory ? serviceModel.listStatuses(client) : Promise.resolve([]),
    serviceModel.findMarketplaceJob(row.request_number, client),
  ]);
  const shaped = shapeSelections(selectionRows);
  const answers = await shapeAnswers(answerRows, client);
  const statusLabels = {};
  statuses.forEach((status) => {
    statusLabels[status.code] = status.name;
  });
  return presenters.serviceRequest(row, {
    ...shaped,
    answers,
    marketplaceJobStatus: marketplaceJob ? marketplaceJob.job_status : null,
    marketplaceJobStage: marketplaceJob ? marketplaceJob.job_stage : null,
    marketplacePartnerAssigned: !!(marketplaceJob && marketplaceJob.assigned_partner_id),
    serviceCharge: marketplaceJob ? marketplaceJob.service_charge : null,
    prioritySurcharge: marketplaceJob ? marketplaceJob.priority_surcharge : null,
    tripFeeAmount: marketplaceJob ? marketplaceJob.trip_fee_amount : null,
    tripFeeStatus: marketplaceJob ? marketplaceJob.trip_fee_status : null,
    quote: marketplaceQuote(marketplaceJob),
    tripEstimate: presentTripEstimate(marketplaceJob),
    attachments,
    history: withHistory ? history : null,
    statusLabels,
  });
}

async function listCategories(user) {
  support.companyIdOf(user);
  const rows = await serviceModel.listCategories();
  return { categories: rows.map(categoryJson) };
}

async function categoryServices(user, categoryId) {
  support.companyIdOf(user);
  const flow = await loadFlow(categoryId);
  if (!flow) support.notFound('Service category');
  return flow;
}

async function listRequests(user, query) {
  const companyId = support.companyIdOf(user);
  const page = support.pageOf(query);
  const result = await serviceModel.listRequests({
    companyId,
    status: query.status,
    siteId: query.siteId,
    categoryId: query.categoryId,
    q: query.q,
    limit: page.limit,
    offset: page.offset,
  });
  return support.paged(result, page.page, page.limit, (row) => presenters.serviceRequest(row));
}

async function getRequest(user, id) {
  const companyId = support.companyIdOf(user);
  const row = await serviceModel.findRequest(id, companyId);
  if (!row) support.notFound('Service request');
  return { serviceRequest: await presentRequest(companyId, row, null, true) };
}

async function getSignoffOtp(user, id) {
  const companyId = support.companyIdOf(user);
  const row = await serviceModel.findRequest(id, companyId);
  if (!row) support.notFound('Service request');
  const latest = await notificationModel.findLatestSignoffOtp(user.id, id);
  const signoffOtp = latest && latest.metadata && latest.metadata.signoffCode
    ? String(latest.metadata.signoffCode)
    : null;
  return { signoffOtp };
}

function cancellationEstimate(job, requestStatus) {
  const approvedQuote = job && job.quote_status === 'approved';
  const baseAmount = approvedQuote
    ? Number(job.quote_total_amount || 0) + Number(job.quote_gst_amount || 0)
    : Number(job && job.service_charge || 0) + Number(job && job.priority_surcharge || 0);
  const stageLabels = {
    searching: 'Searching for a specialist',
    assigned: 'Specialist assigned',
    scheduled: 'Service scheduled',
    in_progress: 'Work in progress',
  };
  const baseDescription = approvedQuote
    ? 'approved quote total, including parts and GST'
    : 'fixed service charge plus priority extra charge';
  return {
    amount: cancellationFeeAmount(baseAmount, requestStatus),
    baseAmount,
    baseDescription,
    lifecycleStatus: requestStatus,
    stageLabel: stageLabels[requestStatus] || requestStatus,
    feePercent: cancellationFeePercent(requestStatus),
    paymentStatus: 'not_collected_in_app',
    currency: 'INR',
  };
}

function assertCancellationFeeConfirmation(body, cancellation) {
  if (!body || body.confirmCancellationFee !== true) {
    throw new AppError(
      'Review and confirm the current cancellation fee before cancelling.',
      409,
      'CANCELLATION_FEE_CONFIRMATION_REQUIRED',
      cancellation,
    );
  }
  const expectedFee = Number(body.expectedCancellationFee);
  const expectedPercent = Number(body.expectedCancellationFeePercent);
  const expectedBase = Number(body.expectedCancellationBaseAmount);
  if (!Number.isFinite(expectedFee)
    || !Number.isFinite(expectedPercent)
    || !Number.isFinite(expectedBase)
    || Math.abs(expectedFee - cancellation.amount) > 0.5
    || Math.abs(expectedPercent - cancellation.feePercent) > 0.001
    || Math.abs(expectedBase - cancellation.baseAmount) > 0.5
    || body.expectedCancellationStatus !== cancellation.lifecycleStatus) {
    throw new AppError(
      'The cancellation fee changed. Review the updated amount before cancelling.',
      409,
      'CANCELLATION_FEE_CHANGED',
      cancellation,
    );
  }
}

async function assertCanCancelServiceRequest(user, companyId, request) {
  if (support.actorKind(user, MANAGE) === 'manage') return;
  const customer = await customerModel.findByUserAndCompany(user.id, companyId);
  if (!customer || customer.id !== request.customer_id) {
    throw new AppError('Only the requester or a company manager can cancel this service request.', 403, 'FORBIDDEN');
  }
}

async function getCancellationEstimate(user, id) {
  const companyId = support.companyIdOf(user);
  const request = await serviceModel.findRequest(id, companyId);
  if (!request) support.notFound('Service request');
  await assertCanCancelServiceRequest(user, companyId, request);
  if (!['searching', 'assigned', 'scheduled', 'in_progress'].includes(request.status)) {
    throw new AppError('This service request can no longer be cancelled.', 409, 'INVALID_STATUS_TRANSITION');
  }
  const job = await serviceModel.findMarketplaceJob(request.request_number);
  if (!job || ['completed', 'cancelled'].includes(job.job_status)) {
    throw new AppError('This service request can no longer be cancelled.', 409, 'INVALID_STATUS_TRANSITION');
  }
  return { cancellationEstimate: cancellationEstimate(job, request.status) };
}

async function createRequest(user, body, req) {
  support.assertIdentity(user, body);
  const companyId = support.companyIdOf(user);
  support.assertNotPast(body.preferredDate, 'Preferred date');
  const flow = await loadFlow(body.categoryId);
  if (!flow) support.notFound('Service category');
  const hasEmergencyDetails = body.requestTitle !== undefined || body.requestDetails !== undefined;
  if (hasEmergencyDetails && flow.category.code !== 'emergency_marketplace') {
    throw new AppError('Custom request details are only allowed for Emergency Service.', 422, 'VALIDATION_ERROR');
  }
  if (flow.category.code === 'emergency_marketplace' && !body.requestTitle) {
    throw new AppError('Describe the emergency before submitting.', 422, 'VALIDATION_ERROR');
  }
  const resolved = resolveSubmission(flow.steps, body.selections);
  const priorityLevel = body.priorityLevel || 'standard';
  const priorityOffer = priorityOfferAmount(priorityLevel, body.priorityOffer);
  const fixedServiceCharge = standardTaskCharge(resolved.choices);
  assertClientServiceCharge(body.standardTaskCharge, fixedServiceCharge);
  const pricedBody = {
    ...body,
    priorityOffer,
    standardTaskCharge: fixedServiceCharge || 0,
  };
  const details = validateAnswers(resolved.forms, body.answers);
  const actor = support.actorKind(user, MANAGE);
  assertStatusChange('service_request', 'submitted', 'searching', actor);
  try {
    const result = await withTransaction(async (client) => {
      const site = await support.assertSite(companyId, body.siteId, client);
      if (site.latitude == null || site.longitude == null
        || !Number.isFinite(Number(site.latitude)) || !Number.isFinite(Number(site.longitude))) {
        throw new AppError(
          'Add a map pin to this site before requesting an Energy Hub specialist.',
          422,
          'SITE_LOCATION_REQUIRED',
        );
      }
      const customer = await support.ensureCustomer(user, client);
      const row = await serviceModel.insertRequest({
        customerId: customer.id,
        companyId,
        siteId: body.siteId,
        categoryId: flow.category.id,
        status: 'searching',
        priority: details.priority,
        priorityLevel,
        priorityOffer,
        requestedWithinHours: body.requestedWithinHours || null,
        preferredDate: body.preferredDate || null,
        preferredTime: body.preferredTime || null,
      }, client);
      await serviceModel.insertSelections(row.id, resolved.choices, client);
      await serviceModel.insertAnswers(row.id, details.answers, client);
      await serviceModel.insertMarketplaceJob(
        marketplaceJobRecord({ row, site, user, flow, resolved, details, body: pricedBody }),
        client,
      );
      await support.recordStatus(client, {
        companyId,
        entityType: 'service_request',
        entityId: row.id,
        toStatus: 'submitted',
        user,
        note: 'Request submitted.',
      });
      await support.recordStatus(client, {
        companyId,
        entityType: 'service_request',
        entityId: row.id,
        fromStatus: 'submitted',
        toStatus: 'searching',
        user,
        note: 'Searching for a specialist.',
      });
      await support.linkAttachments(client, {
        companyId,
        entityType: 'service_request',
        entityId: row.id,
        attachmentIds: body.attachmentIds,
      });
      await support.audit(
        req,
        user,
        'customer.service.submit',
        'service_request',
        row.id,
        row.site_id,
        'Service request submitted.',
        client,
      );
      const serviceRequest = await presentRequest(companyId, row, client, true);
      return {
        serviceRequest,
        confirmation: {
          serviceRequestId: row.id,
          requestNumber: row.request_number,
          status: row.status,
          statusLabel: row.status_label,
          submittedAt: row.submitted_at,
        },
      };
    });
    return {
      ...result,
      confirmation: { ...result.confirmation, offerDispatchStatus: 'marketplace_open' },
    };
  } catch (err) {
    support.mapDbError(err);
  }
}

async function transitionRequest(user, id, toStatus, req, body) {
  const companyId = support.companyIdOf(user);
  const actor = support.actorKind(user, MANAGE);
  const note = body && body.note;
  try {
    return await withTransaction(async (client) => {
      const unlocked = await serviceModel.findRequest(id, companyId, client);
      if (!unlocked) support.notFound('Service request');
      if (toStatus === 'cancelled') {
        await serviceModel.findMarketplaceJobForUpdate(unlocked.request_number, client);
      }
      const current = await serviceModel.findRequest(id, companyId, client, true);
      if (!current) support.notFound('Service request');
      assertStatusChange('service_request', current.status, toStatus, actor);
      const marketplaceJob = await serviceModel.findMarketplaceJob(current.request_number, client);
      let cancellation = null;
      if (toStatus === 'cancelled'
        && (!marketplaceJob || ['completed', 'cancelled'].includes(marketplaceJob.job_status))) {
        throw new AppError('This service request can no longer be cancelled.', 409, 'INVALID_STATUS_TRANSITION');
      }
      if (toStatus === 'cancelled'
        && marketplaceJob
        && marketplaceJob.job_stage === 'customer_declined'
        && marketplaceJob.trip_fee_status !== 'paid') {
        throw new AppError(
          'Pay the declined-service visit fee to close this request.',
          409,
          'SERVICE_TRAVEL_FEE_REQUIRED',
        );
      }
      if (toStatus === 'cancelled' && marketplaceJob) {
        await assertCanCancelServiceRequest(user, companyId, current);
        cancellation = cancellationEstimate(marketplaceJob, current.status);
        assertCancellationFeeConfirmation(body, cancellation);
      }
      if (marketplaceJob && ['assigned', 'in_progress', 'completed'].includes(toStatus)) {
        throw new AppError(
          'Assignment, work progress, and completion are controlled by the partner workflow.',
          409,
          'STATUS_MANAGED_BY_PARTNER_WORKFLOW',
        );
      }
      if (toStatus === 'assigned' && !(body && body.assignedEngineerName)) {
        throw new AppError('Enter the assigned specialist name.', 422, 'VALIDATION_ERROR', [{
          path: 'assignedEngineerName',
          message: 'Enter the assigned specialist name.',
        }]);
      }
      const row = await serviceModel.setStatus(id, companyId, {
        status: toStatus,
        setEngineer: toStatus === 'assigned',
        assignedEngineerName: body && body.assignedEngineerName,
      }, client);
      if (toStatus === 'cancelled') {
        await serviceModel.cancelMarketplaceJob(
          current.request_number,
          client,
          cancellation ? cancellation.amount : 0,
        );
      }
      await support.recordStatus(client, {
        companyId,
        entityType: 'service_request',
        entityId: id,
        fromStatus: current.status,
        toStatus,
        user,
        note,
      });
      await support.audit(
        req,
        user,
        'customer.service.status',
        'service_request',
        id,
        row.site_id,
        'Service request status changed.',
        client,
      );
      return {
        serviceRequest: await presentRequest(companyId, row, client, true),
        ...(cancellation ? { cancellationEstimate: cancellation } : {}),
      };
    });
  } catch (err) {
    support.mapDbError(err);
  }
}

function cancelRequest(user, id, body, req) {
  return transitionRequest(user, id, 'cancelled', req, body);
}

async function completeTravelFeePayment(user, id, req) {
  const companyId = support.companyIdOf(user);
  const actor = support.actorKind(user, MANAGE);
  try {
    return await withTransaction(async (client) => {
      const unlocked = await serviceModel.findRequest(id, companyId, client);
      if (!unlocked) support.notFound('Service request');
      await serviceModel.findMarketplaceJobForUpdate(unlocked.request_number, client);
      const current = await serviceModel.findRequest(id, companyId, client, true);
      if (!current) support.notFound('Service request');
      assertStatusChange('service_request', current.status, 'cancelled', actor);
      await assertCanCancelServiceRequest(user, companyId, current);
      const job = await serviceModel.findMarketplaceJob(current.request_number, client);
      if (!job || job.job_stage !== 'customer_declined' || job.trip_fee_status !== 'payment_due') {
        throw new AppError('There is no declined-service visit fee due for this request.', 409, 'SERVICE_TRAVEL_FEE_NOT_DUE');
      }
      const travelFee = await servicePayments.recordDemoTravelFeePayment(user, current.id, job, client);
      const row = await serviceModel.setStatus(id, companyId, {
        status: 'cancelled',
        setEngineer: false,
      }, client);
      await serviceModel.cancelMarketplaceJob(current.request_number, client, Number(job.trip_fee_amount));
      await serviceModel.markMarketplaceTripFeePaid(current.request_number, client);
      await support.recordStatus(client, {
        companyId,
        entityType: 'service_request',
        entityId: id,
        fromStatus: current.status,
        toStatus: 'cancelled',
        user,
        note: 'Customer paid the declined-service visit and travel fee.',
      });
      await support.audit(
        req,
        user,
        'customer.service.travel_fee.paid',
        'service_request',
        id,
        row.site_id,
        'Demo visit and travel fee recorded; service request closed.',
        client,
      );
      return {
        serviceRequest: await presentRequest(companyId, row, client, true),
        travelFee,
      };
    });
  } catch (err) {
    support.mapDbError(err);
  }
}

function changeStatus(user, id, body, req) {
  return transitionRequest(user, id, body.status, req, body);
}

async function decideQuote(user, id, body, req) {
  const companyId = support.companyIdOf(user);
  try {
    return await withTransaction(async (client) => {
      const unlocked = await serviceModel.findRequest(id, companyId, client);
      if (!unlocked) support.notFound('Service request');
      const job = await serviceModel.findMarketplaceJobForUpdate(unlocked.request_number, client);
      const request = await serviceModel.findRequest(id, companyId, client, true);
      if (!request) support.notFound('Service request');
      if (support.actorKind(user, MANAGE) !== 'manage') {
        const customer = await customerModel.findByUserAndCompany(user.id, companyId, client);
        if (!customer || customer.id !== request.customer_id) {
          throw new AppError('Only the requester or a company manager can decide this estimate.', 403, 'FORBIDDEN');
        }
      }
      if (request.status !== 'in_progress') {
        throw new AppError('A service estimate can be reviewed after the partner diagnosis.', 409, 'QUOTE_NOT_READY');
      }
      if (!job) support.notFound('Marketplace job');
      if (job.stage !== 'diagnosed' || !job.assigned_partner_id) {
        throw new AppError('The partner has not submitted a reviewable estimate.', 409, 'QUOTE_NOT_READY');
      }
      const quote = await serviceModel.findPendingMarketplaceQuote(job.id, client);
      if (!quote || quote.status !== 'pending_customer') {
        throw new AppError('There is no pending partner estimate to review.', 409, 'QUOTE_NOT_PENDING');
      }

      await serviceModel.decideMarketplaceQuote({
        job,
        quote,
        decision: body.decision,
        note: body.note,
        tripFeeAmount: body.decision === 'reject' ? visitAmount(job.trip_distance_km) : null,
      }, client);
      await support.audit(
        req,
        user,
        `customer.service.quote.${body.decision}`,
        'service_request',
        request.id,
        request.site_id,
        `Partner estimate ${body.decision}d.`,
        client,
      );
      return { serviceRequest: await presentRequest(companyId, request, client, true) };
    });
  } catch (err) {
    support.mapDbError(err);
  }
}

async function requestHistory(user, id) {
  const companyId = support.companyIdOf(user);
  const row = await serviceModel.findRequest(id, companyId);
  if (!row) support.notFound('Service request');
  const [history, statuses] = await Promise.all([
    historyModel.list(companyId, 'service_request', id),
    serviceModel.listStatuses(),
  ]);
  const labels = {};
  statuses.forEach((status) => {
    labels[status.code] = status.name;
  });
  return {
    statusHistory: history.map((event) => ({
      ...presenters.statusEvent(event),
      fromLabel: event.old_status ? (labels[event.old_status] || event.old_status) : null,
      toLabel: labels[event.new_status] || event.new_status,
    })),
  };
}

async function getLiveLocation(user, id) {
  const companyId = support.companyIdOf(user);
  const request = await serviceModel.findRequest(id, companyId);
  if (!request) support.notFound('Service request');
  if (support.actorKind(user, MANAGE) !== 'manage') {
    const customer = await customerModel.findByUserAndCompany(user.id, companyId);
    if (!customer || customer.id !== request.customer_id) {
      throw new AppError('Only the requester or a company manager can view live location.', 403, 'FORBIDDEN');
    }
  }
  const job = await serviceModel.findMarketplaceLiveLocation(request.request_number);
  const active = job && ['accepted', 'in_progress'].includes(job.job_status) &&
    job.assigned_partner_id != null;
  if (!active || job.latitude == null || job.longitude == null) {
    return {
      available: false,
      status: active ? 'waiting_for_partner_location' : 'not_active',
      demo: isDemoModeEnabled(),
    };
  }
  const updatedAt = new Date(job.updated_at);
  const stale = Number.isNaN(updatedAt.getTime()) || Date.now() - updatedAt.getTime() > 120000;
  return {
    available: true,
    stale,
    demo: isDemoModeEnabled(),
    location: {
      latitude: Number(job.latitude),
      longitude: Number(job.longitude),
      accuracyM: job.accuracy_m == null ? null : Number(job.accuracy_m),
      headingDegrees: job.heading_degrees == null ? null : Number(job.heading_degrees),
      speedMps: job.speed_mps == null ? null : Number(job.speed_mps),
      updatedAt: job.updated_at,
    },
    trip: {
      travelledKm: roundedKm(job.trip_distance_km),
      trackingStatus: job.trip_tracking_status || 'not_started',
      trackingQuality: job.trip_tracking_quality || 'unverified',
    },
    site: {
      latitude: job.site_latitude == null ? null : Number(job.site_latitude),
      longitude: job.site_longitude == null ? null : Number(job.site_longitude),
    },
  };
}

async function getNearbyPartners(user, id) {
  const companyId = support.companyIdOf(user);
  const request = await serviceModel.findRequest(id, companyId);
  if (!request) support.notFound('Service request');
  if (support.actorKind(user, MANAGE) !== 'manage') {
    const customer = await customerModel.findByUserAndCompany(user.id, companyId);
    if (!customer || customer.id !== request.customer_id) {
      throw new AppError('Only the requester or a company manager can view nearby specialists.', 403, 'FORBIDDEN');
    }
  }

  const job = await serviceModel.findMarketplaceJob(request.request_number);
  const site = {
    latitude: job && job.site_latitude != null
      ? Number(job.site_latitude)
      : (request.site_latitude == null ? null : Number(request.site_latitude)),
    longitude: job && job.site_longitude != null
      ? Number(job.site_longitude)
      : (request.site_longitude == null ? null : Number(request.site_longitude)),
  };
  if (!job) return { nearbyCount: 0, nearbyPartners: [], assigned: null, site };

  if (job.assigned_partner_id) {
    const live = await getLiveLocation(user, id);
    return {
      nearbyCount: 0,
      nearbyPartners: [],
      assigned: live.available ? live : null,
      site,
    };
  }

  const nearbyPartners = job.job_status === 'open' && request.status === 'searching'
    ? await JobService.listNearbyServicePartners(job.id)
    : [];
  return {
    nearbyCount: nearbyPartners.length,
    nearbyPartners,
    assigned: null,
    site,
  };
}

async function customerConversationJob(user, requestId) {
  const companyId = support.companyIdOf(user);
  const request = await serviceModel.findRequest(requestId, companyId);
  if (!request) support.notFound('Service request');
  const customer = await customerModel.findByUserAndCompany(user.id, companyId);
  if (!customer || customer.id !== request.customer_id) {
    throw new AppError('Only the requester can use this conversation.', 403, 'FORBIDDEN');
  }
  const job = await serviceModel.findMarketplaceJob(request.request_number);
  if (!job || !job.assigned_partner_id) {
    throw new AppError('The conversation opens after a partner is assigned.', 409, 'JOB_CONVERSATION_NOT_READY');
  }
  return job.id;
}

async function customerCommunication(user, requestId, action) {
  try {
    const jobId = await customerConversationJob(user, requestId);
    return await action({ type: 'customer', id: user.id }, jobId);
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (Number.isInteger(error.status)) {
      throw new AppError(error.message, error.status, 'JOB_COMMUNICATION_ERROR', error.details);
    }
    throw error;
  }
}

function listJobMessages(user, id) {
  return customerCommunication(user, id, (actor, jobId) =>
    JobCommunicationService.listMessages(actor, jobId));
}

function sendJobMessage(user, id, body) {
  return customerCommunication(user, id, (actor, jobId) =>
    JobCommunicationService.sendMessage(actor, jobId, body));
}

function setJobConversationBlock(user, id, blocked) {
  return customerCommunication(user, id, (actor, jobId) =>
    JobCommunicationService.setBlocked(actor, jobId, blocked));
}

function reportJobConversation(user, id, reason) {
  return customerCommunication(user, id, (actor, jobId) =>
    JobCommunicationService.reportMessage(actor, jobId, reason));
}

function getServiceRating(user, id) {
  return serviceRatings.getRating(user, id);
}

function submitServiceRating(user, id, body, req) {
  return serviceRatings.submitRating(user, id, body, req);
}

module.exports = {
  marketplaceJobRecord,
  cancellationEstimate,
  assertCancellationFeeConfirmation,
  listCategories,
  categoryServices,
  listRequests,
  getRequest,
  getSignoffOtp,
  getCancellationEstimate,
  createRequest,
  cancelRequest,
  completeTravelFeePayment,
  changeStatus,
  decideQuote,
  requestHistory,
  getLiveLocation,
  getNearbyPartners,
  listJobMessages,
  sendJobMessage,
  setJobConversationBlock,
  reportJobConversation,
  getPendingServiceRating: serviceRatings.getPendingRating,
  getServiceRating,
  submitServiceRating,
};
