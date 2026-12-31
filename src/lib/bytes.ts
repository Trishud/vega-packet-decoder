/**
 * Pure binary, encoding, and checksum utilities shared across all decoders and mini-tools.
 * Zero network or Node-only dependencies — runs identically in browser and Vitest.
 */

export function cleanHex(input: string): string {
  return input
    .replace(/0x/gi, "")
    .replace(/[\s,:\-_|]/g, "")
    .trim();
}

export function isLikelyHex(input: string): boolean {
  const cleaned = cleanHex(input);
  return cleaned.length >= 4 && cleaned.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(cleaned);
}

export function hexToBytes(input: string): Uint8Array {
  const cleaned = cleanHex(input);
  if (cleaned.length === 0) return new Uint8Array(0);
  if (!/^[0-9a-fA-F]+$/.test(cleaned)) {
    throw new Error("Input contains non-hexadecimal characters.");
  }
  if (cleaned.length % 2 !== 0) {
    throw new Error(`Hex string has odd length (${cleaned.length} nibbles).`);
  }
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array | number[], sep = ""): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i++) {
    parts.push((bytes[i] & 0xff).toString(16).toUpperCase().padStart(2, "0"));
  }
  return parts.join(sep);
}

export function bytesToAscii(bytes: Uint8Array | number[], start = 0, end = bytes.length): string {
  let out = "";
  for (let i = start; i < Math.min(end, bytes.length); i++) {
    const b = bytes[i];
    out += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ".";
  }
  return out;
}

export function asciiToBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    out[i] = text.charCodeAt(i) & 0xff;
  }
  return out;
}

export function readU16BE(b: Uint8Array, off: number): number {
  return ((b[off] << 8) | b[off + 1]) >>> 0;
}

export function readI16BE(b: Uint8Array, off: number): number {
  const v = readU16BE(b, off);
  return v & 0x8000 ? v - 0x10000 : v;
}

export function readU32BE(b: Uint8Array, off: number): number {
  return (
    ((b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3]) >>> 0
  );
}

export function readI32BE(b: Uint8Array, off: number): number {
  return (b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3];
}

export function readU16LE(b: Uint8Array, off: number): number {
  return (b[off] | (b[off + 1] << 8)) >>> 0;
}

export function readI16LE(b: Uint8Array, off: number): number {
  const v = readU16LE(b, off);
  return v & 0x8000 ? v - 0x10000 : v;
}

export function readU32LE(b: Uint8Array, off: number): number {
  return (b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24)) >>> 0;
}

export function readI32LE(b: Uint8Array, off: number): number {
  return b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24);
}

export function readU64BE(b: Uint8Array, off: number): bigint {
  let v = 0n;
  for (let i = 0; i < 8; i++) {
    v = (v << 8n) | BigInt(b[off + i]);
  }
  return v;
}

export function readBcdString(b: Uint8Array, start: number, len: number): string {
  let out = "";
  for (let i = start; i < start + len && i < b.length; i++) {
    const hi = (b[i] >> 4) & 0x0f;
    const lo = b[i] & 0x0f;
    out += hi.toString(16) + lo.toString(16);
  }
  return out.toUpperCase();
}

export function decodeBcdTimestamp(b: Uint8Array, off: number): string | null {
  if (off + 6 > b.length) return null;
  const yy = ((b[off] >> 4) & 0x0f) * 10 + (b[off] & 0x0f);
  const mm = ((b[off + 1] >> 4) & 0x0f) * 10 + (b[off + 1] & 0x0f);
  const dd = ((b[off + 2] >> 4) & 0x0f) * 10 + (b[off + 2] & 0x0f);
  const hh = ((b[off + 3] >> 4) & 0x0f) * 10 + (b[off + 3] & 0x0f);
  const mi = ((b[off + 4] >> 4) & 0x0f) * 10 + (b[off + 4] & 0x0f);
  const ss = ((b[off + 5] >> 4) & 0x0f) * 10 + (b[off + 5] & 0x0f);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || hh > 23 || mi > 59 || ss > 59) {
    return null;
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `20${pad(yy)}-${pad(mm)}-${pad(dd)}T${pad(hh)}:${pad(mi)}:${pad(ss)}Z`;
}

export function decodeBinaryTimestamp(b: Uint8Array, off: number): string | null {
  if (off + 6 > b.length) return null;
  const [yy, mm, dd, hh, mi, ss] = b.slice(off, off + 6);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || hh > 23 || mi > 59 || ss > 59) {
    return null;
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `20${pad(yy)}-${pad(mm)}-${pad(dd)}T${pad(hh)}:${pad(mi)}:${pad(ss)}Z`;
}

/** Ruptela CRC-16/KERMIT (reflected poly 0x8408, init 0x0000, xorout 0x0000). */
export function crc16Kermit(data: Uint8Array, start = 0, end = data.length): number {
  let crc = 0x0000;
  for (let i = start; i < end; i++) {
    crc = ((crc >>> 8) ^ CRC_ITU_TABLE[(crc ^ data[i]) & 0xff]) & 0xffff;
  }
  return crc & 0xffff;
}

/** GT06 / Concox / Jimi CRC-ITU (CRC-16/X-25, reflected 0x8408, init 0xFFFF, xorout 0xFFFF). */
const CRC_ITU_TABLE = (() => {
  const table = new Uint16Array(256);
  for (let i = 0; i < 256; i++) {
    let crc = i;
    for (let j = 0; j < 8; j++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0x8408 : crc >>> 1;
    }
    table[i] = crc & 0xffff;
  }
  return table;
})();

