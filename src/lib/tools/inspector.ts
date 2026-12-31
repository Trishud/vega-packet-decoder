import { bytesToAscii, decodeBcdTimestamp, decodeBinaryTimestamp, hexToBytes } from "../bytes";

export interface InspectorSummary {
  byteCount: number;
  ascii: string;
  uint8: number;
  int8: number;
  uint16BE?: number;
  uint16LE?: number;
  int16BE?: number;
  int16LE?: number;
  uint32BE?: number;
  uint32LE?: number;
  int32BE?: number;
  int32LE?: number;
  float32BE?: string;
  float32LE?: string;
  bcdTimestamp?: string | null;
  binTimestamp?: string | null;
  firstByteBits: boolean[];
}

export function inspectHexBytes(raw: string): { ok: true; data: InspectorSummary } | { ok: false; error: string } {
  let b: Uint8Array;
  try {
    b = hexToBytes(raw);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (b.length === 0) return { ok: false, error: "Enter at least 1 byte of hex." };
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);

  const data: InspectorSummary = {
    byteCount: b.length,
    ascii: bytesToAscii(b),
    uint8: dv.getUint8(0),
    int8: dv.getInt8(0),
    firstByteBits: Array.from({ length: 8 }, (_, idx) => ((b[0] >> (7 - idx)) & 1) === 1),
  };

  if (b.length >= 2) {
    data.uint16BE = dv.getUint16(0, false);
    data.uint16LE = dv.getUint16(0, true);
    data.int16BE = dv.getInt16(0, false);
    data.int16LE = dv.getInt16(0, true);
  }
  if (b.length >= 4) {
    data.uint32BE = dv.getUint32(0, false);
    data.uint32LE = dv.getUint32(0, true);
    data.int32BE = dv.getInt32(0, false);
    data.int32LE = dv.getInt32(0, true);
    data.float32BE = dv.getFloat32(0, false).toPrecision(6);
    data.float32LE = dv.getFloat32(0, true).toPrecision(6);
  }
  if (b.length >= 6) {
    data.bcdTimestamp = decodeBcdTimestamp(b, 0);
    data.binTimestamp = decodeBinaryTimestamp(b, 0);
  }

  return { ok: true, data };
}
