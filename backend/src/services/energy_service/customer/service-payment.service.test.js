const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const {
  amountToPaise,
  createServicePaymentService,
  serviceTotalPaise,
  verifyWebhookSignature,
} = require('./service-payment.service');

const requestId = 'c2f5c955-b40a-49e1-9cb8-c4c06b4f8e98';

test('approved Quick Service payment includes the priority surcharge in the GST-inclusive total', () => {
  const amountPaise = serviceTotalPaise({
    job_status: 'in_progress',
    job_stage: 'photos_done',
    quote_status: 'approved',
    service_charge: '1000',
    parts_total: '250',
    priority_surcharge: '200',
    service_gst_amount: '261.18',
  });

  assert.equal(amountPaise, 171118);
});

function createPaymentPool({ jobOverrides = {} } = {}) {
  const payment = { id: 'payment-row', amount_paise: '12550', attempt_number: 1, job_id: 11, reference_id: 'QS-2026-000002-1', status: 'creating' };
  let servicePaymentAmountInserted = null;
  let milestonePayment = null;
  const job = {
    request_id: requestId,
    request_number: 'QS-2026-000002',
    request_status: 'completed',
    job_id: 11,
    job_status: 'completed',
    total_bill: '125.50',
    customer_name: 'Customer',
    customer_email: 'customer@example.com',
    customer_phone: '+919876543210',
    ...jobOverrides,
  };
  const milestone = {
    request_id: requestId,
    request_number: 'QS-2026-000002',
    request_status: 'completed',
    company_id: 'company-id',
    job_id: 11,
    customer_name: 'Customer',
    customer_email: 'customer@example.com',
    customer_phone: '+919876543210',
    milestone_id: 29,
    title: 'Installation',
    sequence: 1,
    amount: '100.00',
    milestone_status: 'payment_due',
    platform_fee_bps: null,
    partner_tax_bps: null,
    customer_tax_bps: null,
  };
  const marketplaceOrder = {
    id: 'market-order',
    order_number: 52,
    user_id: 'customer-id',
    company_id: 'company-id',
    status: 'payment_pending',
    payment_mode: 'provider',
    currency: 'INR',
    total: '125.50',
  };
  let marketplacePayment = null;
  let restoredMarketplaceStock = 0;
  let marketplaceHistory = 0;
  const client = {
    async query(sql, params = []) {
      const statement = sql.replace(/\s+/g, ' ').trim();
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(statement)) return { rows: [] };
      if (statement.startsWith('SELECT r.id AS request_id')) return { rows: [job] };
      if (statement.startsWith('SELECT request.id AS request_id')) return { rows: [milestone] };
      if (statement.startsWith('SELECT id, order_number, user_id, company_id')) return { rows: [marketplaceOrder] };
      if (statement.startsWith('SELECT * FROM service_job_payments')) return { rows: [] };
      if (statement.startsWith('INSERT INTO service_job_payments')) {
        servicePaymentAmountInserted = params[4];
        payment.amount_paise = String(params[4]);
        return { rows: [payment] };
      }
      if (statement.startsWith('SELECT * FROM payments WHERE order_id')) return { rows: marketplacePayment ? [marketplacePayment] : [] };
      if (statement.startsWith('INSERT INTO payments')) {
        marketplacePayment = {
          id: 'market-payment-row',
          order_id: params[0],
          provider: 'razorpay',
          provider_reference: params[1],
          status: 'pending',
          amount: params[2],
          currency: params[3],
        };
        return { rows: [marketplacePayment] };
      }
      if (statement.startsWith('SELECT * FROM payments WHERE id')) return { rows: marketplacePayment ? [marketplacePayment] : [] };
      if (statement.startsWith('UPDATE payments')) {
        if (statement.includes('SET status = $2')) {
          Object.assign(marketplacePayment, {
            status: params[1],
            razorpay_payment_link_id: params[2] || marketplacePayment.razorpay_payment_link_id,
            razorpay_payment_id: params[3] || marketplacePayment.razorpay_payment_id,
            short_url: params[4] || marketplacePayment.short_url,
            provider_status: params[5],
            ...(params[1] === 'succeeded' ? { paid_at: new Date().toISOString() } : {}),
          });
        }
        return { rows: [marketplacePayment], rowCount: 1 };
      }
      if (statement.startsWith('UPDATE orders')) {
        const nextStatus = statement.includes("SET status = 'confirmed'")
          ? 'confirmed'
          : statement.includes("SET status = 'payment_failed'") ? 'payment_failed' : marketplaceOrder.status;
        const changed = marketplaceOrder.status === 'payment_pending';
        if (changed) marketplaceOrder.status = nextStatus;
        return { rows: changed ? [{ id: marketplaceOrder.id }] : [], rowCount: changed ? 1 : 0 };
      }
      if (statement.startsWith('UPDATE products')) {
        restoredMarketplaceStock += 1;
        return { rows: [], rowCount: 1 };
      }
      if (statement.startsWith('INSERT INTO order_status_history')) {
        marketplaceHistory += 1;
        return { rows: [], rowCount: 1 };
      }
      if (statement.startsWith('SELECT * FROM service_milestone_payments')) {
        return { rows: milestonePayment ? [milestonePayment] : [] };
      }
      if (statement.startsWith('INSERT INTO service_milestone_payments')) {
        milestonePayment = {
          id: 'milestone-payment-row',
          milestone_id: params[2],
          amount_paise: String(params[5]),
          attempt_number: params[3],
          reference_id: params[4],
          status: 'creating',
        };
        return { rows: [milestonePayment] };
      }
      throw new Error(`Unexpected client SQL: ${statement}`);
    },
    release() {},
  };
  return {
    payment,
    getServicePaymentAmountInserted() { return servicePaymentAmountInserted; },
    async connect() { return client; },
    async query(sql, params) {
      const statement = sql.replace(/\s+/g, ' ').trim();
      if (statement.startsWith('UPDATE payments')) {
        if (statement.includes('SET status = \'failed\'')) {
          if (marketplacePayment) Object.assign(marketplacePayment, { status: 'failed', provider_status: 'rejected' });
        } else {
          Object.assign(marketplacePayment, {
            razorpay_payment_link_id: params[1],
            short_url: params[2],
            provider_status: params[3],
          });
        }
        return { rows: marketplacePayment ? [marketplacePayment] : [], rowCount: marketplacePayment ? 1 : 0 };
      }
      if (statement.startsWith('SELECT * FROM payments WHERE razorpay_payment_link_id')) {
        return { rows: marketplacePayment && marketplacePayment.razorpay_payment_link_id === params[0] ? [marketplacePayment] : [] };
      }
      if (statement.startsWith('SELECT p.* FROM payments')) {
        return { rows: marketplacePayment && marketplaceOrder.id === params[0] ? [marketplacePayment] : [] };
      }
      if (statement.startsWith('UPDATE service_job_payments')) {
        if (statement.includes("SET status = 'paid'")) {
          Object.assign(payment, {
            status: 'paid',
            provider_status: statement.includes("provider_status = 'demo_paid'") ? 'demo_paid' : 'paid',
            razorpay_payment_id: params[1],
          });
          return { rows: [payment] };
        }
        Object.assign(payment, {
          razorpay_payment_link_id: params[1],
          short_url: params[2],
          status: 'created',
          provider_status: params[3],
        });
        return { rows: [payment] };
      }
      if (statement.startsWith('SELECT * FROM service_job_payments WHERE razorpay_payment_link_id')) {
        return { rows: payment.razorpay_payment_link_id === params[0] ? [payment] : [] };
      }
      if (statement.startsWith('SELECT * FROM service_milestone_payments WHERE razorpay_payment_link_id')) {
        return { rows: milestonePayment && milestonePayment.razorpay_payment_link_id === params[0] ? [milestonePayment] : [] };
      }
      if (statement.startsWith('UPDATE service_milestone_payments')) {
        if (statement.includes("provider_status = 'demo_paid'")) {
          Object.assign(milestonePayment, {
            status: 'paid',
            provider_status: 'demo_paid',
            paid_at: new Date().toISOString(),
          });
          return { rows: [milestonePayment] };
        }
        Object.assign(milestonePayment, {
          status: params[1],
          razorpay_payment_id: params[2],
          provider_status: params[3],
        });
        return { rows: [milestonePayment] };
      }
      if (statement.startsWith('UPDATE energy_provider.job_milestones')) {
        return { rows: [] };
      }
      throw new Error(`Unexpected pool SQL: ${statement}`);
    },
    setMilestonePayment(row) { milestonePayment = row; },
    setMarketplacePayment(row) { marketplacePayment = row; },
    marketplaceOrder,
    getMarketplacePayment() { return marketplacePayment; },
    getMarketplaceHistoryCount() { return marketplaceHistory; },
    getRestoredMarketplaceStockCount() { return restoredMarketplaceStock; },
  };
}

