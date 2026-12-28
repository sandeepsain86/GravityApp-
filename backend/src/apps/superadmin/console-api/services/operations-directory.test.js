const assert = require('node:assert/strict');
const test = require('node:test');
const { pool } = require('../../../../config/energy_service/db');
const {
  cleanFaultDescription,
  createOperationsDirectory,
  getJobs,
  getPartners,
  getProjects,
  getRepairs,
  mapExpertiseReview,
  mapJob,
  repairStage,
  summarizeJobs,
} = require('./operations-directory');

test('job summary separates active, completed, and terminal non-active jobs', () => {
  assert.deepEqual(summarizeJobs([
    { status: 'open' },
    { status: 'accepted' },
    { status: 'in_progress' },
    { status: 'completed' },
    { status: 'cancelled' },
    { status: 'declined' },
  ]), {
    totalJobs: 6,
    activeJobs: 3,
    completedJobs: 1,
    cancelledJobs: 1,
    declinedJobs: 1,
  });
});

test('expertise review projection includes requested skills without exposing unrelated application details', () => {
  const result = mapExpertiseReview({
    id: 31,
    mobile: '9000000000',
    email: 'partner@example.invalid',
    bankDetails: { accountNumber: 'sensitive' },
    personalDetails: { fullName: 'Partner One' },
    professionalDetails: { qualification: 'ITI', experience: '5 years' },
    specializations: {
      approvalStatus: 'pending',
      submittedAt: '2026-03-01T10:00:00.000Z',
      categories: {
        electricalWork: {
          enabled: true,
          skills: ['wiring'],
          groups: { automation: ['PLC'] },
        },
        solar: { enabled: false, skills: [] },
      },
    },
  });

  assert.deepEqual(result, {
    id: '31',
    name: 'Partner One',
    partnerRole: 'Partner',
    qualification: 'ITI',
    experience: '5 years',
    submittedAt: '2026-03-01T10:00:00.000Z',
    expertise: ['electrical Work: wiring, PLC'],
  });
  assert.equal('email' in result, false);
  assert.equal('bankDetails' in result, false);
});

test('project reader preserves canonical status and maps real request, detail, and milestone fields', async () => {
  let queryText = '';
  const result = await getProjects(async (sql) => {
    queryText = sql;
    return { rows: [{
      id: 'project-uuid',
      request_number: 'PRJ-10',
      title: 'Plant control upgrade',
      estimated_scope: 'Three control panels',
      description: 'Replace legacy controls',
      requirements: 'PLC integration',
      preferred_timeline: 'Q4 2026',
      budget_amount: '1250000.00',
      budget_currency: 'INR',
      status: 'in_progress',
      created_at: '2026-01-01T00:00:00.000Z',
      submitted_at: '2026-01-02T00:00:00.000Z',
      completed_at: null,
      company_name: 'Example Industries',
      site_name: 'Main plant',
      category_name: 'Automation Projects',
      project_type_name: 'New PLC System',
      details: { material_hold: 'true', project_code: 'PX-1' },
      milestones: [{
        id: 'milestone-1',
        title: 'Panel installation',
        sequence: 1,
        status: 'in_progress',
        plannedStart: '2026-01-10',
        dueDate: '2026-02-01',
        completedAt: null,
        clientSignoffStatus: 'pending',
        leadEngineerName: 'Engineer A',
        budgetAmount: 500000,
        materialCost: 125000,
        partnerPayout: 50000,
        billedAmount: 200000,
      }],
      status_history: [{
        oldStatus: 'approved',
        newStatus: 'in_progress',
        note: 'Work started',
        changedAt: '2026-02-01T00:00:00.000Z',
      }],
    }] };
  });
  assert.match(queryText, /project_milestones/);
  assert.match(queryText, /project_status_history|project_request_details/);
  assert.equal(result.items[0].id, 'PRJ-10');
  assert.equal(result.items[0].requestId, 'project-uuid');
  assert.equal(result.items[0].status, 'in_progress');
  assert.equal(result.items[0].description, 'Replace legacy controls');
  assert.equal(result.items[0].currency, 'INR');
  assert.deepEqual(result.items[0].details, { material_hold: 'true', project_code: 'PX-1' });
  assert.equal(result.items[0].milestones[0].clientSignoffStatus, 'pending');
  assert.equal(result.items[0].statusHistory[0].note, 'Work started');
});

