export function buildApiUrl(baseUrl, path) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  const endpoint = String(path || '');
  if (!base || !endpoint) {
    throw new Error('An API base URL and endpoint are required.');
  }
  return `${base}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
}

export function endpointForLog(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch (_error) {
    return String(url).split('?')[0];
  }
}
