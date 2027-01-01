import { config } from '../config/env';
import { getDeviceMeta } from '../storage/preferences';
import { secureStorage } from '../storage/secureStorage';
import { ApiError } from '../utils/errors';
import { buildApiUrl, endpointForLog } from './apiUrl';
import Config from 'react-native-config';

let accessToken = null;
let refreshPromise = null;
let sessionExpiredHandler = null;
const requestIds = new Map();

function requestId(method, url, body) {
  if (method !== 'POST') return null;
  const raw = JSON.stringify(body || {});
  const key = `${url}:${raw}`;
  const now = Date.now();
  const cached = requestIds.get(key);
  if (cached && cached.expires > now) return cached.id;
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  requestIds.set(key, { id, expires: now + 5000 });
  return id;
}

const DEBUG = __DEV__;

if (DEBUG) {
  console.info(`[API] Resolved base URL: ${endpointForLog(config.apiBaseUrl)}`);
}

// Fallback URLs agar primary server na chale (comma separated .env se).
const FALLBACK_URLS = (Config.EXPO_PUBLIC_API_FALLBACK_URLS || '')
  .split(',')
  .map((u) => u.trim())
  .filter(Boolean);

function apiLog(method, url, status) {
  if (!DEBUG) return;
  try {
    console.info(`[API] ${method} ${endpointForLog(url)} -> ${status || 'NETWORK_ERROR'}`);
  } catch (_e) {
    // ignore logging errors
  }
}

function apiDiagnostic(method, url, status, code, requestId, responseErrorMessage) {
  if (!DEBUG) return;
  try {
    console.warn('[API error]', JSON.stringify({
      method,
      endpoint: endpointForLog(url),
      status,
      code,
      requestId,
      responseErrorMessage: String(responseErrorMessage || '').slice(0, 240) || null,
    }));
  } catch (_e) {
    // Diagnostics must never replace the request error.
  }
}

function apiNetworkDiagnostic(method, url, error) {
  if (!DEBUG) return;
  try {
    const networkErrorType = error && error.name ? String(error.name) : 'UnknownError';
    const networkErrorMessage = networkErrorType === 'AbortError'
      ? 'Request timed out'
      : String(error && error.message ? error.message : 'Unknown network error').slice(0, 240);
    console.warn('[API network error]', JSON.stringify({
      method,
      endpoint: endpointForLog(url),
      status: 0,
      networkErrorType,
      networkErrorMessage,
    }));
  } catch (_e) {
    // Diagnostics must never replace the request error.
  }
}

const SKIP_REFRESH = new Set([
  '/api/auth/refresh',
  '/api/auth/logout',
  '/api/auth/send-otp',
  '/api/auth/verify-otp',
]);

export function setAccessToken(token) {
  accessToken = token || null;
}

export function getAccessToken() {
  return accessToken;
}

export function setSessionExpiredHandler(handler) {
  sessionExpiredHandler = handler;
}

function buildHeaders(auth) {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (auth && accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return headers;
}

async function parseBody(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_error) {
    throw new ApiError('The server returned an unexpected response.', response.status, 'BAD_RESPONSE');
  }
}

async function deviceBody(refreshToken) {
  const body = { refreshToken };
  try {
    const device = await getDeviceMeta();
    if (device.deviceId) body.deviceId = device.deviceId;
    if (device.deviceName) body.deviceName = device.deviceName;
  } catch (_error) {
    return body;
  }
  return body;
}

