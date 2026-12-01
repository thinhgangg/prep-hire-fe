/**
 * Full-Session Video + Audio Evidence Recorder (480x360 @ 12 FPS, ~260 kbps video + 32 kbps Opus audio).
 *
 * Uses an offscreen canvas video track + Web Audio API destination node so that:
 * 1. Toggling camera OFF/ON mid-interview NEVER breaks MediaRecorder or drifts timestamps
 *    relative to ClientGazeTracker violation timestamps.
 * 2. Re-acquiring or muting/unmuting microphone stays cleanly synced in the same file.
 * 3. Total size stays compact (~2-2.5 MB/min, capped safely under Supabase 50 MB/file limit).
 * 4. WebM Duration header is patched before upload so HR seeking (timestamp - 3s) works cleanly.
 */

import { fixWebmDuration } from "@/utils/webmDurationFix";

const RECORD_WIDTH = 480;
const RECORD_HEIGHT = 360;
const RECORD_FPS = 12;
const VIDEO_BITRATE = 260_000; // ~260 kbps -> crisp 480x360 evidence at ~2 MB/min
const AUDIO_BITRATE = 32_000; // ~32 kbps Opus speech clarity
const MAX_RECORD_BYTES = 45 * 1024 * 1024; // Safety cap below 48 MB server / 50 MB Supabase cap

export type RecordedSessionVideo = {
  blob: Blob;
  durationSec: number;
  mimeType: string;
  sizeBytes: number;
};

