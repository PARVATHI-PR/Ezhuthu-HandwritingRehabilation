const rawBase = (import.meta.env.VITE_API_BASE_URL || '/api').trim().replace(/\/+$/, '');
export const API_BASE_URL = rawBase || '/api';

export function getStoredItem(key) {
  try {
    const val = localStorage.getItem(key);
    return val && val !== 'undefined' && val !== 'null' ? val : null;
  } catch {
    return null;
  }
}

export function getStoredToken() {
  return getStoredItem('strokeToken');
}

export function setSessionTokens(token, refreshToken) {
  try {
    if (token) localStorage.setItem('strokeToken', token);
    if (refreshToken) localStorage.setItem('strokeRefreshToken', refreshToken);
  } catch {}
}

export function clearSessionTokens() {
  try {
    localStorage.removeItem('strokeToken');
    localStorage.removeItem('strokeRefreshToken');
  } catch {}
}

function buildUrl(path) {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

let refreshPromise = null;

async function tryRefreshToken() {
  const refreshToken = getStoredItem('strokeRefreshToken');
  if (!refreshToken) return null;
  if (!refreshPromise) {
    refreshPromise = fetch(buildUrl('/auth/refresh'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
      .then(async (r) => {
        if (!r.ok) return null;
        const j = await r.json().catch(() => null);
        if (!j?.token) return null;
        setSessionTokens(j.token, j.refreshToken);
        return j.token;
      })
      .catch(() => null)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function api(path, options = {}) {
  const { auth = true, _retried = false, ...fetchOptions } = options;
  const token = auth ? getStoredToken() : null;

  let res;
  try {
    res = await fetch(buildUrl(path), {
      ...fetchOptions,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...fetchOptions.headers,
      },
    });
  } catch {
    const err = new Error(
      'Unable to connect to the server. Please make sure the API server is running.'
    );
    err.status = 0;
    throw err;
  }

  if (res.status === 401 && auth && !_retried) {
    const nextToken = await tryRefreshToken();
    if (nextToken) {
      return api(path, { ...options, _retried: true });
    }
  }

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}

  if (!res.ok) {
    const message =
      json?.error ||
      (res.status >= 500
        ? 'Unable to reach the server. Please try again.'
        : 'Something went wrong.');
    const err = new Error(message);
    err.status = res.status;
    if (res.status === 401 && auth) {
      window.dispatchEvent(new CustomEvent('auth:expired', { detail: message }));
    }
    throw err;
  }

  return json;
}

export const backendApi = {
  health: () => api('/health', { auth: false }),
  login: (payload) =>
    api('/auth/login', { method: 'POST', auth: false, body: JSON.stringify(payload) }),
  register: (payload) =>
    api('/auth/register', { method: 'POST', auth: false, body: JSON.stringify(payload) }),
  getMe: () => api('/me'),
  updateProfile: (payload) =>
    api('/profile', { method: 'PUT', body: JSON.stringify(payload) }),
  getDashboard: () => api('/dashboard'),
  saveSample: (payload) =>
    api('/samples', { method: 'POST', body: JSON.stringify(payload) }),
  getSample: (id) => api(`/samples/${encodeURIComponent(id)}`),
  getHistory: () => api('/history'),
  saveSession: (payload) =>
    api('/sessions', { method: 'POST', body: JSON.stringify(payload) }),
  askAssistant: (payload) =>
    api('/assistant', { method: 'POST', body: JSON.stringify(payload) }),
  getTherapistClients: () => api('/therapist/clients'),
  getTherapistClient: (id) => api(`/therapist/clients/${encodeURIComponent(id)}`),
};