export function crc16ITU(data: Uint8Array, start = 0, end = data.length): number {
  let crc = 0xffff;
  for (let i = start; i < end; i++) {
    crc = ((crc >>> 8) ^ CRC_ITU_TABLE[(crc ^ data[i]) & 0xff]) & 0xffff;
  }
  return (~crc) & 0xffff;
}

/** Teltonika CRC-16/IBM (poly 0xA001, init 0x0000). */
export function crc16IBM(data: Uint8Array, start = 0, end = data.length): number {
  let crc = 0x0000;
  for (let i = start; i < end; i++) {
    crc ^= data[i];
    for (let j = 0; j < 8; j++) {
      crc = crc & 1 ? ((crc >>> 1) ^ 0xa001) & 0xffff : (crc >>> 1) & 0xffff;
    }
  }
  return crc & 0xffff;
}

/** Modbus / JBD CAN CRC-16 (poly 0xA001, init 0xFFFF). */
export function crc16Modbus(data: Uint8Array, start = 0, end = data.length): number {
  let crc = 0xffff;
  for (let i = start; i < end; i++) {
    crc ^= data[i];
    for (let j = 0; j < 8; j++) {
      crc = crc & 1 ? ((crc >>> 1) ^ 0xa001) & 0xffff : (crc >>> 1) & 0xffff;
    }
  }
  return crc & 0xffff;
}

/** Eview CRC-16/XMODEM (poly 0x1021, init 0x0000, non-reflected). */
export function crc16XModem(data: Uint8Array, start = 0, end = data.length): number {
  let crc = 0x0000;
  for (let i = start; i < end; i++) {
    crc = (crc ^ (data[i] << 8)) & 0xffff;
    for (let j = 0; j < 8; j++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc & 0xffff;
}

/** JT808 / JT709A / NMEA / AIS-140 XOR checksum. */
export function xorChecksum(data: Uint8Array, start = 0, end = data.length): number {
  let sum = 0;
  for (let i = start; i < end; i++) {
    sum ^= data[i];
  }
  return sum & 0xff;
}

/** Daly BMS 8-bit additive checksum. */
export function sum8(data: Uint8Array, start = 0, end = data.length): number {
  let s = 0;
  for (let i = start; i < end; i++) {
    s = (s + data[i]) & 0xff;
  }
  return s;
}

/** JBD UART 16-bit two's-complement checksum over CMD + LEN + payload. */
export function jbdChecksum16(data: Uint8Array, start = 0, end = data.length): number {
  let s = 0;
  for (let i = start; i < end; i++) {
    s = (s + data[i]) & 0xffff;
  }
  return (0x10000 - s) & 0xffff;
}

/** Unescape JT808 / JT709A (0x7D 0x02 -> 0x7E, 0x7D 0x01 -> 0x7D). */
export function unescapeJT808(bytes: Uint8Array): { bytes: Uint8Array; replacements: number } {
  const out: number[] = [];
  let replacements = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0x7d && i + 1 < bytes.length) {
      if (bytes[i + 1] === 0x02) {
        out.push(0x7e);
        replacements++;
        i++;
        continue;
      }
      if (bytes[i + 1] === 0x01) {
        out.push(0x7d);
        replacements++;
        i++;
        continue;
      }
    }
    out.push(bytes[i]);
  }
  return { bytes: Uint8Array.from(out), replacements };
}

export function escapeJT808(bytes: Uint8Array): { bytes: Uint8Array; replacements: number } {
  const out: number[] = [];
  let replacements = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0x7e) {
      out.push(0x7d, 0x02);
      replacements++;
    } else if (bytes[i] === 0x7d) {
      out.push(0x7d, 0x01);
      replacements++;
    } else {
      out.push(bytes[i]);
    }
  }
  return { bytes: Uint8Array.from(out), replacements };
}

/** Unescape JT701 (0x3D prefix). */
export function unescapeJT701(bytes: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0x3d && i + 1 < bytes.length) {
      const next = bytes[i + 1];
      if (next === 0x15) { out.push(0x28); i++; continue; }
      if (next === 0x14) { out.push(0x29); i++; continue; }
      if (next === 0x11) { out.push(0x2c); i++; continue; }
      if (next === 0x00) { out.push(0x3d); i++; continue; }
    }
    out.push(bytes[i]);
  }
  return Uint8Array.from(out);
}

/** NMEA/AIS-140 XOR over text strictly between '$' (exclusive) and '*' (exclusive). */
export function computeAis140Xor(frame: string): {
  expectedHex: string;
  bodyStart: number;
  bodyEnd: number;
  actualHex?: string;
} {
  const dollar = frame.indexOf("$");
  const star = frame.lastIndexOf("*");
  const bodyStart = dollar >= 0 ? dollar + 1 : 0;
  const bodyEnd = star > bodyStart ? star : frame.length;
  const body = asciiToBytes(frame.slice(bodyStart, bodyEnd));
  const expectedHex = xorChecksum(body).toString(16).toUpperCase().padStart(2, "0");
  const actualHex = star >= 0 && star + 3 <= frame.length
    ? frame.slice(star + 1, star + 3).toUpperCase()
    : undefined;
  return { expectedHex, bodyStart, bodyEnd, actualHex };
}

export function hex4(n: number): string {
  return (n & 0xffff).toString(16).toUpperCase().padStart(4, "0");
}

export function hex8(n: number): string {
  return (n >>> 0).toString(16).toUpperCase().padStart(8, "0");
}

export function hex2(n: number): string {
  return (n & 0xff).toString(16).toUpperCase().padStart(2, "0");
}
