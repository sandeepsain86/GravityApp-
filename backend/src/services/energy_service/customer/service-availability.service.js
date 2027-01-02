const AppError = require('../../../utils/energy_service/AppError');
const UserModel = require('../../../models/energy_provider/UserModel');
const JobModel = require('../../../models/energy_provider/JobModel');
const siteModel = require('../../../models/energy_service/site.model');
const support = require('./support');
const {
  isWithinServiceArea,
} = require('../../energy_provider/serviceOfferDispatch');

const SERVICE_TIME_SLOTS = [
  { value: '09:00', label: '9:00 AM' },
  { value: '12:00', label: '12:00 PM' },
  { value: '15:00', label: '3:00 PM' },
  { value: '18:00', label: '6:00 PM' },
];
const SLOT_WINDOW_MS = 90 * 60 * 1000;
const MAX_AREA_RADIUS_KM = 20;

const MARKETPLACE_CATEGORIES = {
  electrician: 'Electrician',
  panel_mcc: 'Panel / MCC',
  cabling: 'Cabling',
  electrical_safety_audit: 'Compliance & Audit',
  vfd_servo: 'VFD / Drives',
  plc: 'PLC / SCADA',
  hmi: 'PLC / SCADA',
  scada: 'PLC / SCADA',
  emergency_marketplace: 'Emergency Service',
};

function parseJson(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function partnerCategoryText(partner) {
  const details = parseJson(partner.specialization_details) || {};
  return JSON.stringify(details).toLowerCase();
}

function partnerMatchesCategory(partner, categoryName, categoryCode) {
  const text = partnerCategoryText(partner);
  if (!text || text === '{}' || text === 'null') return true;
  const needles = [categoryName, categoryCode, MARKETPLACE_CATEGORIES[categoryCode]]
    .map((value) => String(value || '').trim().toLowerCase())
    .filter(Boolean);
  if (!needles.length) return true;
  return needles.some((needle) => text.includes(needle)
    || needle.split(/[^a-z0-9]+/).some((part) => part.length > 3 && text.includes(part)));
}

function siteJobShape(site) {
  return {
    latitude: site.latitude,
    longitude: site.longitude,
    site_area: [site.city, site.pincode].filter(Boolean).join(' '),
    pincode: site.pincode,
  };
}

function partnerCoversSite(partner, site) {
  const job = siteJobShape(site);
  if (!isWithinServiceArea(partner, job)) return false;
  const siteLat = Number(site.latitude);
  const siteLng = Number(site.longitude);
  const partnerLat = Number(partner.current_latitude);
  const partnerLng = Number(partner.current_longitude);
  if (![siteLat, siteLng, partnerLat, partnerLng].every(Number.isFinite)) return true;
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(partnerLat - siteLat);
  const longitudeDelta = toRadians(partnerLng - siteLng);
  const a = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(toRadians(siteLat)) * Math.cos(toRadians(partnerLat)) * Math.sin(longitudeDelta / 2) ** 2;
  const distance = 2 * 6371 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const radius = Number(partner.travel_radius_km || 0);
  return distance <= MAX_AREA_RADIUS_KM && (!radius || distance <= radius);
}

function slotDateTime(date, time) {
  const iso = new Date(`${date}T${time}:00+05:30`);
  return Number.isNaN(iso.getTime()) ? null : iso;
}

function partnerBusyForSlot(partner, slotAt, activeJobs, now) {
  if (Number(partner.is_busy) === 1 && slotAt.getTime() - now.getTime() < 6 * 60 * 60 * 1000) {
    return true;
  }
  return activeJobs.some((job) => {
    if (String(job.assigned_partner_id) !== String(partner.id) || !job.scheduled_at) return false;
    const scheduled = new Date(job.scheduled_at);
    return !Number.isNaN(scheduled.getTime()) && Math.abs(scheduled.getTime() - slotAt.getTime()) < SLOT_WINDOW_MS;
  });
}

function isTodayInIndia(date, now) {
  const india = new Date(now.getTime() + (5.5 * 60 * 60 * 1000));
  const today = india.toISOString().slice(0, 10);
  return date === today;
}

async function listAvailableSlots(user, query = {}, deps = {}) {
  const companyId = support.companyIdOf(user);
  const siteId = String(query.siteId || '');
  const date = String(query.date || '');
  if (!siteId) throw new AppError('Choose a site to see available times.', 422, 'VALIDATION_ERROR');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new AppError('Choose a valid date to see available times.', 422, 'VALIDATION_ERROR');
  }

  const site = await (deps.findSite || siteModel.findById)(siteId);
  if (!site || site.company_id !== companyId || site.status !== 'active') {
    throw new AppError('That site is not on this company.', 422, 'INVALID_SITE');
  }

  const now = deps.now || new Date();
  const [partners, activeJobs] = await Promise.all([
    (deps.findPartners || UserModel.findApprovedServicePartners)(),
    (deps.findActiveJobs || JobModel.findActiveScheduled)(),
  ]);
  const categoryName = query.categoryName || MARKETPLACE_CATEGORIES[query.categoryCode] || query.categoryCode || '';
  const matching = partners.filter((partner) => (
    partnerMatchesCategory(partner, categoryName, query.categoryCode)
    && partnerCoversSite(partner, site)
  ));

  const today = isTodayInIndia(date, now);
  const slots = SERVICE_TIME_SLOTS.filter((slot) => {
    const slotAt = slotDateTime(date, slot.value);
    if (!slotAt || slotAt.getTime() <= now.getTime()) return false;
    return matching.some((partner) => {
      if (today && (Number(partner.is_online) !== 1 || Number(partner.is_busy) === 1)) return false;
      return !partnerBusyForSlot(partner, slotAt, activeJobs, now);
    });
  }).map((slot) => ({
    ...slot,
    partnerCount: matching.filter((partner) => {
      const slotAt = slotDateTime(date, slot.value);
      if (today && (Number(partner.is_online) !== 1 || Number(partner.is_busy) === 1)) return false;
      return slotAt && !partnerBusyForSlot(partner, slotAt, activeJobs, now);
    }).length,
  }));

  return {
    date,
    siteId,
    availablePartnerCount: matching.length,
    slots,
  };
}

async function assertSlotAvailable(user, { siteId, date, time, categoryName, categoryCode }, deps = {}) {
  if (!date || !time) return;
  const availability = await listAvailableSlots(user, { siteId, date, categoryName, categoryCode }, deps);
  if (!availability.slots.some((slot) => slot.value === time)) {
    throw new AppError(
      'That time is no longer available. Choose a time when a partner can actually come.',
      409,
      'SLOT_UNAVAILABLE',
    );
  }
}

module.exports = {
  SERVICE_TIME_SLOTS,
  listAvailableSlots,
  assertSlotAvailable,
  partnerMatchesCategory,
  partnerCoversSite,
};
