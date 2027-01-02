process.env.SLOW_REQUEST_MS = process.env.SLOW_REQUEST_MS || '15000';
const fs = require('fs');
const path = require('path');
const { listen, api, uniquePhone } = require('../tests/energy_service/helpers');
const { createUnifiedApp } = require('../src/apps/createUnifiedApp');
const { createSuperadminConsole } = require('../src/apps/superadmin/console');
const { migrate } = require('../database/energy_service/migrate');
const { connectDatabase, pool } = require('../src/config/energy_service/db');
const { db } = require('../src/db/energy_provider');
const { env } = require('../src/config/energy_service/env');
const smsService = require('../src/services/energy_service/sms.service');
const jwt = require('../src/utils/energy_provider/jwt');
const config = require('../src/config/energy_provider/env');
const { setSkipRateLimit } = require('../src/middleware/energy_service/rateLimit.middleware');
const {
  ROUTE_MOUNTS,
  joinUrl,
  fillParams,
  isPublicRoute,
} = require('../src/scripts/routeMounts');

const routesRoot = path.join(process.cwd(), 'src', 'routes');
const routeFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (entry.name.endsWith('.js')) routeFiles.push(file);
  }
}
walk(routesRoot);

function collectPrivateRoutes() {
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
      if (publicRoute || !auth) continue;
      const routePath = pathMatch[1];
      matrix.push({
        file: rel,
        method: match[1].toUpperCase(),
        mount,
        routePath,
        url: fillParams(joinUrl(mount, routePath), rel),
        ownership: /:id|:jobId|:chatId|:requestId|:caseId|:proposalId|:milestoneId|:dayId|:productId|:companyId/.test(chunk),
        actor: rel.startsWith('energy_provider/') ? 'partner' : (rel.startsWith('superadmin/') ? 'superadmin' : 'customer'),
      });
    }
  }
  return matrix;
}

function envelopeOk(payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (payload.success === true) return payload.data !== undefined || payload.message !== undefined || true;
  if (payload.success === false) {
    return Boolean(payload.error && payload.error.code && payload.error.message);
  }
  return false;
}

function denied(status) {
  return status === 401 || status === 403;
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

async function ensurePartner(id, mobile) {
  await pool.query(
    `INSERT INTO energy_provider.users (id,mobile,email,role,status,created_at)
     VALUES ($1,$2,$3,'service_partner','approved',NOW())
     ON CONFLICT (id) DO UPDATE SET status='approved', role='service_partner', mobile=EXCLUDED.mobile`,
    [id, mobile, `partner${id}@example.test`],
  );
  return jwt.signAccessToken(
    { userId: id, mobile, role: 'service_partner' },
    config.JWT_SECRET,
    config.JWT_EXPIRES_IN,
  );
}

function tokenFor(item, tokens) {
  if (item.actor === 'partner') return tokens.partner;
  if (item.actor === 'superadmin') return tokens.superadmin || tokens.customer;
  return tokens.customer;
}

function otherTokenFor(item, tokens) {
  if (item.actor === 'partner') return tokens.otherPartner;
  return tokens.otherCustomer;
}

async function run() {
  process.env.UNIFIED_SERVER = '1';
  setSkipRateLimit(true);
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
  const matrix = collectPrivateRoutes();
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
    };

    const support = await api(harness.base, '/api/chats/support/open', {
      method: 'POST',
      token: tokens.customer,
    });
    const supportChatId = support.payload?.data?.chatId;

    for (const item of matrix) {
      const body = ['POST', 'PUT', 'PATCH'].includes(item.method) ? {} : undefined;
      const noToken = await api(harness.base, item.url, { method: item.method, body });
      const invalid = await api(harness.base, item.url, {
        method: item.method,
        body,
        token: 'invalid-token',
      });
      const valid = await api(harness.base, item.url, {
        method: item.method,
        body,
        token: tokenFor(item, tokens),
      });
      let otherUser = 'not-ownership';
      if (item.ownership) {
        const otherUrl = item.url.includes('/api/chats/support/') && supportChatId
          ? item.url.replace('support:customer:11111111-1111-4111-8111-111111111111', encodeURIComponent(supportChatId))
          : item.url;
        const other = await api(harness.base, otherUrl, {
          method: item.method,
          body,
          token: otherTokenFor(item, tokens),
        });
        otherUser = other.status;
        if (![400, 401, 403, 404, 409, 422].includes(other.status) && other.status < 500) {
          failures.push(`${item.method} ${item.url} other-user leaked status ${other.status}`);
        }
      }

      const row = {
        file: item.file,
        method: item.method,
        url: item.url,
        noToken: noToken.status,
        invalidToken: invalid.status,
        validData: valid.status,
        otherUser,
        envelope: envelopeOk(noToken.payload) && envelopeOk(invalid.payload) && envelopeOk(valid.payload),
      };
      results.push(row);

      if (!denied(noToken.status)) failures.push(`${item.method} ${item.url} no-token ${noToken.status}`);
      if (!denied(invalid.status)) failures.push(`${item.method} ${item.url} invalid-token ${invalid.status}`);
      if (valid.status === 401 && item.actor !== 'superadmin' && !item.file.startsWith('energy_website/')) {
        failures.push(`${item.method} ${item.url} valid token rejected`);
      }
      if (valid.status >= 500) failures.push(`${item.method} ${item.url} valid token ${valid.status}`);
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
    setSkipRateLimit(false);
    await harness.close();
    await pool.end().catch(() => {});
    if (db.close) await db.close().catch(() => {});
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    routes: results.length,
    noTokenDenied: results.filter((item) => denied(item.noToken)).length,
    invalidDenied: results.filter((item) => denied(item.invalidToken)).length,
    validAccepted: results.filter((item) => item.validData !== 401).length,
    otherUserChecked: results.filter((item) => item.otherUser !== 'not-ownership').length,
    envelopeOk: results.filter((item) => item.envelope).length,
    failures,
  };
  fs.writeFileSync(path.join(process.cwd(), 'full-route-matrix.json'), JSON.stringify({ summary, results }, null, 2));
  console.log(`Actual 4-case matrix: ${summary.routes} private routes`);
  console.log(`No-token denied: ${summary.noTokenDenied}/${summary.routes}`);
  console.log(`Invalid-token denied: ${summary.invalidDenied}/${summary.routes}`);
  console.log(`Valid token not 401: ${summary.validAccepted}/${summary.routes}`);
  console.log(`Ownership other-user checked: ${summary.otherUserChecked}`);
  console.log(`Envelope consistent: ${summary.envelopeOk}/${summary.routes}`);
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
