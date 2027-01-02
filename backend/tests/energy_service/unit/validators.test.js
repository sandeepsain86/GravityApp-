const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createCompanySchema } = require('../../../src/validators/energy_service/company.validator');
const {
  createSiteSchema,
  updateSiteSchema,
} = require('../../../src/validators/energy_service/site.validator');
const { patchProfileSchema } = require('../../../src/validators/energy_service/profile.validator');
const { createSignalSchema } = require('../../../src/validators/energy_service/field.validator');
const {
  createServiceRequestSchema,
  contractListQuery,
  createRescheduleSchema,
  serviceRatingSchema,
} = require('../../../src/validators/energy_service/customer.validator');
const { validate } = require('../../../src/middleware/energy_service/validate.middleware');
const { checkout: marketplaceCheckoutSchema } = require('../../../src/validators/energy_service/marketplace.validator');
const { hasCompletePendingProfile } = require('../../../src/services/energy_service/profile.service');

test('marketplace checkout defaults to real provider mode and keeps sandbox explicit', () => {
  const body = { siteId: '11111111-1111-1111-1111-111111111111' };
  const provider = marketplaceCheckoutSchema.safeParse({ body, query: {}, params: {} });
  assert.equal(provider.success, true);
  assert.equal(provider.data.body.paymentMode, 'provider');

  const sandbox = marketplaceCheckoutSchema.safeParse({
    body: { ...body, paymentMode: 'sandbox' },
    query: {},
    params: {},
  });
  assert.equal(sandbox.success, true);
  assert.equal(sandbox.data.body.paymentMode, 'sandbox');
});

test('applies pagination defaults to customer list query params and rejects invalid values', () => {
  const empty = contractListQuery.safeParse({
    body: {},
    query: {},
    params: {},
  });
  assert.equal(empty.success, true);
  assert.equal(empty.data.query.page, 1);
  assert.equal(empty.data.query.limit, 20);

  const invalid = contractListQuery.safeParse({
    body: {},
    query: { page: 'NaN' },
    params: {},
  });
  assert.equal(invalid.success, false);
});

test('replaces Express-style read-only query getter with validated query params', () => {
  const req = Object.create({
    get query() {
      return {};
    },
  });
  req.body = {};
  req.params = {};
  let middlewareError;

  validate(contractListQuery)(req, {}, (error) => {
    middlewareError = error;
  });

  assert.equal(middlewareError, undefined);
  assert.equal(req.query.page, 1);
  assert.equal(req.query.limit, 20);
});

test('accepts an AMC reschedule with a selected visit time and optional notes', () => {
  const parsed = createRescheduleSchema.safeParse({
    body: {
      contractId: '11111111-1111-1111-1111-111111111111',
      oldScheduledDate: '2026-11-10',
      requestedNewDate: '2026-11-12',
      requestedNewTime: '14:00',
      reason: 'Production schedule conflict',
      notes: 'Shutdown begins at noon.',
    },
    query: {},
    params: {},
  });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.body.requestedNewTime, '14:00');

  const invalidTime = createRescheduleSchema.safeParse({
    body: {
      contractId: '11111111-1111-1111-1111-111111111111',
      oldScheduledDate: '2026-11-10',
      requestedNewDate: '2026-11-12',
      requestedNewTime: '25:61',
      reason: 'Production schedule conflict',
    },
    query: {},
    params: {},
  });
  assert.equal(invalidTime.success, false);
});

test('accepts only whole-number customer ratings from one to five stars', () => {
  const params = { id: '11111111-1111-1111-1111-111111111111' };
  const valid = serviceRatingSchema.safeParse({
    body: { rating: 5, feedback: 'Excellent service' },
    query: {},
    params,
  });
  assert.equal(valid.success, true);

  for (const rating of [0, 6, 2.5, '5']) {
    const invalid = serviceRatingSchema.safeParse({
      body: { rating },
      query: {},
      params,
    });
    assert.equal(invalid.success, false);
  }

  const excessiveFeedback = serviceRatingSchema.safeParse({
    body: { rating: 4, feedback: 'x'.repeat(1001) },
    query: {},
    params,
  });
  assert.equal(excessiveFeedback.success, false);
});

test('rejects an invalid GSTIN on company create', () => {
  const parsed = createCompanySchema.safeParse({
    body: {
      companyName: 'Acme Steel',
      gst: 'INVALIDGSTIN123',
      industry: 'Manufacturing',
      city: 'Pune',
    },
    query: {},
    params: {},
  });
  assert.equal(parsed.success, false);
});

test('accepts a format-correct test GSTIN even when its checksum is arbitrary', () => {
  const parsed = createCompanySchema.safeParse({
    body: {
      companyName: 'Acme Steel',
      gst: '27AAPFU0939F1Z0',
      industry: 'Manufacturing',
      city: 'Pune',
    },
    query: {},
    params: {},
  });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.body.gst, '27AAPFU0939F1Z0');
});

