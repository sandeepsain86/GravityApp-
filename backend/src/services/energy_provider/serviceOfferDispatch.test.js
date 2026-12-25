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

test('service-area fallback keeps a request visible when the GPS pin is outside the 10 km radius', () => {
  const fallback = partner(7, 26.917, 75.716, 0, 'Jaipur');
  const request = {
    ...job,
    site_area: 'Jaipur',
    latitude: 37.421998,
    longitude: -122.084,
  };

  assert.deepEqual(rankPartnersForJob([fallback], request).map((item) => item.id), [7]);
});

test('service-area fallback includes approved partners without a GPS fix', () => {
  const noGps = partner(8, null, null, 0, 'Jaipur');
  const request = {
    ...job,
    site_area: 'Jaipur',
    latitude: 37.421998,
    longitude: -122.084,
  };

  assert.deepEqual(rankPartnersForJob([noGps], request).map((item) => item.id), [8]);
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
    jobModel: { findOpenForRole: async () => [job] },
    userModel: { findAvailableWithFreshLocation: async () => partners },
    partnerResponseModel,
    listEligibleJobs: async () => [{ id: job.id }],
    now,
  });

  assert.equal(result.offeredCount, 1);
  assert.equal(responses[0].partner_id, 1);
  assert.equal(responses[0].response, 'offered');
  assert.equal(responses[0].offer_expires_at, '2026-12-14T10:00:40.000Z');

  const afterExpiry = new Date('2026-12-14T10:00:41.000Z');
  await advanceSequentialServiceOffers({
    db,
    jobModel: { findOpenForRole: async () => [job] },
    userModel: { findAvailableWithFreshLocation: async () => partners },
    partnerResponseModel,
    listEligibleJobs: async () => [{ id: job.id }],
    now: afterExpiry,
  });

  assert.equal(responses[0].response, 'expired');
  assert.equal(responses[1].partner_id, 2);
});

test('sequential dispatch falls back to approved online partners when fresh GPS is unavailable', async () => {
  const responses = [];
  const fallbackPartner = {
    ...partner(7, 26.917, 75.716, 0, 'Jaipur'),
    location_updated_at: '2026-12-01T10:00:00.000Z',
  };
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
      findOpenForRole: async () => [{
        ...job,
        site_area: 'Jaipur',
        latitude: 37.421998,
        longitude: -122.084,
      }],
    },
    userModel: {
      findAvailableWithFreshLocation: async () => [],
      findAvailable: async () => [fallbackPartner],
    },
    partnerResponseModel,
    listEligibleJobs: async () => [{ id: job.id }],
    now,
  });

  assert.equal(result.offeredCount, 1);
  assert.equal(responses[0].partner_id, 7);
});
