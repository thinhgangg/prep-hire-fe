/**
 * Lightweight EBML / WebM Duration Metadata Patcher.
 *
 * Chrome/Edge MediaRecorder produces WebM files whose Segment > Info block
 * omits the Duration (0x4489) element, causing <video> seeking (currentTime)
 * to fail or report Infinity duration. This helper injects/updates Duration
 * in the Info section while preserving MediaRecorder's unknown-size Segment.
 */

type VintRead = {
  value: number;
  length: number;
  unknown: boolean;
};

function readElementId(data: Uint8Array, offset: number): { id: number; length: number } | null {
  if (offset >= data.length) return null;
  const first = data[offset];
  if (first === 0) return null;

  let length = 1;
  let mask = 0x80;
  while ((first & mask) === 0 && length <= 4) {
    mask >>= 1;
    length += 1;
  }
  if (length > 4 || offset + length > data.length) return null;

  let id = 0;
  for (let i = 0; i < length; i += 1) {
    id = id * 256 + data[offset + i];
  }
  return { id, length };
}

function readVintSize(data: Uint8Array, offset: number): VintRead | null {
  if (offset >= data.length) return null;
  const first = data[offset];
  if (first === 0) return null;

  let length = 1;
  let mask = 0x80;
  while ((first & mask) === 0 && length <= 8) {
    mask >>= 1;
    length += 1;
  }
  if (length > 8 || offset + length > data.length) return null;

  const firstVal = first & (mask - 1);
  let allOnes = firstVal === mask - 1;
  let value = firstVal;
  for (let i = 1; i < length; i += 1) {
    const b = data[offset + i];
    if (b !== 0xff) allOnes = false;
    value = value * 256 + b;
  }
  return { value, length, unknown: allOnes };
}

function encodeVintSize(value: number, minLength = 1): Uint8Array {
  let length = Math.max(1, minLength);
  while (length < 8) {
    const maxVal = Math.pow(2, 7 * length) - 2;
    if (value <= maxVal) break;
    length += 1;
  }
  const out = new Uint8Array(length);
  let remaining = value;
  for (let i = length - 1; i >= 0; i -= 1) {
    out[i] = remaining & 0xff;
    remaining = Math.floor(remaining / 256);
  }
  out[0] |= 1 << (8 - length);
  return out;
}

function readUintBE(data: Uint8Array, offset: number, length: number): number {
  let val = 0;
  for (let i = 0; i < length; i += 1) {
    val = val * 256 + data[offset + i];
  }
  return val;
}

function writeFloat64BE(value: number): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, value, false);
  return new Uint8Array(buf);
}

function writeFloat32BE(value: number): Uint8Array {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, value, false);
  return new Uint8Array(buf);
}

/**
 * Pure byte-level patcher for WebM duration injection/update.
 * Safe on any input: returns original bytes if not a valid WebM container.
 */
