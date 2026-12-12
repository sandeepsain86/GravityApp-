const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createServiceOfferDispatch,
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