function pickBestMimeType(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "video/webm";
  }
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return "video/webm";
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export class SessionVideoRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private totalBytes = 0;
  private startedAtMs = 0;
  private isRecording = false;
  private sessionId: string | null = null;
  private mimeType = "video/webm";

  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private drawTimer: ReturnType<typeof setInterval> | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private cameraDisabled = false;

  private audioCtx: AudioContext | null = null;
  private microphoneGain: GainNode | null = null;
  private questionSpeechMuted = false;
  private audioSource: MediaStreamAudioSourceNode | null = null;
  private combinedStream: MediaStream | null = null;

  public get active(): boolean {
    return this.isRecording;
  }

  public get activeSessionId(): string | null {
    return this.sessionId;
  }

  public start(
    sessionId: string,
    videoElement: HTMLVideoElement | null,
    mediaStream: MediaStream | null,
  ): boolean {
    if (!sessionId || typeof window === "undefined" || typeof MediaRecorder === "undefined") {
      return false;
    }
    if (this.isRecording && this.sessionId === sessionId) {
      this.videoElement = videoElement;
      this.cameraDisabled = !videoElement;
      if (mediaStream) this.attachAudioStream(mediaStream);
      return true;
    }
    this.abort();

    try {
      const canvas = document.createElement("canvas");
      canvas.width = RECORD_WIDTH;
      canvas.height = RECORD_HEIGHT;
      const ctx = canvas.getContext("2d");
      if (!ctx || typeof canvas.captureStream !== "function") {
        return false;
      }

      this.canvas = canvas;
      this.ctx = ctx;
      this.videoElement = videoElement;
      this.cameraDisabled = !videoElement;
      this.sessionId = sessionId;
      this.chunks = [];
      this.totalBytes = 0;
      this.startedAtMs = performance.now();

      // Render initial frame immediately before captureStream starts
      this.renderFrame();
      this.drawTimer = setInterval(() => this.renderFrame(), Math.round(1000 / RECORD_FPS));

      const canvasStream = canvas.captureStream(RECORD_FPS);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      // Pipe candidate microphone into a resilient AudioContext destination stream
      const AudioCtxCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxCtor) {
        try {
          const audioCtx = new AudioCtxCtor();
          const dest = audioCtx.createMediaStreamDestination();
          this.audioCtx = audioCtx;
          this.microphoneGain = audioCtx.createGain();
          this.microphoneGain.gain.value = this.questionSpeechMuted ? 0 : 1;
          this.microphoneGain.connect(dest);
          if (mediaStream) {
            this.attachAudioStream(mediaStream);
          }
          const destAudioTracks = dest.stream.getAudioTracks();
          if (destAudioTracks.length > 0) {
            tracks.push(destAudioTracks[0]);
          }
        } catch (audioErr) {
          console.warn("Evidence recorder AudioContext fallback (video-only):", audioErr);
        }
      }

      this.combinedStream = new MediaStream(tracks);
      this.mimeType = pickBestMimeType();

      const recorder = new MediaRecorder(this.combinedStream, {
        mimeType: this.mimeType,
        videoBitsPerSecond: VIDEO_BITRATE,
        audioBitsPerSecond: AUDIO_BITRATE,
      });

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (!ev.data || ev.data.size === 0) return;
        if (this.totalBytes + ev.data.size <= MAX_RECORD_BYTES) {
          this.chunks.push(ev.data);
          this.totalBytes += ev.data.size;
        }
      };

      recorder.start(2000);
      this.recorder = recorder;
      this.isRecording = true;
      return true;
    } catch (err) {
      console.warn("Could not start SessionVideoRecorder:", err);
      this.abort();
      return false;
    }
  }

  public setVideoSource(videoElement: HTMLVideoElement | null, disabled = false): void {
    this.videoElement = videoElement;
    this.cameraDisabled = disabled || !videoElement;
  }

  public attachAudioStream(stream: MediaStream | null): void {
    if (!this.audioCtx || !this.microphoneGain || !stream) return;
    const liveAudioTracks = stream
      .getAudioTracks()
      .filter((t) => t.readyState === "live");
    if (liveAudioTracks.length === 0) return;
    try {
      if (this.audioSource) {
        try {
          this.audioSource.disconnect();
        } catch {}
      }
      if (this.audioCtx.state === "suspended") {
        void this.audioCtx.resume().catch(() => {});
      }
      const audioOnly = new MediaStream([liveAudioTracks[0]]);
      const source = this.audioCtx.createMediaStreamSource(audioOnly);
      source.connect(this.microphoneGain);
      this.audioSource = source;
    } catch (err) {
      console.warn("attachAudioStream warning:", err);
    }
  }

  public setQuestionSpeechMuted(muted: boolean): void {
    this.questionSpeechMuted = muted;
    if (this.microphoneGain) this.microphoneGain.gain.value = muted ? 0 : 1;
  }

  private renderFrame(): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const vid = this.videoElement;
    const elapsedSec =
      this.startedAtMs > 0 ? (performance.now() - this.startedAtMs) / 1000 : 0;

    if (
      !this.cameraDisabled &&
      vid &&
      vid.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      vid.videoWidth > 0 &&
      vid.videoHeight > 0
    ) {
      // Letterbox-free cover crop onto 480x360 mirrored frame
      const srcRatio = vid.videoWidth / vid.videoHeight;
      const dstRatio = RECORD_WIDTH / RECORD_HEIGHT;
      let sx = 0;
      let sy = 0;
      let sw = vid.videoWidth;
      let sh = vid.videoHeight;
      if (srcRatio > dstRatio) {
        sw = vid.videoHeight * dstRatio;
        sx = (vid.videoWidth - sw) / 2;
      } else {
        sh = vid.videoWidth / dstRatio;
        sy = (vid.videoHeight - sh) / 2;
      }

      ctx.save();
      ctx.translate(RECORD_WIDTH, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(vid, sx, sy, sw, sh, 0, 0, RECORD_WIDTH, RECORD_HEIGHT);
      ctx.restore();
    } else {
      ctx.fillStyle = "#18181b";
      ctx.fillRect(0, 0, RECORD_WIDTH, RECORD_HEIGHT);
      ctx.fillStyle = "#a1a1aa";
      ctx.font = "600 15px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Camera đang tắt", RECORD_WIDTH / 2, RECORD_HEIGHT / 2 - 4);
      ctx.fillStyle = "#71717a";
      ctx.font = "500 12px monospace";
      ctx.fillText(formatClock(elapsedSec), RECORD_WIDTH / 2, RECORD_HEIGHT / 2 + 18);
    }

    // Subtle burned-in timestamp badge in bottom-right corner for indisputable audit reference
    ctx.fillStyle = "rgba(9, 9, 11, 0.62)";
    ctx.fillRect(RECORD_WIDTH - 64, RECORD_HEIGHT - 26, 56, 20);
    ctx.fillStyle = "#fafafa";
    ctx.font = "600 11px monospace";
    ctx.textAlign = "center";
    ctx.fillText(formatClock(elapsedSec), RECORD_WIDTH - 36, RECORD_HEIGHT - 12);
  }

  public async stopAndFinalize(): Promise<RecordedSessionVideo | null> {
    const rec = this.recorder;
    if (!this.isRecording || !rec) {
      this.teardownResources();
      return null;
    }

    this.isRecording = false;
    const elapsedMs = Math.max(
      0,
      this.startedAtMs > 0 ? performance.now() - this.startedAtMs : 0,
    );
    const mime = this.mimeType;

    const finalizePromise = new Promise<Blob | null>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        if (this.chunks.length === 0) {
          resolve(null);
          return;
        }
        resolve(new Blob(this.chunks, { type: mime }));
      };

      rec.onstop = done;
      rec.onerror = done;

      try {
        if (rec.state !== "inactive") {
          try {
            rec.requestData();
          } catch {}
          rec.stop();
        } else {
          done();
        }
      } catch {
        done();
      }

      // Hard fallback timeout so we never hang navigation
      setTimeout(done, 2500);
    });

    const rawBlob = await finalizePromise;
    this.teardownResources();

    if (!rawBlob || rawBlob.size < 512) {
      return null;
    }

    const fixedBlob = await fixWebmDuration(rawBlob, elapsedMs);
    return {
      blob: fixedBlob,
      durationSec: Math.round((elapsedMs / 1000) * 10) / 10,
      mimeType: (fixedBlob.type || "video/webm").split(";")[0],
      sizeBytes: fixedBlob.size,
    };
  }

  public abort(): void {
    this.isRecording = false;
    if (this.recorder && this.recorder.state !== "inactive") {
      try {
        this.recorder.stop();
      } catch {}
    }
    this.teardownResources();
  }

  private teardownResources(): void {
    if (this.drawTimer !== null) {
      clearInterval(this.drawTimer);
      this.drawTimer = null;
    }
    if (this.combinedStream) {
      this.combinedStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      this.combinedStream = null;
    }
    if (this.audioSource) {
      try {
        this.audioSource.disconnect();
      } catch {}
      this.audioSource = null;
    }
    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {}
      this.audioCtx = null;
    }
    this.microphoneGain = null;
    this.recorder = null;
    this.canvas = null;
    this.ctx = null;
    this.videoElement = null;
    this.chunks = [];
    this.totalBytes = 0;
    this.sessionId = null;
  }
}

export const sessionVideoRecorder = new SessionVideoRecorder();