export function patchWebmDurationBytes(
  data: Uint8Array,
  durationMs: number,
): Uint8Array {
  if (!data || data.length < 32 || !Number.isFinite(durationMs) || durationMs <= 0) {
    return data;
  }

  // Must start with EBML header ID 0x1A45DFA3
  if (
    data[0] !== 0x1a ||
    data[1] !== 0x45 ||
    data[2] !== 0xdf ||
    data[3] !== 0xa3
  ) {
    return data;
  }

  const ebmlSize = readVintSize(data, 4);
  if (!ebmlSize || ebmlSize.unknown) return data;

  let pos = 4 + ebmlSize.length + ebmlSize.value;
  if (pos >= data.length) return data;

  // Locate Segment (0x18538067)
  const segId = readElementId(data, pos);
  if (!segId || segId.id !== 0x18538067) return data;
  const segSizeOffset = pos + segId.length;
  const segSize = readVintSize(data, segSizeOffset);
  if (!segSize) return data;

  const segDataStart = segSizeOffset + segSize.length;
  const scanLimit = Math.min(data.length, segDataStart + 65536);

  // Scan top-level children of Segment to locate Info (0x1549A966)
  let cursor = segDataStart;
  let infoOffset = -1;
  let infoSizeOffset = -1;
  let infoSize: VintRead | null = null;

  while (cursor < scanLimit) {
    const el = readElementId(data, cursor);
    if (!el) break;
    const szOffset = cursor + el.length;
    const sz = readVintSize(data, szOffset);
    if (!sz) break;
    const childStart = szOffset + sz.length;

    if (el.id === 0x1549a966) {
      infoOffset = cursor;
      infoSizeOffset = szOffset;
      infoSize = sz;
      break;
    }

    // Stop if we hit a Cluster (0x1F43B675) before finding Info
    if (el.id === 0x1f43b675 || sz.unknown) break;
    cursor = childStart + sz.value;
  }

  if (infoOffset < 0 || !infoSize || infoSize.unknown) {
    return data;
  }

  const infoDataStart = infoSizeOffset + infoSize.length;
  const infoDataEnd = infoDataStart + infoSize.value;
  if (infoDataEnd > data.length) return data;

  // Walk Info children to read TimecodeScale (0x2AD7B1) and check existing Duration (0x4489)
  let timecodeScale = 1_000_000;
  let durationValOffset = -1;
  let durationValLen = 0;

  let inner = infoDataStart;
  while (inner < infoDataEnd) {
    const el = readElementId(data, inner);
    if (!el) break;
    const sz = readVintSize(data, inner + el.length);
    if (!sz || sz.unknown) break;
    const valStart = inner + el.length + sz.length;
    const valEnd = valStart + sz.value;
    if (valEnd > infoDataEnd) break;

    if (el.id === 0x2ad7b1 && sz.value >= 1 && sz.value <= 8) {
      const parsedScale = readUintBE(data, valStart, sz.value);
      if (parsedScale > 0) timecodeScale = parsedScale;
    } else if (el.id === 0x4489 && (sz.value === 4 || sz.value === 8)) {
      durationValOffset = valStart;
      durationValLen = sz.value;
    }
    inner = valEnd;
  }

  const durationInScale = (durationMs * 1_000_000) / timecodeScale;

  // Case 1: Duration element already exists -> patch in place
  if (durationValOffset >= 0) {
    const out = new Uint8Array(data);
    const encoded =
      durationValLen === 8
        ? writeFloat64BE(durationInScale)
        : writeFloat32BE(durationInScale);
    out.set(encoded, durationValOffset);
    return out;
  }

  // Case 2: Insert 11-byte Duration element [0x44, 0x89, 0x88, ...float64] at end of Info
  const durationElem = new Uint8Array(11);
  durationElem[0] = 0x44;
  durationElem[1] = 0x89;
  durationElem[2] = 0x88; // VINT size = 8
  durationElem.set(writeFloat64BE(durationInScale), 3);

  const newInfoBodyLen = infoSize.value + durationElem.length;
  const newInfoSizeBytes = encodeVintSize(newInfoBodyLen, infoSize.length);
  const infoSizeDelta = newInfoSizeBytes.length - infoSize.length;
  const totalAddedBytes = durationElem.length + infoSizeDelta;

  // Re-encode Segment size only if Segment size is finite (MediaRecorder uses unknown size)
  const newSegSizeBytes = segSize.unknown
    ? data.slice(segSizeOffset, segSizeOffset + segSize.length)
    : encodeVintSize(segSize.value + totalAddedBytes, segSize.length);
  const segSizeDelta = newSegSizeBytes.length - segSize.length;

  const output = new Uint8Array(data.length + totalAddedBytes + segSizeDelta);
  let writePos = 0;

  // 1. Everything before Segment size
  output.set(data.subarray(0, segSizeOffset), writePos);
  writePos += segSizeOffset;

  // 2. Segment size bytes
  output.set(newSegSizeBytes, writePos);
  writePos += newSegSizeBytes.length;

  // 3. Bytes between Segment data start and Info size field
  const preInfoSlice = data.subarray(segDataStart, infoSizeOffset);
  output.set(preInfoSlice, writePos);
  writePos += preInfoSlice.length;

  // 4. Updated Info size bytes
  output.set(newInfoSizeBytes, writePos);
  writePos += newInfoSizeBytes.length;

  // 5. Original Info body
  const infoBody = data.subarray(infoDataStart, infoDataEnd);
  output.set(infoBody, writePos);
  writePos += infoBody.length;

  // 6. Injected Duration element
  output.set(durationElem, writePos);
  writePos += durationElem.length;

  // 7. Rest of the WebM stream untouched
  output.set(data.subarray(infoDataEnd), writePos);

  return output;
}

export async function fixWebmDuration(
  blob: Blob,
  durationMs: number,
): Promise<Blob> {
  if (!blob || blob.size < 32 || !Number.isFinite(durationMs) || durationMs <= 0) {
    return blob;
  }
  const type = (blob.type || "video/webm").toLowerCase();
  if (!type.includes("webm")) {
    return blob;
  }
  try {
    const buffer = await blob.arrayBuffer();
    const patched = patchWebmDurationBytes(new Uint8Array(buffer), durationMs);
    if (patched === null || patched.byteLength === 0) return blob;
    return new Blob([patched.buffer as ArrayBuffer], {
      type: blob.type || "video/webm",
    });
  } catch {
    return blob;
  }
}

