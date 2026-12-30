// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { GazeSessionStateMachine } from "../services/gazeTracker";
import {
  MAX_CLIPS_PER_SESSION,
  POST_ROLL_SEC,
  RING_OVERLAP_SEC,
  SessionVideoRecorder,
  type RecordedViolationClip,
} from "../services/sessionVideoRecorder";

class FakeTrack {
  readyState = "live";
  stop = vi.fn();
  constructor(public kind: "audio" | "video") {}
}

class FakeStream {
  constructor(private tracks: FakeTrack[]) {}
  getTracks = () => this.tracks;
  getAudioTracks = () => this.tracks.filter((t) => t.kind === "audio");
  getVideoTracks = () => this.tracks.filter((t) => t.kind === "video");
}

function setupRecorderGlobals() {
  const createdRecorders: FakeMediaRecorder[] = [];

  class FakeMediaRecorder {
    static isTypeSupported = () => true;
    state: "inactive" | "recording" = "inactive";
    ondataavailable: ((ev: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    onerror: (() => void) | null = null;
    stopCount = 0;

    constructor(public stream: FakeStream, public options?: Record<string, unknown>) {
      createdRecorders.push(this);
    }

    start = vi.fn(() => {
      this.state = "recording";
      // Emit synthetic WebM EBML header chunk immediately
      const header = new Uint8Array(512);
      header[0] = 0x1a;
      header[1] = 0x45;
      header[2] = 0xdf;
      header[3] = 0xa3;
      this.ondataavailable?.({ data: new Blob([header], { type: "video/webm" }) });
    });

    requestData = vi.fn(() => {
      this.ondataavailable?.({ data: new Blob([new Uint8Array(512)], { type: "video/webm" }) });
    });

    stop = vi.fn(() => {
      if (this.state === "inactive") return;
      this.state = "inactive";
      this.stopCount += 1;
      this.onstop?.();
    });
  }

  const fakeCanvas = {
    width: 480,
    height: 360,
    getContext: () => ({
      fillStyle: "",
      font: "",
      textAlign: "",
      fillRect: vi.fn(),
      fillText: vi.fn(),
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
    }),
    captureStream: () => new FakeStream([new FakeTrack("video")]),
    toBlob: (cb: (blob: Blob | null) => void) => {
      cb(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], { type: "image/jpeg" }));
    },
  };

  vi.stubGlobal("window", {});
  vi.stubGlobal("document", { createElement: () => fakeCanvas });
  vi.stubGlobal("MediaStream", FakeStream);
  vi.stubGlobal("MediaRecorder", FakeMediaRecorder);

  return { createdRecorders };
}

