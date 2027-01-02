const assert = require('node:assert/strict');
const test = require('node:test');
const {
  listAvailableSlots,
  partnerMatchesCategory,
} = require('./service-availability.service');

const user = { company_id: 'company-1' };
const site = {
  id: 'site-1',
  company_id: 'company-1',
  status: 'active',
  city: 'Pune',
  pincode: '411001',
  latitude: 18.52,
  longitude: 73.85,
};

test('slots stay hidden when no partner covers the site area and category', async () => {
  const result = await listAvailableSlots(user, {
    siteId: 'site-1',
    date: '2027-01-03',
    categoryName: 'Electrician',
    categoryCode: 'electrician',
  }, {
    now: new Date('2027-01-02T04:00:00.000Z'),
    findSite: async () => site,
    findPartners: async () => [],
    findActiveJobs: async () => [],
  });
  assert.equal(result.availablePartnerCount, 0);
  assert.deepEqual(result.slots, []);
});

test('a matching online partner opens only future slots that are not already booked', async () => {
  const result = await listAvailableSlots(user, {
    siteId: 'site-1',
    date: '2027-01-02',
    categoryName: 'Electrician',
    categoryCode: 'electrician',
  }, {
    now: new Date('2027-01-02T04:00:00.000Z'),
    findSite: async () => site,
    findPartners: async () => [{
      id: 7,
      is_online: 1,
      is_busy: 0,
      service_areas: 'Pune 411001',
      travel_radius_km: 15,
      current_latitude: 18.521,
      current_longitude: 73.851,
      specialization_details: { categories: { Electrician: { enabled: true } } },
    }],
    findActiveJobs: async () => [{
      assigned_partner_id: 7,
      scheduled_at: '2027-01-02T06:30:00.000Z',
    }],
  });
  assert.equal(result.availablePartnerCount, 1);
  assert.deepEqual(result.slots.map((slot) => slot.value), ['15:00', '18:00']);
});

test('category matching accepts an electrician partner and rejects a plumbing-only profile', () => {
  assert.equal(partnerMatchesCategory({
    specialization_details: { categories: { Electrician: { enabled: true } } },
  }, 'Electrician', 'electrician'), true);
  assert.equal(partnerMatchesCategory({
    specialization_details: { categories: { Plumbing: { enabled: true } } },
  }, 'Electrician', 'electrician'), false);
});
