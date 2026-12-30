import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPostAuthDestination } from "@/auth/types";
import { fetchInterviewSessionDetail } from "@/services/interviewApi";

function createFakeStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
}

describe("role post-auth redirects & cross-user session access", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.stubGlobal("localStorage", createFakeStorage());
    vi.stubGlobal("sessionStorage", createFakeStorage());
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("maps each role to its own home dashboard after login/register", () => {
    expect(getPostAuthDestination("CANDIDATE")).toBe("/app");
    expect(getPostAuthDestination("HR")).toBe("/hr/dashboard");
    expect(getPostAuthDestination("ADMIN")).toBe("/admin/dashboard");
  });

  it("returns explicit 403 error when fetching another user's session result", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          detail: "Bạn không có quyền truy cập phiên phỏng vấn của người khác.",
        }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const result = await fetchInterviewSessionDetail("8227226b-b8ef-443e-9b87-7ea64fee73f2");
    expect(result.ok).toBe(false);
    expect(result.session).toBeNull();
    expect(result.status).toBe(403);
    if (!result.ok) {
      expect(result.error).toContain("không có quyền");
    }
  });

  it("returns explicit 404 error when fetching a missing session result", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: "Không tìm thấy phiên phỏng vấn." }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const result = await fetchInterviewSessionDetail("missing-session-id");
    expect(result.ok).toBe(false);
    expect(result.session).toBeNull();
    expect(result.status).toBe(404);
    if (!result.ok) {
      expect(result.error).toContain("Không tìm thấy");
    }
  });
});