test('service payment amounts are converted to paise and invalid totals are rejected', () => {
  assert.equal(amountToPaise('125.50'), 12550);
  assert.throws(() => amountToPaise(0), { code: 'SERVICE_PAYMENT_AMOUNT_INVALID' });
});

test('payment link amount is taken from the completed job total, not a client-supplied amount', async () => {
  const pool = createPaymentPool();
  let providerBody;
  const payments = createServicePaymentService(pool, {
    env: { RAZORPAY_KEY_ID: 'test-id', RAZORPAY_KEY_SECRET: 'test-secret' },
    fetchImpl: async (_url, options) => {
      providerBody = JSON.parse(options.body);
      return {
        ok: true,
        json: async () => ({
          id: 'plink_test',
          short_url: 'https://rzp.io/i/test',
          reference_id: 'QS-2026-000002-1',
          amount: 12550,
          currency: 'INR',
          status: 'created',
        }),
      };
    },
  });

  const result = await payments.createPaymentLink({ company_id: 'company-id' }, requestId);
  assert.equal(providerBody.amount, 12550);
  assert.equal(providerBody.reference_id, 'QS-2026-000002-1');
  assert.equal(result.payment.status, 'pending');
  assert.equal(result.payment.paymentUrl, 'https://rzp.io/i/test');
});

