const test = require('node:test');
const assert = require('node:assert/strict');

const { db } = require('../../db/energy_provider');
const JobModel = require('../../models/energy_provider/JobModel');
const {
  JobQuoteModel,
  LiveLocationModel,
  WorkflowStepModel,
  PhotoModel,
  PartModel,
  StageHistoryModel,
  NotificationModel,
  AuditLogModel,
} = require('../../models/energy_provider/MarketplaceModels');
const WorkflowService = require('./workflowService');
const customerOtpService = require('../energy_service/otp.service');
const servicePaymentService = require('../energy_service/customer/service-payment.service');
const ServiceRequestSyncModel = require('../../models/energy_provider/ServiceRequestSyncModel');

test('check-in uses the latest GPS quality after recording the arrival point', async () => {
  const originals = {
    findById: JobModel.findById,
    updateById: JobModel.updateById,
    transaction: db.transaction,
    assertAssigned: WorkflowService.assertAssigned,
    updateStep: WorkflowService.updateStep,
    advanceStage: WorkflowService.advanceStage,
    appendTripPoint: WorkflowService.appendTripPoint,
    upsertLocation: LiveLocationModel.upsert,
    syncRequest: ServiceRequestSyncModel.transitionByReference,
  };
  const job = {
    id: 500,
    reference_id: 'QS-2026-000122',
    job_type: 'service',
    assigned_partner_id: 17,
    status: 'accepted',
    stage: 'accepted',
    latitude: 18.52,
    longitude: 73.85,
    trip_distance_km: 3.2,
    trip_tracking_status: 'tracking',
    trip_tracking_quality: 'incomplete',
  };
  let saved = { ...job };

  try {
    JobModel.findById = async () => saved;
    JobModel.updateById = async (_id, updates) => {
      saved = { ...saved, ...updates };
      return saved;
    };
    db.transaction = async (callback) => callback({
      get: async () => job,
    });
    WorkflowService.assertAssigned = async () => job;
    WorkflowService.updateStep = async () => {};
    WorkflowService.advanceStage = async () => {};
    WorkflowService.appendTripPoint = async () => ({
      ...job,
      trip_tracking_quality: 'verified',
      trip_distance_km: 3.2,
    });
    LiveLocationModel.upsert = async () => {};
    ServiceRequestSyncModel.transitionByReference = async () => {};

    const result = await WorkflowService.checkIn({ id: 17 }, 500, {
      location: {
        latitude: 18.52,
        longitude: 73.85,
        accuracyM: 25,
        capturedAt: Date.now(),
      },
    });

    assert.equal(result.trip.trackingQuality, 'verified');
    assert.equal(saved.trip_tracking_quality, 'verified');
    assert.equal(saved.trip_fee_amount, 238);
  } finally {
    JobModel.findById = originals.findById;
    JobModel.updateById = originals.updateById;
    db.transaction = originals.transaction;
    WorkflowService.assertAssigned = originals.assertAssigned;
    WorkflowService.updateStep = originals.updateStep;
    WorkflowService.advanceStage = originals.advanceStage;
    WorkflowService.appendTripPoint = originals.appendTripPoint;
    LiveLocationModel.upsert = originals.upsertLocation;
    ServiceRequestSyncModel.transitionByReference = originals.syncRequest;
  }
});

test('arrival eligibility requires a fresh accurate fix inside the site radius', async () => {
  const originalAssertAssigned = WorkflowService.assertAssigned;
  const job = {
    id: 501,
    status: 'accepted',
    stage: 'accepted',
    latitude: 18.52,
    longitude: 73.85,
  };
  WorkflowService.assertAssigned = async () => job;
  try {
    const location = {
      latitude: 18.52,
      longitude: 73.85,
      accuracyM: 25,
      capturedAt: Date.now(),
    };
    const result = await WorkflowService.arrivalEligibility({ id: 17 }, 501, { location });
    assert.equal(result.canCheckIn, true);
    assert.equal(result.distanceMeters, 0);

    await assert.rejects(
      WorkflowService.arrivalEligibility({ id: 17 }, 501, {
        location: { ...location, capturedAt: Date.now() - 60000 },
      }),
      /stale/i,
    );
    const outsideRadius = await WorkflowService.arrivalEligibility({ id: 17 }, 501, {
      location: { ...location, latitude: 18.53, capturedAt: Date.now() },
    });
    assert.equal(outsideRadius.canCheckIn, false);
  } finally {
    WorkflowService.assertAssigned = originalAssertAssigned;
  }
});

test('trip tracking started after acceptance remains unverified without a measured route', async () => {
  const originalUpdateById = JobModel.updateById;
  const job = {
    id: 503,
    trip_tracking_status: 'awaiting_location',
    trip_tracking_quality: 'unverified',
    trip_distance_km: 0,
    trip_last_latitude: null,
    trip_last_longitude: null,
  };
  try {
    JobModel.updateById = async (_id, updates) => updates;
    const updated = await WorkflowService.appendTripPoint(job, {
      latitude: 18.52,
      longitude: 73.85,
      accuracyM: 25,
      capturedAt: Date.now(),
    }, {});

    assert.equal(updated.trip_tracking_quality, 'incomplete');
    assert.equal(updated.trip_tracking_gap_detected, true);
  } finally {
    JobModel.updateById = originalUpdateById;
  }
});

