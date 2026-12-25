const crypto = require('node:crypto');
const { pool: defaultPool } = require('../../../config/energy_service/db');
const AppError = require('../../../utils/energy_service/AppError');
const { isDemoModeEnabled } = require('../../../utils/demo-mode');

function paymentError(message, statusCode, code = 'SERVICE_PAYMENT_ERROR') {
  return new AppError(message, statusCode, code);
}

function amountToPaise(value) {
  const amount = Number(value);
  const paise = Math.round(amount * 100);
  if (!Number.isFinite(amount) || !Number.isSafeInteger(paise) || paise <= 0) {
    throw paymentError('A positive completed service total is required before payment.', 409, 'SERVICE_PAYMENT_AMOUNT_INVALID');
  }
  return paise;
}

function verifyWebhookSignature(rawBody, signature, secret) {
  if (!Buffer.isBuffer(rawBody) || !signature || !secret ||
      !/^[a-f0-9]{64}$/i.test(String(signature))) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest();
  const provided = Buffer.from(String(signature), 'hex');
  return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

function getCredentials(env) {
  const keyId = String(env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) {
    throw paymentError('Customer payments are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server.', 503, 'SERVICE_PAYMENTS_UNAVAILABLE');
  }
  return { keyId, keySecret };
}

function providerStatus(link, expectedAmount) {
  const status = String(link && link.status || '').toLowerCase();
  const amountPaid = Number(link && link.amount_paid);
  if (status === 'paid' && Number.isSafeInteger(amountPaid) && amountPaid === expectedAmount) return 'paid';
  if (status === 'expired' || status === 'cancelled') return 'expired';
  return 'created';
}

function isRazorpayPaymentUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' && url.hostname === 'rzp.io';
  } catch {
    return false;
  }
}

function publicPayment(row, job) {
  const amountPaise = row
    ? Number(row.amount_paise)
    : serviceTotalPaise(job);
  const status = row
    ? ({ creating: 'processing', created: 'pending', paid: 'paid', expired: 'expired', failed: 'failed' }[row.status] || 'due')
    : (amountPaise > 0 ? 'due' : 'not_due');
  return {
    status,
    amount: amountPaise / 100,
    currency: 'INR',
    paymentUrl: row && row.short_url ? row.short_url : null,
    paidAt: row && row.paid_at ? new Date(row.paid_at).toISOString() : null,
    ...(row && row.provider_status === 'demo_paid' ? { demo: true } : {}),
  };
}

function serviceTotalPaise(job) {
  const completed = job && job.job_status === 'completed';
  const quoteApproved = job && job.quote_status === 'approved';
  const photosReady = job && job.job_stage === 'photos_done';
  const amount = completed
    ? Number(job.total_bill)
    : (quoteApproved && photosReady
      ? Number(job.service_charge || 0) + Number(job.parts_total || 0)
        + Number(job.priority_surcharge || 0) + Number(job.cancellation_recovery_amount || 0)
        + Number(job.service_gst_amount || 0)
      : 0);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0;
}

async function settleCancellationRecoveryInstallments(pool, requestId) {
  await pool.query(
    `WITH paid AS (
       UPDATE service_cancellation_recovery_installments
       SET status = 'paid', paid_at = NOW()
       WHERE service_request_id = $1::uuid AND status = 'reserved'
       RETURNING balance_id, amount_paise, provider_amount_paise
     ),
     totals AS (
       SELECT balance_id, SUM(amount_paise)::bigint AS amount_paise,
              SUM(provider_amount_paise)::bigint AS provider_amount_paise
       FROM paid
       GROUP BY balance_id
     ),
     recovered AS (
       UPDATE service_cancellation_recovery_balances balance
       SET recovered_paise = balance.recovered_paise + totals.amount_paise,
           provider_recovered_paise = balance.provider_recovered_paise + totals.provider_amount_paise
       FROM totals
       WHERE balance.id = totals.balance_id
       RETURNING balance.cancellation_case_id, balance.source_job_id,
                 balance.provider_id, totals.provider_amount_paise
     )
     INSERT INTO energy_provider.earnings
       (partner_id, job_id, cancellation_case_id, source, gross_amount,
        commission, deductions, net_amount, status, created_at)
     SELECT provider_id, source_job_id, cancellation_case_id, 'cancellation_recovery',
            provider_amount_paise / 100.0, 0, 0, provider_amount_paise / 100.0,
            'pending', NOW()
     FROM recovered
     WHERE provider_amount_paise > 0
     ON CONFLICT (cancellation_case_id) DO UPDATE
       SET gross_amount = energy_provider.earnings.gross_amount + EXCLUDED.gross_amount,
           net_amount = energy_provider.earnings.net_amount + EXCLUDED.net_amount`,
    [requestId],
  );
}

function publicTravelFeePayment(row, job) {
  const amountPaise = row ? Number(row.amount_paise) : Math.round(Number(job.trip_fee_amount || 0) * 100);
  const status = row && row.status === 'paid'
    ? 'paid'
    : job.trip_fee_status === 'payment_due'
      ? 'due'
      : job.trip_fee_status === 'paid'
        ? 'paid'
        : 'not_due';
  return {
    status,
    amount: amountPaise / 100,
    currency: 'INR',
    ...(row && row.provider_status === 'demo_paid' ? { demo: true } : {}),
    ...(row && row.paid_at ? { paidAt: new Date(row.paid_at).toISOString() } : {}),
  };
}

