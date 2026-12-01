import { describe, expect, it } from "vitest";
import { patchWebmDurationBytes } from "@/utils/webmDurationFix";

/**
 * Builds a minimal synthetic WebM (EBML + unknown-size Segment + Info with TimecodeScale + dummy Cluster)
 * matching Chrome/Edge MediaRecorder output (missing Duration element 0x4489).
 */
function buildSyntheticWebmWithoutDuration(timecodeScale = 1_000_000): Uint8Array {
  // EBML header: ID 1A45DFA3, size 0x84 (4 bytes), dummy body
  const ebml = [0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 0x01];
  // Segment: ID 18538067, unknown size 0x01FFFFFFFFFFFFFF
  const segment = [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
  // Info body: TimecodeScale (2AD7B1), size 0x83 (3 bytes), value 0x0F4240 (1,000,000)
  const tcBytes = [
    (timecodeScale >> 16) & 0xff,
    (timecodeScale >> 8) & 0xff,
    timecodeScale & 0xff,
  ];
  const infoBody = [0x2a, 0xd7, 0xb1, 0x83, ...tcBytes];
  // Info element: ID 1549A966, size (VINT)
  const info = [0x15, 0x49, 0xa9, 0x66, 0x80 | infoBody.length, ...infoBody];
  // Dummy Cluster: ID 1F43B675, size 0x82, 2 payload bytes
  const cluster = [0x1f, 0x43, 0xb6, 0x75, 0x82, 0xaa, 0xbb];

  return new Uint8Array([...ebml, ...segment, ...info, ...cluster]);
}

describe("patchWebmDurationBytes", () => {
  it("injects Duration float64 into MediaRecorder WebM missing Duration", () => {
    const raw = buildSyntheticWebmWithoutDuration(1_000_000);
    const patched = patchWebmDurationBytes(raw, 42_500);

    // Must grow by 11 bytes (0x44 0x89 0x88 + 8-byte float64)
    expect(patched.length).toBe(raw.length + 11);

    // Locate injected 0x44 0x89 0x88 sequence
    let idx = -1;
    for (let i = 0; i < patched.length - 11; i += 1) {
      if (patched[i] === 0x44 && patched[i + 1] === 0x89 && patched[i + 2] === 0x88) {
        idx = i;
        break;
      }
    }
    expect(idx).toBeGreaterThan(0);

    const view = new DataView(patched.buffer, patched.byteOffset + idx + 3, 8);
    expect(view.getFloat64(0, false)).toBeCloseTo(42_500, 3);

    // Trailing Cluster must remain intact at the end
    expect(Array.from(patched.slice(-7))).toEqual([0x1f, 0x43, 0xb6, 0x75, 0x82, 0xaa, 0xbb]);
  });

  it("updates Duration in-place when Duration already exists", () => {
    const first = patchWebmDurationBytes(buildSyntheticWebmWithoutDuration(), 10_000);
    const updated = patchWebmDurationBytes(first, 95_250);

    expect(updated.length).toBe(first.length);
    let idx = -1;
    for (let i = 0; i < updated.length - 11; i += 1) {
      if (updated[i] === 0x44 && updated[i + 1] === 0x89 && updated[i + 2] === 0x88) {
        idx = i;
        break;
      }
    }
    expect(idx).toBeGreaterThan(0);
    const view = new DataView(updated.buffer, updated.byteOffset + idx + 3, 8);
    expect(view.getFloat64(0, false)).toBeCloseTo(95_250, 3);
  });

  it("returns non-WebM bytes untouched", () => {
    const fake = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, ...new Array(40).fill(1)]);
    const out = patchWebmDurationBytes(fake, 5000);
    expect(out).toBe(fake);
  });
});