test('requires GSTIN and accepts company registration from any valid city', () => {
  const missingGstin = createCompanySchema.safeParse({
    body: {
      companyName: 'Acme Steel',
      industry: 'Manufacturing',
      city: 'Ahmedabad',
    },
    query: {},
    params: {},
  });
  assert.equal(missingGstin.success, false);

  const otherCity = createCompanySchema.safeParse({
    body: {
      companyName: 'Acme Steel',
      gst: '27AAPFU0939F1ZV',
      industry: 'Manufacturing',
      city: 'Ahmedabad',
    },
    query: {},
    params: {},
  });
  assert.equal(otherCity.success, true);
});

test('rejects an invalid city', () => {
  const parsed = createCompanySchema.safeParse({
    body: {
      companyName: 'Acme Steel',
      gst: '27AAPFU0939F1ZV',
      industry: 'Manufacturing',
      city: 'Pune123',
    },
    query: {},
    params: {},
  });
  assert.equal(parsed.success, false);
});

test('rejects out-of-range GPS coordinates and unknown site types', () => {
  const gps = createSiteSchema.safeParse({
    body: {
      siteName: 'Plant 1',
      fullAddress: 'Plot 12, MIDC',
      city: 'Pune',
      latitude: 91,
      longitude: 73.8,
      siteType: 'Factory',
    },
    query: {},
    params: { companyId: '11111111-1111-1111-1111-111111111111' },
  });
  assert.equal(gps.success, false);

  const type = createSiteSchema.safeParse({
    body: {
      siteName: 'Plant 1',
      fullAddress: 'Plot 12, MIDC',
      city: 'Pune',
      latitude: 18.52,
      longitude: 73.85,
      siteType: 'Shop',
    },
    query: {},
    params: { companyId: '11111111-1111-1111-1111-111111111111' },
  });
  assert.equal(type.success, false);
});

test('accepts factory, plant, warehouse, office, and other site types', () => {
  for (const siteType of ['Factory', 'plant', 'WAREHOUSE', 'office', 'Other']) {
    const parsed = createSiteSchema.safeParse({
      body: {
        siteName: 'Site A',
        fullAddress: 'Plot 12, MIDC Road',
        city: 'Pune',
        latitude: 18.5204,
        longitude: 73.8567,
        siteType,
      },
      query: {},
      params: { companyId: '11111111-1111-1111-1111-111111111111' },
    });
    assert.equal(parsed.success, true, siteType);
  }
});

test('requires a complete GPS pair or a landmark when creating a site', () => {
  const params = { companyId: '11111111-1111-1111-1111-111111111111' };
  const base = {
    siteName: 'Plant 1',
    fullAddress: 'Plot 12, MIDC Road',
    city: 'Pune',
    siteType: 'plant',
  };
  assert.equal(createSiteSchema.safeParse({
    body: { ...base, landmark: 'Near main gate' },
    query: {},
    params,
  }).success, true);
  assert.equal(createSiteSchema.safeParse({
    body: { ...base, latitude: 18.52, longitude: 73.85 },
    query: {},
    params,
  }).success, true);
  assert.equal(createSiteSchema.safeParse({
    body: { ...base, latitude: 18.52 },
    query: {},
    params,
  }).success, false);
  assert.equal(createSiteSchema.safeParse({
    body: base,
    query: {},
    params,
  }).success, false);
});

test('rejects partial GPS coordinate updates', () => {
  const parsed = updateSiteSchema.safeParse({
    body: { latitude: 18.52 },
    query: {},
    params: { id: '11111111-1111-1111-1111-111111111111' },
  });
  assert.equal(parsed.success, false);
  assert.deepEqual(parsed.error.issues[0].path, ['body', 'longitude']);
});

test('requires saved profile details, site PIN, expertise, and a usable site location before submission', () => {
  const details = {
    firstName: 'Test',
    lastName: 'User',
    mobile: '9876543210',
    email: 'test@example.com',
    gender: 'other',
    dob: '1990-01-01',
    address: 'Main Road, Pune',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411001',
    profession: 'Technician',
    experience: '1-3',
    companyName: 'Acme Energy',
    industry: 'Energy',
    businessType: 'individual',
    gstNumber: '27AAPFU0939F1ZV',
    panNumber: 'ABCDE1234F',
    aadhaarNumber: '123456789012',
    aadhaarFile: 'data:image/jpeg;base64,SGVsbG8=',
    siteName: 'Pune Plant',
    siteAddress: 'Plot 12, MIDC Road',
    siteCity: 'Pune',
    sitePincode: '411001',
    siteType: 'plant',
    siteLandmark: 'Near main gate',
    expertise: ['Solar Installation'],
  };

  assert.equal(hasCompletePendingProfile(details), true);
  assert.equal(hasCompletePendingProfile({ ...details, sitePincode: '' }), false);
  assert.equal(hasCompletePendingProfile({ ...details, siteLandmark: '' }), false);
  assert.equal(hasCompletePendingProfile({ ...details, siteLandmark: 'x' }), false);
  assert.equal(hasCompletePendingProfile({
    ...details,
    siteLatitude: 18.52,
  }), false);
  assert.equal(hasCompletePendingProfile({
    ...details,
    siteLandmark: '',
    siteLatitude: 18.52,
    siteLongitude: 73.85,
  }), true);
  assert.equal(hasCompletePendingProfile({
    ...details,
    accountHolderName: 'Test User',
  }), false);
});

