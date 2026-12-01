import { expect, it, vi } from "vitest";
import { SessionVideoRecorder } from "../services/sessionVideoRecorder";

it("gates the microphone in the evidence recording while the question is read", () => {
  const microphone = { kind: "audio", readyState: "live", stop: vi.fn() };
  const evidenceAudio = { kind: "audio", readyState: "live", stop: vi.fn() };
  const video = { kind: "video", readyState: "live", stop: vi.fn() };
  type TestTrack = typeof microphone;
  class TestStream {
    constructor(private tracks: TestTrack[]) {}
    getTracks = () => this.tracks;
    getAudioTracks = () => this.tracks.filter((track) => track.kind === "audio");
    getVideoTracks = () => this.tracks.filter((track) => track.kind === "video");
  }
  const audioSource = { connect: vi.fn(), disconnect: vi.fn() };
  const output = { stream: new TestStream([evidenceAudio]) };
  const microphoneGain = { gain: { value: 1 }, connect: vi.fn() };
  const createMediaStreamSource = vi.fn((_: TestStream) => audioSource);
  class TestAudioContext {
    state = "running";
    createMediaStreamDestination = () => output;
    createGain = () => microphoneGain;
    createMediaStreamSource = createMediaStreamSource;
    close = vi.fn();
  }
  class TestMediaRecorder {
    state = "inactive";
    start = vi.fn();
  }
  const canvas = {
    getContext: () => ({ fillRect: vi.fn(), fillText: vi.fn() }),
    captureStream: () => new TestStream([video]),
  };
  vi.stubGlobal("document", { createElement: () => canvas });
  vi.stubGlobal("AudioContext", TestAudioContext);
  vi.stubGlobal("MediaStream", TestStream);
  vi.stubGlobal("MediaRecorder", TestMediaRecorder);
  const recorder = new SessionVideoRecorder();

  try {
    recorder.setQuestionSpeechMuted(true);
    const stream = new TestStream([microphone]) as unknown as MediaStream;
    expect(recorder.start("evidence-test", null, stream)).toBe(true);
    expect(createMediaStreamSource.mock.lastCall?.[0]?.getTracks()).toEqual([microphone]);
    expect(audioSource.connect).toHaveBeenCalledWith(microphoneGain);
    expect(microphoneGain.connect).toHaveBeenCalledWith(output);
    expect(microphoneGain.gain.value).toBe(0);

    recorder.setQuestionSpeechMuted(false);
    expect(microphoneGain.gain.value).toBe(1);
    recorder.setQuestionSpeechMuted(true);
    expect(microphoneGain.gain.value).toBe(0);
  } finally {
    recorder.abort();
    vi.unstubAllGlobals();
  }
});
