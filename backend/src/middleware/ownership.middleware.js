const { pool } = require('../config/energy_service/db');
const { db } = require('../db/energy_provider');
const AppError = require('../utils/energy_service/AppError');
const { ApiError } = require('../utils/energy_provider/apiError');

function customerId(req) {
  return req.auth && req.auth.userId ? String(req.auth.userId) : null;
}

function companyId(req) {
  return req.auth && req.auth.companyId ? String(req.auth.companyId) : null;
}

function partnerId(req) {
  return req.user && req.user.id ? String(req.user.id) : null;
}

function requirePartnerNumericId(id, message) {
  if (!/^\d+$/.test(String(id || ''))) {
    throw ApiError.notFound(message);
  }
}

function requireCustomerUuid(id) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(id || ''))) {
    throw new AppError('The requested resource was not found.', 404, 'NOT_FOUND');
  }
}

async function customerOwned(table, id, req, customerColumn = 'customer_id') {
  const userId = customerId(req);
  const company = companyId(req);
  if (!userId) throw new AppError('Unauthorized.', 401, 'UNAUTHORIZED');
  if (!company) throw new AppError('Create a company before using the customer panel.', 403, 'COMPANY_REQUIRED');
  requireCustomerUuid(id);
  const result = await pool.query(
    `SELECT 1 FROM ${table} t
     JOIN customers c ON c.id = t.${customerColumn}
     WHERE t.id = $1::uuid AND t.company_id = $2::uuid AND c.user_id = $3::uuid
     LIMIT 1`,
    [id, company, userId],
  );
  if (!result.rows.length) throw new AppError('You do not have access to this resource.', 403, 'FORBIDDEN');
}

async function customerServiceRequest(id, req) {
  const userId = customerId(req);
  const company = companyId(req);
  if (!userId) throw new AppError('Unauthorized.', 401, 'UNAUTHORIZED');
  if (!company) throw new AppError('Create a company before using the customer panel.', 403, 'COMPANY_REQUIRED');
  requireCustomerUuid(id);
  const result = await pool.query(
    `SELECT 1 FROM service_requests r
     JOIN customers c ON c.id = r.customer_id
     WHERE r.id = $1::uuid AND r.company_id = $2::uuid AND c.user_id = $3::uuid
     LIMIT 1`,
    [id, company, userId],
  );
  if (!result.rows.length) throw new AppError('You do not have access to this resource.', 403, 'FORBIDDEN');
}

async function customerCompany(id, req) {
  requireCustomerUuid(id);
  const result = await pool.query(
    `SELECT 1 FROM company_members WHERE company_id = $1::uuid AND user_id = $2::uuid LIMIT 1`,
    [id, customerId(req)],
  );
  if (!result.rows.length) throw new AppError('You do not have access to this company.', 403, 'FORBIDDEN');
}

async function customerSite(id, req) {
  requireCustomerUuid(id);
  const result = await pool.query(
    `SELECT 1 FROM sites s
     JOIN company_members m ON m.company_id = s.company_id
     WHERE s.id = $1::uuid AND m.user_id = $2::uuid
     LIMIT 1`,
    [id, customerId(req)],
  );
  if (!result.rows.length) throw new AppError('You do not have access to this site.', 403, 'FORBIDDEN');
}

async function customerOrder(id, req) {
  requireCustomerUuid(id);
  const result = await pool.query(
    `SELECT 1 FROM orders WHERE id = $1::uuid AND user_id = $2::uuid AND company_id = $3::uuid LIMIT 1`,
    [id, customerId(req), companyId(req)],
  );
  if (!result.rows.length) throw new AppError('You do not have access to this order.', 403, 'FORBIDDEN');
}

async function customerFieldJob(id, req) {
  requireCustomerUuid(id);
  const result = await pool.query(
    `SELECT 1 FROM field_jobs f
     JOIN company_members m ON m.company_id = f.company_id
     WHERE f.id = $1::uuid AND m.user_id = $2::uuid
     LIMIT 1`,
    [id, customerId(req)],
  );
  if (!result.rows.length) throw new AppError('You do not have access to this field job.', 403, 'FORBIDDEN');
}

async function customerApiKey(id, req) {
  requireCustomerUuid(id);
  const result = await pool.query(
    `SELECT 1 FROM api_keys WHERE id = $1::uuid AND user_id = $2::uuid LIMIT 1`,
    [id, customerId(req)],
  );
  if (!result.rows.length) throw new AppError('You do not have access to this API key.', 403, 'FORBIDDEN');
}

async function customerSession(id, req) {
  requireCustomerUuid(id);
  const result = await pool.query(
    `SELECT 1 FROM sessions WHERE id = $1::uuid AND user_id = $2::uuid LIMIT 1`,
    [id, customerId(req)],
  );
  if (!result.rows.length) throw new AppError('You do not have access to this session.', 403, 'FORBIDDEN');
}

async function customerNotification(id, req) {
  requireCustomerUuid(id);
  const result = await pool.query(
    `SELECT 1 FROM audit_logs WHERE id = $1::uuid AND user_id = $2::uuid LIMIT 1`,
    [id, customerId(req)],
  );
  if (!result.rows.length) throw new AppError('You do not have access to this notification.', 403, 'FORBIDDEN');
}

async function partnerJob(id, req) {
  requirePartnerNumericId(id, 'Job not found');
  const row = await db.get(
    `SELECT assigned_partner_id FROM jobs WHERE id = ?`,
    [id],
  );
  if (!row) throw ApiError.notFound('Job not found');
  if (row.assigned_partner_id && String(row.assigned_partner_id) !== partnerId(req)) {
    throw ApiError.forbidden('You are not assigned to this job');
  }
}

