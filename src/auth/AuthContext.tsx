import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { AuthUser, UserRole } from "./types";
import {
  AUTH_ROLE_KEY,
  AUTH_TOKEN_KEY,
  AUTH_USER_KEY,
  TOKEN_REFRESHED_EVENT,
  UNAUTHORIZED_EVENT,
  clearAllUserScopedCaches,
  getAuthToken,
  getRefreshToken,
  notifyTokenRefreshed,
  setAuthTokens,
} from "../services/authStorage";
import { authFetch } from "../services/authFetch";
import { invalidateSessionsCache } from "../services/interviewApi";
import { invalidateJobOptionsCache } from "../services/jobApi";
import { ApiHttpError, formatFriendlyHttpError } from "../utils/uiLabels";

const NETWORK_UNAVAILABLE_MSG =
  "Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.";

async function safeRequest(
  fetcher: typeof fetch,
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  try {
    return await fetcher(input, init);
  } catch {
    throw new ApiHttpError(NETWORK_UNAVAILABLE_MSG, 0);
  }
}

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_BE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

type AuthContextValue = {
  user: AuthUser | null;
  authLoading: boolean;
  login: (username: string, password: string) => Promise<AuthUser>;
  register: (
    email: string,
    password: string,
    name?: string,
  ) => Promise<AuthUser>;
  updateProfile: (data: {
    name?: string;
    phone?: string;
    current_role?: string;
    location?: string;
    email?: string;
  }) => Promise<AuthUser>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<void>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function loadInitialUser(): AuthUser | null {
  try {
    const token = getAuthToken();
    // Never restore an unauthenticated cached user without a real JWT token
    if (!token || token.startsWith("mock-token-")) {
      return null;
    }
    const stored =
      sessionStorage.getItem(AUTH_USER_KEY) ||
      localStorage.getItem(AUTH_USER_KEY);
    if (!stored) return null;
    const parsed = JSON.parse(stored) as AuthUser;
    return { ...parsed, token };
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(loadInitialUser);
  const [authLoading, setAuthLoading] = useState<boolean>(() => {
    const token = getAuthToken();
    const refreshToken = getRefreshToken();
    if (token && token.startsWith("mock-token-")) return false;
    return Boolean((token || refreshToken) && !loadInitialUser());
  });

  const saveUser = useCallback((u: AuthUser | null) => {
    setUser(u);
    if (u) {
      sessionStorage.setItem(AUTH_USER_KEY, JSON.stringify(u));
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(u));
      sessionStorage.setItem(AUTH_ROLE_KEY, u.role);
      localStorage.setItem(AUTH_ROLE_KEY, u.role);
      const uidStr =
        u.user_id_num !== undefined ? String(u.user_id_num) : u.id;
      sessionStorage.setItem("current_user_id", uidStr);
      localStorage.setItem("current_user_id", uidStr);
      sessionStorage.setItem("current_user_name", u.name);
      localStorage.setItem("current_user_name", u.name);
      if (u.token) {
        sessionStorage.setItem(AUTH_TOKEN_KEY, u.token);
        localStorage.setItem(AUTH_TOKEN_KEY, u.token);
      }
    } else {
      clearAllUserScopedCaches();
      invalidateSessionsCache();
      invalidateJobOptionsCache();
    }
  }, []);

  const logout = useCallback(() => {
    const refreshToken = getRefreshToken();
    void fetch(`${API_BASE}/api/v1/auth/logout`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(refreshToken ? { refresh_token: refreshToken } : {}),
    }).catch(() => {});
    saveUser(null);
  }, [saveUser]);

  // Listen for global 401 unauthorized and silent token-refresh events from any API client
  useEffect(() => {
    const onUnauthorized = () => {
      saveUser(null);
    };
    const onTokenRefreshed = (ev: Event) => {
      const nextToken = (ev as CustomEvent<{ accessToken?: string }>).detail
        ?.accessToken;
      if (!nextToken) return;
      setUser((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, token: nextToken };
        try {
          sessionStorage.setItem(AUTH_USER_KEY, JSON.stringify(updated));
          localStorage.setItem(AUTH_USER_KEY, JSON.stringify(updated));
        } catch {}
        return updated;
      });
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    window.addEventListener(TOKEN_REFRESHED_EVENT, onTokenRefreshed);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
      window.removeEventListener(TOKEN_REFRESHED_EVENT, onTokenRefreshed);
    };
  }, [saveUser]);

  // Verify stored JWT on app mount (auto-refreshes transparently if access token expired)
  useEffect(() => {
    const token = getAuthToken();
    const refreshToken = getRefreshToken();
    if (!token && !refreshToken) {
      setAuthLoading(false);
      return;
    }
    if (token && token.startsWith("mock-token-")) {
      saveUser(null);
      setAuthLoading(false);
      return;
    }

    let cancelled = false;
    authFetch(`${API_BASE}/api/v1/auth/me`)
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 401 || res.status === 403) {
          saveUser(null);
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data) return;
        const activeToken = getAuthToken() || token || undefined;
        const verifiedUser: AuthUser = {
          id: data.id,
          user_id_num: data.user_id_num,
          username: data.username,
          name: data.name,
          email: data.email,
          role: data.role as UserRole,
          token: activeToken,
          avatar: data.avatar,
          phone: data.phone,
          current_role: data.current_role,
          location: data.location,
        };
        saveUser(verifiedUser);
      })
      .catch(() => {
        // Keep existing cached session on transient network error
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [saveUser]);

  const login = async (
    username: string,
    password: string,
  ): Promise<AuthUser> => {
    const trimmedUser = username.trim();
    const res = await safeRequest(fetch, `${API_BASE}/api/v1/auth/login`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: trimmedUser, password }),
    });

    if (!res.ok) {
      let detail: string | null = null;
      try {
        const err = await res.json();
        if (err?.detail) detail = String(err.detail);
      } catch {}
      throw new ApiHttpError(
        formatFriendlyHttpError(
          res.status,
          detail || (res.status < 500 ? "Tên đăng nhập hoặc mật khẩu không chính xác." : null),
        ),
        res.status,
      );
    }

    const data = await res.json();
    // Clear any leftover caches from a previous user before storing new session
    clearAllUserScopedCaches();
    invalidateSessionsCache();
    invalidateJobOptionsCache();
    setAuthTokens(data.access_token, data.refresh_token);

    const authUser: AuthUser = {
      id: data.user.id,
      user_id_num: data.user.user_id_num,
      username: data.user.username,
      name: data.user.name,
      email: data.user.email,
      role: data.user.role as UserRole,
      token: data.access_token,
      avatar: data.user.avatar,
      phone: data.user.phone,
      current_role: data.user.current_role,
      location: data.user.location,
    };
    saveUser(authUser);
    return authUser;
  };

  const register = async (
    email: string,
    password: string,
    name?: string,
  ): Promise<AuthUser> => {
    const trimmedEmail = email.trim();
    const res = await safeRequest(fetch, `${API_BASE}/api/v1/auth/register`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: trimmedEmail,
        password,
        name: name?.trim() || undefined,
      }),
    });

    if (!res.ok) {
      let detail: string | null = null;
      try {
        const err = await res.json();
        if (err?.detail) detail = String(err.detail);
      } catch {}
      throw new ApiHttpError(
        formatFriendlyHttpError(
          res.status,
          detail || (res.status < 500 ? "Không thể tạo tài khoản. Vui lòng kiểm tra lại thông tin." : null),
        ),
        res.status,
      );
    }

    const data = await res.json();
    clearAllUserScopedCaches();
    invalidateSessionsCache();
    invalidateJobOptionsCache();
    setAuthTokens(data.access_token, data.refresh_token);

    const authUser: AuthUser = {
      id: data.user.id,
      user_id_num: data.user.user_id_num,
      username: data.user.username,
      name: data.user.name,
      email: data.user.email,
      role: data.user.role as UserRole,
      token: data.access_token,
      avatar: data.user.avatar,
      phone: data.user.phone,
      current_role: data.user.current_role,
      location: data.user.location,
    };
    saveUser(authUser);
    return authUser;
  };

  const updateProfile = async (data: {
    name?: string;
    phone?: string;
    current_role?: string;
    location?: string;
    email?: string;
  }): Promise<AuthUser> => {
    const res = await safeRequest(authFetch, `${API_BASE}/api/v1/auth/profile`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });

    if (res.status === 401) {
      saveUser(null);
      throw new ApiHttpError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
    }

    if (!res.ok) {
      let detail: string | null = null;
      try {
        const err = await res.json();
        if (err?.detail) detail = String(err.detail);
      } catch {}
      throw new ApiHttpError(formatFriendlyHttpError(res.status, detail), res.status);
    }

    const updatedUser = await res.json();
    const activeToken = getAuthToken() || user?.token || undefined;
    const authUser: AuthUser = {
      id: updatedUser.id,
      user_id_num: updatedUser.user_id_num,
      username: updatedUser.username,
      name: updatedUser.name,
      email: updatedUser.email,
      role: updatedUser.role as UserRole,
      token: activeToken,
      avatar: updatedUser.avatar,
      phone: updatedUser.phone,
      current_role: updatedUser.current_role,
      location: updatedUser.location,
    };
    saveUser(authUser);
    return authUser;
  };

  const changePassword = async (
    currentPassword: string,
    newPassword: string,
  ): Promise<void> => {
    const res = await safeRequest(authFetch, `${API_BASE}/api/v1/auth/change-password`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    });

    if (res.status === 401) {
      saveUser(null);
      throw new ApiHttpError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
    }

    if (!res.ok) {
      let detail: string | null = null;
      try {
        const err = await res.json();
        if (err?.detail) detail = String(err.detail);
      } catch {}
      throw new ApiHttpError(formatFriendlyHttpError(res.status, detail), res.status);
    }

    try {
      const body = await res.json();
      if (body?.access_token) {
        setAuthTokens(body.access_token, body.refresh_token);
        notifyTokenRefreshed(body.access_token);
      }
    } catch {}
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        login,
        register,
        updateProfile,
        changePassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
