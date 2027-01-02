const ROUTE_MOUNTS = {
  'energy_provider/auth.js': '/api/v1/auth',
  'energy_provider/registration.js': '/api/v1/registration',
  'energy_provider/dashboard.js': '/api/v1/dashboard',
  'energy_provider/jobs.js': '/api/v1/jobs',
  'energy_provider/delivery.js': '/api/v1/delivery',
  'energy_provider/marketplace.js': '/api/v1/marketplace',
  'energy_provider/partner.js': '/api/v1/partner',
  'energy_provider/admin.js': '/api/v1/admin',
  'energy_provider/chat.routes.js': '/api/v1/chats',
  'energy_service/auth.routes.js': '/api/auth',
  'energy_service/admin.routes.js': '/api/admin',
  'energy_service/company.routes.js': '/api/companies',
  'energy_service/site.routes.js': '/api/sites',
  'energy_service/profile.routes.js': '/api/profile',
  'energy_service/user.routes.js': '/api/users',
  'energy_service/role.routes.js': '/api/roles',
  'energy_service/apiKey.routes.js': '/api/api-keys',
  'energy_service/dashboard.routes.js': '/api/dashboard',
  'energy_service/field.routes.js': '/api/field',
  'energy_service/customer.routes.js': '/api/customer',
  'energy_service/notification.routes.js': '/api/notifications',
  'energy_service/support.routes.js': '/api/support',
  'energy_service/marketplace.routes.js': '/api/marketplace',
  'energy_service/catalog.routes.js': '/api/catalog',
  'energy_service/chat.routes.js': '/api/chats',
  'energy_service/razorpayWebhook.routes.js': '/api/webhooks/razorpay',
  'energy_website/contact.routes.js': '/api/website/contact',
  'energy_website/health.routes.js': '/api/website',
  'superadmin/auth.routes.js': '/api/superadmin/auth',
  'superadmin/userManage.routes.js': '/api/superadmin',
};

const PUBLIC_FILES = new Set([
  'energy_service/auth.routes.js',
  'energy_provider/auth.js',
  'superadmin/auth.routes.js',
  'energy_website/health.routes.js',
]);

function joinUrl(mount, routePath) {
  const left = String(mount || '').replace(/\/+$/, '');
  const right = String(routePath || '');
  if (!right || right === '/') return left || '/';
  return `${left}${right.startsWith('/') ? right : `/${right}`}`;
}

function fillParams(url, file = '') {
  const numeric = String(file).startsWith('energy_provider/') || String(file).startsWith('superadmin/');
  const id = numeric ? '31' : '11111111-1111-4111-8111-111111111111';
  return url
    .replace(':jobId', '31')
    .replace(':chatId', 'support:customer:11111111-1111-4111-8111-111111111111')
    .replace(':requestId', '11111111-1111-4111-8111-111111111111')
    .replace(':caseId', '11111111-1111-4111-8111-111111111111')
    .replace(':proposalId', '11111111-1111-4111-8111-111111111111')
    .replace(':milestoneId', '31')
    .replace(':dayId', '31')
    .replace(':productId', '11111111-1111-4111-8111-111111111111')
    .replace(':companyId', '11111111-1111-4111-8111-111111111111')
    .replace(':applicationId', '31')
    .replace(':type', 'support')
    .replace(':id', id);
}

function isPublicRoute(rel, chunk) {
  return PUBLIC_FILES.has(rel)
    || (rel === 'energy_website/contact.routes.js' && /router\.post\(\s*['"]\/['"]/.test(chunk))
    || (rel === 'energy_service/auth.routes.js' && /router\.(post|get)\(\s*['"]\/(register|login|send-otp|verify-otp|refresh|logout|forgot-password|reset-password|verify-email)['"]/.test(chunk))
    || (rel === 'energy_provider/auth.js' && /router\.post\(\s*['"]\/(otp\/request|otp\/verify|role\/select|refresh|logout)['"]/.test(chunk))
    || (rel === 'energy_provider/registration.js' && /router\.post\(\s*['"]\/start['"]/.test(chunk))
    || (rel === 'superadmin/auth.routes.js' && /router\.post\(\s*['"]\/login['"]/.test(chunk))
    || (rel === 'energy_service/razorpayWebhook.routes.js');
}

module.exports = {
  ROUTE_MOUNTS,
  PUBLIC_FILES,
  joinUrl,
  fillParams,
  isPublicRoute,
};
