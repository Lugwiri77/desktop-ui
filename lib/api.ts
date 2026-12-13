import { invoke } from '@tauri-apps/api/core';
import API_CONFIG from './config';

const API_BASE_URL = API_CONFIG.BASE_URL || 'http://127.0.0.1:8000';

interface RefreshTokenResponse {
  access_token: string;
  refresh_token: string;
  user_id: string;
  user_role: string;
  subdomain?: string;
}

let isRefreshing = false;

/**
 * The HTTP status in a failed request's error, if one can be found. Tauri's
 * authenticated_request returns errors as strings or as objects with a message.
 */
function errorStatus(error: unknown): number | null {
  const text = typeof error === 'string' ? error : (error as any)?.message ?? String(error);
  const match = /\b(4\d\d|5\d\d)\b/.exec(text);
  return match ? Number(match[1]) : null;
}

/** A failed request: `message` is the server's own sentence, ready to show. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number | null) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Tauri's authenticated_request fails with "Request failed (400 Bad Request): {json}".
 * Screens showed that raw text; this keeps only what the server said ("The link must
 * be a full web address starting with https://").
 */
function toApiError(error: unknown): unknown {
  if (error instanceof ApiError) return error;
  const text = typeof error === 'string' ? error : (error as any)?.message;
  if (typeof text !== 'string') return error;
  const m = /^Request failed \((\d{3})[^)]*\):\s*([\s\S]*)$/.exec(text.trim());
  if (!m) return new ApiError(text, errorStatus(text));
  const status = Number(m[1]);
  let said = m[2].trim();
  try {
    const body = JSON.parse(said);
    const msg = typeof body === 'string' ? body : body?.error ?? body?.message ?? body?.detail;
    if (typeof msg === 'string' && msg) said = msg;
  } catch {
    // Plain text answer: show it as it is
  }
  if (!said || said.startsWith('<')) said = status >= 500 ? 'Something went wrong on our side. Please try again.' : `Request failed (${status})`;
  return new ApiError(said, status);
}

/** The status of an error thrown by apiRequest, if there was one. */
export function apiErrorStatus(error: unknown): number | null {
  return error instanceof ApiError ? error.status : errorStatus(error);
}

/**
 * Refusals (4xx but 401) are answers the screens expect and handle themselves: 403 (not
 * allowed here; useSupportAccess treats it as "not a support agent"), 404 (nothing there),
 * 400/409/422 (a reason to show, e.g. a bad link). Logging them as errors filled the
 * console with red lines, and in development opened Next's error overlay for them.
 */
function isExpectedRefusal(error: unknown): boolean {
  const status = errorStatus(error);
  // 400/409/422...: the server refused what was sent, with a reason the screen shows
  return status !== null && status >= 400 && status < 500 && status !== 401;
}
let refreshSubscribers: Array<(token: string | null) => void> = [];

/**
 * Subscribe to token refresh completion. Null: the refresh didn't work.
 */
function subscribeTokenRefresh(callback: (token: string | null) => void) {
  refreshSubscribers.push(callback);
}

/**
 * Tell everyone waiting how the refresh went. Always called, so nobody waits for ever.
 */
function onRefreshComplete(token: string | null) {
  refreshSubscribers.forEach(callback => callback(token));
  refreshSubscribers = [];
}

/**
 * Refresh the access token using the refresh token
 */
async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = localStorage.getItem('refresh_token');

  if (!refreshToken) {
    console.warn('No refresh token available');
    return null;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/auth/refresh_token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Type': 'desktop',
        'Authorization': `Bearer ${refreshToken}`,
      },
    });
  } catch {
    // The API can't be reached (offline, or restarting). The session is still good: keep
    // it, and let the screen say it can't connect. Signing out here was what turned a
    // short outage into a wall of 401s once the API came back.
    console.warn('Could not reach the server to refresh the session; keeping it');
    return null;
  }

  // Only the server saying no to the refresh token ends the session. A 5xx is the server's
  // problem, not the session's.
  if (response.status === 401 || response.status === 403) {
    console.warn('The session has ended; signing out');
    localStorage.clear();
    if (typeof window !== 'undefined') {
      window.location.href = '/login';
    }
    return null;
  }
  if (!response.ok) {
    console.warn('Token refresh failed with status:', response.status);
    return null;
  }

  try {
    const data: RefreshTokenResponse = await response.json();
    localStorage.setItem('auth_token', data.access_token);
    localStorage.setItem('refresh_token', data.refresh_token);
    return data.access_token;
  } catch {
    console.warn('Token refresh returned something unreadable');
    return null;
  }
}

/**
 * Make an authenticated API request to the backend with automatic token refresh
 * This automatically includes the Authorization Bearer token and X-Client-Type header
 */
