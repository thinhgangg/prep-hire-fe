import { getAuthHeaders, notifyUnauthorized } from "./authStorage";

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_BE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

export type SessionEvidenceVideo = {
  session_id: string;
  has_video: boolean;
  storage_path?: string | null;
  signed_url?: string | null;
  mime_type?: string | null;
  size_bytes?: number | null;
  duration_sec?: number | null;
  expires_in?: number | null;
};

// In-memory local preview cache so immediately after finishing an interview,
// VideoReport can play the recorded clip even while signed URL reloads.
const localPreviewUrls = new Map<string, { url: string; durationSec: number }>();

export function setLocalSessionVideoPreview(
  sessionId: string,
  blob: Blob,
  durationSec: number,
): string {
  const prev = localPreviewUrls.get(sessionId);
  if (prev) {
    try {
      URL.revokeObjectURL(prev.url);
    } catch {}
  }
  const url = URL.createObjectURL(blob);
  localPreviewUrls.set(sessionId, { url, durationSec });
  return url;
}

export function getLocalSessionVideoPreview(
  sessionId?: string,
): { url: string; durationSec: number } | null {
  if (!sessionId || sessionId === "latest") return null;
  return localPreviewUrls.get(sessionId) || null;
}

export async function uploadSessionEvidenceVideo(
  sessionId: string,
  videoBlob: Blob,
  durationSec: number,
): Promise<SessionEvidenceVideo> {
  const form = new FormData();
  const ext = (videoBlob.type || "").includes("mp4") ? "mp4" : "webm";
  form.append("video", videoBlob, `recording.${ext}`);
  form.append("duration_sec", String(Math.max(0, Math.round(durationSec * 10) / 10)));

  const res = await fetch(
    `${API_BASE}/api/v1/evidence/sessions/${encodeURIComponent(sessionId)}/video`,
    {
      method: "POST",
      headers: getAuthHeaders(),
      body: form,
    },
  );
  if (res.status === 401) {
    notifyUnauthorized();
  }
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.detail) msg = String(data.detail);
    } catch {}
    throw new Error(msg);
  }
  return (await res.json()) as SessionEvidenceVideo;
}

export async function getSessionEvidenceVideo(
  sessionId: string,
): Promise<SessionEvidenceVideo | null> {
  if (!sessionId || sessionId === "latest") return null;
  try {
    const res = await fetch(
      `${API_BASE}/api/v1/evidence/sessions/${encodeURIComponent(sessionId)}/video`,
      { headers: getAuthHeaders() },
    );
    if (res.status === 401) {
      notifyUnauthorized();
      return null;
    }
    if (!res.ok) return null;
    return (await res.json()) as SessionEvidenceVideo;
  } catch {
    return null;
  }
}

