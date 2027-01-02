process.env.SLOW_REQUEST_MS = process.env.SLOW_REQUEST_MS || '15000';
const fs = require('fs');
const path = require('path');
const crypto = require('node:crypto');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

function configureIsolatedTestDatabase() {
  const host = (process.env.MATRIX_TEST_DB_HOST || '').trim();
  const port = Number(process.env.MATRIX_TEST_DB_PORT);
  const user = (process.env.MATRIX_TEST_DB_USER || '').trim();
  const database = (process.env.MATRIX_TEST_DB_NAME || '').trim();
  const loopbackHosts = new Set(['127.0.0.1', '::1']);

  if (!loopbackHosts.has(host)) {
    throw new Error('Matrix test database must use an explicit loopback host.');
  }
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error('MATRIX_TEST_DB_PORT must be an unprivileged TCP port.');
  }
  if (!/^[a-z][a-z0-9_]{2,62}$/.test(user)) {
    throw new Error('MATRIX_TEST_DB_USER must be a dedicated test database role.');
  }
  if (!/^gravityhub_route_matrix_test_[0-9a-f]{12}$/.test(database)) {
    throw new Error('MATRIX_TEST_DB_NAME must identify a disposable matrix test database.');
  }

  process.env.NODE_ENV = 'test';
  process.env.DB_HOST = host;
  process.env.DB_PORT = String(port);
  process.env.DB_USER = user;
  process.env.DB_PASSWORD = process.env.MATRIX_TEST_DB_PASSWORD || '';
  process.env.DB_NAME = database;
  process.env.DB_SSL = 'false';
  delete process.env.DATABASE_URL;
  return database;
}

const expectedTestDatabase = configureIsolatedTestDatabase();

const { listen, api, uniquePhone, uniqueGstin } = require('../tests/energy_service/helpers');
const { createUnifiedApp } = require('../src/apps/createUnifiedApp');
const { createSuperadminConsole } = require('../src/apps/superadmin/console');
const { migrate } = require('../database/energy_service/migrate');
const { connectDatabase, pool } = require('../src/config/energy_service/db');
const { db } = require('../src/db/energy_provider');
const { env } = require('../src/config/energy_service/env');
const smsService = require('../src/services/energy_service/sms.service');
const jwt = require('../src/utils/energy_provider/jwt');
const config = require('../src/config/energy_provider/env');
const serviceToken = require('../src/services/energy_service/token.service');
const adminJwt = require('jsonwebtoken');
const { setSkipRateLimit } = require('../src/middleware/energy_service/rateLimit.middleware');
const {
  ROUTE_MOUNTS,
  joinUrl,
  fillParams,
  isPublicRoute,
} = require('../src/scripts/routeMounts');

const routesRoot = path.join(process.cwd(), 'src', 'routes');
const RESOURCE_ID = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_FIXTURE_IDS = {
  amcContract: '00000000-0000-4000-8000-000000000101',
  amcRequest: '00000000-0000-4000-8000-000000000102',
  amcReschedule: '00000000-0000-4000-8000-000000000103',
  device: '00000000-0000-4000-8000-000000000104',
  repairTicket: '00000000-0000-4000-8000-000000000105',
  projectRequest: '00000000-0000-4000-8000-000000000106',
  serviceRequest: '00000000-0000-4000-8000-000000000107',
  attachment: '00000000-0000-4000-8000-000000000108',
  order: '00000000-0000-4000-8000-000000000109',
  fieldJob: '00000000-0000-4000-8000-000000000110',
  apiKey: '00000000-0000-4000-8000-000000000111',
  notification: '00000000-0000-4000-8000-000000000112',
};
const routeFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (entry.name.endsWith('.js')) routeFiles.push(file);
  }
}
walk(routesRoot);

