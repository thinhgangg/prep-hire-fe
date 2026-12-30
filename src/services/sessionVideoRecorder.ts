/**
 * Ring-Buffer Violation Clip Recorder (480x360 @ 12 FPS, ~260 kbps video + 32 kbps Opus audio).
 *
 * Architecture:
 * 1. Maintains 2 overlapping MediaRecorder ring slots (rotated every 4s) on a single resilient
 *    offscreen canvas + Web Audio destination stream. Idle RAM stays < ~500 KB even for 1-2h interviews.
 * 2. Every ring slot begins with its own valid WebM EBML header + keyframe, avoiding corrupted slices.
 * 3. When ClientGazeTracker confirms a violation, the slot holding ~3-5s pre-roll before violation
 *    start is promoted and frozen for that event, accompanied by 1 tiny JPEG preview thumbnail (~8 KB).
 * 4. After the violation ends, recording continues for 3s post-roll (hard-capped at 16s total -> ~400-600 KB),
 *    patches the WebM duration header, and invokes `onClipReady` for immediate background upload.
 */

import { fixWebmDuration } from "@/utils/webmDurationFix";

const RECORD_WIDTH = 480;
const RECORD_HEIGHT = 360;
const RECORD_FPS = 12;
const VIDEO_BITRATE = 260_000; // ~260 kbps -> crisp 480x360 clip (~36 KB/sec)
const AUDIO_BITRATE = 32_000; // ~32 kbps Opus speech clarity

const THUMB_WIDTH = 200;
const THUMB_HEIGHT = 150;
const THUMB_QUALITY = 0.55;

export const RING_OVERLAP_SEC = 4;
export const PRE_ROLL_TARGET_SEC = 3;
export const POST_ROLL_SEC = 3;
export const MAX_CLIP_DURATION_SEC = 16;
export const MAX_CLIPS_PER_SESSION = 12;
const MAX_CLIP_BYTES = 6 * 1024 * 1024; // Safety cap below 8 MB server clip cap
const FINALIZE_UPLOAD_TIMEOUT_MS = 12_000;

export type RecordedViolationClip = {
  sessionId: string;
  clipId: string;
  blob: Blob;
  thumbnailBlob: Blob | null;
  durationSec: number;
  mimeType: string;
  sizeBytes: number;
};

type RingSlot = {
  recorder: MediaRecorder;
  chunks: Blob[];
  totalBytes: number;
  startedAtMs: number;
  mimeType: string;
  discarded: boolean;
};