test('linked service estimates are calculated and held for customer approval', async () => {
  const originals = {
    findById: JobModel.findById,
    transaction: db.transaction,
    findLatestByJob: JobQuoteModel.findLatestByJob,
    create: JobQuoteModel.create,
  };
  const job = {
    id: 501,
    reference_id: 'QS-2026-000123',
    assigned_partner_id: 17,
    status: 'in_progress',
    stage: 'diagnosed',
    priority_surcharge: 200,
  };
  let latest = null;
  let savedQuote = null;

  try {
    JobModel.findById = async () => job;
    db.transaction = async (callback) => callback({
      get: async () => job,
    });
    JobQuoteModel.findLatestByJob = async () => latest;
    JobQuoteModel.create = async (record) => {
      savedQuote = record;
      latest = {
        ...record,
        id: 801,
        service_charge: record.serviceCharge,
        parts_total: record.partsTotal,
        priority_surcharge: record.prioritySurcharge,
        total_amount: record.totalAmount,
        gst_rate: record.gstRate,
        gst_amount: record.gstAmount,
        created_at: '2026-01-01T00:00:00.000Z',
      };
      return latest;
    };

    const result = await WorkflowService.submitEstimate({ id: 17 }, 501, {
      serviceCharge: 1000,
      parts: [{ name: 'Cooling fan', quantity: 2, unitCost: 125.5, lineTotal: 0 }],
      materialPhotoRef: 'material-photo.jpg',
      materialBillRef: 'material-bill-001',
    });

    assert.equal(savedQuote.status, 'pending_customer');
    assert.equal(savedQuote.revision, 1);
    assert.equal(savedQuote.parts[0].lineTotal, 251);
    assert.equal(savedQuote.partsTotal, 251);
    assert.equal(savedQuote.prioritySurcharge, 200);
    assert.equal(savedQuote.totalAmount, 1451);
    assert.equal(savedQuote.gstRate, 18);
    assert.equal(savedQuote.gstAmount, 261.18);
    assert.equal(result.quote.status, 'pending_customer');
    assert.equal(result.quote.prioritySurcharge, 200);
    assert.equal(result.quote.subtotalAmount, 1451);
    assert.equal(result.quote.totalAmount, 1712.18);

    await assert.rejects(
      WorkflowService.submitEstimate({ id: 17 }, 501, {
        serviceCharge: 200,
        parts: [],
      }),
      { status: 409 },
    );
    assert.equal(savedQuote.revision, 1);
  } finally {
    JobModel.findById = originals.findById;
    db.transaction = originals.transaction;
    JobQuoteModel.findLatestByJob = originals.findLatestByJob;
    JobQuoteModel.create = originals.create;
  }
});

test('linked service jobs cannot record unapproved parts and receive job-specific OTPs', async () => {
  const originalFindById = JobModel.findById;
  const originalSendOtp = customerOtpService.sendOtp;
  const originalGetPartnerPaymentStatus = servicePaymentService.getPartnerPaymentStatus;
  const job = {
    id: 502,
    reference_id: 'QS-2026-000124',
    assigned_partner_id: 17,
    status: 'in_progress',
    stage: 'photos_done',
    customer_otp: '123456',
    customer_phone: '+919876543210',
  };

  try {
    JobModel.findById = async () => job;
    let paymentStatus = 'due';
    servicePaymentService.getPartnerPaymentStatus = async () => ({ status: paymentStatus, amount: 1250 });
    await assert.rejects(
      WorkflowService.saveParts({ id: 17 }, 502, {
        parts: [{ name: 'Fuse', quantity: 1, unitCost: 10 }],
      }),
      { status: 409 },
    );

    let otpRequest;
    customerOtpService.sendOtp = async (input) => {
      otpRequest = input;
      return { expiresIn: 300, cooldownSeconds: 30 };
    };
    await assert.rejects(
      WorkflowService.requestCompletionOtp({ id: 17 }, 502),
      { status: 409 },
    );
    assert.equal(otpRequest, undefined);
    paymentStatus = 'paid';
    const result = await WorkflowService.requestCompletionOtp({ id: 17 }, 502);
    assert.equal(otpRequest.identifier, job.customer_phone);
    assert.equal(otpRequest.channel, 'sms');
    assert.equal(otpRequest.purpose, 'svc_completion:QS-2026-000124');
    assert.match(otpRequest.purpose, /^svc_completion:QS-\d{4}-\d{6}$/);
    assert.equal(result.deliveryChannel, 'sms');
  } finally {
    JobModel.findById = originalFindById;
    customerOtpService.sendOtp = originalSendOtp;
    servicePaymentService.getPartnerPaymentStatus = originalGetPartnerPaymentStatus;
  }
});

