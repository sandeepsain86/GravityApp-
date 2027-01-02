/**
 * Shared harness for the end-to-end smoke test.
 *
 * The test runs against a throwaway SQLite database so it never touches the
 * development data.  Every case lives in `smoke.cases.js`.
 *
 * Run with:  node scripts/smoke.js
 */

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { tables } = require('../../db/energy_provider/schema');
const { renderTable } = require('../../db/energy_provider/dialect');

const BACKEND_ROOT = path.join(__dirname, '..', '..', '..');
const DB_FILE = process.env.SMOKE_TEST_DB_FILE
  ? path.resolve(BACKEND_ROOT, process.env.SMOKE_TEST_DB_FILE)
  : path.join(BACKEND_ROOT, 'data', 'smoke_test.db');
const relativeDbFile = path.relative(BACKEND_ROOT, DB_FILE).replace(/\\/g, '/');
process.env.DATABASE_URL = `sqlite://./${relativeDbFile}`;
process.env.NODE_ENV = 'test';
process.env.ENABLE_DEV_OTP = 'true';
process.env.HOST = '127.0.0.1';
process.env.PORT = '5098';
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

// Start from a clean database every run.
[DB_FILE, `${DB_FILE}-journal`].forEach((file) => {
  if (fs.existsSync(file)) fs.unlinkSync(file);
});

const legacyUserColumns = { ...tables.users.columns };
delete legacyUserColumns.current_latitude;
delete legacyUserColumns.current_longitude;
delete legacyUserColumns.location_accuracy_m;
delete legacyUserColumns.location_updated_at;
const legacyJobColumns = { ...tables.jobs.columns };
delete legacyJobColumns.scheduled_at;
const legacyResponseColumns = { ...tables.job_partner_responses.columns };
delete legacyResponseColumns.offer_expires_at;
const legacyDatabase = new DatabaseSync(DB_FILE);
legacyDatabase.exec(renderTable('sqlite', 'users', { ...tables.users, columns: legacyUserColumns }));
legacyDatabase.exec(renderTable('sqlite', 'jobs', { ...tables.jobs, columns: legacyJobColumns }));
legacyDatabase.exec(renderTable('sqlite', 'job_partner_responses', {
  ...tables.job_partner_responses,
  columns: legacyResponseColumns,
}));
legacyDatabase.close();

const { db } = require('../../db/energy_provider/index');
const UserModel = require('../../models/energy_provider/UserModel');
const JobModel = require('../../models/energy_provider/JobModel');
const { ApiError } = require('../../utils/energy_provider/apiError');

const state = { passed: 0, failed: 0 };

const check = (label, condition, extra) => {
  if (condition) {
    state.passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    state.failed += 1;
    console.log(`  FAIL  ${label}${extra ? ` -> ${JSON.stringify(extra)}` : ''}`);
  }
};

const expectError = async (label, fn, expectedStatus) => {
  try {
    await fn();
    check(label, false, 'expected an error but none was thrown');
  } catch (err) {
    const status = err instanceof ApiError ? err.status : 500;
    check(label, status === expectedStatus, {
      message: err.message,
      status,
      expectedStatus,
    });
  }
};

const makeUser = async (overrides) => {
  const user = await UserModel.create({
    mobile: overrides.mobile,
    email: `${overrides.mobile}@example.com`,
    role: overrides.role,
    status: 'approved',
    specializationStatus: overrides.online ? 'approved' : undefined,
    fullName: overrides.fullName || 'Test Partner',
    businessName: overrides.businessName || 'Test Business',
  });

  if (overrides.online) {
    await UserModel.setOnline(user.id, true);
    if (user.role === 'service_partner') {
      await UserModel.updateMatchingLocation(user.id, {
        latitude: overrides.latitude ?? 18.52,
        longitude: overrides.longitude ?? 73.85,
        accuracyM: 10,
      });
    }
    // Return the refreshed row so the caller sees the current flags.
    return UserModel.findById(user.id);
  }

  return user;
};

const makeJob = async (overrides) => {
  const job = await JobModel.create({
    referenceId: overrides.referenceId,
    jobType: overrides.jobType || 'service',
    targetRole: overrides.targetRole,
    title: overrides.title || 'VFD repair',
    description: 'Test job',
    equipment: overrides.equipment || 'vfd',
    issueTags: overrides.issueTags || ['Overcurrent'],
    urgency: 'high',
    customerName: 'Ravi Kumar',
    customerCompany: 'Acme Industries',
    customerPhone: '9876543210',
    customerUserId: overrides.customerUserId || '7001',
    customerOtp: overrides.customerOtp || '482193',
    siteAddress: 'Plot 21, MIDC',
    siteArea: 'Pune',
    latitude: overrides.latitude ?? 18.52,
    longitude: overrides.longitude ?? 73.85,
    basePay: 1000,
    serviceCharge: overrides.serviceCharge || 800,
    status: 'open',
  });
  return job;
};

const fullChecklist = [
  { id: 'work_completed', checked: true },
  { id: 'customer_satisfied', checked: true },
  { id: 'site_cleaned', checked: true },
];

module.exports = {
  db,
  state,
  check,
  expectError,
  makeUser,
  makeJob,
  fullChecklist,
};
