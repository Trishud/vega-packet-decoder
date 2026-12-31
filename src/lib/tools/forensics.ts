import {
  crc16IBM,
  crc16ITU,
  crc16Kermit,
  crc16Modbus,
  decodeBcdTimestamp,
  decodeBinaryTimestamp,
  hex2,
  hexToBytes,
  jbdChecksum16,
  readU16BE,
  readU32BE,
  sum8,
  xorChecksum,
} from "../bytes";

export type ColumnKind = "static" | "counter" | "changing" | "variable_len";

export interface ByteColumnStat {
  index: number;
  kind: ColumnKind;
  values: string[];
  uniqueCount: number;
  sampleHex: string;
}

export interface ChecksumHit {
  algorithm: string;
  rangeStart: number;
  rangeEndFromTail: number;
  trailerOffsetFromTail: number;
  endian: "BE" | "LE" | "1B";
  matches: number;
  total: number;
}

export interface FieldHint {
  offset: number;
  length: number;
  kind: string;
  sampleValue: string;
}

export interface ForensicsResult {
  ok: true;
  sampleCount: number;
  minLen: number;
  maxLen: number;
  columns: ByteColumnStat[];
  checksumHits: ChecksumHit[];
  fieldHints: FieldHint[];
}

export function analyzeForensics(rawInput: string): ForensicsResult | { ok: false; error: string } {
  const lines = rawInput
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { ok: false, error: "Paste at least 2 hex frames (one per line) from the same device." };
  }

  const samples: Uint8Array[] = [];
  for (let i = 0; i < lines.length; i++) {
    try {
      const b = hexToBytes(lines[i]);
      if (b.length >= 4) samples.push(b);
    } catch (e) {
      return { ok: false, error: `Line ${i + 1}: ${(e as Error).message}` };
    }
  }
  if (samples.length < 2) {
    return { ok: false, error: "Need at least 2 valid hex frames (minimum 4 bytes each)." };
  }

  const lengths = samples.map((s) => s.length);
  const minLen = Math.min(...lengths);
  const maxLen = Math.max(...lengths);

  const columns: ByteColumnStat[] = [];
  for (let i = 0; i < maxLen; i++) {
    const vals: number[] = [];
    let missing = false;
    for (const s of samples) {
      if (i < s.length) vals.push(s[i]);
      else missing = true;
    }
    const hexVals = vals.map(hex2);
    const unique = new Set(hexVals).size;
    let kind: ColumnKind = "changing";
    if (missing) {
      kind = "variable_len";
    } else if (unique === 1) {
      kind = "static";
    } else if (vals.length >= 2) {
      let isInc = true;
      for (let j = 1; j < vals.length; j++) {
        if (((vals[j - 1] + 1) & 0xff) !== vals[j]) {
          isInc = false;
          break;
        }
      }
      if (isInc) kind = "counter";
    }
    columns.push({
      index: i,
      kind,
      values: hexVals,
      uniqueCount: unique,
      sampleHex: hexVals[0] ?? "—",
    });
  }

  // Brute-force common telematics checksum algorithms on matching-length suffix rules
  const checksumHits: ChecksumHit[] = [];
  const algos1B: Array<{ name: string; fn: (d: Uint8Array, s: number, e: number) => number }> = [
    { name: "XOR BCC", fn: xorChecksum },
    { name: "8-bit Sum", fn: sum8 },
  ];
  const algos2B: Array<{ name: string; fn: (d: Uint8Array, s: number, e: number) => number }> = [
    { name: "CRC-ITU (X.25)", fn: crc16ITU },
    { name: "CRC-16/IBM", fn: crc16IBM },
    { name: "CRC-16/KERMIT", fn: crc16Kermit },
    { name: "CRC-16/Modbus", fn: crc16Modbus },
    { name: "JBD 16-bit Sum", fn: jbdChecksum16 },
  ];

  // Check 1-byte checksums (trailer at len-1, len-2, len-3)
  for (const trailFromEnd of [1, 2, 3]) {
    if (minLen <= trailFromEnd + 2) continue;
    for (let start = 0; start <= Math.min(4, minLen - trailFromEnd - 2); start++) {
      for (const endTrim of [trailFromEnd]) {
        for (const a of algos1B) {
          let matches = 0;
          for (const s of samples) {
            const exp = a.fn(s, start, s.length - endTrim);
            if (s[s.length - trailFromEnd] === exp) matches++;
          }
          if (matches === samples.length) {
            checksumHits.push({
              algorithm: a.name,
              rangeStart: start,
              rangeEndFromTail: endTrim,
              trailerOffsetFromTail: trailFromEnd,
              endian: "1B",
              matches,
              total: samples.length,
            });
          }
        }
      }
    }
  }

  // Check 2-byte checksums (trailer at len-2 or len-4 for 0D0A stop bytes)
  for (const trailFromEnd of [2, 4]) {
    if (minLen <= trailFromEnd + 3) continue;
    for (let start = 0; start <= Math.min(8, minLen - trailFromEnd - 2); start++) {
      for (const a of algos2B) {
        let mBE = 0;
        let mLE = 0;
        for (const s of samples) {
          const exp = a.fn(s, start, s.length - trailFromEnd);
          const off = s.length - trailFromEnd;
          const gotBE = readU16BE(s, off);
          const gotLE = ((s[off + 1] << 8) | s[off]) >>> 0;
          if (gotBE === exp) mBE++;
          if (gotLE === exp) mLE++;
        }
        if (mBE === samples.length) {
          checksumHits.push({
            algorithm: a.name,
            rangeStart: start,
            rangeEndFromTail: trailFromEnd,
            trailerOffsetFromTail: trailFromEnd,
            endian: "BE",
            matches: mBE,
            total: samples.length,
          });
        } else if (mLE === samples.length) {
          checksumHits.push({
            algorithm: a.name,
            rangeStart: start,
            rangeEndFromTail: trailFromEnd,
            trailerOffsetFromTail: trailFromEnd,
            endian: "LE",
            matches: mLE,
            total: samples.length,
          });
        }
      }
    }
  }

  // Scan first sample for plausible timestamps and scaled coordinates
  const fieldHints: FieldHint[] = [];
  const s0 = samples[0];
  for (let i = 0; i + 6 <= s0.length; i++) {
    const bcd = decodeBcdTimestamp(s0, i);
    if (bcd && bcd.startsWith("202")) {
      fieldHints.push({ offset: i, length: 6, kind: "BCD Timestamp", sampleValue: bcd });
    }
    const bin = decodeBinaryTimestamp(s0, i);
    if (bin && bin.startsWith("202")) {
      fieldHints.push({ offset: i, length: 6, kind: "Binary Timestamp", sampleValue: bin });
    }
  }
  for (let i = 0; i + 4 <= s0.length; i++) {
    const v = readU32BE(s0, i);
    const gt = v / 1_800_000;
    if (gt >= 6 && gt <= 36) {
      fieldHints.push({ offset: i, length: 4, kind: "Possible Lat (×1.8M)", sampleValue: gt.toFixed(6) });
    }
    const t10 = v / 10_000_000;
    if (t10 >= 6 && t10 <= 36 && i % 2 === 0 && fieldHints.length < 24) {
      fieldHints.push({ offset: i, length: 4, kind: "Possible Lat (×10M)", sampleValue: t10.toFixed(6) });
    }
  }

  return {
    ok: true,
    sampleCount: samples.length,
    minLen,
    maxLen,
    columns,
    checksumHits: checksumHits.slice(0, 12),
    fieldHints: fieldHints.slice(0, 12),
  };
}
