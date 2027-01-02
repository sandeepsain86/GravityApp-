const { test } = require('node:test');
const assert = require('node:assert/strict');
const companyModel = require('./company.model');
const siteModel = require('./site.model');
const userModel = require('./user.model');

test('company persistence stores business type and PAN on the existing company row', async () => {
  let query;
  const client = {
    async query(sql, params) {
      query = { sql, params };
      return { rows: [{ id: 'company-1' }] };
    },
  };

  await companyModel.create({
    companyName: 'Acme Energy',
    gstNumber: '27AAPFU0939F1ZV',
    industry: 'Energy',
    city: 'Pune',
    businessType: 'individual',
    panNumber: 'ABCDE1234F',
  }, client);

  assert.match(query.sql, /business_type, pan_number/);
  assert.equal(query.params[9], 'individual');
  assert.equal(query.params[10], 'ABCDE1234F');
});

test('site persistence stores PIN, GPS, and site contact on the existing site row', async () => {
  let query;
  const client = {
    async query(sql, params) {
      query = { sql, params };
      return { rows: [{ id: 'site-1' }] };
    },
  };

  await siteModel.create({
    companyId: 'company-1',
    siteName: 'Pune Plant',
    siteType: 'plant',
    address: 'Plot 12, MIDC Road',
    city: 'Pune',
    pincode: '411001',
    latitude: 18.52,
    longitude: 73.85,
    siteContactName: 'Site Manager',
    siteContactPhone: '9876543210',
    isPrimary: true,
  }, client);

  assert.match(query.sql, /pincode/);
  assert.match(query.sql, /site_contact_name, site_contact_phone/);
  assert.equal(query.params[8], '411001');
  assert.equal(query.params[9], 18.52);
  assert.equal(query.params[10], 73.85);
  assert.equal(query.params[11], 'Site Manager');
  assert.equal(query.params[12], '9876543210');
});

test('user profile details are serialized into the existing JSONB profile column', async () => {
  let query;
  const details = { panNumber: 'ABCDE1234F', accountNumber: '123456789012' };
  const client = {
    async query(sql, params) {
      query = { sql, params };
      return { rowCount: 1 };
    },
  };

  const saved = await userModel.updateProfileDetails('user-1', details, client);

  assert.equal(saved, true);
  assert.match(query.sql, /SET profile_details = \$2::jsonb/);
  assert.equal(query.params[0], 'user-1');
  assert.deepEqual(JSON.parse(query.params[1]), details);
});