describe("Violation Clip Ring-Buffer Recorder & Gaze Lifecycle", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("rotates overlapping ring slots continuously and discards stale idle slots", async () => {
    vi.useFakeTimers({ toFake: ["performance", "setTimeout", "setInterval"] });
    const { createdRecorders } = setupRecorderGlobals();
    const recorder = new SessionVideoRecorder();

    expect(recorder.start("sess-long-1h", null, null)).toBe(true);
    expect(createdRecorders.length).toBe(1);

    // Simulate 20 seconds of clean interview (no violations)
    await vi.advanceTimersByTimeAsync(RING_OVERLAP_SEC * 5 * 1000);

    // At most 2 idle slots remain active; older idle slots were stopped & discarded
    const stillRecording = createdRecorders.filter((r) => r.state === "recording");
    const stoppedSlots = createdRecorders.filter((r) => r.stopCount > 0);
    expect(stillRecording.length).toBeLessThanOrEqual(2);
    expect(stoppedSlots.length).toBeGreaterThanOrEqual(3);

    recorder.abort();
  });

  it("promotes a pre-roll ring slot on violation, records post-roll, captures tiny thumbnail, and uploads in background", async () => {
    vi.useFakeTimers({ toFake: ["performance", "setTimeout", "setInterval"] });
    setupRecorderGlobals();
    const recorder = new SessionVideoRecorder();
    const readyClips: RecordedViolationClip[] = [];
    recorder.onClipReady = async (clip) => {
      readyClips.push(clip);
    };

    expect(recorder.start("sess-clip-test", null, null)).toBe(true);
    // Advance 6s so ring buffer has pre-roll ready
    await vi.advanceTimersByTimeAsync(6000);

    expect(recorder.notifyViolationStart("ev_01_04s", { thresholdSec: 2.0 })).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    recorder.notifyViolationEnd("ev_01_04s");

    // Still waiting for post-roll
    expect(readyClips.length).toBe(0);

    // Advance past post-roll -> clip finalized and background callback invoked immediately
    await vi.advanceTimersByTimeAsync(POST_ROLL_SEC * 1000 + 100);
    expect(readyClips.length).toBe(1);
    expect(readyClips[0].clipId).toBe("ev_01_04s");
    expect(readyClips[0].blob.size).toBeGreaterThan(256);
    expect(readyClips[0].thumbnailBlob).not.toBeNull();
    expect(readyClips[0].durationSec).toBeGreaterThanOrEqual(4);

    // Session cap enforced cleanly
    for (let i = 2; i <= MAX_CLIPS_PER_SESSION; i += 1) {
      expect(recorder.notifyViolationStart(`ev_${i}`)).toBe(true);
    }
    expect(recorder.notifyViolationStart("ev_over_cap")).toBe(false);

    const finalClips = await recorder.stopAndFinalize();
    expect(finalClips.length).toBe(MAX_CLIPS_PER_SESSION);
  });

  it("wires GazeSessionStateMachine to skip base64 snapshot when clip recording is active and attach clip metadata", () => {
    const machine = new GazeSessionStateMachine();
    machine.setContext({ questionIndex: 1, phase: "answering" }, 0);

    const startedIds: string[] = [];
    const endedIds: string[] = [];
    const legacyCapture = vi.fn(() => "data:image/jpeg;base64,SHOULD_NOT_RUN");

    machine.onViolationThresholdCrossed = (info) => {
      startedIds.push(info.eventId);
      return true; // Clip recording active
    };
    machine.onViolationEnded = (info) => {
      endedIds.push(info.eventId);
    };

    // Feed 3.0s of SIDE_OR_DOWN (>= 2.0s threshold) at 10 FPS
    let t = 0;
    for (let i = 0; i < 30; i += 1) {
      t = Math.round((t + 0.1) * 10) / 10;
      machine.step({ kind: "LOOK_AWAY", direction: "NHIN TRAI" }, t, legacyCapture);
    }
    // Recover straight for 0.5s to commit episode
    for (let i = 0; i < 5; i += 1) {
      t = Math.round((t + 0.1) * 10) / 10;
      machine.step({ kind: "STRAIGHT" }, t, legacyCapture);
    }

    expect(startedIds).toHaveLength(1);
    expect(endedIds).toEqual(startedIds);
    expect(legacyCapture).not.toHaveBeenCalled();

    const eventId = startedIds[0];
    machine.attachClipMetadata(eventId, {
      clipPath: `sessions/s1/clips/${eventId}.webm`,
      clipDurationSec: 11.2,
      thumbnailPath: `sessions/s1/thumbnails/${eventId}.jpg`,
    });

    const report = machine.finalize(t);
    expect(report.events).toHaveLength(1);
    expect(report.events[0].eventId).toBe(eventId);
    expect(report.events[0].clipPath).toBe(`sessions/s1/clips/${eventId}.webm`);
    expect(report.events[0].thumbnailPath).toBe(`sessions/s1/thumbnails/${eventId}.jpg`);
    expect(report.events[0].clipDurationSec).toBe(11.2);
    expect(report.events[0].snapshotUrl).toBeUndefined();
  });
});