function createServicePaymentService(pool = defaultPool, options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  async function providerRequest(path, method, body, credentials) {
    let response;
    try {
      response = await fetchImpl(`https://api.razorpay.com/v1${path}`, {
        method,
        redirect: 'error',
        headers: {
          Authorization: `Basic ${Buffer.from(`${credentials.keyId}:${credentials.keySecret}`).toString('base64')}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw paymentError('Razorpay could not be reached. The payment link may still be processing; refresh payment status before retrying.', 502, 'SERVICE_PAYMENT_PROVIDER_UNAVAILABLE');
    }

    let data;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      if (response.status >= 500 || response.status === 408 || response.status === 429) {
        throw paymentError('Razorpay returned an uncertain result. Refresh payment status before retrying.', 502, 'SERVICE_PAYMENT_OUTCOME_UNKNOWN');
      }
      throw paymentError('Razorpay rejected the payment request. Check the server payment configuration.', 502, 'SERVICE_PAYMENT_PROVIDER_REJECTED');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw paymentError('Razorpay returned an unreadable payment response.', 502, 'SERVICE_PAYMENT_INVALID_PROVIDER_RESPONSE');
    }
    return data;
  }

  async function updateFromProvider(row, link) {
    if (!link || String(link.amount) !== String(row.amount_paise) || String(link.currency || 'INR') !== 'INR') {
      throw paymentError('Razorpay payment details do not match the saved service amount.', 409, 'SERVICE_PAYMENT_AMOUNT_MISMATCH');
    }
    const status = providerStatus(link, Number(row.amount_paise));
    const paymentId = link.payments && Array.isArray(link.payments) && link.payments[0]
      ? link.payments[0].payment_id || link.payments[0].id || null
      : null;
    const result = await pool.query(
      `UPDATE service_job_payments
          SET status = CASE WHEN $2 = 'paid' THEN 'paid'
                            WHEN $2 = 'expired' AND status <> 'paid' THEN 'expired'
                            ELSE status END,
              razorpay_payment_id = COALESCE($3, razorpay_payment_id),
              provider_status = $4,
              short_url = COALESCE($5, short_url),
              paid_at = CASE WHEN $2 = 'paid' THEN COALESCE(paid_at, NOW()) ELSE paid_at END,
              updated_at = NOW()
        WHERE id = $1
        RETURNING *`,
      [row.id, status, paymentId, String(link.status || ''), link.short_url || null],
    );
    return result.rows[0] || row;
  }

  async function reconcilePayment(row, credentials) {
    if (row.status === 'creating') {
      const path = `/payment_links?reference_id=${encodeURIComponent(row.reference_id)}`;
      const listing = await providerRequest(path, 'GET', null, credentials);
      const items = Array.isArray(listing.items) ? listing.items : [];
      const link = items.find((item) =>
        String(item.reference_id) === String(row.reference_id) &&
        String(item.amount) === String(row.amount_paise) &&
        String(item.currency || 'INR') === 'INR',
      );
      if (!link || !link.id || !isRazorpayPaymentUrl(link.short_url)) {
        const latest = await pool.query('SELECT * FROM service_job_payments WHERE id = $1', [row.id]);
        return latest.rows[0] || row;
      }
      const saved = await pool.query(
        `UPDATE service_job_payments
            SET razorpay_payment_link_id = $2, short_url = $3, status = 'created',
                provider_status = $4, updated_at = NOW()
          WHERE id = $1 AND status = 'creating'
          RETURNING *`,
        [row.id, link.id, link.short_url || null, String(link.status || 'created')],
      );
      row = saved.rows[0] || row;
      if (link.status === 'paid' || link.status === 'expired' || link.status === 'cancelled') {
        return updateFromProvider(row, link);
      }
      return row;
    }

    const link = await providerRequest(
      `/payment_links/${encodeURIComponent(row.razorpay_payment_link_id)}`,
      'GET',
      null,
      credentials,
    );
    return updateFromProvider(row, link);
  }

  function publicMilestonePayment(row, milestone) {
    const status = row
      ? ({ creating: 'processing', created: 'pending', paid: 'paid', expired: 'expired', failed: 'failed' }[row.status] || 'due')
      : 'due';
    return {
      status,
      amount: row ? Number(row.amount_paise) / 100 : Number(milestone.amount),
      currency: 'INR',
      paymentUrl: row && row.short_url ? row.short_url : null,
      paidAt: row && row.paid_at ? new Date(row.paid_at).toISOString() : null,
      ...(row && row.provider_status === 'demo_paid' ? { demo: true } : {}),
    };
  }

  async function updateMilestoneFromProvider(row, link) {
    if (!link || Number(link.amount) !== Number(row.amount_paise) ||
        String(link.currency || 'INR').toUpperCase() !== 'INR') {
      throw paymentError('Razorpay payment details do not match the saved milestone amount.', 409, 'SERVICE_PAYMENT_AMOUNT_MISMATCH');
    }
    const status = providerStatus(link, Number(row.amount_paise));
    const paymentId = link.payments && Array.isArray(link.payments) && link.payments[0]
      ? link.payments[0].payment_id || link.payments[0].id || null
      : null;
    const result = await pool.query(
      `UPDATE service_milestone_payments
          SET status = CASE WHEN $2 = 'paid' THEN 'paid'
                            WHEN $2 = 'expired' AND status <> 'paid' THEN 'expired'
                            ELSE status END,
              razorpay_payment_id = COALESCE($3, razorpay_payment_id),
              provider_status = $4,
              short_url = COALESCE($5, short_url),
              paid_at = CASE WHEN $2 = 'paid' THEN COALESCE(paid_at, NOW()) ELSE paid_at END,
              updated_at = NOW()
        WHERE id = $1
        RETURNING *`,
      [row.id, status, paymentId, String(link.status || ''), link.short_url || null],
    );
    const saved = result.rows[0] || row;
    if (saved.status === 'paid') {
      await pool.query(
        `UPDATE energy_provider.job_milestones
            SET status = 'paid'
          WHERE id = $1 AND status = 'payment_due'`,
        [saved.milestone_id],
      );
    }
    return saved;
  }

  async function reconcileMilestonePayment(row, credentials) {
    if (row.status === 'creating') {
      const listing = await providerRequest(
        `/payment_links?reference_id=${encodeURIComponent(row.reference_id)}`,
        'GET',
        null,
        credentials,
      );
      const items = Array.isArray(listing.items) ? listing.items : [];
      const link = items.find((item) =>
        String(item.reference_id) === String(row.reference_id) &&
        Number(item.amount) === Number(row.amount_paise) &&
        String(item.currency || 'INR').toUpperCase() === 'INR',
      );
      if (!link || !link.id || !isRazorpayPaymentUrl(link.short_url)) {
        const latest = await pool.query('SELECT * FROM service_milestone_payments WHERE id = $1', [row.id]);
        return latest.rows[0] || row;
      }
      const saved = await pool.query(
        `UPDATE service_milestone_payments
            SET razorpay_payment_link_id = $2, short_url = $3, status = 'created',
                provider_status = $4, updated_at = NOW()
          WHERE id = $1 AND status = 'creating'
          RETURNING *`,
        [row.id, link.id, link.short_url || null, String(link.status || 'created')],
      );
      row = saved.rows[0] || row;
      if (['paid', 'expired', 'cancelled'].includes(String(link.status || '').toLowerCase())) {
        return updateMilestoneFromProvider(row, link);
      }
      return row;
    }
    const link = await providerRequest(
      `/payment_links/${encodeURIComponent(row.razorpay_payment_link_id)}`,
      'GET',
      null,
      credentials,
    );
    return updateMilestoneFromProvider(row, link);
  }

  async function getMilestonePaymentState(user, requestId, milestoneId) {
    if (!user || !user.company_id) throw paymentError('Create a company before using the customer panel.', 409, 'COMPANY_REQUIRED');
    const found = await pool.query(
      `SELECT request.id AS request_id, milestone.id AS milestone_id,
              milestone.title, milestone.amount, milestone.status AS milestone_status
         FROM service_requests request
         JOIN energy_provider.jobs job ON job.reference_id = request.request_number
         JOIN energy_provider.job_milestones milestone ON milestone.job_id = job.id
        WHERE request.id = $1 AND request.company_id = $2 AND milestone.id = $3`,
      [requestId, user.company_id, milestoneId],
    );
    const milestone = found.rows[0];
    if (!milestone) throw paymentError('Service milestone was not found.', 404, 'MILESTONE_NOT_FOUND');
    const paymentResult = await pool.query(
      `SELECT * FROM service_milestone_payments
        WHERE milestone_id = $1 ORDER BY attempt_number DESC LIMIT 1`,
      [milestoneId],
    );
    let row = paymentResult.rows[0] || null;
    if (!isDemoModeEnabled(env) && row && ['creating', 'created'].includes(row.status)) {
      row = await reconcileMilestonePayment(row, getCredentials(env));
    }
    return {
      milestoneId: String(milestone.id),
      milestoneStatus: milestone.milestone_status,
      payment: publicMilestonePayment(row, milestone),
    };
  }

  async function createMilestonePaymentLink(user, requestId, milestoneId, demoPayment = false) {
    if (demoPayment && !isDemoModeEnabled(env)) {
      throw paymentError('Demo payments are not enabled on this server.', 404, 'DEMO_PAYMENTS_DISABLED');
    }
    if (!demoPayment && isDemoModeEnabled(env)) {
      return createMilestonePaymentLink(user, requestId, milestoneId, true);
    }
    if (!user || !user.company_id) throw paymentError('Create a company before using the customer panel.', 409, 'COMPANY_REQUIRED');
    const credentials = demoPayment ? null : getCredentials(env);
    const client = await pool.connect();
    let row;
    let milestone;
    let createdNow = false;
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `SELECT request.id AS request_id, request.request_number, request.company_id,
                job.id AS job_id, job.customer_name, job.customer_email, job.customer_phone,
                milestone.id AS milestone_id, milestone.title, milestone.sequence,
                milestone.amount, milestone.status AS milestone_status,
                policy.platform_fee_bps, policy.partner_tax_bps, policy.customer_tax_bps
           FROM service_requests request
           JOIN energy_provider.jobs job ON job.reference_id = request.request_number
           JOIN energy_provider.job_milestones milestone ON milestone.job_id = job.id
           JOIN public.service_financial_policy policy ON policy.id = 1
          WHERE request.id = $1 AND request.company_id = $2 AND milestone.id = $3
          FOR UPDATE OF request, job, milestone, policy`,
        [requestId, user.company_id, milestoneId],
      );
      milestone = result.rows[0];
      if (!milestone) throw paymentError('Service milestone was not found.', 404, 'MILESTONE_NOT_FOUND');
      if (milestone.milestone_status === 'paid' || milestone.milestone_status === 'verified') {
        const paid = await client.query(
          `SELECT * FROM service_milestone_payments
            WHERE milestone_id = $1 AND status = 'paid'
            ORDER BY attempt_number DESC LIMIT 1`,
          [milestoneId],
        );
        if (paid.rows[0]) {
          row = paid.rows[0];
          await client.query('COMMIT');
          return {
            milestoneId: String(milestoneId),
            payment: publicMilestonePayment(row, milestone),
          };
        }
      }
      if (milestone.milestone_status !== 'payment_due') {
        throw paymentError('The partner has not requested payment for this milestone yet.', 409, 'MILESTONE_NOT_DUE');
      }
      if (!demoPayment && [milestone.platform_fee_bps, milestone.partner_tax_bps, milestone.customer_tax_bps]
        .some((value) => value === null || value === undefined)) {
        throw paymentError('Milestone payments are unavailable until Superadmin configures and saves the financial rates.', 409, 'FINANCIAL_POLICY_UNCONFIGURED');
      }
      const basePaise = amountToPaise(milestone.amount);
      const customerTaxBps = demoPayment
        ? Number(milestone.customer_tax_bps || 0)
        : Number(milestone.customer_tax_bps);
      const amountPaise = basePaise + Math.round(basePaise * customerTaxBps / 10000);
      if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
        throw paymentError('The configured rates produce an invalid customer payment amount.', 409, 'MILESTONE_AMOUNT_INVALID');
      }
      const existing = await client.query(
        `SELECT * FROM service_milestone_payments
          WHERE milestone_id = $1 ORDER BY attempt_number DESC LIMIT 1 FOR UPDATE`,
        [milestoneId],
      );
      row = existing.rows[0] || null;
      if (row && ['creating', 'created', 'paid'].includes(row.status)) {
        const savedExpectedAmount = basePaise +
          Math.round(basePaise * Number(row.policy_customer_tax_bps) / 10000);
        if (Number(row.amount_paise) !== savedExpectedAmount) {
          throw paymentError('The saved milestone amount no longer matches its existing payment link. Contact support before retrying.', 409, 'MILESTONE_PAYMENT_AMOUNT_CHANGED');
        }
      } else {
        const attemptNumber = row ? Number(row.attempt_number) + 1 : 1;
        const referenceId = `SM-${milestone.request_number}-${milestoneId}-${attemptNumber}`;
        const inserted = await client.query(
          `INSERT INTO service_milestone_payments
            (request_id, job_id, milestone_id, attempt_number, reference_id,
             amount_paise, status, policy_platform_fee_bps, policy_partner_tax_bps,
             policy_customer_tax_bps)
           VALUES ($1, $2, $3, $4, $5, $6, 'creating', $7, $8, $9)
           RETURNING *`,
          [
            requestId, milestone.job_id, milestoneId, attemptNumber, referenceId,
            amountPaise,
            demoPayment ? Number(milestone.platform_fee_bps || 0) : milestone.platform_fee_bps,
            demoPayment ? Number(milestone.partner_tax_bps || 0) : milestone.partner_tax_bps,
            customerTaxBps,
          ],
        );
        row = inserted.rows[0];
        createdNow = true;
      }
      await client.query('COMMIT');
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* Preserve the original transaction error. */ }
      if (error.code === '23505') {
        throw paymentError('A payment link is already being prepared for this milestone.', 409, 'MILESTONE_PAYMENT_IN_PROGRESS');
      }
      throw error;
    } finally {
      client.release();
    }

    if (demoPayment) {
      if (row.status === 'paid') {
        return { milestoneId: String(milestoneId), payment: publicMilestonePayment(row, milestone) };
      }
      if (!createdNow || row.razorpay_payment_link_id || row.short_url) {
        throw paymentError('An existing live payment attempt cannot be marked as a demo payment.', 409, 'DEMO_PAYMENT_ATTEMPT_CONFLICT');
      }
      const saved = await pool.query(
        `UPDATE service_milestone_payments
            SET status = 'paid', provider_status = 'demo_paid',
                paid_at = COALESCE(paid_at, NOW()), updated_at = NOW()
          WHERE id = $1 AND status = 'creating'
          RETURNING *`,
        [row.id],
      );
      row = saved.rows[0] || { ...row, status: 'paid', provider_status: 'demo_paid', paid_at: new Date().toISOString() };
      await pool.query(
        `UPDATE energy_provider.job_milestones
            SET status = 'paid'
          WHERE id = $1 AND status = 'payment_due'`,
        [milestoneId],
      );
      return {
        milestoneId: String(milestoneId),
        payment: { ...publicMilestonePayment(row, milestone), demo: true },
      };
    }

    if (!createdNow) {
      if (row.status === 'paid') return { milestoneId: String(milestoneId), payment: publicMilestonePayment(row, milestone) };
      row = await reconcileMilestonePayment(row, credentials);
      return { milestoneId: String(milestoneId), payment: publicMilestonePayment(row, milestone) };
    }

    let link;
    try {
      link = await providerRequest('/payment_links', 'POST', {
        amount: Number(row.amount_paise),
        currency: 'INR',
        accept_partial: false,
        reference_id: row.reference_id,
        description: `Service milestone ${milestone.sequence}: ${milestone.title}`,
        customer: {
          name: milestone.customer_name || 'Customer',
          ...(milestone.customer_email ? { email: milestone.customer_email } : {}),
          ...(milestone.customer_phone ? { contact: milestone.customer_phone } : {}),
        },
        notify: { sms: false, email: false },
        reminder_enable: false,
        notes: {
          service_request_id: String(requestId),
          job_id: String(milestone.job_id),
          milestone_id: String(milestoneId),
        },
      }, credentials);
    } catch (error) {
      if (error.code === 'SERVICE_PAYMENT_PROVIDER_REJECTED') {
        await pool.query(
          `UPDATE service_milestone_payments
              SET status = 'failed', updated_at = NOW()
            WHERE id = $1 AND status = 'creating'`,
          [row.id],
        );
      }
      throw error;
    }
    if (typeof link.id !== 'string' || !link.id ||
        String(link.reference_id) !== String(row.reference_id) ||
        !isRazorpayPaymentUrl(link.short_url) ||
        Number(link.amount) !== Number(row.amount_paise) ||
        String(link.currency || 'INR').toUpperCase() !== 'INR') {
      throw paymentError('Razorpay did not return a valid payment link for this milestone.', 502, 'SERVICE_PAYMENT_INVALID_PROVIDER_RESPONSE');
    }
    const saved = await pool.query(
      `UPDATE service_milestone_payments
          SET razorpay_payment_link_id = $2, short_url = $3, status = 'created',
              provider_status = $4, updated_at = NOW()
        WHERE id = $1 AND status = 'creating'
        RETURNING *`,
      [row.id, link.id, link.short_url, String(link.status || 'created')],
    );
    row = saved.rows[0] || row;
    if (link.status === 'paid' || link.status === 'expired' || link.status === 'cancelled') {
      row = await updateMilestoneFromProvider(row, link);
    }
    return { milestoneId: String(milestoneId), payment: publicMilestonePayment(row, milestone) };
  }

  async function getPaymentState(user, requestId) {
    if (!user || !user.company_id) throw paymentError('Create a company before using the customer panel.', 409, 'COMPANY_REQUIRED');
    const requestResult = await pool.query(
      `SELECT r.id, r.request_number, r.status AS request_status,
              j.id AS job_id, j.status AS job_status, j.stage AS job_stage,
              j.total_bill, j.service_charge, j.parts_total, j.priority_surcharge, j.service_gst_amount,
              j.cancellation_recovery_amount,
              j.trip_fee_amount, j.trip_fee_status, q.status AS quote_status
         FROM service_requests r
         LEFT JOIN energy_provider.jobs j ON j.reference_id = r.request_number
         LEFT JOIN LATERAL (
           SELECT status FROM energy_provider.job_quotes
            WHERE job_id = j.id ORDER BY revision DESC LIMIT 1
         ) q ON TRUE
        WHERE r.id = $1 AND r.company_id = $2`,
      [requestId, user.company_id],
    );
    const job = requestResult.rows[0];
    if (!job) throw paymentError('Service request was not found.', 404, 'SERVICE_REQUEST_NOT_FOUND');
    if (!job.job_id) throw paymentError('The service marketplace job is not available yet.', 409, 'SERVICE_JOB_NOT_READY');

    const paymentResult = await pool.query(
      `SELECT * FROM service_job_payments
        WHERE request_id = $1
        ORDER BY attempt_number DESC
        LIMIT 1`,
      [requestId],
    );
    const travelResult = await pool.query(
      `SELECT * FROM service_travel_fee_payments
        WHERE request_id = $1
        LIMIT 1`,
      [requestId],
    );
    let row = paymentResult.rows[0] || null;
    if (!isDemoModeEnabled(env) && row && ['creating', 'created'].includes(row.status)) {
      row = await reconcilePayment(row, getCredentials(env));
    }
    if (row && row.status === 'paid' && Number(job.cancellation_recovery_amount || 0) > 0) {
      await settleCancellationRecoveryInstallments(pool, requestId);
    }
    return {
      requestStatus: job.request_status,
      payment: publicPayment(row, job),
      travelFee: publicTravelFeePayment(travelResult.rows[0] || null, job),
    };
  }

  async function getPartnerPaymentStatus(user, jobId) {
    const result = await pool.query(
      `SELECT request.id AS request_id, j.id AS job_id, j.reference_id, j.assigned_partner_id,
              j.status AS job_status, j.stage AS job_stage, j.total_bill,
              j.service_charge, j.parts_total, j.priority_surcharge, j.service_gst_amount,
              j.cancellation_recovery_amount, q.status AS quote_status,
              p.status AS payment_status, p.amount_paise, p.provider_status, p.paid_at
         FROM energy_provider.jobs j
         LEFT JOIN public.service_requests request ON request.request_number = j.reference_id
         LEFT JOIN LATERAL (
           SELECT status FROM energy_provider.job_quotes
            WHERE job_id = j.id ORDER BY revision DESC LIMIT 1
         ) q ON TRUE
         LEFT JOIN LATERAL (
           SELECT status, amount_paise, provider_status, paid_at
             FROM service_job_payments
            WHERE job_id = j.id ORDER BY attempt_number DESC LIMIT 1
         ) p ON TRUE
        WHERE j.id = $1 AND j.assigned_partner_id = $2`,
      [jobId, user.id],
    );
    const job = result.rows[0];
    if (!job) throw paymentError('Assigned service job was not found.', 404, 'SERVICE_JOB_NOT_FOUND');
    const amountPaise = serviceTotalPaise(job);
    const isPaid = amountPaise > 0
      && job.payment_status === 'paid'
      && Number(job.amount_paise) === amountPaise;
    if (isPaid && Number(job.cancellation_recovery_amount || 0) > 0) {
      await settleCancellationRecoveryInstallments(pool, job.request_id);
    }
    return {
      status: isPaid ? 'paid' : amountPaise > 0 ? 'due' : 'not_due',
      amount: amountPaise / 100,
      currency: 'INR',
      ...(isPaid && job.provider_status === 'demo_paid' ? { demo: true } : {}),
      ...(isPaid && job.paid_at ? { paidAt: new Date(job.paid_at).toISOString() } : {}),
    };
  }

  async function recordDemoTravelFeePayment(user, requestId, job, client) {
    if (!isDemoModeEnabled(env)) {
      throw paymentError('Demo payments are not enabled on this server.', 404, 'DEMO_PAYMENTS_DISABLED');
    }
    if (!client) throw paymentError('A transaction is required to record the visit-fee payment.', 500, 'SERVICE_PAYMENT_TRANSACTION_REQUIRED');
    const amountPaise = amountToPaise(job.trip_fee_amount);
    const existing = await client.query(
      `SELECT * FROM service_travel_fee_payments
        WHERE request_id = $1
        FOR UPDATE`,
      [requestId],
    );
    if (existing.rows[0]) {
      if (Number(existing.rows[0].amount_paise) !== amountPaise) {
        throw paymentError('The visit-fee estimate changed. Refresh the request before paying.', 409, 'SERVICE_TRAVEL_FEE_AMOUNT_CHANGED');
      }
      return publicTravelFeePayment(existing.rows[0], job);
    }
    const referenceId = `VISIT-${requestId}`;
    const saved = await client.query(
      `INSERT INTO service_travel_fee_payments
         (request_id, job_id, reference_id, amount_paise, provider_status, status)
       VALUES ($1, $2, $3, $4, 'demo_paid', 'paid')
       RETURNING *`,
      [requestId, job.id, referenceId, amountPaise],
    );
    return publicTravelFeePayment(saved.rows[0], job);
  }

  async function createPaymentLink(user, requestId, demoPayment = false) {
    if (demoPayment && !isDemoModeEnabled(env)) {
      throw paymentError('Demo payments are not enabled on this server.', 404, 'DEMO_PAYMENTS_DISABLED');
    }
    if (!demoPayment && isDemoModeEnabled(env)) {
      return createPaymentLink(user, requestId, true);
    }
    if (!user || !user.company_id) throw paymentError('Create a company before using the customer panel.', 409, 'COMPANY_REQUIRED');
    const credentials = demoPayment ? null : getCredentials(env);
    const client = await pool.connect();
    let row;
    let job;
    let createdNow = false;
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `SELECT r.id AS request_id, r.request_number, r.status AS request_status,
                j.id AS job_id, j.status AS job_status, j.stage AS job_stage,
                j.total_bill, j.service_charge, j.parts_total, j.priority_surcharge, j.service_gst_amount, j.schedule_status,
                        j.cancellation_recovery_amount,
                q.status AS quote_status,
                j.customer_name, j.customer_email, j.customer_phone
           FROM service_requests r
           JOIN energy_provider.jobs j ON j.reference_id = r.request_number
           LEFT JOIN LATERAL (
             SELECT status FROM energy_provider.job_quotes
              WHERE job_id = j.id ORDER BY revision DESC LIMIT 1
           ) q ON TRUE
          WHERE r.id = $1 AND r.company_id = $2
          FOR UPDATE OF r, j`,
        [requestId, user.company_id],
      );
      job = result.rows[0];
      if (!job) throw paymentError('Service request was not found.', 404, 'SERVICE_REQUEST_NOT_FOUND');
      if (job.schedule_status === 'approved') {
        throw paymentError('This job uses approved milestones. Pay each milestone from the schedule instead of using the final-service payment link.', 409, 'MILESTONE_PAYMENT_REQUIRED');
      }
      if (job.request_status !== 'in_progress' && job.request_status !== 'completed') {
        throw paymentError('Customer payment is not available for this request status.', 409, 'SERVICE_PAYMENT_NOT_READY');
      }
      if (job.job_status !== 'completed'
        && !(job.job_stage === 'photos_done' && job.quote_status === 'approved')) {
        throw paymentError('Customer payment is available after the partner uploads the work photos and the approved estimate is ready.', 409, 'SERVICE_PAYMENT_NOT_READY');
      }
      const amountPaise = serviceTotalPaise(job);
      if (!amountPaise) {
        throw paymentError('A positive approved service total is required before payment.', 409, 'SERVICE_PAYMENT_AMOUNT_INVALID');
      }
      const existing = await client.query(
        `SELECT * FROM service_job_payments
          WHERE request_id = $1
          ORDER BY attempt_number DESC
          LIMIT 1
          FOR UPDATE`,
        [requestId],
      );
      row = existing.rows[0] || null;
      if (row && ['creating', 'created', 'paid'].includes(row.status)) {
        if (Number(row.amount_paise) !== amountPaise) {
          throw paymentError('The completed service amount changed after payment was prepared. Contact support before paying.', 409, 'SERVICE_PAYMENT_AMOUNT_CHANGED');
        }
      } else {
        const attemptNumber = row ? Number(row.attempt_number) + 1 : 1;
        const referenceId = `${job.request_number}-${attemptNumber}`;
        const inserted = await client.query(
          `INSERT INTO service_job_payments
             (request_id, job_id, attempt_number, reference_id, amount_paise, status)
           VALUES ($1, $2, $3, $4, $5, 'creating')
           RETURNING *`,
          [requestId, job.job_id, attemptNumber, referenceId, amountPaise],
        );
        row = inserted.rows[0];
        createdNow = true;
      }
      await client.query('COMMIT');
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* Preserve the original transaction error. */ }
      throw error;
    } finally {
      client.release();
    }

    if (demoPayment) {
      if (row.status === 'paid') return { payment: publicPayment(row, job) };
      if (!createdNow || row.razorpay_payment_link_id || row.short_url) {
        throw paymentError('An existing live payment attempt cannot be marked as a demo payment.', 409, 'DEMO_PAYMENT_ATTEMPT_CONFLICT');
      }
      const saved = await pool.query(
        `UPDATE service_job_payments
            SET status = 'paid', provider_status = 'demo_paid',
                paid_at = COALESCE(paid_at, NOW()), updated_at = NOW()
          WHERE id = $1 AND status = 'creating'
          RETURNING *`,
        [row.id],
      );
      row = saved.rows[0] || { ...row, status: 'paid', provider_status: 'demo_paid', paid_at: new Date().toISOString() };
      if (Number(job.cancellation_recovery_amount || 0) > 0) {
        await settleCancellationRecoveryInstallments(pool, requestId);
      }
      return { payment: { ...publicPayment(row, job), demo: true } };
    }

    if (!createdNow) {
      if (row.status === 'paid') return { payment: publicPayment(row, job) };
      row = await reconcilePayment(row, credentials);
      return { payment: publicPayment(row, job) };
    }

    let link;
    try {
      link = await providerRequest('/payment_links', 'POST', {
        amount: Number(row.amount_paise),
        currency: 'INR',
        accept_partial: false,
        reference_id: row.reference_id,
        description: `Service request ${job.request_number}`,
        customer: {
          name: job.customer_name || 'Customer',
          ...(job.customer_email ? { email: job.customer_email } : {}),
          ...(job.customer_phone ? { contact: job.customer_phone } : {}),
        },
        notify: { sms: false, email: false },
        reminder_enable: false,
        notes: {
          service_request_id: String(requestId),
          job_id: String(row.job_id),
        },
      }, credentials);
    } catch (error) {
      if (error.code === 'SERVICE_PAYMENT_PROVIDER_REJECTED') {
        await pool.query(
          `UPDATE service_job_payments
              SET status = 'failed', updated_at = NOW()
            WHERE id = $1 AND status = 'creating'`,
          [row.id],
        );
      }
      throw error;
    }
    if (typeof link.id !== 'string' || !link.id || String(link.reference_id) !== String(row.reference_id) ||
        !isRazorpayPaymentUrl(link.short_url) ||
        Number(link.amount) !== Number(row.amount_paise) || String(link.currency || 'INR') !== 'INR') {
      throw paymentError('Razorpay did not return a valid payment link for the saved service total.', 502, 'SERVICE_PAYMENT_INVALID_PROVIDER_RESPONSE');
    }
    const saved = await pool.query(
      `UPDATE service_job_payments
          SET razorpay_payment_link_id = $2, short_url = $3, status = 'created',
              provider_status = $4, updated_at = NOW()
        WHERE id = $1 AND status = 'creating'
        RETURNING *`,
      [row.id, link.id, link.short_url, String(link.status || 'created')],
    );
    row = saved.rows[0] || row;
    if (link.status === 'paid' || link.status === 'expired' || link.status === 'cancelled') {
      row = await updateFromProvider(row, link);
    }
    return { payment: publicPayment(row, job) };
  }

  async function completePartnerDemoPayment(user, jobId) {
    if (!isDemoModeEnabled(env)) {
      throw paymentError('Demo payments are not enabled on this server.', 404, 'DEMO_PAYMENTS_DISABLED');
    }
    const result = await pool.query(
      `SELECT r.id AS request_id, r.company_id
         FROM energy_provider.jobs j
         JOIN service_requests r ON r.request_number = j.reference_id
        WHERE j.id = $1 AND j.assigned_partner_id = $2`,
      [jobId, user && user.id],
    );
    const request = result.rows[0];
    if (!request) {
      throw paymentError('Assigned Quick Service request was not found.', 404, 'SERVICE_REQUEST_NOT_FOUND');
    }
    return createPaymentLink({ company_id: request.company_id }, request.request_id, true);
  }

  function assertMarketplacePaymentsEnabled() {
    if (isDemoModeEnabled(env)) {
      throw paymentError('Live marketplace payments are disabled in demo mode.', 409, 'LIVE_PAYMENTS_DISABLED_IN_DEMO');
    }
    return getCredentials(env);
  }

  function publicMarketplacePayment(row) {
    const paid = row.status === 'succeeded';
    const status = paid ? 'paid' : row.status === 'failed' ? 'failed' : 'pending';
    return {
      provider: row.provider,
      reference: row.provider_reference,
      status,
      amount: Number(row.amount),
      currency: String(row.currency || 'INR').trim(),
      paymentUrl: row.short_url || null,
      paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
      charged: paid,
    };
  }

  async function applyMarketplaceProviderState(row, link, paymentId = null) {
    const expectedAmount = amountToPaise(row.amount);
    const expectedCurrency = String(row.currency || 'INR').trim().toUpperCase();
    if (!link || Number(link.amount) !== expectedAmount ||
        String(link.currency || 'INR').trim().toUpperCase() !== expectedCurrency ||
        expectedCurrency !== 'INR') {
      throw paymentError('Razorpay payment details do not match the saved marketplace order.', 409, 'MARKETPLACE_PAYMENT_AMOUNT_MISMATCH');
    }

    const state = providerStatus(link, expectedAmount);
    const client = await pool.connect();
    let updatedPayment = row;
    try {
      await client.query('BEGIN');
      const currentResult = await client.query(
        'SELECT * FROM payments WHERE id = $1 FOR UPDATE',
        [row.id],
      );
      const current = currentResult.rows[0];
      if (!current) throw paymentError('Marketplace payment was not found.', 404, 'MARKETPLACE_PAYMENT_NOT_FOUND');
      const nextStatus = current.status === 'succeeded'
        ? 'succeeded'
        : state === 'paid' ? 'succeeded' : state === 'expired' ? 'failed' : 'pending';
      const saved = await client.query(
        `UPDATE payments
            SET status = $2,
                razorpay_payment_link_id = COALESCE($3, razorpay_payment_link_id),
                razorpay_payment_id = COALESCE($4, razorpay_payment_id),
                short_url = COALESCE($5, short_url),
                provider_status = $6,
                paid_at = CASE WHEN $2 = 'succeeded' THEN COALESCE(paid_at, NOW()) ELSE paid_at END,
                updated_at = NOW()
          WHERE id = $1
          RETURNING *`,
        [
          current.id,
          nextStatus,
          link.id || null,
          paymentId,
          link.short_url || null,
          String(link.status || ''),
        ],
      );
      updatedPayment = saved.rows[0] || current;

      if (nextStatus === 'succeeded') {
        const confirmed = await client.query(
          `UPDATE orders
              SET status = 'confirmed', updated_at = NOW()
            WHERE id = $1 AND status = 'payment_pending'
            RETURNING id`,
          [current.order_id],
        );
        if (confirmed.rowCount) {
          await client.query(
            `INSERT INTO order_status_history (order_id, status, note)
             VALUES ($1, 'confirmed', 'Razorpay payment captured.')`,
            [current.order_id],
          );
        }
      } else if (nextStatus === 'failed') {
        const failed = await client.query(
          `UPDATE orders
              SET status = 'payment_failed', updated_at = NOW()
            WHERE id = $1 AND status = 'payment_pending'
            RETURNING id`,
          [current.order_id],
        );
        if (failed.rowCount) {
          await client.query(
            `UPDATE products p
                SET stock_quantity = p.stock_quantity + oi.quantity,
                    updated_at = NOW()
               FROM order_items oi
              WHERE oi.order_id = $1 AND oi.product_id = p.id`,
            [current.order_id],
          );
          await client.query(
            `INSERT INTO order_status_history (order_id, status, note)
             VALUES ($1, 'payment_failed', 'Razorpay payment link expired before payment was captured.')`,
            [current.order_id],
          );
        }
      }
      await client.query('COMMIT');
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* Preserve the original transaction error. */ }
      throw error;
    } finally {
      client.release();
    }
    return updatedPayment;
  }

  async function reconcileMarketplacePayment(row, credentials) {
    let link;
    if (row.razorpay_payment_link_id) {
      link = await providerRequest(
        `/payment_links/${encodeURIComponent(row.razorpay_payment_link_id)}`,
        'GET',
        null,
        credentials,
      );
    } else {
      const listing = await providerRequest(
        `/payment_links?reference_id=${encodeURIComponent(row.provider_reference)}`,
        'GET',
        null,
        credentials,
      );
      const items = Array.isArray(listing.items) ? listing.items : [];
      link = items.find((item) =>
        String(item.reference_id) === String(row.provider_reference) &&
        Number(item.amount) === amountToPaise(row.amount) &&
        String(item.currency || 'INR').toUpperCase() === 'INR' &&
        typeof item.id === 'string' &&
        isRazorpayPaymentUrl(item.short_url),
      );
      if (!link) return row;
    }

    if (String(link.amount) !== String(amountToPaise(row.amount)) ||
        String(link.currency || 'INR').toUpperCase() !== 'INR' ||
        (link.short_url && !isRazorpayPaymentUrl(link.short_url))) {
      throw paymentError('Razorpay payment details do not match the saved marketplace order.', 409, 'MARKETPLACE_PAYMENT_AMOUNT_MISMATCH');
    }
    const paymentId = link.payments && Array.isArray(link.payments) && link.payments[0]
      ? link.payments[0].payment_id || link.payments[0].id || null
      : null;
    return applyMarketplaceProviderState(row, link, paymentId);
  }

  async function createMarketplacePaymentLink(user, orderId) {
    if (!user || !user.company_id) {
      throw paymentError('Create a company before using the marketplace.', 409, 'COMPANY_REQUIRED');
    }
    const credentials = assertMarketplacePaymentsEnabled();
    const client = await pool.connect();
    let order;
    let row;
    let createdNow = false;
    try {
      await client.query('BEGIN');
      const orderResult = await client.query(
        `SELECT id, order_number, user_id, company_id, status, payment_mode,
                currency, total
           FROM orders
          WHERE id = $1 AND user_id = $2 AND company_id = $3
          FOR UPDATE`,
        [orderId, user.id, user.company_id],
      );
      order = orderResult.rows[0];
      if (!order) throw paymentError('Marketplace order was not found.', 404, 'ORDER_NOT_FOUND');
      if (order.payment_mode !== 'provider') {
        throw paymentError('This order is not configured for provider payment.', 409, 'MARKETPLACE_PAYMENT_MODE_INVALID');
      }
      if (!['payment_pending', 'confirmed'].includes(order.status)) {
        throw paymentError('This order is no longer available for payment.', 409, 'MARKETPLACE_ORDER_NOT_PAYABLE');
      }
      if (String(order.currency || 'INR').trim().toUpperCase() !== 'INR') {
        throw paymentError('Razorpay marketplace checkout currently supports INR orders only.', 409, 'MARKETPLACE_CURRENCY_UNSUPPORTED');
      }

      const amountPaise = amountToPaise(order.total);
      const paymentResult = await client.query(
        'SELECT * FROM payments WHERE order_id = $1 FOR UPDATE',
        [order.id],
      );
      row = paymentResult.rows[0] || null;
      if (row && (Number(row.amount) !== Number(order.total) || row.currency !== order.currency)) {
        throw paymentError('The saved payment amount does not match the marketplace order.', 409, 'MARKETPLACE_PAYMENT_AMOUNT_MISMATCH');
      }
      if (row && row.provider !== 'razorpay') {
        throw paymentError('This order already has a different payment provider.', 409, 'MARKETPLACE_PAYMENT_PROVIDER_CONFLICT');
      }
      if (!row) {
        const reference = `GH-${order.order_number}`;
        const inserted = await client.query(
          `INSERT INTO payments
             (order_id, provider, provider_reference, status, amount, currency, metadata)
           VALUES ($1, 'razorpay', $2, 'pending', $3, $4, '{}'::jsonb)
           RETURNING *`,
          [order.id, reference, order.total, order.currency],
        );
        row = inserted.rows[0];
        createdNow = true;
      }
      if (!row || amountPaise <= 0) {
        throw paymentError('A positive marketplace order total is required before payment.', 409, 'MARKETPLACE_PAYMENT_AMOUNT_INVALID');
      }
      await client.query('COMMIT');
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* Preserve the original transaction error. */ }
      throw error;
    } finally {
      client.release();
    }

    if (row.status === 'succeeded' || row.status === 'failed') {
      return { payment: publicMarketplacePayment(row) };
    }
    if (!createdNow) {
      row = await reconcileMarketplacePayment(row, credentials);
      return { payment: publicMarketplacePayment(row) };
    }

    let link;
    try {
      link = await providerRequest('/payment_links', 'POST', {
        amount: amountToPaise(order.total),
        currency: 'INR',
        accept_partial: false,
        reference_id: row.provider_reference,
        description: `Marketplace order ${order.order_number}`,
        expire_by: Math.floor(Date.now() / 1000) + 30 * 60,
        notify: { sms: false, email: false },
        reminder_enable: false,
        notes: {
          order_id: String(order.id),
          order_number: String(order.order_number),
        },
      }, credentials);
    } catch (error) {
      if (error.code === 'SERVICE_PAYMENT_PROVIDER_REJECTED') {
        await pool.query(
          `UPDATE payments
              SET status = 'failed', provider_status = 'rejected', updated_at = NOW()
            WHERE id = $1 AND status = 'pending'`,
          [row.id],
        );
      }
      throw error;
    }
    if (typeof link.id !== 'string' || !link.id ||
        String(link.reference_id) !== String(row.provider_reference) ||
        !isRazorpayPaymentUrl(link.short_url) ||
        Number(link.amount) !== amountToPaise(order.total) ||
        String(link.currency || 'INR').toUpperCase() !== 'INR') {
      throw paymentError('Razorpay did not return a valid payment link for this marketplace order.', 502, 'SERVICE_PAYMENT_INVALID_PROVIDER_RESPONSE');
    }
    const saved = await pool.query(
      `UPDATE payments
          SET razorpay_payment_link_id = $2, short_url = $3,
              provider_status = $4, updated_at = NOW()
        WHERE id = $1 AND status = 'pending'
        RETURNING *`,
      [row.id, link.id, link.short_url, String(link.status || 'created')],
    );
    row = saved.rows[0] || row;
    if (link.status === 'paid' || link.status === 'expired' || link.status === 'cancelled') {
      row = await applyMarketplaceProviderState(row, link);
    }
    return { payment: publicMarketplacePayment(row) };
  }

  async function getMarketplacePaymentState(user, orderId) {
    if (!user || !user.company_id) return null;
    const result = await pool.query(
      `SELECT p.*
         FROM payments p
         JOIN orders o ON o.id = p.order_id
        WHERE p.order_id = $1 AND o.user_id = $2 AND o.company_id = $3`,
      [orderId, user.id, user.company_id],
    );
    let row = result.rows[0] || null;
    if (!row || row.provider !== 'razorpay' || row.status !== 'pending') {
      return row ? publicMarketplacePayment(row) : null;
    }
    row = await reconcileMarketplacePayment(row, getCredentials(env));
    return publicMarketplacePayment(row);
  }

  async function processWebhook(rawBody, signature) {
    const secret = String(env.RAZORPAY_WEBHOOK_SECRET || '').trim();
    if (!secret) throw paymentError('Razorpay payment webhook verification is not configured.', 503, 'SERVICE_PAYMENT_WEBHOOK_UNAVAILABLE');
    if (!verifyWebhookSignature(rawBody, signature, secret)) {
      throw paymentError('Razorpay webhook signature is invalid.', 400, 'SERVICE_PAYMENT_WEBHOOK_SIGNATURE_INVALID');
    }
    let event;
    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw paymentError('Razorpay webhook body is invalid.', 400, 'SERVICE_PAYMENT_WEBHOOK_INVALID');
    }
    if (!['payment_link.paid', 'payment_link.expired'].includes(event.event)) {
      return { processed: false };
    }
    const link = event.payload && event.payload.payment_link && event.payload.payment_link.entity;
    if (!link || !link.id) throw paymentError('Razorpay webhook is missing the payment link.', 400, 'SERVICE_PAYMENT_WEBHOOK_INVALID');
    const milestoneFound = await pool.query(
      'SELECT * FROM service_milestone_payments WHERE razorpay_payment_link_id = $1',
      [link.id],
    );
    const milestonePayment = milestoneFound.rows[0];
    if (milestonePayment) {
      if (event.event === 'payment_link.expired') {
        await pool.query(
          `UPDATE service_milestone_payments
              SET status = 'expired', provider_status = 'expired', updated_at = NOW()
            WHERE id = $1 AND status <> 'paid'`,
          [milestonePayment.id],
        );
        return { processed: true, status: 'expired', milestoneId: String(milestonePayment.milestone_id) };
      }
      const amountPaid = Number(link.amount_paid);
      if (Number(link.amount) !== Number(milestonePayment.amount_paise) ||
          String(link.currency || '').toUpperCase() !== 'INR' ||
          !Number.isSafeInteger(amountPaid) || amountPaid !== Number(milestonePayment.amount_paise) ||
          String(link.status || '').toLowerCase() !== 'paid') {
        throw paymentError('Razorpay webhook payment amount does not match the saved milestone total.', 409, 'SERVICE_PAYMENT_AMOUNT_MISMATCH');
      }
      const paymentEntity = event.payload.payment && event.payload.payment.entity;
      const saved = await updateMilestoneFromProvider(milestonePayment, {
        ...link,
        payments: paymentEntity && paymentEntity.id ? [{ payment_id: paymentEntity.id }] : [],
      });
      return {
        processed: true,
        status: saved.status,
        milestoneId: String(saved.milestone_id),
      };
    }
    const found = await pool.query(
      'SELECT * FROM service_job_payments WHERE razorpay_payment_link_id = $1',
      [link.id],
    );
    const row = found.rows[0];
    if (!row) {
      const marketplaceResult = await pool.query(
        'SELECT * FROM payments WHERE razorpay_payment_link_id = $1 AND provider = $2',
        [link.id, 'razorpay'],
      );
      const marketplacePayment = marketplaceResult.rows[0];
      if (!marketplacePayment) {
        throw paymentError('No saved service or marketplace payment matches this Razorpay link.', 404, 'SERVICE_PAYMENT_NOT_FOUND');
      }
      if (event.event === 'payment_link.expired') {
        const saved = await applyMarketplaceProviderState(marketplacePayment, {
          ...link,
          status: 'expired',
        });
        return {
          processed: true,
          status: saved.status,
          orderId: String(marketplacePayment.order_id),
        };
      }

      const amountPaid = Number(link.amount_paid);
      if (Number(link.amount) !== amountToPaise(marketplacePayment.amount) ||
          String(link.currency || '').toUpperCase() !== 'INR' ||
          !Number.isSafeInteger(amountPaid) || amountPaid !== amountToPaise(marketplacePayment.amount) ||
          String(link.status || '').toLowerCase() !== 'paid') {
        throw paymentError('Razorpay webhook payment amount does not match the marketplace order.', 409, 'MARKETPLACE_PAYMENT_AMOUNT_MISMATCH');
      }
      const paymentEntity = event.payload.payment && event.payload.payment.entity;
      const saved = await applyMarketplaceProviderState(
        marketplacePayment,
        link,
        paymentEntity && paymentEntity.id ? paymentEntity.id : null,
      );
      return {
        processed: true,
        status: saved.status,
        orderId: String(marketplacePayment.order_id),
      };
    }
    if (event.event === 'payment_link.expired') {
      await pool.query(
        `UPDATE service_job_payments
            SET status = 'expired', provider_status = 'expired', updated_at = NOW()
          WHERE id = $1 AND status <> 'paid'`,
        [row.id],
      );
      return { processed: true, status: 'expired' };
    }

    const amountPaid = Number(link.amount_paid);
    if (Number(link.amount) !== Number(row.amount_paise) || String(link.currency || '').toUpperCase() !== 'INR' ||
        !Number.isSafeInteger(amountPaid) || amountPaid !== Number(row.amount_paise) ||
        String(link.status || '').toLowerCase() !== 'paid') {
      throw paymentError('Razorpay webhook payment amount does not match the service total.', 409, 'SERVICE_PAYMENT_AMOUNT_MISMATCH');
    }
    const paymentEntity = event.payload.payment && event.payload.payment.entity;
    await pool.query(
      `UPDATE service_job_payments
          SET status = 'paid', provider_status = 'paid',
              razorpay_payment_id = COALESCE($2, razorpay_payment_id),
              paid_at = COALESCE(paid_at, NOW()), updated_at = NOW()
        WHERE id = $1`,
      [row.id, paymentEntity && paymentEntity.id ? paymentEntity.id : null],
    );
    return { processed: true, status: 'paid' };
  }

  return {
    createPaymentLink,
    completeDemoPayment: (user, requestId) => createPaymentLink(user, requestId, true),
    completePartnerDemoPayment,
    getPaymentState,
    getPartnerPaymentStatus,
    recordDemoTravelFeePayment,
    createMilestonePaymentLink,
    completeDemoMilestonePayment: (user, requestId, milestoneId) =>
      createMilestonePaymentLink(user, requestId, milestoneId, true),
    getMilestonePaymentState,
    assertMarketplacePaymentsEnabled,
    createMarketplacePaymentLink,
    getMarketplacePaymentState,
    processWebhook,
  };
}

const servicePaymentService = createServicePaymentService();
module.exports = Object.assign(servicePaymentService, {
  amountToPaise,
  createServicePaymentService,
  serviceTotalPaise,
  verifyWebhookSignature,
});