test('accepts profile draft and submit payloads with optional location coordinates', () => {
  const draft = patchProfileSchema.safeParse({
    body: {
      profileDetails: {
        sitePincode: '411001',
        siteLatitude: null,
        siteLongitude: null,
        accountNumber: '',
        confirmAccountNumber: '',
        aadhaarFile: null,
      },
    },
    query: {},
    params: {},
  });
  const submitted = patchProfileSchema.safeParse({
    body: { profileDetails: { sitePincode: '411001' }, submitProfile: true },
    query: {},
    params: {},
  });

  assert.equal(draft.success, true);
  assert.equal(submitted.success, true);
});

test('accepts up to five photo attachments on an emergency signal', () => {
  const attachmentIds = [
    '11111111-1111-1111-1111-111111111111',
    '22222222-2222-2222-2222-222222222222',
    '33333333-3333-3333-3333-333333333333',
    '44444444-4444-4444-4444-444444444444',
    '55555555-5555-5555-5555-555555555555',
  ];
  const request = (kind, ids) => ({
    body: { kind, title: 'Power failure', detail: 'Production line stopped', attachmentIds: ids },
    query: {},
    params: {},
  });

  assert.equal(createSignalSchema.safeParse(request('emergency', attachmentIds)).success, true);
  assert.equal(createSignalSchema.safeParse(request('emergency', [...attachmentIds, '66666666-6666-6666-6666-666666666666'])).success, false);
  assert.equal(createSignalSchema.safeParse(request('expert', attachmentIds)).success, false);

  const legacyPayload = createSignalSchema.safeParse({
    body: {
      kind: 'emergency',
      title: 'Power failure',
      detail: 'Production line stopped',
      attachments: attachmentIds,
    },
    query: {},
    params: {},
  });
  assert.equal(legacyPayload.success, true);
  assert.deepEqual(legacyPayload.data.body.attachmentIds, attachmentIds);
  assert.equal('attachments' in legacyPayload.data.body, false);

  assert.equal(createSignalSchema.safeParse({
    body: {
      kind: 'emergency',
      title: 'Power failure',
      detail: 'Production line stopped',
      attachments: [...attachmentIds, '44444444-4444-4444-4444-444444444444'],
    },
    query: {},
    params: {},
  }).success, false);
  assert.equal(createSignalSchema.safeParse({
    body: {
      kind: 'emergency',
      title: 'Power failure',
      detail: 'Production line stopped',
      attachmentIds,
      attachments: attachmentIds,
    },
    query: {},
    params: {},
  }).success, false);
});

test('validates emergency priority offers and the matching scheduling rules', () => {
  const request = (body) => ({
    body: { kind: 'emergency', title: 'Power failure', detail: 'Production line stopped', ...body },
    query: {},
    params: {},
  });

  const critical = createSignalSchema.safeParse(request({
    priorityLevel: 'critical',
    priorityOffer: 200,
    etaMinutes: 30,
  }));
  assert.equal(critical.success, true);
  assert.equal(createSignalSchema.safeParse(request({
    priorityLevel: 'critical',
    priorityOffer: 150,
    etaMinutes: 30,
  })).success, false);

  const urgent = createSignalSchema.safeParse(request({
    priorityLevel: 'urgent',
    priorityOffer: 150,
    requestedWithinHours: 5,
    etaMinutes: 300,
  }));
  assert.equal(urgent.success, true);
  assert.equal(createSignalSchema.safeParse(request({
    priorityLevel: 'urgent',
    priorityOffer: 200,
    requestedWithinHours: 2,
    etaMinutes: 120,
  })).success, false);

  const standard = createSignalSchema.safeParse(request({
    priorityLevel: 'standard',
    priorityOffer: 0,
    preferredDate: '2026-12-20',
    preferredTime: '9:00 AM',
  }));
  assert.equal(standard.success, true);

  assert.equal(createSignalSchema.safeParse(request({
    priorityLevel: 'critical',
    priorityOffer: 230,
    preferredDate: '2026-12-20',
  })).success, false);
  assert.equal(createSignalSchema.safeParse(request({
    priorityLevel: 'urgent',
    priorityOffer: 700,
  })).success, false);
  assert.equal(createSignalSchema.safeParse(request({
    priorityLevel: 'urgent',
    priorityOffer: 160,
    requestedWithinHours: 2,
  })).success, false);
  assert.equal(createSignalSchema.safeParse(request({
    priorityLevel: 'standard',
    priorityOffer: 0,
    etaMinutes: 120,
  })).success, false);
  assert.equal(createSignalSchema.safeParse({
    body: {
      kind: 'expert',
      title: 'Expert call',
      detail: 'Need advice.',
      priorityLevel: 'urgent',
      priorityOffer: 150,
      requestedWithinHours: 2,
    },
    query: {},
    params: {},
  }).success, false);
});

