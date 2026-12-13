import { authFetch } from "./authFetch";
import { notifyUnauthorized } from "./authStorage";
import { isAsrHallucination } from "../utils/aiEvaluation";
import { formatFriendlyHttpError } from "../utils/uiLabels";

export function getSttApiBase(): string {
  const custom =
    typeof window !== "undefined"
      ? localStorage.getItem("colab_stt_url") ||
        sessionStorage.getItem("colab_stt_url")
      : null;
  if (custom && custom.trim()) {
    return custom.trim().replace(/\/$/, "");
  }
  return (
    import.meta.env.VITE_BE_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    "http://127.0.0.1:8000"
  ).replace(/\/$/, "");
}

export function setCustomSttUrl(url: string) {
  if (typeof window === "undefined") return;
  if (url && url.trim()) {
    localStorage.setItem("colab_stt_url", url.trim().replace(/\/$/, ""));
  } else {
    localStorage.removeItem("colab_stt_url");
  }
}

export async function checkSttHealth(): Promise<{
  ok: boolean;
  model?: string;
  device?: string;
  url: string;
}> {
  const base = getSttApiBase();
  try {
    const res = await fetch(`${base}/health`, {
      headers: { "ngrok-skip-browser-warning": "true" },
      signal: AbortSignal.timeout(3500),
    });
    if (res.ok) {
      const data = await res.json();
      return {
        ok: true,
        model: data.model || "small",
        device: data.device || "cpu",
        url: base,
      };
    }
  } catch {}
  return { ok: false, url: base };
}

export type TranscriptEdit = {
  start: number;
  end: number;
  before: string;
  after: string;
  method: string;
  evidence: string;
};

export type TranscriptResult = {
  raw_transcript: string;
  corrected_transcript: string;
  segments: { start: number; end: number; text: string }[];
  edits: TranscriptEdit[];
  needs_review: boolean;
  no_speech?: boolean;
  hallucination_filtered?: boolean;
  language: string;
  language_probability?: number | null;
  latency_ms: number;
  inference_ms?: number;
  correction_ms?: number;
  model: string;
};

export const STT_NO_ANSWER_MESSAGE =
  'Chưa nhận diện được giọng nói rõ ràng. Bạn có thể nhấn "Bắt đầu trả lời" để nói lại hoặc gõ văn bản.';

function usableVoiceTranscript(text?: string): string {
  const transcript = text?.trim() || "";
  return /[\p{L}\p{N}]/u.test(transcript) && !isAsrHallucination(transcript)
    ? transcript
    : "";
}

export function getSttAnswer(result: TranscriptResult | null): string {
  if (!result || result.no_speech || result.hallucination_filtered) return "";
  const raw = usableVoiceTranscript(result.raw_transcript);
  if (!raw) return "";
  const corrected = usableVoiceTranscript(result.corrected_transcript);
  if (!corrected || !result.edits?.length) return raw;

  // The verified edit offsets describe Unicode code points in the original transcript.
  const original = Array.from(result.raw_transcript);
  const parts: string[] = [];
  let cursor = 0;
  for (const edit of result.edits) {
    const { start, end, before, after, method } = edit;
    if (
      method !== "exact_verified_alias" ||
      !Number.isInteger(start) || !Number.isInteger(end) ||
      start < cursor || end <= start || end > original.length ||
      original.slice(start, end).join("") !== before
    ) {
      return raw;
    }
    parts.push(original.slice(cursor, start).join(""), after);
    cursor = end;
  }
  parts.push(original.slice(cursor).join(""));
  return parts.join("").trim() === corrected ? corrected : raw;
}

export type SttJob = {
  id: string;
  interview_id: string;
  question_id: string;
  status: "queued" | "processing" | "completed" | "failed";
  stage: string;
  progress: number;
  result: TranscriptResult | null;
  error: string | null;
};

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.status === 401) {
    notifyUnauthorized();
  }
  if (response.ok) return response.json() as Promise<T>;
  let detail: string | null = null;
  try {
    const body = await response.json();
    detail = typeof body.detail === "string" ? body.detail : null;
  } catch {}
  throw new Error(formatFriendlyHttpError(response.status, detail));
}

export async function createSttJob(
  audio: Blob,
  interviewId = "session",
  questionId = "question-04",
): Promise<SttJob> {
  const base = getSttApiBase();
  const form = new FormData();
  const extension = audio.type.includes("ogg")
    ? "ogg"
    : audio.type.includes("mp4")
      ? "m4a"
      : "webm";
  form.append("audio", audio, `answer.${extension}`);
  form.append("interview_id", interviewId);
  form.append("question_id", questionId);
  const response = await authFetch(`${base}/api/v1/stt/jobs`, {
    method: "POST",
    headers: { "ngrok-skip-browser-warning": "true" },
    body: form,
  });
  return parseResponse<SttJob>(response);
}

export async function getSttJob(jobId: string): Promise<SttJob> {
  const base = getSttApiBase();
  const response = await authFetch(`${base}/api/v1/stt/jobs/${jobId}`, {
    headers: { "ngrok-skip-browser-warning": "true" },
  });
  return parseResponse<SttJob>(response);
}

export const STT_JOB_STORAGE_KEY = "prephire-stt-job-id";
