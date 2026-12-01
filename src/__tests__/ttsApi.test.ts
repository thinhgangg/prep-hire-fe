import { expect, it, vi } from "vitest";
import {
  speakQuestion,
  stopQuestionSpeech,
  waitForQuestionSpeechSilence,
} from "../services/ttsApi";

it("mutes question playback before waiting for the microphone to open", async () => {
  vi.useFakeTimers({ toFake: ["performance", "setTimeout"] });
  const tracks: TestAudio[] = [];
  class TestAudio extends EventTarget {
    muted = false;
    pause = vi.fn();
    play = vi.fn(async () => {});

    constructor(public src: string) {
      super();
      tracks.push(this);
    }
  }
  vi.stubGlobal("Audio", TestAudio);
  vi.stubGlobal("URL", { createObjectURL: () => "blob:test", revokeObjectURL: () => {} });
  vi.stubGlobal("fetch", vi.fn(async () => new Response("audio")));

  try {
    await speakQuestion("Câu hỏi thứ nhất");
    const first = tracks[0];
    stopQuestionSpeech();
    expect(first.muted).toBe(true);
    expect(first.pause).toHaveBeenCalledTimes(1);

    let ready = false;
    const silence = waitForQuestionSpeechSilence().then(() => {
      ready = true;
    });
    await vi.advanceTimersByTimeAsync(299);
    expect(ready).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await silence;

    await speakQuestion("Câu hỏi thứ hai");
    first.dispatchEvent(new Event("ended"));
    expect(tracks[1].pause).not.toHaveBeenCalled();
  } finally {
    stopQuestionSpeech();
    await vi.advanceTimersByTimeAsync(300);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