test('job faults render JSON arrays as readable text and hide generic demo placeholders', () => {
  assert.equal(
    cleanFaultDescription('["Overcurrent",{"label":"Cooling fan","description":"bearing noise"}]'),
    'Overcurrent · Cooling fan: bearing noise',
  );
  assert.equal(cleanFaultDescription('Demo job'), '');
  assert.equal(cleanFaultDescription('Motor trips under load'), 'Motor trips under load');
});

test('open job value uses stored customer quote or stored base and service charges only', () => {
  const activity = new Map();
  const baseRow = {
    id: 8,
    reference_id: 'JOB-8',
    job_type: 'service',
    target_role: 'service_partner',
    status: 'open',
    urgency: 'high',
    total_bill: 0,
    base_pay: 450,
    service_charge: 50,
    description: 'Inspection required',
  };
  const estimated = mapJob(baseRow, activity);
  assert.equal(estimated.amount, 500);
  assert.equal(estimated.amountSource, 'base pay and service charge');

  const quoted = mapJob({ ...baseRow, total_bill: 1250 }, activity);
  assert.equal(quoted.amount, 1250);
  assert.equal(quoted.amountSource, 'customer quote');

  const serviceDetails = mapJob({
    ...baseRow,
    total_bill: 1250,
    service_quote_revision: 2,
    service_quote_status: 'pending_customer',
    service_quote_service_charge: 800,
    service_quote_parts_total: 450,
    service_quote_total_amount: 1250,
    trip_distance_km: '3.2',
    trip_tracking_status: 'tracking',
    trip_tracking_quality: 'verified',
    trip_fee_status: 'not_calculated',
    trip_fee_amount: 0,
    travel_fee_payment_status: 'paid',
    travel_fee_payment_amount_paise: '22400',
    travel_fee_payment_provider_status: 'demo_paid',
  }, activity);
  assert.deepEqual(serviceDetails.serviceQuote, {
    revision: 2,
    status: 'pending_customer',
    serviceCharge: 800,
    partsTotal: 450,
    totalAmount: 1250,
  });
  assert.equal(serviceDetails.tripEstimate.travelledKm, 3.2);
  assert.equal(serviceDetails.tripEstimate.cancellationEstimateAmount, 77);
  assert.equal(serviceDetails.tripEstimate.visitEstimateAmount, null);
  assert.equal(serviceDetails.travelFeePaymentStatus, 'paid');
  assert.equal(serviceDetails.travelFeePaymentAmount, 224);
  assert.equal(serviceDetails.travelFeePaymentDemo, true);

  const readyForPayment = mapJob({
    ...baseRow,
    job_type: 'service',
    stage: 'photos_done',
    service_quote_status: 'approved',
    service_quote_service_charge: 800,
    service_quote_total_amount: 1250,
    parts_total: 450,
  }, activity);
  assert.equal(readyForPayment.customerPaymentStatus, 'due');
  assert.equal(readyForPayment.customerPaymentAmount, 1250);

  const unpriced = mapJob({ ...baseRow, base_pay: 0, service_charge: 0 }, activity);
  assert.equal(unpriced.amount, 0);
  assert.equal(unpriced.amountSource, null);
  assert.equal(unpriced.customerPaymentStatus, 'not_due');

  const completed = mapJob({
    ...baseRow,
    status: 'completed',
    customer_payment_status: 'created',
    customer_payment_amount_paise: '12550',
  }, activity);
  assert.equal(completed.customerPaymentStatus, 'pending');
  assert.equal(completed.customerPaymentAmount, 125.5);
  assert.equal(mapJob({ ...baseRow, status: 'completed' }, activity).customerPaymentStatus, 'due');
});

