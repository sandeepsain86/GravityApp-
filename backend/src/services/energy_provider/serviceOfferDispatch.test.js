const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createServiceOfferDispatch,
  advanceSequentialServiceOffers,
  distanceKm,
  isWithinServiceArea,
  rankPartnersForJob,
} = require('./serviceOfferDispatch');

const job = {
  id: 11,
  reference_id: 'QS-2026-000011',
  status: 'open',
  target_role: 'service_partner',
  job_type: 'service',
  site_area: 'Pune',
  latitude: 18.52,
  longitude: 73.85,
};

function partner(id, latitude, longitude, travelRadiusKm = 0, serviceAreas = 'Pune') {
  return {
    id,
    role: 'service_partner',
    status: 'approved',
    is_online: true,
    is_busy: false,
    service_areas: serviceAreas,
    current_latitude: latitude,
    current_longitude: longitude,
    location_accuracy_m: 10,
    travel_radius_km: travelRadiusKm,
  };
}

test('service-area matching remains case-insensitive', () => {
  assert.equal(isWithinServiceArea({ service_areas: 'Pune, Mumbai' }, { site_area: 'pune' }), true);
  assert.equal(isWithinServiceArea({ service_areas: 'Mumbai' }, { site_area: 'Pune' }), false);
  assert.equal(isWithinServiceArea({ service_areas: 'Mumbai' }, {}), false);
  assert.equal(isWithinServiceArea({ service_areas: '' }, { site_area: 'Pune' }), true);
});

test('service-area matching accepts Jaipur PIN-code details', () => {
  assert.equal(isWithinServiceArea(
    { service_areas: 'Jaipur (302001), Mansarovar (302020)' },
    { site_area: 'Jaipur', pincode: '302001' },
  ), true);
  assert.equal(isWithinServiceArea(
    { service_areas: 'Jaipur (302001)' },
    { site_area: 'Jaipur', pincode: '302020' },
  ), false);
});

test('nearby ranking uses real coordinates, service areas, and configured radius', () => {
  const nearest = partner(2, 18.52, 73.851, 5);
  const tied = partner(1, 18.52, 73.851, 5);
  const outsideRadius = partner(3, 18.52, 74, 5);
  const outsideDispatchLimit = partner(5, 18.62, 73.85);
  const wrongArea = partner(4, 18.52, 73.8501, 5, 'Mumbai');

  assert.ok(distanceKm(18.52, 73.85, 18.52, 73.851) > 0);
  assert.deepEqual(
    rankPartnersForJob([nearest, tied, outsideRadius, outsideDispatchLimit, wrongArea], job)
      .map((item) => item.id),
    [1, 2],
  );
  assert.deepEqual(rankPartnersForJob([partner(6, 18.52, 73.85)], { ...job, latitude: null }), []);
});

test('ranking never includes partners outside 20 km or without a GPS fix', () => {
  const farAway = partner(7, 26.917, 75.716, 0, 'Jaipur');
  const noGps = partner(8, null, null, 0, 'Jaipur');
  const request = {
    ...job,
    site_area: 'Jaipur',
    latitude: 37.421998,
    longitude: -122.084,
  };

  assert.deepEqual(rankPartnersForJob([farAway, noGps], request).map((item) => item.id), []);
});

test('if nobody is within 10 km, a partner within 20 km of the service pin can be offered', () => {
  const twentyKm = partner(9, 18.655, 73.85, 0, 'Pune');
  assert.ok(distanceKm(18.52, 73.85, 18.655, 73.85) > 10);
  assert.ok(distanceKm(18.52, 73.85, 18.655, 73.85) <= 20);
  assert.deepEqual(rankPartnersForJob([twentyKm], job).map((item) => item.id), [9]);
});

test('a 20 km partner is not offered when a closer partner is already within 10 km', () => {
  const nearby = partner(1, 18.52, 73.851, 5);
  const twentyKm = partner(9, 18.655, 73.85, 0, 'Pune');
  assert.deepEqual(rankPartnersForJob([twentyKm, nearby], job).map((item) => item.id), [1]);
});

test('nearby map returns anonymous approximate coordinates for eligible partners only', async () => {
  const partners = [
    partner(1, 18.52, 73.86),
    partner(2, 18.526, 73.851),
  ];
  const dispatch = createServiceOfferDispatch({
    jobModel: {
      findById: async (jobId) => String(jobId) === String(job.id) ? job : null,
    },
    userModel: {
      findAvailableWithFreshLocation: async () => partners,
    },
    listEligibleJobs: async (candidate) =>
      candidate.id === 1 ? [{ id: job.id }] : [],
  });

  const nearby = await dispatch.listNearbyCandidatesForJob(job.id);
  assert.equal(nearby.length, 1);
  assert.deepEqual(Object.keys(nearby[0]), ['markerId', 'latitude', 'longitude', 'distanceKm']);
  assert.equal(nearby[0].latitude, 18.52);
  assert.ok(nearby[0].distanceKm > 0);
});

