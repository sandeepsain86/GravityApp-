const LOCATION_FRESHNESS_MS = 2 * 60 * 1000;
const EARTH_RADIUS_KM = 6371;
const MAX_SERVICE_DISPATCH_RADIUS_KM = 10;

function normalizeArea(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isWithinServiceArea(user, job) {
  const areas = String(user.service_areas || '')
    .split(',')
    .map(normalizeArea)
    .filter(Boolean);
  const siteArea = normalizeArea(job.site_area || job.siteArea);
  if (!areas.length) return true;
  if (!siteArea) return false;
  return areas.some((area) => area === siteArea || area.includes(siteArea) || siteArea.includes(area));
}

function validCoordinate(latitude, longitude) {
  return latitude !== null
    && latitude !== undefined
    && longitude !== null
    && longitude !== undefined
    && String(latitude).trim() !== ''
    && String(longitude).trim() !== ''
    && Number.isFinite(Number(latitude))
    && Number(latitude) >= -90
    && Number(latitude) <= 90
    && Number.isFinite(Number(longitude))
    && Number(longitude) >= -180
    && Number(longitude) <= 180;
}

function distanceKm(fromLatitude, fromLongitude, toLatitude, toLongitude) {
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(toLatitude - fromLatitude);
  const longitudeDelta = toRadians(toLongitude - fromLongitude);
  const a = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(toRadians(fromLatitude))
      * Math.cos(toRadians(toLatitude))
      * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function rankPartnersForJob(partners, job) {
  if (!validCoordinate(job.latitude, job.longitude)) return [];
  const jobLatitude = Number(job.latitude);
  const jobLongitude = Number(job.longitude);

  return partners
    .filter((partner) => isWithinServiceArea(partner, job)
      && validCoordinate(partner.current_latitude, partner.current_longitude))
    .map((partner) => ({
      partner,
      distanceKm: distanceKm(
        jobLatitude,
        jobLongitude,
        Number(partner.current_latitude),
        Number(partner.current_longitude),
      ),
    }))
    .filter(({ partner, distanceKm: distance }) => {
      const radius = Number(partner.travel_radius_km || 0);
      return distance <= MAX_SERVICE_DISPATCH_RADIUS_KM && (!radius || distance <= radius);
    })
    .sort((left, right) =>
      left.distanceKm - right.distanceKm
      || String(left.partner.id).localeCompare(String(right.partner.id), undefined, { numeric: true }),
    )
    .map(({ partner }) => partner);
}

function createServiceOfferDispatch({
  jobModel,
  userModel,
  listEligibleJobs,
  locationFreshnessMs = LOCATION_FRESHNESS_MS,
}) {
  async function listNearbyCandidatesForJob(jobId) {
    const job = await jobModel.findById(jobId);
    if (!job || job.job_type !== 'service' || job.target_role !== 'service_partner'
      || job.status !== 'open') return [];

    const partners = await userModel.findAvailableWithFreshLocation(
      job.target_role,
      new Date(Date.now() - locationFreshnessMs).toISOString(),
    );
    const ranked = rankPartnersForJob(partners, job);
    const eligible = await Promise.all(ranked.map(async (partner) => {
      const jobs = await listEligibleJobs(partner);
      return jobs.some((candidate) => String(candidate.id) === String(job.id))
        ? partner
        : null;
    }));

    return eligible.filter(Boolean).map((partner, index) => {
      const distance = distanceKm(
        Number(job.latitude),
        Number(job.longitude),
        Number(partner.current_latitude),
        Number(partner.current_longitude),
      );
      return {
        markerId: index + 1,
        latitude: Math.round(Number(partner.current_latitude) * 100) / 100,
        longitude: Math.round(Number(partner.current_longitude) * 100) / 100,
        distanceKm: Math.round(distance * 10) / 10,
      };
    });
  }

  return { listNearbyCandidatesForJob };
}

module.exports = {
  createServiceOfferDispatch,
  distanceKm,
  isWithinServiceArea,
  rankPartnersForJob,
  MAX_SERVICE_DISPATCH_RADIUS_KM,
};