test('job reader includes stored quote GST without requiring a GST column', async () => {
  const originalQuery = pool.query;
  let jobsQuery = '';
  pool.query = async (sql) => {
    if (sql.includes('SELECT COUNT(*)::int AS total FROM energy_provider.jobs job')) {
      return { rows: [{ total: 1 }] };
    }
    if (sql.includes('SELECT job.id') && sql.includes('FROM energy_provider.jobs job')) {
      jobsQuery = sql;
      return {
        rows: [{
          id: 8,
          reference_id: 'JOB-8',
          job_type: 'service',
          target_role: 'service_partner',
          status: 'open',
          service_quote_revision: 2,
          service_quote_status: 'pending_customer',
          service_quote_service_charge: 1451,
          service_quote_parts_total: 0,
          service_quote_total_amount: 1712.18,
        }],
      };
    }
    if (sql.includes('FROM energy_provider.job_stage_history')) return { rows: [] };
    if (sql.includes('FROM energy_provider.users partner')) return { rows: [] };
    throw new Error('Unexpected operations directory query');
  };

  try {
    const result = await createOperationsDirectory().getData('jobs');
    assert.match(jobsQuery, /to_jsonb\(quote\)->>'gst_amount'/);
    assert.doesNotMatch(jobsQuery, /\bquote\.gst_amount\b/);
    assert.equal(result.jobs[0].serviceQuote.totalAmount, 1712.18);
  } finally {
    pool.query = originalQuery;
  }
});

test('job list query loads a bounded, filtered page and returns its total count', async () => {
  const queries = [];
  const rows = await getJobs(async (sql, parameters = []) => {
    queries.push({ sql, parameters });
    if (/SELECT COUNT\(\*\)::int AS total/.test(sql)) return [{ total: 61 }];
    if (sql.includes('FROM energy_provider.jobs job')) return [];
    if (sql.includes('FROM energy_provider.job_stage_history')) return [];
    if (sql.includes('FROM energy_provider.users partner')) return [];
    throw new Error('Unexpected operations query');
  }, { page: 3, pageSize: 20, status: 'completed' });

  assert.deepEqual({ total: rows.total, page: rows.page, pageSize: rows.pageSize }, {
    total: 61,
    page: 3,
    pageSize: 20,
  });
  const jobsQuery = queries.find(({ sql }) => sql.includes('FROM energy_provider.jobs job'));
  assert.match(jobsQuery.sql, /WHERE job\.status = \$1/);
  assert.match(jobsQuery.sql, /LIMIT \$2 OFFSET \$3/);
  assert.deepEqual(jobsQuery.parameters, ['completed', 20, 40]);
  const activityQuery = queries.find(({ sql }) => sql.includes('FROM energy_provider.job_stage_history'));
  assert.match(activityQuery.sql, /JOIN energy_provider\.jobs job ON job\.id = history\.job_id/);
  assert.deepEqual(activityQuery.parameters, ['completed', 400, 800]);
  const partnerQuery = queries.find(({ sql }) => sql.includes('FROM energy_provider.users partner'));
  assert.match(partnerQuery.sql, /LIMIT 20 OFFSET 40/);
});

test('invalid job status filters are ignored and page size is capped', async () => {
  const queries = [];
  const rows = await getJobs(async (sql, parameters = []) => {
    queries.push({ sql, parameters });
    if (/SELECT COUNT\(\*\)::int AS total/.test(sql)) return [{ total: 101 }];
    if (sql.includes('FROM energy_provider.jobs job')) return [];
    if (sql.includes('FROM energy_provider.job_stage_history')) return [];
    if (sql.includes('FROM energy_provider.users partner')) return [];
    throw new Error('Unexpected operations query');
  }, { page: 2, pageSize: 5000, status: 'unexpected' });

  assert.deepEqual({ total: rows.total, page: rows.page, pageSize: rows.pageSize }, {
    total: 101,
    page: 2,
    pageSize: 100,
  });
  const jobsQuery = queries.find(({ sql }) => sql.includes('FROM energy_provider.jobs job'));
  assert.doesNotMatch(jobsQuery.sql, /WHERE job\.status/);
  assert.deepEqual(jobsQuery.parameters, [100, 100]);
});

test('job coordinates older than 90 minutes are retained as stale timestamps, not live locations', () => {
  const updatedAt = new Date(Date.now() - 91 * 60_000).toISOString();
  const job = mapJob({
    id: 8,
    reference_id: 'JOB-8',
    status: 'in_progress',
    live_latitude: 28.6139,
    live_longitude: 77.209,
    live_location_updated_at: updatedAt,
  }, new Map());

  assert.equal(job.liveLocation, null);
  assert.equal(job.lastLocationAt, updatedAt);
});

