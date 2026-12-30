import { authFetch } from "./authFetch";
import { notifyUnauthorized } from "./authStorage";
import { formatFriendlyHttpError } from "../utils/uiLabels";

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_BE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

export type SessionViolationClip = {
  clip_id: string;
  clip_path: string;
  signed_url?: string | null;
  mime_type?: string | null;
  size_bytes?: number | null;
  duration_sec?: number | null;
  thumbnail_path?: string | null;
  thumbnail_signed_url?: string | null;
  expires_in?: number | null;
};

export type SessionEvidenceVideo = {
  session_id: string;
  has_video: boolean;
  storage_path?: string | null;
  signed_url?: string | null;
  mime_type?: string | null;
  size_bytes?: number | null;
  duration_sec?: number | null;
  expires_in?: number | null;
  has_clips?: boolean;
  clips?: SessionViolationClip[];
};

// In-memory local preview caches so immediately after finishing an interview,
// VideoReport can play recorded violation clips (or legacy full video) while signed URLs load.
const localPreviewUrls = new Map<string, { url: string; durationSec: number }>();
const localClipPreviews = new Map<string, Map<string, SessionViolationClip>>();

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

export function setLocalViolationClipPreview(
  sessionId: string,
  clipId: string,
  clipBlob: Blob,
  thumbnailBlob: Blob | null,
  durationSec: number,
  clipPath?: string,
  thumbnailPath?: string | null,
): SessionViolationClip {
  let map = localClipPreviews.get(sessionId);
  if (!map) {
    map = new Map<string, SessionViolationClip>();
    localClipPreviews.set(sessionId, map);
  }
  const existing = map.get(clipId);
  if (existing?.signed_url?.startsWith("blob:")) {
    try {
      URL.revokeObjectURL(existing.signed_url);
    } catch {}
  }
  if (existing?.thumbnail_signed_url?.startsWith("blob:")) {
    try {
      URL.revokeObjectURL(existing.thumbnail_signed_url);
    } catch {}
  }

  const entry: SessionViolationClip = {
    clip_id: clipId,
    clip_path: clipPath || `sessions/${sessionId}/clips/${clipId}.webm`,
    signed_url: URL.createObjectURL(clipBlob),
    mime_type: (clipBlob.type || "video/webm").split(";")[0],
    size_bytes: clipBlob.size,
    duration_sec: durationSec,
    thumbnail_path: thumbnailPath ?? null,
    thumbnail_signed_url: thumbnailBlob ? URL.createObjectURL(thumbnailBlob) : null,
  };
  map.set(clipId, entry);
  return entry;
}

export function getLocalViolationClipPreviews(
  sessionId?: string,
): SessionViolationClip[] {
  if (!sessionId || sessionId === "latest") return [];
  const map = localClipPreviews.get(sessionId);
  return map ? Array.from(map.values()) : [];
}

export async function uploadViolationClip(
  sessionId: string,
  clipId: string,
  clipBlob: Blob,
  durationSec: number,
  thumbnailBlob?: Blob | null,
): Promise<SessionViolationClip> {
  const form = new FormData();
  const ext = (clipBlob.type || "").includes("mp4") ? "mp4" : "webm";
  form.append("clip", clipBlob, `${clipId}.${ext}`);
  form.append(
    "duration_sec",
    String(Math.max(0, Math.round(durationSec * 10) / 10)),
  );
  if (thumbnailBlob && thumbnailBlob.size > 0) {
    form.append("thumbnail", thumbnailBlob, `${clipId}.jpg`);
  }

  const res = await authFetch(
    `${API_BASE}/api/v1/evidence/sessions/${encodeURIComponent(sessionId)}/clips/${encodeURIComponent(clipId)}`,
    {
      method: "POST",
      body: form,
    },
  );
  if (res.status === 401) {
    notifyUnauthorized();
  }
  if (!res.ok) {
    let detail: string | null = null;
    try {
      const data = await res.json();
      if (data?.detail) detail = String(data.detail);
    } catch {}
    throw new Error(formatFriendlyHttpError(res.status, detail));
  }
  return (await res.json()) as SessionViolationClip;
}

export async function uploadSessionEvidenceVideo(
  sessionId: string,
  videoBlob: Blob,
  durationSec: number,
): Promise<SessionEvidenceVideo> {
  const form = new FormData();
  const ext = (videoBlob.type || "").includes("mp4") ? "mp4" : "webm";
  form.append("video", videoBlob, `recording.${ext}`);
  form.append(
    "duration_sec",
    String(Math.max(0, Math.round(durationSec * 10) / 10)),
  );

  const res = await authFetch(
    `${API_BASE}/api/v1/evidence/sessions/${encodeURIComponent(sessionId)}/video`,
    {
      method: "POST",
      body: form,
    },
  );
  if (res.status === 401) {
    notifyUnauthorized();
  }
  if (!res.ok) {
    let detail: string | null = null;
    try {
      const data = await res.json();
      if (data?.detail) detail = String(data.detail);
    } catch {}
    throw new Error(formatFriendlyHttpError(res.status, detail));
  }
  return (await res.json()) as SessionEvidenceVideo;
}

export async function getSessionEvidenceVideo(
  sessionId: string,
): Promise<SessionEvidenceVideo | null> {
  if (!sessionId || sessionId === "latest") return null;
  try {
    const res = await authFetch(
      `${API_BASE}/api/v1/evidence/sessions/${encodeURIComponent(sessionId)}/video`,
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