test('validates service booking priority, extra charges and scheduling rules', () => {
  const request = (body) => ({
    body: {
      categoryId: '11111111-1111-1111-1111-111111111111',
      siteId: '22222222-2222-2222-2222-222222222222',
      selections: [{ stepId: '33333333-3333-3333-3333-333333333333', optionId: '44444444-4444-4444-4444-444444444444' }],
      ...body,
    },
    query: {},
    params: {},
  });

  assert.equal(createServiceRequestSchema.safeParse(request({
    priorityLevel: 'critical',
    priorityOffer: 200,
  })).success, true);
  assert.equal(createServiceRequestSchema.safeParse(request({
    priorityLevel: 'critical',
    priorityOffer: 150,
  })).success, false);
  assert.equal(createServiceRequestSchema.safeParse(request({
    priorityLevel: 'urgent',
    priorityOffer: 150,
    requestedWithinHours: 2,
  })).success, true);
  assert.equal(createServiceRequestSchema.safeParse(request({
    priorityLevel: 'urgent',
    priorityOffer: 120,
    requestedWithinHours: 5,
  })).success, false);
  assert.equal(createServiceRequestSchema.safeParse(request({
    priorityLevel: 'standard',
    priorityOffer: 0,
    preferredDate: '2026-12-20',
    preferredTime: '09:00',
  })).success, true);
  assert.equal(createServiceRequestSchema.safeParse(request({
    requestTitle: 'Emergency: PLC fault',
    requestDetails: 'PLC control failure at the north panel.',
    priorityLevel: 'critical',
    priorityOffer: 200,
  })).success, true);

  assert.equal(createServiceRequestSchema.safeParse(request({
    priorityLevel: 'critical',
    priorityOffer: 230,
    preferredDate: '2026-12-20',
  })).success, false);
  assert.equal(createServiceRequestSchema.safeParse(request({
    priorityLevel: 'urgent',
    priorityOffer: 150,
    preferredDate: '2026-12-20',
    requestedWithinHours: 2,
  })).success, false);
  assert.equal(createServiceRequestSchema.safeParse(request({
    priorityLevel: 'urgent',
    priorityOffer: 140,
    requestedWithinHours: 5,
  })).success, false);
  assert.equal(createServiceRequestSchema.safeParse(request({
    priorityLevel: 'standard',
    priorityOffer: 1,
  })).success, false);
  assert.equal(createServiceRequestSchema.safeParse(request({
    requestTitle: 'E'.repeat(161),
  })).success, false);
});

test('requires recommendations to reference one registered device and recent job', () => {
  const recommendation = {
    kind: 'recommendation',
    title: 'Component-level repair required',
    detail: 'Output phase fault confirmed.',
    siteId: '11111111-1111-1111-1111-111111111111',
    jobId: '22222222-2222-2222-2222-222222222222',
    deviceId: '33333333-3333-3333-3333-333333333333',
    attachmentIds: ['44444444-4444-4444-4444-444444444444'],
    issuesFound: [
      { description: 'IGBT module not working' },
      { description: 'Display not powering on', status: 'resolved' },
    ],
    errorCode: 'F0021',
    riskNote: 'Could fail anytime.',
    scopeCosts: { repair_only: '₹3,500 – ₹5,000' },
  };
  const request = (body) => ({ body, query: {}, params: {} });

  const parsed = createSignalSchema.safeParse(request(recommendation));
  assert.equal(parsed.success, true);
  assert.deepEqual(parsed.data.body.issuesFound[0], {
    description: 'IGBT module not working',
    status: 'open',
  });

  const unlinked = createSignalSchema.safeParse(request({
    ...recommendation,
    deviceId: undefined,
  }));
  assert.equal(unlinked.success, false);

  const wrongKind = createSignalSchema.safeParse(request({
    kind: 'expert',
    title: 'Expert call',
    detail: 'Need advice.',
    deviceId: recommendation.deviceId,
  }));
  assert.equal(wrongKind.success, false);
});
