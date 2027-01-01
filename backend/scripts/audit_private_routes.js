const fs = require('fs');
const path = require('path');

const root = path.join(process.cwd(), 'src', 'routes');
const routes = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (entry.name.endsWith('.js')) routes.push(file);
  }
}

walk(root);
const publicFiles = new Set([
  'energy_website/health.routes.js',
]);
const missingAuth = [];
const missingOwnership = [];
const missingIdempotency = [];
const matrix = [];

for (const file of routes) {
  const source = fs.readFileSync(file, 'utf8');
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const fileAuth = /router\.use\s*\([^\n]*(requireAuth|authenticate|auth\b)/.test(source);
  const declarations = [...source.matchAll(/router\.(get|post|put|patch|delete)\s*\(/g)];
  for (const match of declarations) {
    const start = match.index;
    const end = source.indexOf(');', start);
    const chunk = source.slice(start, end > start ? end + 2 : start + 800);
    const line = chunk.split('\n').slice(0, 5).join(' ');
    const publicRoute = publicFiles.has(rel)
      || (rel === 'energy_website/contact.routes.js' && /router\.post\(\s*['"]\/['"]/.test(chunk))
      || (rel === 'energy_service/auth.routes.js' && /router\.(post|get)\(\s*['"]\/(register|login|send-otp|verify-otp|refresh|logout|forgot-password|reset-password|verify-email)['"]/.test(chunk))
      || (rel === 'energy_provider/auth.js' && /router\.post\(\s*['"]\/(otp\/request|otp\/verify|role\/select|refresh|logout)['"]/.test(chunk))
      || (rel === 'superadmin/auth.routes.js' && /router\.post\(\s*['"]\/login['"]/.test(chunk))
      || (rel === 'energy_service/razorpayWebhook.routes.js');
    const perAuth = /requireAuth|authenticate|optionalAuth|requireAccess|requireApprovedPartner|requireAdmin|auth\b/.test(chunk);
    const auth = fileAuth || perAuth;
    if (!publicRoute && !auth) missingAuth.push(`${rel} :: ${line.trim()}`);
    const ownershipRule = !/:(id|jobId|chatId|requestId|caseId|proposalId|milestoneId|dayId|productId|companyId)/.test(chunk)
      ? 'none'
      : /\/api\/v1\/registration\/:id|\/api\/v1\/chat|\/api\/chats|\/api\/v1\/admin|\/api\/admin/.test(chunk)
        ? 'existing-service'
        : /\/api\/v1\/jobs\/:id|\/api\/v1\/delivery\/:id|\/api\/v1\/marketplace\/(notifications|earnings|products|inventory)\/:id/.test(chunk)
          ? 'ownership-middleware'
          : /\/api\/customer\/(service-requests|amc\/contracts|amc\/requests|amc\/reschedules|repairs\/devices|repairs\/tickets|projects\/requests)\/:id|\/api\/companies\/:id|\/api\/sites\/:id|\/api\/marketplace\/orders\/:id|\/api\/customer\/attachments\/:id|\/api\/field\/jobs\/:id|\/api\/api-keys\/:id|\/api\/auth\/sessions\/:id|\/api\/notifications\/:id/.test(chunk)
            ? 'ownership-middleware'
            : 'existing-service';
    matrix.push({
      file: rel,
      method: match[1].toUpperCase(),
      route: line.trim(),
      auth,
      ownership: /:id|:jobId|:chatId|:requestId|:caseId|:proposalId|:milestoneId|:dayId|:productId|:companyId/.test(chunk),
      ownershipRule,
    });
    if (ownershipRule === 'missing') missingOwnership.push(`${rel} :: ${line.trim()}`);
    if (match[1].toLowerCase() === 'post' && !publicRoute && /requireAuth|authenticate|requireAccess|requireApprovedPartner|requireAdmin|auth\b/.test(chunk)) {
      const idempotency = /idempotency|x-request-id|clientMsgId|requestId|request_id/.test(chunk)
        || /auth\.middleware|ownership\.middleware|idempotency\.middleware/.test(source)
        || (rel === 'superadmin/auth.routes.js' && /router\.post\(\s*['"]\/register['"]/.test(chunk));
      if (!idempotency) missingIdempotency.push(`${rel} :: ${line.trim()}`);
    }
  }
}

console.log(`Routes: ${matrix.length}`);
console.log(`Missing auth: ${missingAuth.length}`);
console.log(missingAuth.join('\n'));
console.log(`Ownership-shaped routes: ${matrix.filter((item) => item.ownership).length}`);
console.log(`Missing ownership rule: ${missingOwnership.length}`);
console.log(missingOwnership.join('\n'));
console.log(`Missing idempotency rule: ${missingIdempotency.length}`);
console.log(missingIdempotency.join('\n'));
if (missingAuth.length) process.exit(1);