test('partner query avoids JSON operators and application-profile joins for text-backed fields', async () => {
  let queryText = '';
  const result = await getPartners(async (sql) => {
    queryText = sql;
    return [
      {
        id: 8,
        role: 'service_partner',
        status: 'active',
        years_experience: '7 years',
        specialization_details: '["Electrical"]',
      },
      {
        id: 9,
        role: 'repairing_partner',
        status: 'pending',
        years_experience: null,
        specialization_details: 'legacy value',
      },
    ];
  });
  assert.doesNotMatch(queryText, /->>|professional_details|partner_applications/);
  assert.match(queryText, /partner\.years_experience/);
  assert.match(queryText, /partner\.specialization_details/);
  assert.equal(result.items[0].experienceYears, '7 years');
  assert.deepEqual(result.items[0].specializations, ['Electrical']);
  assert.equal(result.items[1].experienceYears, null);
});

test('repair reader maps persisted stages and returns ticket history and available device facts', async () => {
  const result = await getRepairs(async (sql) => {
    if (sql.includes('FROM public.repair_tickets')) {
      return { rows: [{
        id: 'repair-1',
        ticket_number: 'RPR-1',
        status: 'estimate_required',
        repair_scope: 'workshop',
        service_type: 'component_repair',
        priority: 'urgent',
        submitted_at: '2026-03-01T00:00:00.000Z',
        created_at: '2026-02-28T00:00:00.000Z',
        updated_at: '2026-03-02T00:00:00.000Z',
        device_manufacturer: 'Acme',
        device_model: 'VFD-10',
        device_serial_number: 'SN-1',
        device_asset_number: 'ASSET-1',
        device_location: 'Plant 1',
        company_name: 'Acme Industries',
        site_name: 'Plant 1',
        amc_status: 'active',
        amc_end_date: '2027-01-01',
        issue_description: 'Motor trips under load',
        symptoms: 'Overcurrent',
        error_details: 'F0001',
      }] };
    }
    return { rows: [{
      repair_ticket_id: 'repair-1',
      new_status: 'diagnosis',
      remarks: 'GH_REPAIR_METADATA:{"benchPartnerId":"partner-1","benchPartnerName":"Bench One","partRequests":[{"sku":"PART-1","name":"Power module","quantity":2,"status":"requested","requestedAt":"2026-03-01T01:00:00.000Z"}]}\nDiagnosis started',
      created_at: '2026-03-01T01:00:00.000Z',
    }] };
  });

  assert.equal(result.items[0].ticketNumber, 'RPR-1');
  assert.equal(result.items[0].stage, 'quote_approval');
  assert.equal(result.items[0].device, 'Acme VFD-10');
  assert.equal(result.items[0].serialNumber, 'SN-1');
  assert.equal(result.items[0].clientName, 'Acme Industries');
  assert.equal(result.items[0].amcStatus, 'active');
  assert.equal(result.items[0].fault, 'F0001');
  assert.equal(result.items[0].cost, null);
  assert.equal(result.items[0].partner, null);
  assert.equal(result.items[0].benchPartnerName, 'Bench One');
  assert.equal(result.items[0].partRequests[0].status, 'requested');
  assert.equal(result.items[0].testRecord, false);
  assert.equal(result.items[0].history[0].status, 'diagnosis');
  assert.equal(repairStage('ready'), 'qc_passed');
  assert.equal(repairStage('returned'), 'delivered');
});

test('repair reader marks workshop test-maker tickets for the default UI filter', async () => {
  const result = await getRepairs(async (sql) => ({
    rows: sql.includes('FROM public.repair_tickets')
      ? [{
        id: 'test-repair',
        ticket_number: 'RPR-TEST-1',
        status: 'received',
        device_manufacturer: 'Test Maker',
        device_model: 'Panel A',
      }]
      : [],
  }));

  assert.equal(result.items[0].testRecord, true);
});

test('repair reader hides generated dummy device text from the default operational view', async () => {
  const result = await getRepairs(async (sql) => ({
    rows: sql.includes('FROM public.repair_tickets')
      ? [{
        id: 'dummy-repair',
        ticket_number: 'RPR-2026-000030',
        status: 'received',
        device_manufacturer: 'Dhdrhdh',
        device_model: 'HDDHDHHDD',
      }]
      : [],
  }));

  assert.equal(result.items[0].testRecord, true);
});
