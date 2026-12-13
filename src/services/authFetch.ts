import {
  clearAllUserScopedCaches,
  getAuthToken,
  getRefreshToken,
  notifyTokenRefreshed,
  notifyUnauthorized,
  setAuthTokens,
} from "./authStorage";

const AUTH_API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_BE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

let refreshInFlight: Promise<string | null> | null = null;

function isAuthLifecycleUrl(input: RequestInfo | URL): boolean {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return (
    url.includes("/api/v1/auth/login") ||
    url.includes("/api/v1/auth/register") ||
    url.includes("/api/v1/auth/refresh") ||
    url.includes("/api/v1/auth/logout")
  );
}

function withBearerHeader(
  initHeaders: HeadersInit | undefined,
  token: string | null,
): Headers {
  const headers = new Headers(initHeaders || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return headers;
}

/**
 * Single-flight refresh token rotation:
 * Concurrent 401 responses share one POST /api/v1/auth/refresh request,
 * sending the HttpOnly refresh cookie (credentials: "include") plus fallback body token.
 */
export async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    const storedRefresh = getRefreshToken();
    try {
      const res = await fetch(`${AUTH_API_BASE}/api/v1/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          storedRefresh ? { refresh_token: storedRefresh } : {},
        ),
      });

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          clearAllUserScopedCaches();
          notifyUnauthorized();
        }
        return null;
      }

      const data = await res.json();
      const nextAccess =
        typeof data?.access_token === "string" ? data.access_token : null;
      const nextRefresh =
        typeof data?.refresh_token === "string" ? data.refresh_token : null;

      if (!nextAccess) {
        clearAllUserScopedCaches();
        notifyUnauthorized();
        return null;
      }

      setAuthTokens(nextAccess, nextRefresh);
      notifyTokenRefreshed(nextAccess);
      return nextAccess;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export type AuthFetchInit = RequestInit & {
  skipAuthRefresh?: boolean;
};

/**
 * Authenticated fetch wrapper with transparent single-flight 401 refresh + single retry.
 */
export async function authFetch(
  input: RequestInfo | URL,
  init: AuthFetchInit = {},
): Promise<Response> {
  const { skipAuthRefresh, headers: rawHeaders, ...rest } = init;
  const initialToken = getAuthToken();

  const firstRes = await fetch(input, {
    ...rest,
    headers: withBearerHeader(rawHeaders, initialToken),
  });

  if (
    firstRes.status !== 401 ||
    skipAuthRefresh ||
    isAuthLifecycleUrl(input)
  ) {
    return firstRes;
  }

  // If another concurrent request already rotated the token while our request was in flight,
  // try reusing the newer token or trigger a single-flight refresh.
  const latestToken = getAuthToken();
  const nextToken =
    latestToken && latestToken !== initialToken
      ? latestToken
      : await refreshAccessToken();

  if (!nextToken) {
    return firstRes;
  }

  return fetch(input, {
    ...rest,
    headers: withBearerHeader(rawHeaders, nextToken),
  });
}

