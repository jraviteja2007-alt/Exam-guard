const isLocalDevHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
  window.location.port === '5173';

export const API_BASE_URL =
  import.meta.env.VITE_API_URL || (isLocalDevHost ? 'http://localhost:4000/api/v1' : '/api/v1');

export const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  (isLocalDevHost ? 'http://localhost:4000' : typeof window !== 'undefined' ? window.location.origin : '');

export const AI_ENGINE_URL =
  import.meta.env.VITE_AI_ENGINE_URL || 'http://localhost:8000';

const ACCESS_KEY = 'examguard_access_token';
const REFRESH_KEY = 'examguard_refresh_token';

export function getStoredTokens() {
  return {
    accessToken: localStorage.getItem(ACCESS_KEY),
    refreshToken: localStorage.getItem(REFRESH_KEY),
  };
}

export function setStoredTokens(accessToken: string, refreshToken?: string) {
  localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) {
    localStorage.setItem(REFRESH_KEY, refreshToken);
  }
}

export function clearStoredTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code = 'API_ERROR',
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

async function tryRefreshAccessToken(): Promise<string | null> {
  const { refreshToken } = getStoredTokens();
  if (!refreshToken) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { success: boolean; data?: { accessToken: string } };
    if (json.success && json.data?.accessToken) {
      setStoredTokens(json.data.accessToken);
      return json.data.accessToken;
    }
    return null;
  } catch {
    return null;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {},
): Promise<T> {
  const { skipAuth, headers, ...rest } = options;
  const { accessToken } = getStoredTokens();

  const buildHeaders = (token?: string | null) => ({
    'Content-Type': 'application/json',
    ...(!skipAuth && token ? { Authorization: `Bearer ${token}` } : {}),
    ...(headers ?? {}),
  });

  let response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: buildHeaders(accessToken),
  });

  if (response.status === 401 && !skipAuth) {
    const refreshed = await tryRefreshAccessToken();
    if (refreshed) {
      response = await fetch(`${API_BASE_URL}${path}`, {
        ...rest,
        headers: buildHeaders(refreshed),
      });
    }
  }

  const json = (await response.json().catch(() => ({}))) as {
    success?: boolean;
    data?: T;
    error?: { code?: string; message?: string; details?: unknown };
  };

  if (!response.ok || json.success === false) {
    throw new ApiClientError(
      json.error?.message || `Request failed with status ${response.status}`,
      response.status,
      json.error?.code,
      json.error?.details,
    );
  }

  return json.data as T;
}