type ActiveViolationCapture = {
  eventId: string;
  sessionId: string;
  slot: RingSlot;
  thumbnailPromise: Promise<Blob | null>;
  postRollTimer: ReturnType<typeof setTimeout> | null;
  hardCapTimer: ReturnType<typeof setTimeout> | null;
  finalized: boolean;
  finalizePromise: Promise<RecordedViolationClip | null> | null;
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

function captureCanvasThumbnailBlob(sourceCanvas: HTMLCanvasElement | null): Promise<Blob | null> {
  if (!sourceCanvas || typeof document === "undefined") {
    return Promise.resolve(null);
  }
  try {
    const thumb = document.createElement("canvas");
    thumb.width = THUMB_WIDTH;
    thumb.height = THUMB_HEIGHT;
    const ctx = thumb.getContext("2d");
    if (!ctx) return Promise.resolve(null);
    ctx.drawImage(sourceCanvas, 0, 0, THUMB_WIDTH, THUMB_HEIGHT);

    if (typeof thumb.toBlob === "function") {
      return new Promise<Blob | null>((resolve) => {
        try {
          thumb.toBlob(
            (blob) => resolve(blob && blob.size > 0 ? blob : null),
            "image/jpeg",
            THUMB_QUALITY,
          );
        } catch {
          resolve(null);
        }
      });
    }
    return Promise.resolve(null);
  } catch {
    return Promise.resolve(null);
  }
}

export class SessionVideoRecorder {
  private isRecording = false;
  private sessionId: string | null = null;
  private sessionStartedAtMs = 0;
  private mimeType = "video/webm";

  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private drawTimer: ReturnType<typeof setInterval> | null = null;
  private ringTimer: ReturnType<typeof setInterval> | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private cameraDisabled = false;

  private audioCtx: AudioContext | null = null;
  private microphoneGain: GainNode | null = null;
  private questionSpeechMuted = false;
  private audioSource: MediaStreamAudioSourceNode | null = null;
  private combinedStream: MediaStream | null = null;

  private ringSlots: RingSlot[] = [];
  private activeCaptures = new Map<string, ActiveViolationCapture>();
  private completedClips: RecordedViolationClip[] = [];
  private pendingTasks = new Set<Promise<unknown>>();
  private clipCount = 0;

  public onClipReady?: (clip: RecordedViolationClip) => Promise<void> | void;

  public get active(): boolean {
    return this.isRecording;
  }

  public get activeSessionId(): string | null {
    return this.sessionId;
  }

  public get capturedClipCount(): number {
    return this.clipCount;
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
      this.sessionStartedAtMs = performance.now();
      this.ringSlots = [];
      this.activeCaptures.clear();
      this.completedClips = [];
      this.pendingTasks.clear();
      this.clipCount = 0;

      // Render initial frame immediately before captureStream starts
      this.renderFrame();
      this.drawTimer = setInterval(() => this.renderFrame(), Math.round(1000 / RECORD_FPS));

      const canvasStream = canvas.captureStream(RECORD_FPS);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      // Pipe candidate microphone into a resilient AudioContext destination stream
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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

      // Start initial ring-buffer slot and rotate every RING_OVERLAP_SEC seconds
      const firstSlot = this.spawnRingSlot();
      if (!firstSlot) {
        this.abort();
        return false;
      }

      this.ringTimer = setInterval(
        () => this.rotateRingBuffer(),
        RING_OVERLAP_SEC * 1000,
      );
      this.isRecording = true;
      return true;
    } catch (err) {
      console.warn("Could not start SessionVideoRecorder:", err);
      this.abort();
      return false;
    }
  }

  private spawnRingSlot(): RingSlot | null {
    if (!this.combinedStream) return null;
    try {
      const recorder = new MediaRecorder(this.combinedStream, {
        mimeType: this.mimeType,
        videoBitsPerSecond: VIDEO_BITRATE,
        audioBitsPerSecond: AUDIO_BITRATE,
      });
      const slot: RingSlot = {
        recorder,
        chunks: [],
        totalBytes: 0,
        startedAtMs: performance.now(),
        mimeType: this.mimeType,
        discarded: false,
      };
      recorder.ondataavailable = (ev: BlobEvent) => {
        if (slot.discarded || !ev.data || ev.data.size === 0) return;
        if (slot.totalBytes + ev.data.size <= MAX_CLIP_BYTES) {
          slot.chunks.push(ev.data);
          slot.totalBytes += ev.data.size;
        }
      };
      recorder.start(1000);
      this.ringSlots.push(slot);
      return slot;
    } catch (err) {
      console.warn("Failed to spawn ring slot MediaRecorder:", err);
      return null;
    }
  }

  private rotateRingBuffer(): void {
    if (!this.isRecording || !this.combinedStream) return;
    this.spawnRingSlot();
    // Keep at most 2 overlapping idle ring slots in memory (~4-8s rolling window, <500 KB RAM)
    while (this.ringSlots.length > 2) {
      const oldest = this.ringSlots.shift();
      if (oldest) {
        this.discardSlot(oldest);
      }
    }
  }

  private discardSlot(slot: RingSlot): void {
    slot.discarded = true;
    slot.chunks = [];
    slot.totalBytes = 0;
    try {
      if (slot.recorder.state !== "inactive") {
        slot.recorder.ondataavailable = null;
        slot.recorder.onstop = null;
        slot.recorder.onerror = null;
        slot.recorder.stop();
      }
    } catch {}
  }

  /**
   * Called by ClientGazeTracker the instant an active episode crosses its penalty threshold.
   * Promotes the ring-buffer slot containing ~3-5s pre-roll + violation so far and captures 1 tiny thumbnail.
   */
  public notifyViolationStart(
    eventId: string,
    opts?: { thresholdSec?: number },
  ): boolean {
    if (!this.isRecording || !this.sessionId || !eventId) return false;
    if (this.activeCaptures.has(eventId)) return true;
    if (this.clipCount >= MAX_CLIPS_PER_SESSION) return false;

    if (this.ringSlots.length === 0) {
      this.spawnRingSlot();
    }
    if (this.ringSlots.length === 0) return false;

    const nowMs = performance.now();
    const desiredAgeMs =
      ((opts?.thresholdSec ?? 2.0) + PRE_ROLL_TARGET_SEC) * 1000;

    // Pick the newest slot that already holds >= desiredAgeMs, else fallback to the oldest available slot
    let chosenIdx = 0;
    for (let i = this.ringSlots.length - 1; i >= 0; i -= 1) {
      if (nowMs - this.ringSlots[i].startedAtMs >= desiredAgeMs) {
        chosenIdx = i;
        break;
      }
    }

    const [promotedSlot] = this.ringSlots.splice(chosenIdx, 1);
    if (!promotedSlot) return false;

    // Immediately ensure the idle ring buffer keeps rolling for potential back-to-back violations
    if (this.ringSlots.length === 0) {
      this.spawnRingSlot();
    }

    const thumbnailPromise = captureCanvasThumbnailBlob(this.canvas);
    const elapsedOnSlotMs = Math.max(0, nowMs - promotedSlot.startedAtMs);
    const remainingBeforeHardCapMs = Math.max(
      1500,
      MAX_CLIP_DURATION_SEC * 1000 - elapsedOnSlotMs,
    );

    const capture: ActiveViolationCapture = {
      eventId,
      sessionId: this.sessionId,
      slot: promotedSlot,
      thumbnailPromise,
      postRollTimer: null,
      hardCapTimer: null,
      finalized: false,
      finalizePromise: null,
    };

    capture.hardCapTimer = setTimeout(() => {
      void this.finalizeCapture(capture);
    }, remainingBeforeHardCapMs);

    this.clipCount += 1;
    this.activeCaptures.set(eventId, capture);
    return true;
  }

  /**
   * Called by ClientGazeTracker when a violation episode finishes.
   * Keeps recording for POST_ROLL_SEC (clamped to MAX_CLIP_DURATION_SEC) then finalizes & uploads in background.
   */
  public notifyViolationEnd(eventId: string): void {
    const capture = this.activeCaptures.get(eventId);
    if (!capture || capture.finalized || capture.postRollTimer !== null) return;

    const elapsedOnSlotMs = Math.max(0, performance.now() - capture.slot.startedAtMs);
    const remainingCapMs = Math.max(0, MAX_CLIP_DURATION_SEC * 1000 - elapsedOnSlotMs);
    const postRollMs = Math.min(POST_ROLL_SEC * 1000, remainingCapMs);

    if (postRollMs <= 150) {
      void this.finalizeCapture(capture);
      return;
    }

    capture.postRollTimer = setTimeout(() => {
      capture.postRollTimer = null;
      void this.finalizeCapture(capture);
    }, postRollMs);
  }

  private finalizeCapture(
    capture: ActiveViolationCapture,
  ): Promise<RecordedViolationClip | null> {
    if (capture.finalizePromise) return capture.finalizePromise;
    capture.finalized = true;

    if (capture.postRollTimer !== null) {
      clearTimeout(capture.postRollTimer);
      capture.postRollTimer = null;
    }
    if (capture.hardCapTimer !== null) {
      clearTimeout(capture.hardCapTimer);
      capture.hardCapTimer = null;
    }
    this.activeCaptures.delete(capture.eventId);

    const task = (async (): Promise<RecordedViolationClip | null> => {
      const slot = capture.slot;
      const rec = slot.recorder;
      const durationMs = Math.max(500, performance.now() - slot.startedAtMs);

      const rawBlob = await new Promise<Blob | null>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          if (slot.chunks.length === 0) {
            resolve(null);
            return;
          }
          resolve(new Blob(slot.chunks, { type: slot.mimeType }));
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

        setTimeout(done, 2500);
      });

      slot.chunks = [];
      slot.totalBytes = 0;

      if (!rawBlob || rawBlob.size < 256) {
        return null;
      }

      const fixedBlob = await fixWebmDuration(rawBlob, durationMs);
      const thumbnailBlob = await capture.thumbnailPromise.catch(() => null);
      const clip: RecordedViolationClip = {
        sessionId: capture.sessionId,
        clipId: capture.eventId,
        blob: fixedBlob,
        thumbnailBlob,
        durationSec: Math.round((durationMs / 1000) * 10) / 10,
        mimeType: (fixedBlob.type || "video/webm").split(";")[0],
        sizeBytes: fixedBlob.size,
      };
      this.completedClips.push(clip);

      if (this.onClipReady) {
        try {
          await this.onClipReady(clip);
        } catch (err) {
          console.warn(`Background upload failed for violation clip ${clip.clipId}:`, err);
        }
      }
      return clip;
    })();

    capture.finalizePromise = task;
    this.pendingTasks.add(task);
    void task.finally(() => {
      this.pendingTasks.delete(task);
    });
    return task;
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
      this.sessionStartedAtMs > 0
        ? (performance.now() - this.sessionStartedAtMs) / 1000
        : 0;

    if (
      !this.cameraDisabled &&
      vid &&
      vid.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      vid.videoWidth > 0 &&
      vid.videoHeight > 0
    ) {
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

    // Subtle burned-in session clock badge in bottom-right corner for indisputable audit reference
    ctx.fillStyle = "rgba(9, 9, 11, 0.62)";
    ctx.fillRect(RECORD_WIDTH - 64, RECORD_HEIGHT - 26, 56, 20);
    ctx.fillStyle = "#fafafa";
    ctx.font = "600 11px monospace";
    ctx.textAlign = "center";
    ctx.fillText(formatClock(elapsedSec), RECORD_WIDTH - 36, RECORD_HEIGHT - 12);
  }

  /**
   * Flush all active/post-roll violation clips, await in-flight background uploads (with hard timeout),
   * and tear down all recording resources cleanly.
   */
  public async stopAndFinalize(): Promise<RecordedViolationClip[]> {
    if (!this.isRecording && this.pendingTasks.size === 0 && this.activeCaptures.size === 0) {
      this.teardownResources();
      return [];
    }

    this.isRecording = false;
    if (this.ringTimer !== null) {
      clearInterval(this.ringTimer);
      this.ringTimer = null;
    }

    // Discard idle ring buffer slots immediately
    for (const slot of this.ringSlots) {
      this.discardSlot(slot);
    }
    this.ringSlots = [];

    // Immediately flush any violations still open or in post-roll
    const remainingCaptures = Array.from(this.activeCaptures.values());
    for (const cap of remainingCaptures) {
      void this.finalizeCapture(cap);
    }

    // Await all in-flight clip finalizations & background uploads (bounded timeout so UI never hangs)
    if (this.pendingTasks.size > 0) {
      await Promise.race([
        Promise.allSettled(Array.from(this.pendingTasks)),
        new Promise<void>((resolve) => setTimeout(resolve, FINALIZE_UPLOAD_TIMEOUT_MS)),
      ]);
    }

    const result = [...this.completedClips];
    this.teardownResources();
    return result;
  }

  public abort(): void {
    this.isRecording = false;
    if (this.ringTimer !== null) {
      clearInterval(this.ringTimer);
      this.ringTimer = null;
    }
    for (const slot of this.ringSlots) {
      this.discardSlot(slot);
    }
    this.ringSlots = [];

    for (const cap of this.activeCaptures.values()) {
      cap.finalized = true;
      if (cap.postRollTimer !== null) clearTimeout(cap.postRollTimer);
      if (cap.hardCapTimer !== null) clearTimeout(cap.hardCapTimer);
      this.discardSlot(cap.slot);
    }
    this.activeCaptures.clear();
    this.teardownResources();
  }

  private teardownResources(): void {
    if (this.drawTimer !== null) {
      clearInterval(this.drawTimer);
      this.drawTimer = null;
    }
    if (this.ringTimer !== null) {
      clearInterval(this.ringTimer);
      this.ringTimer = null;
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
    this.canvas = null;
    this.ctx = null;
    this.videoElement = null;
    this.sessionId = null;
    this.completedClips = [];
    this.pendingTasks.clear();
  }
}

export const sessionVideoRecorder = new SessionVideoRecorder();
