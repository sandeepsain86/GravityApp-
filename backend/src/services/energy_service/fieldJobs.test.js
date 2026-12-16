const assert = require('node:assert/strict');
const test = require('node:test');
const fieldModel = require('../../models/energy_service/field.model');
const siteModel = require('../../models/energy_service/site.model');
const auditService = require('./audit.service');
const serviceRequestService = require('./customer/service.service');
const fieldService = require('./field.service');

const requestId = 'c0a80123-4567-489a-8abc-0123456789ab';

function quickServiceRequest(overrides = {}) {
  return {
    id: requestId,
    requestNumber: 'QS-2026-000005',
    categoryName: 'PLC / SCADA',
    status: 'searching',
    statusLabel: 'Searching for a partner',
    priority: 'scheduled',
    siteAddress: 'Industrial Road',
    siteCity: 'Jaipur',
    submittedAt: '2026-11-30T08:56:32.000Z',
    createdAt: '2026-11-30T08:56:32.000Z',
    updatedAt: '2026-11-30T08:56:32.000Z',
    ...overrides,
  };
}

test('job history includes company-scoped Quick Service requests in newest-first order', async () => {
  const originalListJobs = fieldModel.listJobs;
  const originalListRequests = serviceRequestService.listRequests;
  fieldModel.listJobs = async (companyId) => {
    assert.equal(companyId, 'company-1');
    return [{
      id: 'legacy-job-id',
      code: 'EC-001',
      title: 'Legacy job',
      status: 'open',
      created_at: '2026-11-29T08:56:32.000Z',
    }];
  };
  serviceRequestService.listRequests = async (user, query) => {
    assert.equal(user.company_id, 'company-1');
    assert.deepEqual(query, { page: 1, limit: 40 });
    return { items: [quickServiceRequest()] };
  };

  try {
    const result = await fieldService.listJobs({ company_id: 'company-1' });
    assert.deepEqual(result.jobs.map((job) => job.id), [
      `qs:${requestId}`,
      'legacy-job-id',
    ]);
    assert.equal(result.jobs[0].source, 'quick_service');
    assert.equal(result.jobs[0].status, 'searching');
    assert.equal(result.jobs[0].location, 'Industrial Road, Jaipur');
    assert.equal(result.jobs[0].trackingAvailable, false);
  } finally {
    fieldModel.listJobs = originalListJobs;
    serviceRequestService.listRequests = originalListRequests;
  }
});

test('Quick Service details stay company-scoped and marketplace-managed', async () => {
  const originalGetRequest = serviceRequestService.getRequest;
  const user = { company_id: 'company-1', role: 'DIRECTOR_OWNER' };
  const quote = {
    id: 'quote-1',
    revision: 1,
    status: 'pending_customer',
    serviceCharge: 1000,
    partsTotal: 250,
    totalAmount: 1250,
  };
  serviceRequestService.getRequest = async (actor, id) => {
    assert.equal(actor, user);
    assert.equal(id, requestId);
    return {
      serviceRequest: quickServiceRequest({
        status: 'assigned',
        assignedEngineerName: 'Partner',
        quote,
      }),
    };
  };

  try {
    const result = await fieldService.getJob(user, `qs:${requestId}`);
    assert.equal(result.job.status, 'assigned');
    assert.equal(result.job.engineerName, 'Partner');
    assert.deepEqual(result.job.quote, quote);
    assert.equal(result.job.estimateAmount, quote.totalAmount);
    await assert.rejects(
      fieldService.setJobStatus(user, `qs:${requestId}`, { status: 'completed' }),
      { code: 'JOB_STATUS_MANAGED_BY_MARKETPLACE' },
    );
  } finally {
    serviceRequestService.getRequest = originalGetRequest;
  }
});

test('standard emergency requests create a scheduled job and retain offer and timing details', async () => {
  const originals = {
    findById: siteModel.findById,
    insertJob: fieldModel.insertJob,
    insertSignal: fieldModel.insertSignal,
    createAuditLog: auditService.createAuditLog,
  };
  const saved = {};
  siteModel.findById = async (id) => ({ id, company_id: 'company-1', site_name: 'Plant 1' });
  fieldModel.insertJob = async (record) => {
    saved.job = record;
    return {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      code: 'EC-TEST',
      title: record.title,
      category: record.category,
      priority: record.priority,
      status: 'open',
      location_label: record.locationLabel,
      eta_minutes: record.etaMinutes,
      notes: record.notes,
    };
  };
  fieldModel.insertSignal = async (record) => {
    saved.signal = record;
    return {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      job_id: record.jobId,
      kind: record.kind,
      title: record.title,
      detail: record.detail,
      eta_minutes: record.etaMinutes,
      actor_name: record.actorName,
    };
  };
  auditService.createAuditLog = async () => {};

  try {
    const result = await fieldService.createSignal({
      id: 'user-1',
      name: 'Customer',
      company_id: 'company-1',
      role: 'DIRECTOR_OWNER',
    }, {
      kind: 'emergency',
      title: 'Power failure',
      detail: 'Production line stopped',
      siteId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      priorityLevel: 'standard',
      priorityOffer: 0,
      preferredDate: '2026-12-20',
      preferredTime: '9:00 AM',
    }, {});

    assert.equal(saved.job.priority, 'scheduled');
    assert.equal(saved.job.etaMinutes, null);
    assert.ok(saved.job.notes.length <= 500);
    assert.equal(saved.job.notes.includes('Priority extra charge: INR 0'), true);
    assert.equal(saved.job.notes.includes('Preferred date: 2026-12-20'), true);
    assert.equal(saved.job.notes.includes('Preferred time: 9:00 AM'), true);
    assert.equal(saved.signal.kind, 'emergency');
    assert.equal(saved.signal.etaMinutes, null);
    assert.equal(result.job.priority, 'scheduled');
  } finally {
    siteModel.findById = originals.findById;
    fieldModel.insertJob = originals.insertJob;
    fieldModel.insertSignal = originals.insertSignal;
    auditService.createAuditLog = originals.createAuditLog;
  }
});