test('assigned partner can simulate payment only after a linked service job reaches photos_done', async () => {
  const originalFindById = JobModel.findById;
  const originalCompleteDemoPayment = servicePaymentService.completePartnerDemoPayment;
  const job = {
    id: 503,
    reference_id: 'QS-2026-000125',
    assigned_partner_id: 17,
    status: 'in_progress',
    stage: 'photos_done',
  };
  let paymentRequest;

  try {
    JobModel.findById = async () => job;
    servicePaymentService.completePartnerDemoPayment = async (...args) => {
      paymentRequest = args;
      return { payment: { status: 'paid', demo: true } };
    };

    const result = await WorkflowService.completeDemoCustomerPayment({ id: 17 }, 503);
    assert.deepEqual(result, { payment: { status: 'paid', demo: true } });
    assert.deepEqual(paymentRequest, [{ id: 17 }, 503]);

    job.stage = 'parts_used';
    await assert.rejects(
      WorkflowService.completeDemoCustomerPayment({ id: 17 }, 503),
      { status: 409 },
    );
    assert.deepEqual(paymentRequest, [{ id: 17 }, 503]);
  } finally {
    JobModel.findById = originalFindById;
    servicePaymentService.completePartnerDemoPayment = originalCompleteDemoPayment;
  }
});

test('completed Quick Service job records partner earnings after demo payment and OTP sign-off', async () => {
  const originals = {
    findById: JobModel.findById,
    transaction: db.transaction,
    findSteps: WorkflowStepModel.findByJob,
    findPhotos: PhotoModel.findByJob,
    findParts: PartModel.findByJob,
    updateStep: WorkflowService.updateStep,
    createStageHistory: StageHistoryModel.create,
    createNotification: NotificationModel.create,
    createAuditLog: AuditLogModel.create,
    getPaymentStatus: servicePaymentService.getPartnerPaymentStatus,
    verifyOtp: customerOtpService.verifyOtp,
    syncRequest: ServiceRequestSyncModel.transitionByReference,
  };
  const job = {
    id: 504,
    reference_id: 'QS-2026-000126',
    assigned_partner_id: 17,
    status: 'in_progress',
    stage: 'photos_done',
    service_charge: 1000,
    service_gst_amount: 0,
    customer_phone: '+919876543210',
    title: 'Quick Service repair',
  };
  let earningsInsert;
  let requestTransition;

  try {
    JobModel.findById = async () => job;
    db.transaction = async (callback) => callback({
      run: async (sql, params = []) => {
        if (sql.includes("SET `status` = 'completed'")) {
          job.status = 'completed';
          job.stage = 'completed';
          return { affectedRows: 1 };
        }
        if (sql.includes('INSERT INTO `earnings`')) {
          earningsInsert = { sql, params };
        }
        return { affectedRows: 1 };
      },
    });
    WorkflowStepModel.findByJob = async () => [{ step_number: 2, status: 'done' }];
    PhotoModel.findByJob = async () => [{ photo_type: 'before' }, { photo_type: 'after' }];
    PartModel.findByJob = async () => [{ line_total: 200 }];
    WorkflowService.updateStep = async () => {};
    StageHistoryModel.create = async () => {};
    NotificationModel.create = async () => {};
    AuditLogModel.create = async () => {};
    servicePaymentService.getPartnerPaymentStatus = async () => ({
      status: 'paid',
      amount: 1200,
      demo: true,
    });
    customerOtpService.verifyOtp = async () => ({ status: 'verified' });
    ServiceRequestSyncModel.transitionByReference = async (...args) => {
      requestTransition = args;
    };

    const result = await WorkflowService.completeJob(
      { id: 17 },
      job.id,
      {
        customerOtp: '123456',
        checklist: [
          { id: 'work_completed', checked: true },
          { id: 'customer_satisfied', checked: true },
          { id: 'site_cleaned', checked: true },
        ],
      },
      {},
    );

    assert.equal(result.status, 'completed');
    assert.equal(result.totalBill, 1200);
    assert.equal(result.payoutAmount, 1080);
    assert.match(earningsInsert.sql, /'pending'/);
    assert.deepEqual(earningsInsert.params.slice(0, 6), [17, 504, 1200, 120, 0, 1080]);
    assert.equal(requestTransition[1].toStatus, 'completed');
  } finally {
    JobModel.findById = originals.findById;
    db.transaction = originals.transaction;
    WorkflowStepModel.findByJob = originals.findSteps;
    PhotoModel.findByJob = originals.findPhotos;
    PartModel.findByJob = originals.findParts;
    WorkflowService.updateStep = originals.updateStep;
    StageHistoryModel.create = originals.createStageHistory;
    NotificationModel.create = originals.createNotification;
    AuditLogModel.create = originals.createAuditLog;
    servicePaymentService.getPartnerPaymentStatus = originals.getPaymentStatus;
    customerOtpService.verifyOtp = originals.verifyOtp;
    ServiceRequestSyncModel.transitionByReference = originals.syncRequest;
  }
});