async function performRefresh() {
  const stored = await secureStorage.get();
  if (!stored || !stored.refreshToken) return false;

  let response;
  try {
    const url = buildApiUrl(config.apiBaseUrl, '/api/auth/refresh');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: buildHeaders(false),
        body: JSON.stringify(await deviceBody(stored.refreshToken)),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (_error) {
    apiNetworkDiagnostic('POST', buildApiUrl(config.apiBaseUrl, '/api/auth/refresh'), _error);
    throw new ApiError(
      'Unable to reach the server. Check your connection and try again.',
      0,
      'NETWORK',
    );
  }

  const payload = await parseBody(response);
  if (!response.ok || !payload || payload.success === false) {
    accessToken = null;
    await secureStorage.clear();
    return false;
  }

  accessToken = payload.data.accessToken;
  await secureStorage.save({
    accessToken: payload.data.accessToken,
    refreshToken: payload.data.refreshToken,
  });
  return payload.data;
}

export function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = performRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

async function fetchApi(url, method, body, auth, timeoutMs, extraHeaders) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method,
      headers: { ...buildHeaders(auth), ...(extraHeaders || {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function request(path, options = {}) {
  const {
    method = 'GET',
    body,
    auth = true,
    retry = true,
  } = options;

  // Fail fast instead of hanging the UI: big uploads get a longer window.
  const timeoutMs = path.includes('attachments') ? 120000 : 45000;

  const primaryUrl = buildApiUrl(config.apiBaseUrl, path);
  const idempotency = requestId(method, primaryUrl, body);
  const headers = buildHeaders(auth);
  if (idempotency) headers['x-request-id'] = idempotency;
  let response;
  let responseUrl = primaryUrl;
  let lastError = null;

  // 1) Pehle primary URL try karein.
  apiLog(method, primaryUrl, 'REQUEST');
  for (let attempt = 0; attempt < 2 && !response; attempt += 1) {
    try {
      response = await fetchApi(primaryUrl, method, body, auth, timeoutMs, headers);
    } catch (_error) {
      lastError = _error;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 750));
    }
  }

  // 2) Agar primary fail hua aur fallback URLs configured hain, toh unhein try karein.
  if (!response && FALLBACK_URLS.length > 0) {
    for (const base of FALLBACK_URLS) {
      const fallbackUrl = base.replace(/\/$/, '') + path;
      apiLog(method, fallbackUrl, 'FALLBACK_REQUEST');
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          response = await fetch(fallbackUrl, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timer);
        }
        if (response) {
          responseUrl = fallbackUrl;
          break;
        }
      } catch (_fbError) {
        lastError = _fbError;
        continue;
      }
    }
  }

  if (!response) {
    apiLog(method, primaryUrl, 'NETWORK_ERROR');
    apiNetworkDiagnostic(method, primaryUrl, lastError);
    throw new ApiError(
      'Unable to reach the server. Check your connection and try again.',
      0,
      'NETWORK',
      lastError,
    );
  }

  apiLog(method, responseUrl, response.status);

  if (response.status === 401 && auth && retry && !SKIP_REFRESH.has(path)) {
    const refreshed = await refreshAccessToken();
    if (!refreshed) {
      if (sessionExpiredHandler) await sessionExpiredHandler();
      throw new ApiError('Your session has ended. Please sign in again.', 401, 'SESSION_EXPIRED');
    }
    return request(path, { method, body, auth, retry: false });
  }

  const payload = await parseBody(response);
  if (!response.ok || !payload || payload.success === false) {
    const error = payload && payload.error ? payload.error : {};
    const requestId = error.requestId || response.headers?.get?.('x-request-id') || null;
    apiDiagnostic(method, responseUrl, response.status, error.code || 'ERROR', requestId, error.message);
    const apiError = new ApiError(
      error.message || 'Something went wrong. Please try again.',
      response.status,
      error.code || 'ERROR',
      error.details,
    );
    apiError.requestId = requestId;
    throw apiError;
  }
  return payload.data;
}

/**
 * Backend connection test karne ke liye helper.
 * Dashboard ya kisi screen se call karke check kiya ja sakta hai ki server reachable hai ya nahi.
 */
export async function testApiConnection() {
  const url = buildApiUrl(config.apiBaseUrl, '/api/auth/me');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: buildHeaders(false),
        signal: controller.signal,
      });
      clearTimeout(timer);
      return { ok: res.ok, status: res.status, url };
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    return { ok: false, status: 0, error: error.message, url };
  }
}
