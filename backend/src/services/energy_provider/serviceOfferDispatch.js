const LOCATION_FRESHNESS_MS = 2 * 60 * 1000;
const EARTH_RADIUS_KM = 6371;
const MAX_SERVICE_DISPATCH_RADIUS_KM = 10;
const SERVICE_OFFER_WINDOW_MS = 40 * 1000;

function normalizeArea(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\(\s*\d{6}\s*\)/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isWithinServiceArea(user, job) {
  const areas = String(user.service_areas || '')
    .split(',')
    .map(normalizeArea)
    .filter(Boolean);
  const rawSiteArea = String(job.site_area || job.siteArea || '').trim();
  const siteArea = normalizeArea(rawSiteArea);
  const sitePincode = String(rawSiteArea).match(/\b\d{6}\b/)?.[0]
    || String(job.pincode || job.site_pincode || '').trim();
  const rawAreas = String(user.service_areas || '');
  const partnerPincodes = rawAreas.match(/\b\d{6}\b/g) || [];
  const pinMatches = Boolean(sitePincode)
    && partnerPincodes.length > 0
    && partnerPincodes.includes(sitePincode);
  if (!areas.length) return true;
  if (sitePincode && partnerPincodes.length > 0) return pinMatches;
  if (!siteArea) return false;
  if (pinMatches) return true;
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

  const ranked = partners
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

  if (ranked.length) return ranked;

  return partners
    .filter((partner) => isWithinServiceArea(partner, job))
    .sort((left, right) =>
      String(left.id).localeCompare(String(right.id), undefined, { numeric: true }),
    );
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

async function advanceSequentialServiceOffers({
  db,
  jobModel,
  userModel,
  partnerResponseModel,
  listEligibleJobs,
  now = new Date(),
  offerWindowMs = SERVICE_OFFER_WINDOW_MS,
  locationFreshnessMs = LOCATION_FRESHNESS_MS,
}) {
  const openJobs = await jobModel.findOpenForRole('service_partner');
  const nowIso = now.toISOString();
  let offeredCount = 0;
  let expiredCount = 0;

  for (const job of openJobs.filter((row) => row.job_type === 'service')) {
    const responses = await partnerResponseModel.findByJob(job.id);
    const active = responses.find((row) =>
      row.response === 'offered'
      && new Date(row.offer_expires_at).getTime() > now.getTime()
    );
    if (active) continue;

    const expired = responses.filter((row) =>
      row.response === 'offered'
      && (!row.offer_expires_at || new Date(row.offer_expires_at).getTime() <= now.getTime())
    );
    for (const row of expired) {
      await partnerResponseModel.updateById(row.id, {
        response: 'expired',
        offerExpiresAt: null,
      });
      expiredCount += 1;
    }

    const unavailableIds = new Set(
      responses
        .filter((row) => ['offered', 'declined', 'expired', 'accepted', 'cancelled'].includes(row.response))
        .map((row) => String(row.partner_id))
    );
    const freshPartners = await userModel.findAvailableWithFreshLocation(
      'service_partner',
      new Date(now.getTime() - locationFreshnessMs).toISOString(),
    );
    const partners = freshPartners.length
      ? freshPartners
      : await userModel.findAvailable('service_partner');
    const ranked = rankPartnersForJob(partners, job);

    let recipient = null;
    for (const partner of ranked) {
      if (unavailableIds.has(String(partner.id))) continue;
      const eligible = await listEligibleJobs(partner);
      if (eligible.some((candidate) => String(candidate.id) === String(job.id))) {
        recipient = partner;
        break;
      }
    }
    if (!recipient) continue;

    await db.transaction(async (handle) => {
      const existing = await partnerResponseModel.findByJob(job.id, handle);
      const alreadyOffered = existing.find((row) =>
        row.response === 'offered'
        && new Date(row.offer_expires_at).getTime() > now.getTime()
      );
      if (alreadyOffered) return;
      await partnerResponseModel.create({
        jobId: job.id,
        partnerId: recipient.id,
        response: 'offered',
        offerExpiresAt: new Date(now.getTime() + offerWindowMs).toISOString(),
      }, handle);
    });
    offeredCount += 1;
  }

  return { offeredCount, expiredCount, nowIso };
}

module.exports = {
  createServiceOfferDispatch,
  advanceSequentialServiceOffers,
  distanceKm,
  isWithinServiceArea,
  rankPartnersForJob,
  MAX_SERVICE_DISPATCH_RADIUS_KM,
  SERVICE_OFFER_WINDOW_MS,
};