export async function apiRequest<T = any>(
    endpoint: string,
    options: {
      method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
      body?: any;
      token?: string;
      skipAuth?: boolean;
      skipRefresh?: boolean;
    } = {}
): Promise<T> {
  const { method = 'GET', body, token, skipAuth = false, skipRefresh = false } = options;

  // Get token from localStorage if not provided
  let authToken = token || localStorage.getItem('auth_token');

  if (!authToken && !skipAuth) {
    throw new Error('No authentication token found');
  }

  // Offline, a write can't reach the server. Say so plainly instead of waiting for a
  // network error; reads go ahead (the cache answers them). Writes that are safe to send
  // later are queued before they get here (graphqlOrQueue in graphql.ts).
  if (typeof navigator !== 'undefined' && !navigator.onLine && isWrite(endpoint, method, body)) {
    throw new Error('You’re offline, so this wasn’t saved. Try again once you’re connected.');
  }

  // Construct full URL
  const url = endpoint.startsWith('http')
      ? endpoint
      : `${API_BASE_URL}${endpoint}`;

  // Serialize body to JSON string if provided
  const bodyString = body ? JSON.stringify(body) : undefined;

  try {
    const response = await invoke<string>('authenticated_request', {
      url,
      method,
      token: authToken || '',
      body: bodyString,
    });

    // Parse JSON response
    return JSON.parse(response) as T;
  } catch (error: any) {
    if (!isExpectedRefusal(error)) {
      console.error(`API ${method} ${endpoint} failed:`, error);
    }

    // Check if error is 401 Unauthorized and token refresh is not skipped
    // Tauri invoke errors can be strings or objects with message property
    const errorString = (typeof error === 'string' ? error : error?.message || String(error)).toLowerCase();
    const isUnauthorized = errorString.includes('401') ||
        errorString.includes('unauthorized') ||
        errorString.includes('unauthenticated') ||
        errorString.includes('revoked');

    if (isUnauthorized && !skipAuth && !skipRefresh) {
      // Try to refresh token
      if (!isRefreshing) {
        isRefreshing = true;
        const newToken = await refreshAccessToken();
        isRefreshing = false;
        onRefreshComplete(newToken);

        if (newToken) {
          // Retry the original request with new token
          try {
            const retryResponse = await invoke<string>('authenticated_request', {
              url,
              method,
              token: newToken,
              body: bodyString,
            });

            return JSON.parse(retryResponse) as T;
          } catch (retryError) {
            if (!isExpectedRefusal(retryError)) {
              console.error(`API ${method} ${endpoint} failed after refresh:`, retryError);
            }
            throw toApiError(retryError);
          }
        } else {
          throw new Error("Can't confirm your session with the server right now. Check the connection and try again.");
        }
      } else {
        // Wait for the ongoing refresh to complete
        const newToken = await new Promise<string | null>((resolve) => {
          subscribeTokenRefresh(resolve);
        });
        if (!newToken) {
          throw new Error("Can't confirm your session with the server right now. Check the connection and try again.");
        }

        // Retry with new token
        try {
          const retryResponse = await invoke<string>('authenticated_request', {
            url,
            method,
            token: newToken,
            body: bodyString,
          });

          return JSON.parse(retryResponse) as T;
        } catch (retryError) {
          if (!isExpectedRefusal(retryError)) {
            console.error(`API ${method} ${endpoint} failed after refresh:`, retryError);
          }
          throw toApiError(retryError);
        }
      }
    }

    throw toApiError(error);
  }
}

/** Anything but a read: a non-GET request, or a GraphQL mutation. */
function isWrite(endpoint: string, method: string, body: any): boolean {
  if (method === 'GET') return false;
  if (endpoint.endsWith('/graphql') && typeof body?.query === 'string') {
    return /^\s*mutation\b/.test(body.query);
  }
  return true;
}

/**
 * Logout and clear all stored tokens
 */
export async function logout(): Promise<void> {
  const token = localStorage.getItem('auth_token');

  if (token) {
    try {
      await invoke('logout_user', { token });
    } catch (error) {
      console.error('Logout request failed:', error);
      // Continue with local cleanup even if server request fails
    }
  }

  // Forget everything this person left on the machine: tokens, their profile (role,
  // organisation, department), the saved query cache with their organisation's data,
  // and any queued offline changes. Removing four keys used to leave the rest for the
  // next person to sign in here. Only device settings that aren't anyone's data stay.
  const keep = DEVICE_KEYS.map((key) => [key, localStorage.getItem(key)] as const);
  localStorage.clear();
  for (const [key, value] of keep) {
    if (value !== null) localStorage.setItem(key, value);
  }
}

/** localStorage keys that describe this computer, not the person, so sign-out keeps them. */
const DEVICE_KEYS = ['kastaem.lastGate'];

/**
 * Check if user is authenticated
 */
export function isAuthenticated(): boolean {
  return !!localStorage.getItem('auth_token');
}

/**
 * Get stored authentication token
 */
export function getAuthToken(): string | null {
  return localStorage.getItem('auth_token');
}

/**
 * Get stored refresh token
 */
export function getRefreshToken(): string | null {
  return localStorage.getItem('refresh_token');
}

/**
 * GET request helper
 */
export async function get<T = any>(endpoint: string, options?: Omit<Parameters<typeof apiRequest>[1], 'method'>): Promise<T> {
  return apiRequest<T>(endpoint, { ...options, method: 'GET' });
}

/**
 * POST request helper
 */
export async function post<T = any>(endpoint: string, body?: any, options?: Omit<Parameters<typeof apiRequest>[1], 'method' | 'body'>): Promise<T> {
  return apiRequest<T>(endpoint, { ...options, method: 'POST', body });
}

/**
 * PUT request helper
 */
export async function put<T = any>(endpoint: string, body?: any, options?: Omit<Parameters<typeof apiRequest>[1], 'method' | 'body'>): Promise<T> {
  return apiRequest<T>(endpoint, { ...options, method: 'PUT', body });
}

/**
 * PATCH request helper
 */
export async function patch<T = any>(endpoint: string, body?: any, options?: Omit<Parameters<typeof apiRequest>[1], 'method' | 'body'>): Promise<T> {
  return apiRequest<T>(endpoint, { ...options, method: 'PATCH', body });
}

/**
 * DELETE request helper
 */
export async function del<T = any>(endpoint: string, options?: Omit<Parameters<typeof apiRequest>[1], 'method'>): Promise<T> {
  return apiRequest<T>(endpoint, { ...options, method: 'DELETE' });
}