test('approved service amount can be paid after photos and before completion', async () => {
  const pool = createPaymentPool({
    jobOverrides: {
      request_status: 'in_progress',
      job_status: 'in_progress',
      job_stage: 'photos_done',
      total_bill: '0',
      service_charge: '100',
      parts_total: '25.50',
      quote_status: 'approved',
    },
  });
  const payments = createServicePaymentService(pool, {
    env: { DEMO_MODE_ENABLED: 'true' },
    fetchImpl: async () => {
      throw new Error('Demo payments must not call the provider.');
    },
  });

  const result = await payments.completeDemoPayment({ company_id: 'company-id' }, requestId);
  assert.equal(result.payment.amount, 125.5);
  assert.equal(result.payment.status, 'paid');
  assert.equal(pool.getServicePaymentAmountInserted(), 12550);
});

test('approved service payment includes the GST amount stored with the quote', async () => {
  const pool = createPaymentPool({
    jobOverrides: {
      request_status: 'in_progress',
      job_status: 'in_progress',
      job_stage: 'photos_done',
      total_bill: '0',
      service_charge: '100',
      parts_total: '25.50',
      service_gst_amount: '22.59',
      quote_status: 'approved',
    },
  });
  const payments = createServicePaymentService(pool, {
    env: { DEMO_MODE_ENABLED: 'true' },
    fetchImpl: async () => {
      throw new Error('Demo payments must not call the provider.');
    },
  });

  const result = await payments.completeDemoPayment({ company_id: 'company-id' }, requestId);
  assert.equal(result.payment.amount, 148.09);
  assert.equal(pool.getServicePaymentAmountInserted(), 14809);
});

test('partner payment status is paid only for the exact approved amount', async () => {
  let amountPaise = 14809;
  const pool = {
    async query() {
      return {
        rows: [{
          job_id: 11,
          assigned_partner_id: 17,
          job_status: 'in_progress',
          job_stage: 'photos_done',
          total_bill: '0',
          service_charge: '100',
          parts_total: '25.50',
          service_gst_amount: '22.59',
          quote_status: 'approved',
          payment_status: 'paid',
          amount_paise: String(amountPaise),
          provider_status: 'demo_paid',
        }],
      };
    },
  };
  const payments = createServicePaymentService(pool, { env: { DEMO_MODE_ENABLED: 'true' } });

  assert.equal((await payments.getPartnerPaymentStatus({ id: 17 }, 11)).status, 'paid');
  amountPaise = 14808;
  assert.equal((await payments.getPartnerPaymentStatus({ id: 17 }, 11)).status, 'due');
});

