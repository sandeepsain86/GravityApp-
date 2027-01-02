const test = require('node:test');
const assert = require('node:assert/strict');
const { createUnifiedApp } = require('../../../src/apps/createUnifiedApp');
const { listen, api, uniquePhone, uniqueGstin } = require('../helpers');
const smsService = require('../../../src/services/energy_service/sms.service');
const { env } = require('../../../src/config/energy_service/env');
const { pool } = require('../../../src/config/energy_service/db');
const { db } = require('../../../src/db/energy_provider');
const jwt = require('../../../src/utils/energy_provider/jwt');
const config = require('../../../src/config/energy_provider/env');
const { setSkipRateLimit } = require('../../../src/middleware/energy_service/rateLimit.middleware');
const { migrate } = require('../../../database/energy_service/migrate');

async function customerSession(base, phone) {
  const send = await api(base, '/api/auth/send-otp', {
    method: 'POST',
    body: { phone, purpose: 'signup', fullName: 'Matrix Customer' },
  });
  assert.equal(send.status, 200);
  const otp = send.payload?.data?.devOtp || smsService.peekDevOtp(`+91${phone}`);
  assert.ok(otp);
  const verify = await api(base, '/api/auth/verify-otp', {
    method: 'POST',
    body: { phone, otp, purpose: 'signup', fullName: 'Matrix Customer' },
  });
  assert.equal(verify.status, 200);
  return verify.payload.data;
}

async function partnerAccessToken(userId, role) {
  return jwt.signAccessToken(
    { userId, mobile: '9000000001', role },
    config.JWT_SECRET,
    config.JWT_EXPIRES_IN,
  );
}