async function partnerNotification(id, req) {
  requirePartnerNumericId(id, 'Notification not found');
  const row = await db.get(`SELECT partner_id FROM notifications WHERE id = ?`, [id]);
  if (!row || String(row.partner_id) !== partnerId(req)) {
    throw ApiError.forbidden('You do not have access to this notification');
  }
}

async function partnerEarning(id, req) {
  requirePartnerNumericId(id, 'Earning not found');
  const row = await db.get(`SELECT partner_id FROM earnings WHERE id = ?`, [id]);
  if (!row || String(row.partner_id) !== partnerId(req)) {
    throw ApiError.forbidden('You do not have access to this earning');
  }
}

async function partnerProduct(id, req) {
  requirePartnerNumericId(id, 'Product not found');
  const row = await db.get(`SELECT supplier_id FROM products WHERE id = ?`, [id]);
  if (!row || String(row.supplier_id) !== partnerId(req)) {
    throw ApiError.forbidden('You do not have access to this product');
  }
}

async function partnerInventory(id, req) {
  requirePartnerNumericId(id, 'Inventory item not found');
  const row = await db.get(`SELECT partner_id FROM inventory_items WHERE id = ?`, [id]);
  if (!row || String(row.partner_id) !== partnerId(req)) {
    throw ApiError.forbidden('You do not have access to this inventory item');
  }
}

async function enforceOwnership(req) {
  const original = String(req.originalUrl || req.url || '');
  const customer = original.startsWith('/api/') && !original.startsWith('/api/v1/');
  const partner = original.startsWith('/api/v1/');
  if (!customer && !partner) return;

  if (customer) {
    const company = original.match(/\/api\/companies\/([^/?]+)/);
    if (company) return customerCompany(company[1], req);
    const site = original.match(/\/api\/sites\/([^/?]+)/);
    if (site) return customerSite(site[1], req);
    const service = original.match(/\/api\/customer\/service-requests\/([^/?]+)/);
    if (service) return customerServiceRequest(service[1], req);
    const contract = original.match(/\/api\/customer\/amc\/contracts\/([^/?]+)/);
    if (contract) return customerOwned('amc_contracts', contract[1], req);
    const amcRequest = original.match(/\/api\/customer\/amc\/requests\/([^/?]+)/);
    if (amcRequest) return customerOwned('amc_requests', amcRequest[1], req);
    const reschedule = original.match(/\/api\/customer\/amc\/reschedules\/([^/?]+)/);
    if (reschedule) return customerOwned('amc_reschedules', reschedule[1], req);
    const device = original.match(/\/api\/customer\/repairs\/devices\/([^/?]+)/);
    if (device) return customerOwned('devices', device[1], req);
    const ticket = original.match(/\/api\/customer\/repairs\/tickets\/([^/?]+)/);
    if (ticket) return customerOwned('repair_tickets', ticket[1], req);
    const project = original.match(/\/api\/customer\/projects\/requests\/([^/?]+)/);
    if (project) return customerOwned('project_requests', project[1], req);
    const attachment = original.match(/\/api\/customer\/attachments\/([^/?]+)/);
    if (attachment) {
      const result = await pool.query(
        `SELECT 1 FROM attachments WHERE id = $1::uuid AND company_id = $2::uuid AND uploaded_by = $3::uuid LIMIT 1`,
        [attachment[1], companyId(req), customerId(req)],
      );
      if (!result.rows.length) throw new AppError('You do not have access to this attachment.', 403, 'FORBIDDEN');
      return;
    }
    const order = original.match(/\/api\/marketplace\/orders\/([^/?]+)/);
    if (order) return customerOrder(order[1], req);
    const fieldJob = original.match(/\/api\/field\/jobs\/([^/?]+)/);
    if (fieldJob) return customerFieldJob(fieldJob[1], req);
    const apiKey = original.match(/\/api\/api-keys\/([^/?]+)/);
    if (apiKey) return customerApiKey(apiKey[1], req);
    const session = original.match(/\/api\/auth\/sessions\/([^/?]+)/);
    if (session) return customerSession(session[1], req);
    const notification = original.match(/\/api\/notifications\/([^/?]+)/);
    if (notification) return customerNotification(notification[1], req);
    return;
  }

  const job = original.match(/\/api\/v1\/jobs\/([^/?]+)/);
  if (job && !['open', 'mine', 'workflow'].includes(job[1])) return partnerJob(job[1], req);
  const delivery = original.match(/\/api\/v1\/delivery\/([^/?]+)/);
  if (delivery && delivery[1] !== 'open') return partnerJob(delivery[1], req);
  const notification = original.match(/\/api\/v1\/marketplace\/notifications\/([^/?]+)/);
  if (notification) return partnerNotification(notification[1], req);
  const earning = original.match(/\/api\/v1\/marketplace\/earnings\/([^/?]+)/);
  if (earning && earning[1] !== 'summary') return partnerEarning(earning[1], req);
  const product = original.match(/\/api\/v1\/marketplace\/products\/([^/?]+)/);
  if (product && product[1] !== 'mine') return partnerProduct(product[1], req);
  const inventory = original.match(/\/api\/v1\/marketplace\/inventory\/([^/?]+)/);
  if (inventory) return partnerInventory(inventory[1], req);
}

module.exports = { enforceOwnership };
