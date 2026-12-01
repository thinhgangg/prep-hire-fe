import { describe, expect, it } from "vitest";
import { getSttAnswer, type TranscriptResult } from "../services/sttApi";

const transcript: TranscriptResult = {
  raw_transcript: "rét a pi ai",
  corrected_transcript: "REST API",
  segments: [],
  edits: [{
    start: 0,
    end: 11,
    before: "rét a pi ai",
    after: "REST API",
    method: "exact_verified_alias",
    evidence: "test alias",
  }],
  needs_review: false,
  language: "vi",
  latency_ms: 0,
  model: "whisper",
};

describe("getSttAnswer", () => {
  it("keeps the answer empty when STT completes without speech", () => {
    const results = [
      null,
      { ...transcript, no_speech: true },
      { ...transcript, raw_transcript: "" },
    ];
    for (const result of results) {
      expect(getSttAnswer(result)).toBe("");
    }
  });

  it("discards the subtitle from the silent interview", () => {
    const subtitle =
      "Hãy subscribe cho kênh La La School Để không bỏ lỡ những video hấp dẫn";
    expect(getSttAnswer({ ...transcript, raw_transcript: subtitle })).toBe("");
  });

  it("keeps terminology correction when the recording produced a transcript", () => {
    expect(getSttAnswer(transcript)).toBe("REST API");
    expect(getSttAnswer({ ...transcript, edits: [] })).toBe("rét a pi ai");
    expect(getSttAnswer({ ...transcript, corrected_transcript: "Văn bản tự thêm" })).toBe("rét a pi ai");
  });
});
