const ALLOWED_PURPOSES = new Set(['login', 'signup', 'registration']);
const SERVICE_COMPLETION_PURPOSE = /^svc_completion:QS-\d{4}-\d{6}$/i;

function normalizeDemoIdentifier(identifier) {
  const value = String(identifier || '').trim();
  if (value.includes('@')) return value.toLowerCase();

  const digits = value.replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return value.toLowerCase();
}

function parseDemoOtpAllowlist(value) {
  return String(value || '')
    .split(',')
    .map(normalizeDemoIdentifier)
    .filter(Boolean);
}

function isDemoOtpAllowed({ enabled, allowlist, identifier, purpose }) {
  const normalizedPurpose = String(purpose || '').toLowerCase();
  const allowedPurpose = ALLOWED_PURPOSES.has(normalizedPurpose)
    || SERVICE_COMPLETION_PURPOSE.test(String(purpose || ''));
  if (enabled !== true || !allowedPurpose) {
    return false;
  }

  const normalizedIdentifier = normalizeDemoIdentifier(identifier);
  return Boolean(normalizedIdentifier)
    && Array.isArray(allowlist)
    && allowlist.includes(normalizedIdentifier);
}

module.exports = {
  normalizeDemoIdentifier,
  parseDemoOtpAllowlist,
  isDemoOtpAllowed,
};
