import { authFetch } from "./authFetch";
import { notifyUnauthorized } from "./authStorage";
import { formatFriendlyHttpError } from "../utils/uiLabels";
import type { UserRole } from "../auth/types";

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_BE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

export type AdminUserRecord = {
  id: string;
  user_id_num: number;
  username: string;
  name: string;
  email: string;
  role: UserRole;
  is_active?: boolean;
  phone?: string | null;
  current_role?: string | null;
  location?: string | null;
  created_at?: string | null;
};

export type NotificationRecord = {
  id: number;
  title: string;
  message: string;
  category: string;
  link?: string | null;
  is_read: boolean;
  created_at: string;
};

async function parseJson<T>(res: Response): Promise<T> {
  if (res.status === 401) notifyUnauthorized();
  if (res.ok) return res.json() as Promise<T>;
  let detail: string | null = null;
  try {
    const body = await res.json();
    if (body.detail) detail = String(body.detail);
  } catch {}
  throw new Error(formatFriendlyHttpError(res.status, detail));
}

export type AdminUserSortOption =
  | "newest"
  | "oldest"
  | "name_asc"
  | "name_desc"
  | "role";

export async function listAdminUsers(params?: {
  role?: string;
  search?: string;
  sort_by?: AdminUserSortOption;
  limit?: number;
}): Promise<{ total: number; users: AdminUserRecord[] }> {
  const qs = new URLSearchParams();
  if (params?.role) qs.set("role", params.role);
  if (params?.search) qs.set("search", params.search);
  if (params?.sort_by) qs.set("sort_by", params.sort_by);
  if (params?.limit) qs.set("limit", String(params.limit));
  const query = qs.toString() ? `?${qs.toString()}` : "";
  const res = await authFetch(`${API_BASE}/api/v1/auth/users${query}`);
  return parseJson<{ total: number; users: AdminUserRecord[] }>(res);
}

export async function updateAdminUserRole(
  userId: number,
  role: UserRole,
): Promise<AdminUserRecord> {
  const res = await authFetch(`${API_BASE}/api/v1/auth/users/${userId}/role`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
  return parseJson<AdminUserRecord>(res);
}

export async function updateAdminUserStatus(
  userId: number,
  is_active: boolean,
): Promise<AdminUserRecord> {
  const res = await authFetch(`${API_BASE}/api/v1/auth/users/${userId}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ is_active }),
  });
  return parseJson<AdminUserRecord>(res);
}

export async function updateAdminUser(
  userId: number,
  payload: {
    name?: string;
    email?: string;
    phone?: string;
    current_role?: string;
    location?: string;
    role?: UserRole;
  },
): Promise<AdminUserRecord> {
  const res = await authFetch(`${API_BASE}/api/v1/auth/users/${userId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJson<AdminUserRecord>(res);
}

export async function resetAdminUserPassword(
  userId: number,
  newPassword: string,
): Promise<{ status: string; user_id: number; message: string }> {
  const res = await authFetch(
    `${API_BASE}/api/v1/auth/users/${userId}/reset-password`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ new_password: newPassword }),
    },
  );
  return parseJson<{ status: string; user_id: number; message: string }>(res);
}

export async function createAdminUser(payload: {
  email: string;
  password: string;
  name: string;
  role: UserRole;
}): Promise<AdminUserRecord> {
  const res = await authFetch(`${API_BASE}/api/v1/auth/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJson<AdminUserRecord>(res);
}

export async function deleteAdminUser(userId: number): Promise<void> {
  const res = await authFetch(`${API_BASE}/api/v1/auth/users/${userId}`, {
    method: "DELETE",
  });
  await parseJson<{ status: string; user_id: number }>(res);
}

export async function listNotifications(): Promise<{
  unread_count: number;
  items: NotificationRecord[];
}> {
  try {
    const res = await authFetch(`${API_BASE}/api/v1/notifications`);
    if (res.status === 401) {
      notifyUnauthorized();
      return { unread_count: 0, items: [] };
    }
    if (!res.ok) return { unread_count: 0, items: [] };
    return (await res.json()) as {
      unread_count: number;
      items: NotificationRecord[];
    };
  } catch {
    return { unread_count: 0, items: [] };
  }
}

export async function createNotification(payload: {
  user_id?: number;
  title: string;
  message: string;
  category?: string;
  link?: string;
}): Promise<NotificationRecord | null> {
  try {
    const res = await authFetch(`${API_BASE}/api/v1/notifications`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return (await res.json()) as NotificationRecord;
  } catch {
    return null;
  }
}

export async function markNotificationRead(id: number): Promise<void> {
  await authFetch(`${API_BASE}/api/v1/notifications/${id}/read`, {
    method: "POST",
  }).catch(() => {});
}

export async function markAllNotificationsRead(): Promise<void> {
  await authFetch(`${API_BASE}/api/v1/notifications/read-all`, {
    method: "POST",
  }).catch(() => {});
}

export type SystemHealthResponse = {
  checked_at: string;
  env: string;
  backend: { status: string };
  database: {
    status: string;
    latency_ms: number | null;
    users?: { total: number; admin: number; hr: number; candidate: number };
    error?: string;
  };
  ai_service: {
    status: string;
    url: string;
    latency_ms: number | null;
    http_status?: number;
    error?: string;
  };
  stt: {
    status: string;
    model_loaded: boolean;
    model_size: string;
    device?: string;
  };
  tts: {
    status: string;
    cached_clips: number;
  };
};

export async function fetchSystemHealth(): Promise<SystemHealthResponse> {
  const res = await authFetch(`${API_BASE}/api/v1/auth/system-health`);
  return parseJson<SystemHealthResponse>(res);
}