test('selected critical job/chat/payment/notification 4-case HTTP matrix', async () => {
  const originalEnv = {
    nodeEnv: env.nodeEnv,
    devOtpEnabled: env.devOtpEnabled,
    devMailbox: env.devMailbox,
    smsProvider: env.smsProvider,
  };
  env.nodeEnv = 'development';
  env.devOtpEnabled = true;
  env.devMailbox = true;
  env.smsProvider = 'dev';
  const originalDemoMode = env.demoModeEnabled;
  const originalDemoEnv = process.env.DEMO_MODE_ENABLED;
  env.demoModeEnabled = true;
  process.env.DEMO_MODE_ENABLED = 'true';
  setSkipRateLimit(true);
  process.env.UNIFIED_SERVER = '1';

  await migrate({ closeProviderDb: false });
  await db.init();

  const jobId = 920000 + Math.floor(Math.random() * 10000);
  const partnerId = 920001;
  const otherPartnerId = 920002;
  const requestId = cryptoRandomUuid();
  const app = createUnifiedApp({ env });
  const harness = await listen(app);
  const created = { jobId, requestId, chatId: null };

  try {
    const customer = await customerSession(harness.base, uniquePhone());
    const other = await customerSession(harness.base, uniquePhone());
    const customerToken = customer.accessToken;
    const otherToken = other.accessToken;

    const noToken = await api(harness.base, '/api/notifications');
    assert.equal(noToken.status, 401);
    assert.equal(noToken.payload.success, false);
    const invalid = await api(harness.base, '/api/notifications', { token: 'invalid-token' });
    assert.equal(invalid.status, 401);
    const valid = await api(harness.base, '/api/notifications', { token: customerToken });
    assert.ok([200, 403].includes(valid.status));
    const otherUser = await api(harness.base, '/api/notifications/11111111-1111-4111-8111-111111111111/read', {
      method: 'POST',
      token: otherToken,
    });
    assert.ok([403, 404].includes(otherUser.status));

    await pool.query(
      `INSERT INTO energy_provider.users (id,mobile,email,role,status,created_at)
       VALUES ($1,$2,$3,'service_partner','approved',NOW())
       ON CONFLICT (id) DO UPDATE SET status='approved', role='service_partner'`,
      [partnerId, `9000${String(partnerId).slice(-6)}`, `partner${partnerId}@example.test`],
    );
    await pool.query(
      `INSERT INTO energy_provider.users (id,mobile,email,role,status,created_at)
       VALUES ($1,$2,$3,'service_partner','approved',NOW())
       ON CONFLICT (id) DO UPDATE SET status='approved', role='service_partner'`,
      [otherPartnerId, `9000${String(otherPartnerId).slice(-6)}`, `partner${otherPartnerId}@example.test`],
    );
    await pool.query(
      `INSERT INTO energy_provider.jobs
        (id,reference_id,job_type,target_role,title,description,category,status,stage,assigned_partner_id,customer_user_id,created_at)
       VALUES ($1,$2,'service','service_partner','Matrix job','Matrix job','electrical','accepted','accepted',$3,$4,NOW())
       ON CONFLICT (id) DO UPDATE SET status='accepted', assigned_partner_id=EXCLUDED.assigned_partner_id, customer_user_id=EXCLUDED.customer_user_id`,
      [jobId, `QS-MATRIX-${jobId}`, partnerId, customer.user.id],
    );

    const jobNoToken = await api(harness.base, `/api/v1/jobs/${jobId}`);
    assert.equal(jobNoToken.status, 401);
    const jobInvalid = await api(harness.base, `/api/v1/jobs/${jobId}`, { token: 'invalid-token' });
    assert.equal(jobInvalid.status, 401);
    const partnerToken = await partnerAccessToken(partnerId, 'service_partner');
    const jobValid = await api(harness.base, `/api/v1/jobs/${jobId}/messages`, { token: partnerToken });
    assert.equal(jobValid.status, 200);
    const jobOther = await api(harness.base, `/api/v1/jobs/${jobId}/messages`, {
      token: await partnerAccessToken(otherPartnerId, 'service_partner'),
    });
    assert.equal(jobOther.status, 403);

    const chatNoToken = await api(harness.base, '/api/chats/support/open', { method: 'POST' });
    assert.equal(chatNoToken.status, 401);
    const chatInvalid = await api(harness.base, '/api/chats/support/open', {
      method: 'POST',
      token: 'invalid-token',
    });
    assert.equal(chatInvalid.status, 401);
    const chatValid = await api(harness.base, '/api/chats/support/open', {
      method: 'POST',
      token: customerToken,
    });
    assert.equal(chatValid.status, 200);
    created.chatId = chatValid.payload.data.chatId;
    const chatOther = await api(harness.base, `/api/chats/support/${encodeURIComponent(created.chatId)}`, {
      token: otherToken,
    });
    assert.equal(chatOther.status, 403);

    const partnerChat = await api(harness.base, '/api/v1/chats/support/open', {
      method: 'POST',
      token: partnerToken,
    });
    assert.equal(partnerChat.status, 200);

    const paymentNoToken = await api(harness.base, `/api/customer/service-requests/${requestId}/payment-link`, {
      method: 'POST',
    });
    assert.equal(paymentNoToken.status, 401);
    const paymentInvalid = await api(harness.base, `/api/customer/service-requests/${requestId}/payment-link`, {
      method: 'POST',
      token: 'invalid-token',
    });
    assert.equal(paymentInvalid.status, 401);

    const company = await api(harness.base, '/api/companies', {
      method: 'POST',
      token: customerToken,
      body: {
        companyName: 'Matrix Company',
        gst: uniqueGstin(),
        industry: 'Manufacturing',
        city: 'Pune',
      },
    });
    assert.ok([201, 409].includes(company.status));
    const companyId = company.payload?.data?.company?.id;
    const site = companyId ? await api(harness.base, `/api/companies/${companyId}/sites`, {
      method: 'POST',
      token: customerToken,
      body: {
        siteName: 'Matrix Plant',
        fullAddress: 'Plot 1',
        city: 'Pune',
        latitude: 18.52,
        longitude: 73.85,
        siteType: 'plant',
      },
    }) : null;
    const siteId = site?.payload?.data?.site?.id;
    const category = await pool.query(`SELECT id FROM service_categories WHERE status='active' ORDER BY sort_order LIMIT 1`);
    if (companyId && siteId && category.rows[0]) {
      await pool.query(
        `INSERT INTO customers (user_id,company_id) VALUES ($1,$2)
         ON CONFLICT(company_id,user_id) DO NOTHING`,
        [customer.user.id, companyId],
      );
      await pool.query(
        `INSERT INTO service_requests (id,customer_id,company_id,site_id,category_id,request_number,status,priority_level,priority_offer,submitted_at)
         VALUES ($1,(SELECT id FROM customers WHERE user_id=$2 LIMIT 1),$3,$4,$5,$6,'completed','standard',0,NOW())
         ON CONFLICT(id) DO UPDATE SET status='completed'`,
        [requestId, customer.user.id, companyId, siteId, category.rows[0].id, `QS-M-${jobId}`],
      );
      await pool.query(
        `UPDATE energy_provider.jobs
         SET reference_id=$2, status='completed', stage='photos_done', total_bill=100, service_charge=100,
             parts_total=0, priority_surcharge=0, service_gst_amount=0, schedule_status='pending'
         WHERE id=$1`,
        [jobId, `QS-M-${jobId}`],
      );
      await pool.query(
        `INSERT INTO energy_provider.job_quotes (id,job_id,revision,status,service_charge,parts_total,diagnosis_charge,additional_charges,created_at)
         VALUES ($1,$1,1,'approved',100,0,0,0,NOW())
         ON CONFLICT (id) DO UPDATE SET status='approved'`,
        [jobId],
      );
      const paymentValid = await api(harness.base, `/api/customer/service-requests/${requestId}/demo-payment`, {
        method: 'POST',
        token: customerToken,
      });
      assert.equal(paymentValid.status, 200);
    }
    const paymentOther = await api(harness.base, `/api/customer/service-requests/${requestId}/payment-link`, {
      method: 'POST',
      token: otherToken,
    });
    assert.equal(paymentOther.status, 403);
  } finally {
    try {
      await pool.query('DELETE FROM energy_provider.job_quotes WHERE job_id = $1', [jobId]);
      await pool.query('DELETE FROM energy_provider.chat_messages WHERE chat_id IN (SELECT chat_id FROM energy_provider.chat_threads WHERE job_id = $1)', [jobId]);
      await pool.query('DELETE FROM energy_provider.chat_threads WHERE job_id = $1', [jobId]);
      await pool.query('DELETE FROM energy_provider.jobs WHERE id = $1', [jobId]);
      await pool.query('DELETE FROM service_requests WHERE id = $1', [requestId]);
    } catch (_cleanupError) {
      // Keep the original assertion failure if cleanup cannot finish.
    }
    Object.assign(env, originalEnv);
    env.demoModeEnabled = originalDemoMode;
    if (originalDemoEnv === undefined) delete process.env.DEMO_MODE_ENABLED;
    else process.env.DEMO_MODE_ENABLED = originalDemoEnv;
    setSkipRateLimit(false);
    await harness.close();
  }
});

function cryptoRandomUuid() {
  return require('crypto').randomUUID();
}
