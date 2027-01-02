const LOCATION_FRESHNESS_MS = 2 * 60 * 1000;
const EARTH_RADIUS_KM = 6371;
const MAX_SERVICE_DISPATCH_RADIUS_KM = 10;
const MAX_SERVICE_DISPATCH_FALLBACK_KM = 20;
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

function partnerDistanceToJob(partner, job) {
  if (!validCoordinate(job.latitude, job.longitude)
    || !validCoordinate(partner.current_latitude, partner.current_longitude)) {
    return null;
  }
  return distanceKm(
    Number(job.latitude),
    Number(job.longitude),
    Number(partner.current_latitude),
    Number(partner.current_longitude),
  );
}

function isWithinDispatchRadius(partner, job, maxKm = MAX_SERVICE_DISPATCH_FALLBACK_KM) {
  const distance = partnerDistanceToJob(partner, job);
  if (distance == null || !isWithinServiceArea(partner, job)) return false;
  const radius = Number(partner.travel_radius_km || 0);
  return distance <= maxKm && (!radius || distance <= radius);
}

function rankWithinRadius(partners, job, maxKm) {
  return partners
    .map((partner) => ({ partner, distanceKm: partnerDistanceToJob(partner, job) }))
    .filter(({ partner, distanceKm: distance }) =>
      distance != null && isWithinDispatchRadius(partner, job, maxKm))
    .sort((left, right) =>
      Number(left.partner.offer_penalty_points || 0) - Number(right.partner.offer_penalty_points || 0)
      || left.distanceKm - right.distanceKm
      || String(left.partner.id).localeCompare(String(right.partner.id), undefined, { numeric: true }),
    )
    .map(({ partner }) => partner);
}

function rankPartnersForJob(partners, job) {
  if (!validCoordinate(job.latitude, job.longitude)) return [];
  const nearby = rankWithinRadius(partners, job, MAX_SERVICE_DISPATCH_RADIUS_KM);
  const ranked = nearby.length ? nearby : rankWithinRadius(partners, job, MAX_SERVICE_DISPATCH_FALLBACK_KM);
  const preferredId = job.preferred_partner_id || job.preferredPartnerId;
  if (!preferredId) return ranked;
  const preferred = ranked.filter((partner) => String(partner.id) === String(preferredId));
  const others = ranked.filter((partner) => String(partner.id) !== String(preferredId));
  return [...preferred, ...others];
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
  const openJobs = await jobModel.findOpenServiceJobs('service_partner');
  if (!openJobs.length) {
    return { offeredCount: 0, expiredCount: 0, nowIso: now.toISOString() };
  }
  const nowIso = now.toISOString();
  const partners = await userModel.findAvailableWithFreshLocation(
    'service_partner',
    new Date(now.getTime() - locationFreshnessMs).toISOString(),
  );
  const rankedPartnersByJob = new Map(openJobs.map((job) => [
    String(job.id),
    rankPartnersForJob(partners, job),
  ]));
  const eligibilityByPartner = new Map();
  const isEligible = async (partner, job) => {
    const partnerId = String(partner.id);
    if (!eligibilityByPartner.has(partnerId)) {
      eligibilityByPartner.set(partnerId, (async () => {
        const eligibleJobs = await listEligibleJobs(partner);
        return new Set(eligibleJobs.map((candidate) => String(candidate.id)));
      })());
    }
    return (await eligibilityByPartner.get(partnerId)).has(String(job.id));
  };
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
    const ranked = rankedPartnersByJob.get(String(job.id)) || [];

    let recipient = null;
    for (const partner of ranked) {
      if (unavailableIds.has(String(partner.id))) continue;
      if (await isEligible(partner, job)) {
        recipient = partner;
        break;
      }
    }
    if (!recipient) {
      console.log('[dispatch]', {
        jobId: job.id,
        siteLatitude: job.latitude,
        siteLongitude: job.longitude,
        candidates: ranked.length,
        status: 'no_partner_within_20km',
      });
      continue;
    }
    const distance = partnerDistanceToJob(recipient, job);
    console.log('[dispatch]', {
      jobId: job.id,
      partnerId: recipient.id,
      siteLatitude: job.latitude,
      siteLongitude: job.longitude,
      partnerLatitude: recipient.current_latitude,
      partnerLongitude: recipient.current_longitude,
      distanceKm: distance == null ? null : Math.round(distance * 10) / 10,
      radiusKm: distance != null && distance <= MAX_SERVICE_DISPATCH_RADIUS_KM
        ? MAX_SERVICE_DISPATCH_RADIUS_KM
        : MAX_SERVICE_DISPATCH_FALLBACK_KM,
      status: 'offered',
    });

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
  isWithinDispatchRadius,
  isWithinServiceArea,
  partnerDistanceToJob,
  rankPartnersForJob,
  validCoordinate,
  LOCATION_FRESHNESS_MS,
  MAX_SERVICE_DISPATCH_RADIUS_KM,
  MAX_SERVICE_DISPATCH_FALLBACK_KM,
  SERVICE_OFFER_WINDOW_MS,
};