test('sequential dispatch offers the nearest eligible partner for 40 seconds then advances', async () => {
  const responses = [];
  const partners = [partner(1, 18.52, 73.851), partner(2, 18.525, 73.855)];
  let partnerEligibilityChecks = 0;
  const now = new Date('2026-12-14T10:00:00.000Z');
  const db = {
    async transaction(callback) {
      return callback({
        async run() { return { affectedRows: 1 }; },
      });
    },
  };
  const partnerResponseModel = {
    findByJob: async () => responses.map((row) => ({ ...row })),
    create: async (data) => {
      responses.push({
        id: responses.length + 1,
        job_id: data.jobId,
        partner_id: data.partnerId,
        response: data.response,
        offer_expires_at: data.offerExpiresAt,
      });
    },
    updateById: async (id, updates) => {
      const row = responses.find((item) => item.id === id);
      if (row) Object.assign(row, {
        response: updates.response,
        offer_expires_at: updates.offerExpiresAt || null,
      });
    },
  };

  const result = await advanceSequentialServiceOffers({
    db,
    jobModel: { findOpenServiceJobs: async () => [job] },
    userModel: { findAvailableWithFreshLocation: async () => partners },
    partnerResponseModel,
    listEligibleJobs: async () => {
      partnerEligibilityChecks += 1;
      return [{ id: job.id }];
    },
    now,
  });

  assert.equal(result.offeredCount, 1);
  assert.equal(responses[0].partner_id, 1);
  assert.equal(responses[0].response, 'offered');
  assert.equal(responses[0].offer_expires_at, '2026-12-14T10:00:40.000Z');
  assert.equal(partnerEligibilityChecks, 1);

  const afterExpiry = new Date('2026-12-14T10:00:41.000Z');
  await advanceSequentialServiceOffers({
    db,
    jobModel: { findOpenServiceJobs: async () => [job] },
    userModel: { findAvailableWithFreshLocation: async () => partners },
    partnerResponseModel,
    listEligibleJobs: async () => {
      partnerEligibilityChecks += 1;
      return [{ id: job.id }];
    },
    now: afterExpiry,
  });

  assert.equal(responses[0].response, 'expired');
  assert.equal(responses[1].partner_id, 2);
});

test('sequential dispatch does not offer far-away partners when fresh GPS is unavailable', async () => {
  const responses = [];
  const now = new Date('2026-12-14T10:00:00.000Z');
  const db = {
    async transaction(callback) {
      return callback({
        async run() { return { affectedRows: 1 }; },
      });
    },
  };
  const partnerResponseModel = {
    findByJob: async () => responses.map((row) => ({ ...row })),
    create: async (data) => {
      responses.push({
        id: responses.length + 1,
        job_id: data.jobId,
        partner_id: data.partnerId,
        response: data.response,
        offer_expires_at: data.offerExpiresAt,
      });
    },
    updateById: async () => {},
  };

  const result = await advanceSequentialServiceOffers({
    db,
    jobModel: {
      findOpenServiceJobs: async () => [{
        ...job,
        site_area: 'Jaipur',
        latitude: 37.421998,
        longitude: -122.084,
      }],
    },
    userModel: {
      findAvailableWithFreshLocation: async () => [],
      findAvailable: async () => [partner(7, 26.917, 75.716, 0, 'Jaipur')],
    },
    partnerResponseModel,
    listEligibleJobs: async () => [{ id: job.id }],
    now,
  });

  assert.equal(result.offeredCount, 0);
  assert.equal(responses.length, 0);
});

test('sequential dispatch skips partner and job scans when there are no open service jobs', async () => {
  let availablePartnerReads = 0;
  let eligibleJobReads = 0;
  const result = await advanceSequentialServiceOffers({
    db: { transaction: async () => { throw new Error('No transaction expected'); } },
    jobModel: { findOpenServiceJobs: async () => [] },
    userModel: {
      findAvailableWithFreshLocation: async () => {
        availablePartnerReads += 1;
        return [];
      },
    },
    partnerResponseModel: { findByJob: async () => [] },
    listEligibleJobs: async () => {
      eligibleJobReads += 1;
      return [];
    },
    now: new Date('2026-12-14T10:00:00.000Z'),
  });

  assert.deepEqual(result, {
    offeredCount: 0,
    expiredCount: 0,
    nowIso: '2026-12-14T10:00:00.000Z',
  });
  assert.equal(availablePartnerReads, 0);
  assert.equal(eligibleJobReads, 0);
});
