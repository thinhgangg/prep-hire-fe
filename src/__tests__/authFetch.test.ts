// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authFetch } from "../services/authFetch";
import {
  AUTH_REFRESH_TOKEN_KEY,
  AUTH_TOKEN_KEY,
  TOKEN_REFRESHED_EVENT,
  UNAUTHORIZED_EVENT,
  clearAllUserScopedCaches,
  getAuthToken,
  getRefreshToken,
  setAuthTokens,
} from "../services/authStorage";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("authFetch auto-refresh interceptor", () => {
  beforeEach(() => {
    const fakeWindow = new EventTarget();
    vi.stubGlobal("window", fakeWindow);
    vi.stubGlobal("localStorage", createMemoryStorage());
    vi.stubGlobal("sessionStorage", createMemoryStorage());
    clearAllUserScopedCaches();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearAllUserScopedCaches();
    vi.unstubAllGlobals();
  });

  it("transparently refreshes expired access token on 401 and retries request once", async () => {
    setAuthTokens("expired-access", "valid-refresh-1");

    let refreshedEventToken: string | null = null;
    const onRefreshed = (ev: Event) => {
      refreshedEventToken =
        (ev as CustomEvent<{ accessToken: string }>).detail?.accessToken ?? null;
    };
    window.addEventListener(TOKEN_REFRESHED_EVENT, onRefreshed);

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const authHeader = new Headers(init?.headers).get("Authorization");

      if (url.includes("/api/v1/auth/refresh")) {
        expect(init?.credentials).toBe("include");
        const parsedBody = JSON.parse(String(init?.body || "{}"));
        expect(parsedBody).toEqual({ refresh_token: "valid-refresh-1" });
        return new Response(
          JSON.stringify({
            access_token: "fresh-access-2",
            refresh_token: "rotated-refresh-2",
            token_type: "bearer",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (authHeader === "Bearer expired-access") {
        return new Response(JSON.stringify({ detail: "expired" }), { status: 401 });
      }
      if (authHeader === "Bearer fresh-access-2") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("unexpected", { status: 500 });
    });

    vi.stubGlobal("fetch", fetchMock);

    try {
      const res = await authFetch("http://127.0.0.1:8000/api/v1/jobs/");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(getAuthToken()).toBe("fresh-access-2");
      expect(getRefreshToken()).toBe("rotated-refresh-2");
      expect(refreshedEventToken).toBe("fresh-access-2");
    } finally {
      window.removeEventListener(TOKEN_REFRESHED_EVENT, onRefreshed);
    }
  });

  it("deduplicates concurrent 401s into a single /auth/refresh request", async () => {
    setAuthTokens("expired-access", "valid-refresh-1");
    let refreshCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const authHeader = new Headers(init?.headers).get("Authorization");

      if (url.includes("/api/v1/auth/refresh")) {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return new Response(
          JSON.stringify({
            access_token: "shared-fresh-access",
            refresh_token: "shared-fresh-refresh",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (authHeader === "Bearer expired-access") {
        return new Response(JSON.stringify({ detail: "expired" }), { status: 401 });
      }
      if (authHeader === "Bearer shared-fresh-access") {
        return new Response(JSON.stringify({ url }), { status: 200 });
      }
      return new Response("unexpected", { status: 500 });
    });

    vi.stubGlobal("fetch", fetchMock);

    const [r1, r2, r3] = await Promise.all([
      authFetch("http://127.0.0.1:8000/api/v1/jobs/"),
      authFetch("http://127.0.0.1:8000/api/v1/notifications"),
      authFetch("http://127.0.0.1:8000/api/v1/interview/sessions"),
    ]);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(200);
    expect(refreshCalls).toBe(1);
  });

  it("clears tokens and dispatches unauthorized event when refresh is rejected", async () => {
    setAuthTokens("expired-access", "revoked-refresh");
    let unauthorizedFired = false;
    const onUnauthorized = () => {
      unauthorizedFired = true;
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v1/auth/refresh")) {
        return new Response(JSON.stringify({ detail: "revoked" }), { status: 401 });
      }
      return new Response(JSON.stringify({ detail: "expired" }), { status: 401 });
    });

    vi.stubGlobal("fetch", fetchMock);

    try {
      const res = await authFetch("http://127.0.0.1:8000/api/v1/auth/me");
      expect(res.status).toBe(401);
      expect(unauthorizedFired).toBe(true);
      expect(localStorage.getItem(AUTH_TOKEN_KEY)).toBeNull();
      expect(localStorage.getItem(AUTH_REFRESH_TOKEN_KEY)).toBeNull();
      expect(sessionStorage.getItem(AUTH_TOKEN_KEY)).toBeNull();
      expect(sessionStorage.getItem(AUTH_REFRESH_TOKEN_KEY)).toBeNull();
    } finally {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    }
  });

  it("does not attempt refresh for auth lifecycle endpoints or when skipAuthRefresh is set", async () => {
    setAuthTokens("expired-access", "valid-refresh-1");
    let refreshCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v1/auth/refresh")) {
        refreshCalls += 1;
      }
      return new Response(JSON.stringify({ detail: "unauthorized" }), { status: 401 });
    });

    vi.stubGlobal("fetch", fetchMock);

    const loginRes = await authFetch("http://127.0.0.1:8000/api/v1/auth/login", {
      method: "POST",
    });
    const skippedRes = await authFetch("http://127.0.0.1:8000/api/v1/jobs/", {
      skipAuthRefresh: true,
    });

    expect(loginRes.status).toBe(401);
    expect(skippedRes.status).toBe(401);
    expect(refreshCalls).toBe(0);
  });
});
