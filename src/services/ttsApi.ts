import { authFetch } from "./authFetch";
import { notifyUnauthorized } from "./authStorage";
import { formatFriendlyHttpError } from "../utils/uiLabels";

const TTS_API_BASE = (
  import.meta.env.VITE_BE_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

let activeAudio: HTMLAudioElement | null = null;
let activeUrl: string | null = null;
let activeController: AbortController | null = null;
let quietAfter = 0;
const SPEAKER_DRAIN_MS = 300;

export function stopQuestionSpeech() {
  activeController?.abort();
  activeController = null;
  if (activeAudio) {
    activeAudio.muted = true;
    activeAudio.pause();
    activeAudio.src = "";
    activeAudio = null;
    quietAfter = performance.now() + SPEAKER_DRAIN_MS;
  }
  if (activeUrl) {
    URL.revokeObjectURL(activeUrl);
    activeUrl = null;
  }
}

export async function waitForQuestionSpeechSilence(): Promise<void> {
  const remaining = Math.ceil(quietAfter - performance.now());
  if (remaining > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, remaining));
  }
}

export async function speakQuestion(
  text: string,
  onEnded?: () => void,
): Promise<void> {
  stopQuestionSpeech();
  const normalized = text.replace(/[`*_#>]/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized) return;

  const controller = new AbortController();
  activeController = controller;
  const response = await authFetch(`${TTS_API_BASE}/api/v1/tts/speech`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: normalized }),
    signal: controller.signal,
  });
  if (response.status === 401) {
    notifyUnauthorized();
  }
  if (!response.ok) {
    let detail: string | null = null;
    try {
      const body = await response.json();
      detail = typeof body.detail === "string" ? body.detail : null;
    } catch {}
    throw new Error(formatFriendlyHttpError(response.status, detail));
  }

  const blob = await response.blob();
  if (controller.signal.aborted) return;
  activeUrl = URL.createObjectURL(blob);
  const audio = new Audio(activeUrl);
  activeAudio = audio;
  const finish = () => {
    if (activeAudio !== audio) return;
    stopQuestionSpeech();
    onEnded?.();
  };
  audio.addEventListener("ended", finish, { once: true });
  audio.addEventListener("error", finish, { once: true });
  try {
    await audio.play();
  } catch (error) {
    if (activeAudio === audio) stopQuestionSpeech();
    throw error;
  }
}
