const { db: partnerDb } = require('../db/energy_provider');
const { pool: customerPool } = require('../config/energy_service/db');

function normalizeMobile(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
}

async function partnerAccountExists(mobile) {
  if (!partnerDb.ready) return false;
  const normalized = normalizeMobile(mobile);
  if (!normalized) return false;
  try {
    const row = await partnerDb.get(
      'SELECT `id` FROM `users` WHERE `mobile` IN (?, ?, ?) LIMIT 1',
      [normalized, `+91${normalized}`, `91${normalized}`],
    );
    return Boolean(row);
  } catch (error) {
    if (partnerDb.driver === 'sqlite') return false;
    throw error;
  }
}

async function customerAccountExists(phone) {
  if (!partnerDb.ready) return false;
  const normalized = normalizeMobile(phone);
  if (!normalized) return false;
  if (partnerDb.driver === 'sqlite') return false;
  try {
    const result = await customerPool.query(
      'SELECT id FROM public.users WHERE phone IN ($1, $2, $3) LIMIT 1',
      [normalized, `+91${normalized}`, `91${normalized}`],
    );
    return Boolean(result.rows && result.rows[0]);
  } catch (error) {
    if (String(error.code) === '42P01' || /no such table/i.test(String(error.message))) {
      return false;
    }
    throw error;
  }
}

async function assertMobileNotPartner(mobile) {
  if (await partnerAccountExists(mobile)) {
    const error = new Error('This mobile number is registered as a service provider. Use the Gravity Hub app instead.');
    error.code = 'PARTNER_ROLE_ACCOUNT';
    throw error;
  }
}

async function assertMobileNotCustomer(mobile) {
  if (await customerAccountExists(mobile)) {
    const error = new Error('This mobile number is registered as a customer. Use the Energy Hub app instead.');
    error.code = 'CUSTOMER_ROLE_ACCOUNT';
    throw error;
  }
}

module.exports = {
  normalizeMobile,
  partnerAccountExists,
  customerAccountExists,
  assertMobileNotPartner,
  assertMobileNotCustomer,
};