test('declined-service travel payment is stored separately as a demo payment', async () => {
  const payments = createServicePaymentService({ query: async () => ({ rows: [] }) }, {
    env: { DEMO_MODE_ENABLED: 'true' },
  });
  let inserted;
  const client = {
    async query(sql, params) {
      if (sql.includes('SELECT * FROM service_travel_fee_payments')) return { rows: [] };
      if (sql.includes('INSERT INTO service_travel_fee_payments')) {
        inserted = params;
        return {
          rows: [{
            amount_paise: String(params[3]),
            provider_status: 'demo_paid',
            status: 'paid',
            paid_at: new Date().toISOString(),
          }],
        };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const result = await payments.recordDemoTravelFeePayment(
    { company_id: 'company-id' },
    requestId,
    { id: 11, trip_fee_amount: '224' },
    client,
  );
  assert.equal(inserted[3], 22400);
  assert.equal(result.status, 'paid');
  assert.equal(result.amount, 224);
  assert.equal(result.demo, true);
});

test('marketplace checkout creates an INR payment link for the saved order total', async () => {
  const pool = createPaymentPool();
  let providerBody;
  const payments = createServicePaymentService(pool, {
    env: { RAZORPAY_KEY_ID: 'test-id', RAZORPAY_KEY_SECRET: 'test-secret' },
    fetchImpl: async (_url, options) => {
      providerBody = JSON.parse(options.body);
      return {
        ok: true,
        json: async () => ({
          id: 'plink_market',
          short_url: 'https://rzp.io/i/market',
          reference_id: 'GH-52',
          amount: 12550,
          currency: 'INR',
          status: 'created',
        }),
      };
    },
  });

  const result = await payments.createMarketplacePaymentLink(
    { id: 'customer-id', company_id: 'company-id' },
    'market-order',
  );
  assert.equal(providerBody.amount, 12550);
  assert.equal(providerBody.reference_id, 'GH-52');
  assert.equal(providerBody.currency, 'INR');
  assert.equal(result.payment.status, 'pending');
  assert.equal(result.payment.paymentUrl, 'https://rzp.io/i/market');
});

test('payment-link requests are saved as paid demo payments in demo mode', async () => {
  const pool = createPaymentPool();
  let providerCalled = false;
  const payments = createServicePaymentService(pool, {
    env: { DEMO_MODE_ENABLED: 'true' },
    fetchImpl: async () => {
      providerCalled = true;
      throw new Error('Demo payments must not call Razorpay.');
    },
  });

  const result = await payments.createPaymentLink({ company_id: 'company-id' }, requestId);
  assert.equal(result.payment.status, 'paid');
  assert.equal(result.payment.demo, true);
  assert.equal(result.payment.paymentUrl, null);
  assert.equal(pool.payment.provider_status, 'demo_paid');
  assert.equal(pool.getServicePaymentAmountInserted(), 12550);
  assert.equal(providerCalled, false);
});

test('assigned partner demo payment records payment without contacting Razorpay', async () => {
  const payment = {
    id: 'partner-demo-payment',
    amount_paise: '12550',
    attempt_number: 1,
    job_id: 11,
    reference_id: 'QS-2026-000002-1',
    status: 'creating',
  };
  const job = {
    request_id: requestId,
    request_number: 'QS-2026-000002',
    request_status: 'in_progress',
    job_id: 11,
    job_status: 'in_progress',
    job_stage: 'photos_done',
    quote_status: 'approved',
    service_charge: '125.50',
    parts_total: '0',
    service_gst_amount: '0',
  };
  const pool = {
    async query(sql) {
      if (sql.includes('FROM energy_provider.jobs')) {
        return { rows: [{ request_id: requestId, company_id: 'company-id' }] };
      }
      if (sql.startsWith('UPDATE service_job_payments')) {
        Object.assign(payment, {
          status: 'paid',
          provider_status: 'demo_paid',
          paid_at: new Date().toISOString(),
        });
        return { rows: [payment] };
      }
      throw new Error(`Unexpected pool SQL: ${sql}`);
    },
    async connect() {
      return {
        async query(sql, params = []) {
          const statement = sql.replace(/\s+/g, ' ').trim();
          if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(statement)) return { rows: [] };
          if (statement.startsWith('SELECT r.id AS request_id')) return { rows: [job] };
          if (statement.startsWith('SELECT * FROM service_job_payments')) return { rows: [] };
          if (statement.startsWith('INSERT INTO service_job_payments')) {
            payment.amount_paise = String(params[4]);
            return { rows: [payment] };
          }
          throw new Error(`Unexpected client SQL: ${statement}`);
        },
        release() {},
      };
    },
  };
  let providerCalled = false;
  const payments = createServicePaymentService(pool, {
    env: { DEMO_MODE_ENABLED: 'true' },
    fetchImpl: async () => {
      providerCalled = true;
      throw new Error('Demo payments must not call Razorpay.');
    },
  });

  const result = await payments.completePartnerDemoPayment({ id: 17 }, 11);
  assert.equal(result.payment.status, 'paid');
  assert.equal(result.payment.demo, true);
  assert.equal(payment.provider_status, 'demo_paid');
  assert.equal(providerCalled, false);
});

test('milestone payment-link requests are saved as paid demo payments in demo mode', async () => {
  const pool = createPaymentPool();
  const payments = createServicePaymentService(pool, {
    env: { DEMO_MODE_ENABLED: 'true' },
    fetchImpl: async () => {
      throw new Error('Demo milestone payments must not call Razorpay.');
    },
  });

  const result = await payments.createMilestonePaymentLink(
    { company_id: 'company-id' },
    requestId,
    '29',
  );
  assert.equal(result.payment.status, 'paid');
  assert.equal(result.payment.amount, 100);
  assert.equal(result.payment.demo, true);
  assert.equal(result.payment.paymentUrl, null);
});

test('payment webhook requires a valid HMAC and confirms the exact saved amount', async () => {
  const secret = 'test-webhook-secret';
  const body = Buffer.from(JSON.stringify({
    event: 'payment_link.paid',
    payload: {
      payment_link: { entity: { id: 'plink_test', status: 'paid', amount: 12550, amount_paid: 12550, currency: 'INR' } },
      payment: { entity: { id: 'pay_test' } },
    },
  }));
  const signature = crypto.createHmac('sha256', secret).update(body).digest('hex');
  assert.equal(verifyWebhookSignature(body, signature, secret), true);
  assert.equal(verifyWebhookSignature(body, '0'.repeat(64), secret), false);
  const pool = createPaymentPool();
  pool.payment.razorpay_payment_link_id = 'plink_test';
  pool.payment.status = 'created';
  const payments = createServicePaymentService(pool, { env: { RAZORPAY_WEBHOOK_SECRET: secret } });
  assert.deepEqual(await payments.processWebhook(body, signature), { processed: true, status: 'paid' });
  assert.equal(pool.payment.status, 'paid');
  assert.equal(pool.payment.razorpay_payment_id, 'pay_test');

  const mismatchPool = createPaymentPool();
  mismatchPool.payment.razorpay_payment_link_id = 'plink_test';
  mismatchPool.payment.status = 'created';
  const mismatchPayments = createServicePaymentService(mismatchPool, { env: { RAZORPAY_WEBHOOK_SECRET: secret } });
  const mismatchBody = Buffer.from(JSON.stringify({
    event: 'payment_link.paid',
    payload: { payment_link: { entity: { id: 'plink_test', status: 'paid', amount: 12550, amount_paid: 100, currency: 'INR' } } },
  }));
  const mismatchSignature = crypto.createHmac('sha256', secret).update(mismatchBody).digest('hex');
  await assert.rejects(
    mismatchPayments.processWebhook(mismatchBody, mismatchSignature),
    { code: 'SERVICE_PAYMENT_AMOUNT_MISMATCH' },
  );
  assert.equal(mismatchPool.payment.status, 'created');
});

test('marketplace payment webhook confirms the order only for the exact captured total', async () => {
  const secret = 'test-webhook-secret';
  const pool = createPaymentPool();
  pool.setMilestonePayment({
    id: 'milestone-payment-row',
    milestone_id: 29,
    amount_paise: '12550',
    razorpay_payment_link_id: 'other-link',
    status: 'created',
  });
  const payment = {
    id: 'market-payment-row',
    order_id: 'market-order',
    provider: 'razorpay',
    provider_reference: 'GH-52',
    razorpay_payment_link_id: 'plink_market',
    amount: '125.50',
    currency: 'INR',
    status: 'pending',
  };
  pool.setMarketplacePayment(payment);
  const body = Buffer.from(JSON.stringify({
    event: 'payment_link.paid',
    payload: {
      payment_link: { entity: { id: 'plink_market', status: 'paid', amount: 12550, amount_paid: 12550, currency: 'INR' } },
      payment: { entity: { id: 'pay_market' } },
    },
  }));
  const signature = crypto.createHmac('sha256', secret).update(body).digest('hex');
  const payments = createServicePaymentService(pool, { env: { RAZORPAY_WEBHOOK_SECRET: secret } });

  assert.deepEqual(await payments.processWebhook(body, signature), {
    processed: true,
    status: 'succeeded',
    orderId: 'market-order',
  });
  assert.equal(payment.status, 'succeeded');
  assert.equal(payment.razorpay_payment_id, 'pay_market');
  assert.equal(pool.marketplaceOrder.status, 'confirmed');
  assert.equal(pool.getMarketplaceHistoryCount(), 1);
  assert.equal(pool.getRestoredMarketplaceStockCount(), 0);

  const mismatchPool = createPaymentPool();
  mismatchPool.setMarketplacePayment({ ...payment, status: 'pending' });
  const mismatchBody = Buffer.from(JSON.stringify({
    event: 'payment_link.paid',
    payload: {
      payment_link: { entity: { id: 'plink_market', status: 'paid', amount: 12550, amount_paid: 10000, currency: 'INR' } },
    },
  }));
  const mismatchSignature = crypto.createHmac('sha256', secret).update(mismatchBody).digest('hex');
  const mismatchPayments = createServicePaymentService(mismatchPool, { env: { RAZORPAY_WEBHOOK_SECRET: secret } });
  await assert.rejects(
    mismatchPayments.processWebhook(mismatchBody, mismatchSignature),
    { code: 'MARKETPLACE_PAYMENT_AMOUNT_MISMATCH' },
  );
  assert.equal(mismatchPool.marketplaceOrder.status, 'payment_pending');
  assert.equal(mismatchPool.getRestoredMarketplaceStockCount(), 0);
});

test('expired marketplace payment links fail the order and release reserved stock once', async () => {
  const secret = 'test-webhook-secret';
  const pool = createPaymentPool();
  pool.setMarketplacePayment({
    id: 'market-payment-row',
    order_id: 'market-order',
    provider: 'razorpay',
    provider_reference: 'GH-52',
    razorpay_payment_link_id: 'plink_market',
    amount: '125.50',
    currency: 'INR',
    status: 'pending',
  });
  const body = Buffer.from(JSON.stringify({
    event: 'payment_link.expired',
    payload: {
      payment_link: { entity: { id: 'plink_market', status: 'expired', amount: 12550, currency: 'INR' } },
    },
  }));
  const signature = crypto.createHmac('sha256', secret).update(body).digest('hex');
  const payments = createServicePaymentService(pool, { env: { RAZORPAY_WEBHOOK_SECRET: secret } });

  assert.deepEqual(await payments.processWebhook(body, signature), {
    processed: true,
    status: 'failed',
    orderId: 'market-order',
  });
  assert.equal(pool.marketplaceOrder.status, 'payment_failed');
  assert.equal(pool.getRestoredMarketplaceStockCount(), 1);
  assert.equal(pool.getMarketplaceHistoryCount(), 1);
});

test('milestone payment webhook updates only the matching saved milestone capture', async () => {
  const secret = 'test-webhook-secret';
  const pool = createPaymentPool();
  pool.setMilestonePayment({
    id: 'milestone-payment-row',
    milestone_id: 29,
    amount_paise: '12550',
    razorpay_payment_link_id: 'plink_milestone',
    status: 'created',
  });
  const body = Buffer.from(JSON.stringify({
    event: 'payment_link.paid',
    payload: {
      payment_link: { entity: { id: 'plink_milestone', status: 'paid', amount: 12550, amount_paid: 12550, currency: 'INR' } },
      payment: { entity: { id: 'pay_milestone' } },
    },
  }));
  const signature = crypto.createHmac('sha256', secret).update(body).digest('hex');
  const payments = createServicePaymentService(pool, { env: { RAZORPAY_WEBHOOK_SECRET: secret } });

  assert.deepEqual(await payments.processWebhook(body, signature), {
    processed: true,
    status: 'paid',
    milestoneId: '29',
  });
});