function collectRoutes() {
  const matrix = [];
  for (const file of routeFiles) {
    const source = fs.readFileSync(file, 'utf8');
    const rel = path.relative(routesRoot, file).replace(/\\/g, '/');
    const mount = ROUTE_MOUNTS[rel];
    if (!mount) continue;
    const fileAuth = /router\.use\s*\([^\n]*(requireAuth|authenticate|auth\b)/.test(source);
    const declarations = [...source.matchAll(/router\.(get|post|put|patch|delete)\s*\(/g)];
    for (const match of declarations) {
      const start = match.index;
      const end = source.indexOf(');', start);
      const chunk = source.slice(start, end > start ? end + 2 : start + 800);
      const pathMatch = chunk.match(/['"]([^'"]+)['"]/);
      if (!pathMatch) continue;
      const publicRoute = isPublicRoute(rel, chunk);
      const auth = fileAuth || /requireAuth|authenticate|optionalAuth|requireAccess|requireApprovedPartner|requireAdmin|auth\b/.test(chunk);
      const routePath = pathMatch[1];
      const hasResourceId = /:id|:jobId|:chatId|:requestId|:caseId|:proposalId|:milestoneId|:dayId|:productId|:companyId|:applicationId/.test(chunk);
      const ownership = hasResourceId
        && !(rel === 'energy_service/marketplace.routes.js' && routePath.startsWith('/cart/items/:productId'))
        && (
        (rel.startsWith('energy_provider/')
          && ['jobs.js', 'delivery.js', 'marketplace.js', 'registration.js', 'chat.routes.js'].some((name) => rel.endsWith(name)))
        || (rel.startsWith('energy_service/')
          && ['apiKey.routes.js', 'auth.routes.js', 'chat.routes.js', 'company.routes.js', 'customer.routes.js', 'field.routes.js', 'marketplace.routes.js', 'notification.routes.js', 'site.routes.js', 'user.routes.js'].some((name) => rel.endsWith(name)))
      );
      let actor = rel.startsWith('superadmin/')
        ? 'superadmin'
        : rel === 'energy_provider/admin.js'
          ? 'providerAdmin'
          : rel.startsWith('energy_provider/')
            ? 'partner'
            : rel === 'energy_service/admin.routes.js'
              ? 'serviceAdmin'
              : rel === 'energy_website/contact.routes.js' && match[1].toLowerCase() === 'get'
                ? 'superadmin'
                : 'customer';
      matrix.push({
        file: rel,
        method: match[1].toUpperCase(),
        mount,
        routePath,
        url: fillParams(joinUrl(mount, routePath), rel)
          .replace(/:pincode\b/g, '302001')
          .replace(/:categoryId\b/g, '11111111-1111-4111-8111-111111111111')
          .replace(/:role\b/g, 'service_partner')
          .replace(/:docId\b/g, '31'),
        publicRoute: publicRoute || !auth,
        protected: auth && !publicRoute,
        optionalAuth: /optionalAuth/.test(chunk),
        ownership,
        actor,
      });
    }
  }
  return matrix;
}

function envelopeOk(payload, item) {
  if (!payload || typeof payload !== 'object') return false;
  if (item.file === 'energy_website/health.routes.js') {
    const data = payload.data && typeof payload.data === 'object' ? payload.data : payload;
    return payload.success === true
      && data.app === 'energy_website'
      && typeof data.status === 'string';
  }
  if (payload.success === true) {
    return Object.prototype.hasOwnProperty.call(payload, 'data')
      || Object.prototype.hasOwnProperty.call(payload, 'message');
  }
  if (payload.success === false) {
    return Boolean(
      (payload.error && payload.error.code && payload.error.message)
      || (typeof payload.message === 'string' && payload.message),
    );
  }
  return false;
}

function denied(status) {
  return status === 401 || status === 403;
}

function expectedUnavailable(item, response) {
  if (
    item.file === 'energy_provider/jobs.js'
    && item.routePath === '/:id/masked-call'
    && response.status === 503
    && response.payload?.error?.details === 'PRIVATE_CALLING_PROVIDER_BLOCKED'
  ) return 'Private calling is intentionally disabled pending provider and legal confirmation.';
  if (
    item.file === 'energy_service/customer.routes.js'
    && item.routePath.includes('/payment-link')
    && response.status === 503
    && response.payload?.error?.code === 'SERVICE_PAYMENTS_UNAVAILABLE'
  ) return 'Live payment-provider credentials are intentionally unavailable in the isolated matrix.';
  if (
    item.file === 'energy_service/customer.routes.js'
    && item.routePath === '/attachments/:id/content'
    && response.status === 501
    && response.payload?.error?.code === 'ATTACHMENT_PROVIDER_UNAVAILABLE'
  ) return 'The fixture references external attachment storage; download content is not exercised.';
  return null;
}

async function customerSession(base, phone) {
  const send = await api(base, '/api/auth/send-otp', {
    method: 'POST',
    body: { phone, purpose: 'signup', fullName: 'Matrix Customer' },
  });
  if (send.status !== 200) {
    throw new Error(`Customer OTP send failed: ${send.status}`);
  }
  const otp = send.payload?.data?.devOtp || smsService.peekDevOtp(`+91${phone}`);
  if (!otp) throw new Error('Customer OTP was not captured.');
  const verify = await api(base, '/api/auth/verify-otp', {
    method: 'POST',
    body: { phone, otp, purpose: 'signup', fullName: 'Matrix Customer' },
  });
  if (verify.status !== 200) {
    throw new Error(`Customer OTP verify failed: ${verify.status}`);
  }
  return verify.payload.data;
}

async function ensurePartner(id, mobile, role = 'service_partner') {
  await pool.query(
    `INSERT INTO energy_provider.users (id,mobile,email,role,status,created_at)
     VALUES ($1,$2,$3,$4,'approved',NOW())
     ON CONFLICT (id) DO UPDATE SET status='approved', role=EXCLUDED.role, mobile=EXCLUDED.mobile`,
    [id, mobile, `partner${id}@example.test`, role],
  );
  return jwt.signAccessToken(
    { userId: id, mobile, role },
    config.JWT_SECRET,
    config.JWT_EXPIRES_IN,
  );
}

function tokenFor(item, tokens) {
  if (item.actor === 'partner') return tokens.partner;
  if (item.actor === 'providerAdmin') return tokens.providerAdmin;
  if (item.actor === 'serviceAdmin') return tokens.serviceAdmin;
  if (item.actor === 'superadmin') return tokens.superadmin;
  return tokens.customer;
}

function otherTokenFor(item, tokens) {
  if (item.actor === 'partner') return tokens.otherPartner;
  if (item.actor === 'providerAdmin') return tokens.otherProviderAdmin;
  if (item.actor === 'serviceAdmin') return tokens.otherServiceAdmin;
  if (item.actor === 'superadmin') return tokens.otherSuperadmin;
  return tokens.otherCustomer;
}

async function createCustomerWorkspace(base, customer, name) {
  const companyResponse = await api(base, '/api/companies', {
    method: 'POST',
    token: customer.accessToken,
    body: {
      companyName: `${name} Company`,
      gst: uniqueGstin(),
      industry: 'Manufacturing',
      city: 'Pune',
    },
  });
  if (companyResponse.status !== 201) {
    throw new Error(`Matrix company fixture creation failed: ${companyResponse.status}`);
  }
  const companyId = companyResponse.payload?.data?.company?.id;
  if (!companyId) throw new Error('Matrix company fixture returned no company ID.');

  const siteResponse = await api(base, `/api/companies/${encodeURIComponent(companyId)}/sites`, {
    method: 'POST',
    token: customer.accessToken,
    body: {
      siteName: `${name} Plant`,
      fullAddress: 'Plot 12, MIDC Road',
      city: 'Pune',
      latitude: 18.5204,
      longitude: 73.8567,
      siteType: 'plant',
    },
  });
  if (siteResponse.status !== 201) {
    throw new Error(`Matrix site fixture creation failed: ${siteResponse.status}`);
  }
  const siteId = siteResponse.payload?.data?.site?.id;
  if (!siteId) throw new Error('Matrix site fixture returned no site ID.');
  const customerResult = await pool.query(
    `INSERT INTO customers (user_id, company_id)
     VALUES ($1, $2)
     ON CONFLICT (company_id, user_id) DO UPDATE SET updated_at = NOW()
     RETURNING id`,
    [customer.user.id, companyId],
  );
  if (!customerResult.rows[0]) throw new Error('Matrix company fixture did not create its customer membership.');
  const userResult = await pool.query('SELECT role_id FROM users WHERE id = $1', [customer.user.id]);
  if (!userResult.rows[0]?.role_id) throw new Error('Matrix customer fixture has no active role.');
  return {
    companyId,
    siteId,
    userId: customer.user.id,
    sessionId: serviceToken.verifyAccessToken(customer.accessToken).sid,
    customerId: customerResult.rows[0].id,
    roleId: userResult.rows[0].role_id,
  };
}

function ownerFixtureUrl(item, owner, supportChatId) {
  const resourceRoutes = [
    ['energy_service/customer.routes.js', '/amc/contracts/:id', 'amcContract'],
    ['energy_service/customer.routes.js', '/amc/requests/:id', 'amcRequest'],
    ['energy_service/customer.routes.js', '/amc/reschedules/:id', 'amcReschedule'],
    ['energy_service/customer.routes.js', '/repairs/devices/:id', 'device'],
    ['energy_service/customer.routes.js', '/repairs/tickets/:id', 'repairTicket'],
    ['energy_service/customer.routes.js', '/projects/requests/:id', 'projectRequest'],
    ['energy_service/customer.routes.js', '/service-requests/:id', 'serviceRequest'],
    ['energy_service/customer.routes.js', '/attachments/:id', 'attachment'],
    ['energy_service/marketplace.routes.js', '/orders/:id', 'order'],
    ['energy_service/field.routes.js', '/jobs/:id', 'fieldJob'],
    ['energy_service/apiKey.routes.js', '/:id', 'apiKey'],
    ['energy_service/notification.routes.js', '/:id/read', 'notification'],
  ];
  for (const [file, routePath, resource] of resourceRoutes) {
    if (item.file === file && item.routePath.includes(routePath) && owner.resources?.[resource]) {
      return item.url.replace(RESOURCE_ID, owner.resources[resource]);
    }
  }
  if (
    item.file === 'energy_service/auth.routes.js'
    && item.routePath.includes(':id')
    && owner.sessionId
  ) {
    return item.url.replace(RESOURCE_ID, owner.sessionId);
  }
  if (item.file === 'energy_service/company.routes.js' && owner.companyId) {
    return item.url.replace(RESOURCE_ID, owner.companyId);
  }
  if (item.file === 'energy_service/site.routes.js' && owner.siteId) {
    return item.url.replace(RESOURCE_ID, owner.siteId);
  }
  if (item.file === 'energy_service/user.routes.js' && owner.userId) {
    return item.url.replace(RESOURCE_ID, owner.userId);
  }
  if (item.file === 'energy_service/chat.routes.js' && item.routePath.includes(':chatId') && supportChatId) {
    return item.url.replace(
      'support:customer:' + RESOURCE_ID,
      encodeURIComponent(supportChatId),
    );
  }
  if (item.file === 'energy_service/chat.routes.js' && item.routePath.includes(':jobId') && owner.jobId) {
    return item.url;
  }
  if (item.file === 'energy_provider/registration.js' && owner.registrationId) return item.url;
  if (
    ['energy_provider/jobs.js', 'energy_provider/delivery.js'].includes(item.file)
    && owner.jobId
  ) return item.url;
  if (
    item.file === 'energy_provider/marketplace.js'
    && (
      (item.routePath.includes('/products/:id') && owner.productId)
      || (item.routePath.includes('/inventory/:id') && owner.inventoryId)
      || (item.routePath.includes('/earnings/:id') && owner.earningId)
      || (item.routePath.includes('/notifications/:id') && owner.notificationId)
    )
  ) return item.url;
  if (item.file === 'energy_provider/chat.routes.js' && item.routePath.includes(':chatId') && owner.supportChatId) {
    return item.url.replace(
      'support:customer:' + RESOURCE_ID,
      encodeURIComponent(owner.supportChatId),
    );
  }
  if (item.file === 'energy_provider/chat.routes.js' && item.routePath.includes(':jobId') && owner.jobId) {
    return item.url;
  }
  return null;
}

async function createCustomerOwnershipFixtures(owner) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const serviceCategory = await client.query(
      `SELECT id FROM service_categories WHERE status = 'active' ORDER BY sort_order LIMIT 1`,
    );
    const projectType = await client.query(
      `SELECT id, category_id FROM project_types WHERE active = TRUE ORDER BY sort_order LIMIT 1`,
    );
    if (!serviceCategory.rows[0] || !projectType.rows[0]) {
      throw new Error('Required customer fixture categories are missing after migrations.');
    }
    const ids = CUSTOMER_FIXTURE_IDS;
    await client.query(
      `INSERT INTO amc_contracts
         (id, customer_id, company_id, site_id, contract_number, contract_type,
          coverage, start_date, end_date, visit_frequency, status)
       VALUES ($1,$2,$3,$4,'MATRIX-AMC-CONTRACT-01','preventive',
               'Matrix route ownership fixture',CURRENT_DATE,CURRENT_DATE + INTERVAL '1 year','yearly','active')
       ON CONFLICT (id) DO UPDATE SET customer_id=EXCLUDED.customer_id,
         company_id=EXCLUDED.company_id, site_id=EXCLUDED.site_id`,
      [ids.amcContract, owner.customerId, owner.companyId, owner.siteId],
    );
    await client.query(
      `INSERT INTO amc_requests
         (id, customer_id, company_id, site_id, contract_id, request_type,
          service_requirement, request_number, status)
       VALUES ($1,$2,$3,$4,$5,'visit','Matrix route ownership fixture','MATRIX-AMC-REQUEST-01','draft')
       ON CONFLICT (id) DO UPDATE SET customer_id=EXCLUDED.customer_id,
         company_id=EXCLUDED.company_id, site_id=EXCLUDED.site_id, contract_id=EXCLUDED.contract_id`,
      [ids.amcRequest, owner.customerId, owner.companyId, owner.siteId, ids.amcContract],
    );
    await client.query(
      `INSERT INTO amc_reschedules
         (id, amc_request_id, customer_id, company_id, previous_schedule,
          requested_schedule, reason, status)
       VALUES ($1,$2,$3,$4,CURRENT_DATE + 10,CURRENT_DATE + 11,'Matrix route ownership fixture','cancelled')
       ON CONFLICT (id) DO UPDATE SET amc_request_id=EXCLUDED.amc_request_id,
         customer_id=EXCLUDED.customer_id, company_id=EXCLUDED.company_id`,
      [ids.amcReschedule, ids.amcRequest, owner.customerId, owner.companyId],
    );
    await client.query(
      `INSERT INTO devices
         (id, customer_id, company_id, site_id, device_type, manufacturer, model, serial_number, location)
       VALUES ($1,$2,$3,$4,'motor','Matrix','Route fixture','MATRIX-DEVICE-01','Test bay')
       ON CONFLICT (id) DO UPDATE SET customer_id=EXCLUDED.customer_id,
         company_id=EXCLUDED.company_id, site_id=EXCLUDED.site_id`,
      [ids.device, owner.customerId, owner.companyId, owner.siteId],
    );
    await client.query(
      `INSERT INTO repair_tickets
         (id, ticket_number, customer_id, company_id, site_id, device_id, status)
       VALUES ($1,'MATRIX-REPAIR-01',$2,$3,$4,$5,'draft')
       ON CONFLICT (id) DO UPDATE SET customer_id=EXCLUDED.customer_id,
         company_id=EXCLUDED.company_id, site_id=EXCLUDED.site_id, device_id=EXCLUDED.device_id`,
      [ids.repairTicket, owner.customerId, owner.companyId, owner.siteId, ids.device],
    );
    await client.query(
      `INSERT INTO project_requests
         (id, customer_id, company_id, site_id, category_id, project_type_id,
          title, description, request_number, status)
       VALUES ($1,$2,$3,$4,$5,$6,'Matrix route fixture','Ownership test fixture',
               'MATRIX-PROJECT-01','draft')
       ON CONFLICT (id) DO UPDATE SET customer_id=EXCLUDED.customer_id,
         company_id=EXCLUDED.company_id, site_id=EXCLUDED.site_id,
         category_id=EXCLUDED.category_id, project_type_id=EXCLUDED.project_type_id`,
      [
        ids.projectRequest, owner.customerId, owner.companyId, owner.siteId,
        projectType.rows[0].category_id, projectType.rows[0].id,
      ],
    );
    await client.query(
      `INSERT INTO service_requests
         (id, customer_id, company_id, site_id, category_id, request_number,
          status, priority_level, priority_offer)
      VALUES ($1,$2,$3,$4,$5,'MATRIX-SERVICE-01','draft','standard',0)
       ON CONFLICT (id) DO UPDATE SET customer_id=EXCLUDED.customer_id,
         company_id=EXCLUDED.company_id, site_id=EXCLUDED.site_id,
         category_id=EXCLUDED.category_id`,
      [ids.serviceRequest, owner.customerId, owner.companyId, owner.siteId, serviceCategory.rows[0].id],
    );
    await client.query(
      `INSERT INTO attachments
         (id, company_id, uploaded_by, file_name, mime_type, file_reference, entity_type, entity_id)
       VALUES ($1,$2,$3,'matrix-fixture.txt','text/plain','matrix-fixture/attachment.txt','service_request',$4)
       ON CONFLICT (id) DO UPDATE SET company_id=EXCLUDED.company_id,
         uploaded_by=EXCLUDED.uploaded_by, entity_id=EXCLUDED.entity_id`,
      [ids.attachment, owner.companyId, owner.userId, ids.serviceRequest],
    );
    await client.query(
      `INSERT INTO orders
         (id, order_number, user_id, company_id, site_id, status, currency,
          subtotal, delivery_fee, total, payment_mode, shipping_address)
       VALUES ($1,$2,$3,$4,$5,'payment_pending','INR',1,0,1,'sandbox',
               '{"line1":"Matrix route fixture","city":"Pune"}'::jsonb)
       ON CONFLICT (id) DO UPDATE SET user_id=EXCLUDED.user_id,
         company_id=EXCLUDED.company_id, site_id=EXCLUDED.site_id`,
      [ids.order, Date.now(), owner.userId, owner.companyId, owner.siteId],
    );
    await client.query(
      `INSERT INTO field_jobs
         (id, company_id, site_id, code, title, category, priority, status)
       VALUES ($1,$2,$3,'MATRIX-FIELD-01','Matrix route fixture','job','scheduled','open')
       ON CONFLICT (id) DO UPDATE SET company_id=EXCLUDED.company_id, site_id=EXCLUDED.site_id`,
      [ids.fieldJob, owner.companyId, owner.siteId],
    );
    await client.query(
      `INSERT INTO api_keys (id, user_id, company_id, key_name, key_prefix, key_hash)
       VALUES ($1,$2,$3,'Matrix route fixture','matrix','${'0'.repeat(64)}')
       ON CONFLICT (id) DO UPDATE SET user_id=EXCLUDED.user_id, company_id=EXCLUDED.company_id`,
      [ids.apiKey, owner.userId, owner.companyId],
    );
    await client.query(
      `INSERT INTO audit_logs (id, user_id, company_id, action, metadata)
       VALUES ($1,$2,$3,'matrix_route_fixture','{"source":"route-matrix"}'::jsonb)
       ON CONFLICT (id) DO UPDATE SET user_id=EXCLUDED.user_id, company_id=EXCLUDED.company_id`,
      [ids.notification, owner.userId, owner.companyId],
    );
    await client.query('COMMIT');
    return { ...owner, resources: ids };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function createProviderOwnershipFixtures(owner, customer) {
  await db.run(
    `INSERT INTO energy_provider.jobs
       (id,reference_id,job_type,target_role,title,description,category,status,
        assigned_partner_id,customer_user_id,customer_name,customer_company,customer_phone,customer_email)
     VALUES (31,'MATRIX-ROUTE-JOB-31','service','service_partner','Matrix route job',
             'Disposable ownership fixture','service','accepted',?,?, 'Matrix Customer',
             'Matrix Company','9000000000','matrix-route@example.test')
     ON CONFLICT (id) DO UPDATE SET assigned_partner_id=EXCLUDED.assigned_partner_id,
       customer_user_id=EXCLUDED.customer_user_id,status=EXCLUDED.status`,
    [owner.partnerId, customer.userId],
  );
  await db.run(
    `INSERT INTO energy_provider.partner_applications
       (id,user_id,account_group_id,mobile,email,partner_role,status,current_step,created_at,updated_at)
     VALUES (31,?,?,?,?,?,'draft',0,NOW(),NOW())
     ON CONFLICT (id) DO UPDATE SET user_id=EXCLUDED.user_id,
       account_group_id=EXCLUDED.account_group_id`,
    [owner.partnerId, owner.partnerId, '9000910001', 'partner910001@example.test', 'service_partner'],
  );
  await db.run(
    `INSERT INTO energy_provider.products
       (id,supplier_id,name,category,brand,description,price,stock,sku,status)
     VALUES (31,?,'Matrix route product','Tools & Safety','Matrix','Disposable ownership fixture',1,1,'MATRIX-PRODUCT-31','active')
     ON CONFLICT (id) DO UPDATE SET supplier_id=EXCLUDED.supplier_id`,
    [owner.partnerId],
  );
  await db.run(
    `INSERT INTO energy_provider.inventory_items (id,partner_id,name,sku,category,quantity)
     VALUES (31,?,'Matrix route inventory','MATRIX-INVENTORY-31','Tools',1)
     ON CONFLICT (id) DO UPDATE SET partner_id=EXCLUDED.partner_id`,
    [owner.partnerId],
  );
  await db.run(
    `INSERT INTO energy_provider.earnings
       (id,partner_id,job_id,source,gross_amount,commission,deductions,net_amount,status)
     VALUES (31,?,31,'service',100,0,0,100,'pending')
     ON CONFLICT (id) DO UPDATE SET partner_id=EXCLUDED.partner_id,job_id=EXCLUDED.job_id`,
    [owner.partnerId],
  );
  await db.run(
    `INSERT INTO energy_provider.notifications (id,partner_id,job_id,type,title,body)
     VALUES (31,?,31,'matrix_fixture','Matrix route notification','Disposable ownership fixture')
     ON CONFLICT (id) DO UPDATE SET partner_id=EXCLUDED.partner_id,job_id=EXCLUDED.job_id`,
    [owner.partnerId],
  );
  return { ...owner, jobId: 31, registrationId: 31, productId: 31, inventoryId: 31, earningId: 31, notificationId: 31 };
}

async function createServiceAdminToken(customer) {
  const decoded = serviceToken.verifyAccessToken(customer.accessToken);
  const role = 'MAINTENANCE_HEAD';
  const roleResult = await pool.query('SELECT id FROM roles WHERE name = $1 AND status = $2', [role, 'active']);
  if (!roleResult.rows.length) throw new Error(`Required matrix role is missing: ${role}`);
  await pool.query(
    `UPDATE users SET role_id = $2, email_verified = TRUE WHERE id = $1`,
    [customer.user.id, roleResult.rows[0].id],
  );
  await pool.query('UPDATE sessions SET role = $2 WHERE id = $1', [decoded.sid, role]);
  return serviceToken.signAccessToken({
    userId: customer.user.id,
    role,
    sessionId: decoded.sid,
  });
}

function percentile(values, fraction) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

async function concurrentRequests(base, count, makeRequest, maxConcurrency = 50) {
  const timings = [];
  const statuses = new Map();
  let cursor = 0;
  let errors = 0;

  async function worker() {
    while (cursor < count) {
      const index = cursor++;
      const started = process.hrtime.bigint();
      try {
        const response = await makeRequest(index);
        timings.push(Number(process.hrtime.bigint() - started) / 1e6);
        statuses.set(response.status, (statuses.get(response.status) || 0) + 1);
      } catch (_error) {
        timings.push(Number(process.hrtime.bigint() - started) / 1e6);
        errors++;
      }
    }
  }

  await Promise.all(Array.from(
    { length: Math.min(maxConcurrency, count) },
    () => worker(),
  ));
  return {
    count,
    p50Ms: Math.round(percentile(timings, 0.50) * 10) / 10,
    p95Ms: Math.round(percentile(timings, 0.95) * 10) / 10,
    maxMs: Math.round(percentile(timings, 1) * 10) / 10,
    statuses: Object.fromEntries([...statuses.entries()].sort((a, b) => a[0] - b[0])),
    networkErrors: errors,
  };
}

async function run() {
  const identity = await pool.query(`
    SELECT current_database() AS database_name,
           current_user AS database_user,
           host(inet_server_addr()) AS server_address
  `);
  const connected = identity.rows[0];
  if (
    connected.database_name !== expectedTestDatabase
    || connected.database_user !== process.env.DB_USER
    || !['127.0.0.1', '::1'].includes(connected.server_address)
  ) {
    throw new Error('Refusing matrix run: connected PostgreSQL identity is not the expected loopback test database.');
  }
  console.log(`Verified isolated matrix database: ${expectedTestDatabase} (${connected.server_address})`);
  if (process.argv.includes('--verify-test-db-only')) {
    await pool.end();
    return;
  }

  if (process.argv.includes('--load-test')) {
    process.env.UNIFIED_SERVER = '1';
    setSkipRateLimit(false);
    await migrate({ closeProviderDb: false });
    await db.init();
    await connectDatabase();

    const superadminConsole = createSuperadminConsole();
    await superadminConsole.initialize({
      email: process.env.SUPERADMIN_EMAIL?.trim() || '',
      name: process.env.SUPERADMIN_NAME?.trim() || 'Super Admin',
      password: process.env.SUPERADMIN_PASSWORD || '',
    });
    const app = createUnifiedApp({ env, superadminConsole });
    const harness = await listen(app);
    const customer = await customerSession(harness.base, uniquePhone());
    const otherCustomer = await customerSession(harness.base, uniquePhone());
    const partnerId = 920001;
    const partnerToken = await ensurePartner(partnerId, '9000920001');
    const partnerOtherId = 920002;
    const partnerOtherToken = await ensurePartner(partnerOtherId, '9000920002');
    await db.run(
      `UPDATE users SET is_online=1,is_busy=0,status='approved' WHERE id IN (?,?)`,
      [partnerId, partnerOtherId],
    );
    await db.run(
      `INSERT INTO jobs
       (id,reference_id,job_type,target_role,title,status,category,customer_name,customer_phone,created_at,updated_at)
       VALUES (31,'LOAD-TEST-31','service','service_partner','Load test service','open','service','Load Customer','9000000000',?,?)
       ON CONFLICT(id) DO UPDATE SET status='open',assigned_partner_id=NULL`,
      [new Date().toISOString(), new Date().toISOString()],
    );
    await db.run(
      `INSERT INTO job_partner_responses
       (job_id,partner_id,response,offer_expires_at,created_at)
       VALUES (31,?, 'offered', ?, NOW())
       ON CONFLICT DO NOTHING`,
      [partnerId, new Date(Date.now() + 10 * 60 * 1000).toISOString()],
    );
    const loadResults = [];
    try {
      for (const count of [100, 500, 1000]) {
        const health = await concurrentRequests(count, count, () =>
          api(harness.base, '/api/health'), 50);
        const otpAndLogin = await concurrentRequests(count, count, async (index) => {
          if (index % 2 === 0) {
            return api(harness.base, '/api/auth/send-otp', {
              method: 'POST',
              body: { phone: `9${String(920000000 + index).slice(-9)}`, purpose: 'signup' },
            });
          }
          return api(harness.base, '/api/auth/login', {
            method: 'POST',
            body: { phone: '9000000000', password: 'invalid-load-test-password' },
          });
        }, 50);
        const jobList = await concurrentRequests(count, count, () =>
          api(harness.base, '/api/v1/jobs/open', {
            token: partnerToken,
          }), 50);
        const booking = await concurrentRequests(count, count, () =>
          api(harness.base, '/api/customer/service-requests', {
            method: 'POST',
            token: customer.accessToken,
            body: {},
          }), 50);
        const chat = await concurrentRequests(count, count, () =>
          api(harness.base, '/api/chats/support/open', {
            method: 'POST',
            token: customer.accessToken,
          }), 50);
        const accept = await concurrentRequests(count, count, () =>
          api(harness.base, '/api/v1/jobs/31/accept', {
            method: 'POST',
            token: partnerToken,
          }), 50);

        const blockedUser = await concurrentRequests(count, count, () =>
          api(harness.base, '/api/v1/jobs/open', {
            token: partnerToken,
          }), 50);
        const normalUser = await concurrentRequests(100, 100, () =>
          api(harness.base, '/api/v1/jobs/open', {
            token: partnerOtherToken,
          }), 50);
        const normalStatuses = Object.fromEntries(
          Object.entries(normalUser.statuses).filter(([status]) => status !== '429'),
        );
        const normal429 = Number(normalUser.statuses['429'] || 0);
        loadResults.push({
          users: count,
          health,
          otpAndLogin,
          jobList,
          booking,
          chat,
          jobAccept: accept,
          rateLimitIsolation: {
            blockedUserStatuses: blockedUser.statuses,
            normalUserStatuses: normalStatuses,
            normalUser429: normal429,
          },
        });
        console.log(`Load ${count}: ${JSON.stringify(loadResults[loadResults.length - 1])}`);
      }
    } finally {
      setSkipRateLimit(false);
      await harness.close();
      await pool.end().catch(() => {});
      if (db.close) await db.close().catch(() => {});
    }
    const slowest = [];
    for (const row of loadResults) {
      for (const [name, result] of Object.entries(row)) {
        if (typeof result?.p95Ms === 'number') {
          slowest.push({ users: row.users, api: name, p95Ms: result.p95Ms, maxMs: result.maxMs, statuses: result.statuses, networkErrors: result.networkErrors });
        }
      }
    }
    slowest.sort((a, b) => b.p95Ms - a.p95Ms);
    console.log(`Slowest APIs: ${JSON.stringify(slowest, null, 2)}`);
    process.exitCode = loadResults.some((row) =>
      ['health', 'otpAndLogin', 'jobList', 'booking', 'chat', 'jobAccept'].some((name) => {
        const result = row[name];
        return result.networkErrors > 0
          || Object.entries(result.statuses).some(([status, value]) =>
            Number(status) >= 500 && value > 0);
      }),
    ) ? 1 : 0;
    return;
  }

  const matrix = collectRoutes();
  if (matrix.length !== 282) {
    throw new Error(`Refusing incomplete route inventory: expected 282 routes, found ${matrix.length}.`);
  }
  console.log(`Route inventory: ${matrix.length} total (${matrix.filter((item) => item.protected).length} protected, ${matrix.filter((item) => item.publicRoute).length} public).`);

  process.env.UNIFIED_SERVER = '1';
  setSkipRateLimit(true);
  const originalEnv = {
    nodeEnv: env.nodeEnv,
    devOtpEnabled: env.devOtpEnabled,
    devMailbox: env.devMailbox,
    smsProvider: env.smsProvider,
    accessTokenTtlSeconds: env.accessTokenTtlSeconds,
  };
  const originalProviderJwtExpiresIn = config.JWT_EXPIRES_IN;
  const originalWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const originalRazorpayKeyId = process.env.RAZORPAY_KEY_ID;
  const originalRazorpayKeySecret = process.env.RAZORPAY_KEY_SECRET;
  env.nodeEnv = 'development';
  env.devOtpEnabled = true;
  env.devMailbox = true;
  env.smsProvider = 'dev';
  env.accessTokenTtlSeconds = 86400;
  config.JWT_EXPIRES_IN = '24h';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'gravityhub-matrix-webhook-secret';
  process.env.RAZORPAY_KEY_ID = '';
  process.env.RAZORPAY_KEY_SECRET = '';

  await migrate({ closeProviderDb: false });
  await db.init();
  await connectDatabase();

  const superadminConsole = createSuperadminConsole();
  await superadminConsole.initialize({
    email: process.env.SUPERADMIN_EMAIL?.trim() || '',
    name: process.env.SUPERADMIN_NAME?.trim() || 'Super Admin',
    password: process.env.SUPERADMIN_PASSWORD || '',
  });

  const app = createUnifiedApp({ env, superadminConsole });
  const harness = await listen(app);
  const results = [];
  const failures = [];

  try {
    const customer = await customerSession(harness.base, uniquePhone());
    const otherCustomer = await customerSession(harness.base, uniquePhone());
    const partnerId = 910001;
    const otherPartnerId = 910002;
    const tokens = {
      customer: customer.accessToken,
      otherCustomer: otherCustomer.accessToken,
      partner: await ensurePartner(partnerId, '9000910001'),
      otherPartner: await ensurePartner(otherPartnerId, '9000910002'),
      providerAdmin: await ensurePartner(910003, '9000910003', 'admin'),
      otherProviderAdmin: await ensurePartner(910004, '9000910004', 'admin'),
      serviceAdmin: await createServiceAdminToken(await customerSession(harness.base, uniquePhone())),
      otherServiceAdmin: await createServiceAdminToken(await customerSession(harness.base, uniquePhone())),
      superadmin: adminJwt.sign(
        { id: 910005, role: 'superadmin', app: 'superadmin' },
        config.JWT_SECRET,
        { expiresIn: '24h' },
      ),
      otherSuperadmin: adminJwt.sign(
        { id: 910006, role: 'superadmin', app: 'superadmin' },
        config.JWT_SECRET,
        { expiresIn: '24h' },
      ),
    };

    let customerWorkspace = await createCustomerWorkspace(harness.base, customer, 'Matrix Primary');
    await createCustomerWorkspace(harness.base, otherCustomer, 'Matrix Other');
    const providerFixtures = await createProviderOwnershipFixtures(
      { partnerId, registrationId: 31 },
      customerWorkspace,
    );
    customerWorkspace = await createCustomerOwnershipFixtures({
      ...customerWorkspace,
      jobId: providerFixtures.jobId,
    });
    const support = await api(harness.base, '/api/chats/support/open', {
      method: 'POST',
      token: tokens.customer,
    });
    const supportChatId = support.payload?.data?.chatId;
    if (support.status !== 200 || !supportChatId) {
      throw new Error(`Matrix customer support-chat fixture failed: ${support.status}`);
    }
    const providerSupport = await api(harness.base, '/api/v1/chats/support/open', {
      method: 'POST',
      token: tokens.partner,
    });
    providerFixtures.supportChatId = providerSupport.payload?.data?.chatId;
    if (providerSupport.status !== 200 || !providerFixtures.supportChatId) {
      throw new Error(`Matrix partner support-chat fixture failed: ${providerSupport.status}`);
    }

    for (const item of matrix) {
      let body = item.file === 'superadmin/auth.routes.js' && item.routePath === '/login'
        ? { email: 'absent-matrix-admin@example.test', password: 'InvalidMatrixPass123!' }
        : (['POST', 'PUT', 'PATCH'].includes(item.method) ? {} : undefined);
      if (item.method === 'PATCH' && item.file === 'energy_service/user.routes.js') {
        if (item.routePath.endsWith('/status')) body = { status: 'active' };
        else if (item.routePath.endsWith('/role')) body = { roleId: customerWorkspace.roleId };
        else if (item.routePath === '/:id') body = { name: 'Matrix Route Customer' };
      }
      if (
        item.method === 'POST'
        && ['energy_service/chat.routes.js', 'energy_provider/chat.routes.js'].includes(item.file)
        && item.routePath.endsWith('/messages')
      ) {
        body = {
          body: 'Matrix ownership check',
          clientMsgId: `matrix-${item.file.replace(/\W/g, '-')}-${item.routePath.replace(/\W/g, '-')}`,
        };
      }
      const headers = {};
      if (item.file === 'energy_service/razorpayWebhook.routes.js') {
        body = { event: 'matrix.unhandled' };
        headers['x-razorpay-signature'] = crypto
          .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
          .update(JSON.stringify(body))
          .digest('hex');
      }
      const noToken = await api(harness.base, item.url, { method: item.method, body, headers });
      const invalid = await api(harness.base, item.url, {
        method: item.method,
        body,
        token: 'invalid-token',
        headers,
      });
      const fixtureOwner = item.actor === 'partner' || item.actor === 'providerAdmin'
        ? providerFixtures
        : customerWorkspace;
      const actorChatId = item.file === 'energy_provider/chat.routes.js'
        ? providerFixtures.supportChatId
        : supportChatId;
      const validUrl = ownerFixtureUrl(item, fixtureOwner, actorChatId) || item.url;
      const validToken = item.file === 'energy_service/auth.routes.js'
        && item.routePath === '/logout-all'
        ? (await customerSession(harness.base, uniquePhone())).accessToken
        : tokenFor(item, tokens);
      const valid = await api(harness.base, validUrl, {
        method: item.method,
        body,
        token: validToken,
        headers,
      });
      const unavailableReason = expectedUnavailable(item, valid);
      let otherUser = 'not-ownership';
      if (item.ownership) {
        const owner = item.actor === 'partner' || item.actor === 'providerAdmin'
          ? providerFixtures
          : customerWorkspace;
        const otherUrl = ownerFixtureUrl(item, owner, actorChatId);
        if (!otherUrl) {
          otherUser = 'missing-fixture';
          failures.push(`${item.method} ${item.url} other-user fixture missing`);
        } else {
          const other = await api(harness.base, otherUrl, {
            method: item.method,
            body,
            token: otherTokenFor(item, tokens),
            headers,
          });
          otherUser = other.status;
          if (other.status !== 403 && other.status !== 404) {
            failures.push(`${item.method} ${item.url} other-user expected denial, got ${other.status}`);
          }
        }
      }

      const row = {
        file: item.file,
        method: item.method,
        url: item.url,
        protected: item.protected,
        noToken: noToken.status,
        invalidToken: invalid.status,
        validToken: valid.status,
        unavailableReason,
        otherUser,
        envelope: envelopeOk(noToken.payload, item)
          && envelopeOk(invalid.payload, item)
          && envelopeOk(valid.payload, item),
      };
      results.push(row);

      if (item.protected && !denied(noToken.status)) failures.push(`${item.method} ${item.url} no-token ${noToken.status}`);
      if ((item.protected || item.optionalAuth) && !denied(invalid.status)) failures.push(`${item.method} ${item.url} invalid-token ${invalid.status}`);
      if (item.protected && valid.status === 401) {
        failures.push(`${item.method} ${item.url} valid token rejected`);
      }
      if (valid.status >= 500 && !unavailableReason) {
        failures.push(`${item.method} ${item.url} valid token ${valid.status}`);
      }
      if (!row.envelope) failures.push(`${item.method} ${item.url} envelope mismatch`);
    }

    if (supportChatId) {
      const otherChat = await api(harness.base, `/api/chats/support/${encodeURIComponent(supportChatId)}`, {
        token: tokens.otherCustomer,
      });
      if (otherChat.status !== 403) {
        failures.push(`customer support chat other-user expected 403, got ${otherChat.status}`);
      }
    }
  } finally {
    Object.assign(env, originalEnv);
    config.JWT_EXPIRES_IN = originalProviderJwtExpiresIn;
    if (originalWebhookSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = originalWebhookSecret;
    if (originalRazorpayKeyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = originalRazorpayKeyId;
    if (originalRazorpayKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = originalRazorpayKeySecret;
    setSkipRateLimit(false);
    await harness.close();
    await pool.end().catch(() => {});
    if (db.close) await db.close().catch(() => {});
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    routes: results.length,
    protectedRoutes: results.filter((item) => item.protected).length,
    noTokenDenied: results.filter((item) => item.protected && denied(item.noToken)).length,
    invalidDenied: results.filter((item) => item.protected && denied(item.invalidToken)).length,
    validNotUnauthorized: results.filter((item) => item.protected && item.validToken !== 401).length,
    otherUserChecked: results.filter((item) => Number.isInteger(item.otherUser)).length,
    unavailable: results
      .filter((item) => item.unavailableReason)
      .map(({ method, url, validToken, unavailableReason }) => ({
        method,
        url,
        status: validToken,
        reason: unavailableReason,
      })),
    envelopeOk: results.filter((item) => item.envelope).length,
    failures,
  };
  console.log(`Actual 4-case matrix: ${summary.routes} routes`);
  console.log(`No-token denied: ${summary.noTokenDenied}/${summary.protectedRoutes} protected`);
  console.log(`Invalid-token denied: ${summary.invalidDenied}/${summary.protectedRoutes} protected`);
  console.log(`Valid token not 401: ${summary.validNotUnauthorized}/${summary.protectedRoutes} protected`);
  console.log(`Ownership other-user checked: ${summary.otherUserChecked}`);
  console.log(`Envelope consistent: ${summary.envelopeOk}/${summary.routes}`);
  console.log(`Explicitly unavailable feature/fixture responses: ${summary.unavailable.length}`);
  console.log(JSON.stringify(summary, null, 2));
  if (failures.length) {
    console.error(`Matrix failures: ${failures.length}`);
    failures.slice(0, 40).forEach((item) => console.error(` - ${item}`));
    process.exitCode = 1;
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
