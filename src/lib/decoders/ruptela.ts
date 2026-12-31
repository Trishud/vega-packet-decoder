import {
  bytesToAscii,
  bytesToHex,
  crc16Kermit,
  hex2,
  hex4,
  hexToBytes,
  readI32BE,
  readU16BE,
  readU32BE,
} from "../bytes";
import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

const CMD_NAMES: Record<number, string> = {
  0x01: "records",
  0x06: "identification",
  0x07: "command",
  0x0f: "heartbeat",
  0x44: "extended_records",
  0x64: "ack",
};

function buildRuptelaAck(): string {
  const body = new Uint8Array([0x64, 0x01]);
  const crc = crc16Kermit(body);
  return bytesToHex([0x00, 0x02, ...body, (crc >> 8) & 0xff, crc & 0xff], " ");
}

export function decodeRuptela(rawInput: string): DecodeOutcome {
  let b: Uint8Array;
  try {
    b = hexToBytes(rawInput);
  } catch (e) {
    return { ok: false, protocol: "ruptela", error: (e as Error).message };
  }
  if (b.length < 6) {
    return { ok: false, protocol: "ruptela", error: `Ruptela frame too short (${b.length} bytes, minimum 6).` };
  }

  const pktLen = readU16BE(b, 0);
  const cmd = b[2];
  const crcOff = b.length - 2;
  const crcActual = readU16BE(b, crcOff);
  const crcExpected = crc16Kermit(b, 2, crcOff);
  const valid = pktLen === b.length - 4 && crcActual === crcExpected;
  const cmdName = CMD_NAMES[cmd] ?? `0x${hex2(cmd)}`;
  const warnings: string[] = [];

  if (pktLen !== b.length - 4) {
    warnings.push(`Length field is ${pktLen} bytes, expected ${b.length - 4} (total ${b.length} - 2 len - 2 CRC).`);
  }
  if (crcActual !== crcExpected) {
    warnings.push(`CRC-16/KERMIT mismatch: got 0x${hex4(crcActual)}, expected 0x${hex4(crcExpected)}.`);
  }

  const fields: DecodedField[] = [
    { key: "length", label: "Packet Length", value: pktLen, unit: "bytes", start: 0, end: 2, raw: bytesToHex(b.slice(0, 2), " "), category: "header" },
    { key: "cmd", label: "Command ID", value: `0x${hex2(cmd)} (${cmdName})`, start: 2, end: 3, raw: hex2(cmd), category: "header" },
  ];

  let location: LocationPoint | undefined;
  let recordCount = 0;

  if ((cmd === 0x01 || cmd === 0x44) && crcOff >= 5) {
    const isExt = cmd === 0x44;
    const recordsLeft = b[3];
    recordCount = b[4];
    fields.push({ key: "recordsLeft", label: "Records Left", value: recordsLeft, start: 3, end: 4, raw: hex2(recordsLeft), category: "header" });
    fields.push({ key: "recordCount", label: "Record Count", value: recordCount, start: 4, end: 5, raw: hex2(recordCount), category: "header" });

    let off = 5;
    if (recordCount > 0 && off + (isExt ? 24 : 23) <= crcOff) {
      const ts = readU32BE(b, off);
      const tsIso = new Date(ts * 1000).toISOString();
      fields.push({ key: "r0_ts", label: "Timestamp (UTC)", value: tsIso, start: off, end: off + 4, raw: bytesToHex(b.slice(off, off + 4), " "), category: "time" });
      off += 4;
      fields.push({ key: "r0_tsExt", label: "Timestamp Ext", value: b[off], start: off, end: off + 1, raw: hex2(b[off]), category: "time" });
      off += 1;
      if (isExt) {
        fields.push({ key: "r0_recExt", label: "Record Ext", value: b[off], start: off, end: off + 1, raw: hex2(b[off]), category: "header" });
        off += 1;
      }
      fields.push({ key: "r0_prio", label: "Priority", value: b[off], start: off, end: off + 1, raw: hex2(b[off]), category: "status" });
      off += 1;

      const lon = Number((readI32BE(b, off) / 10_000_000).toFixed(7));
      fields.push({ key: "r0_lon", label: "Longitude", value: lon, unit: "°", start: off, end: off + 4, raw: bytesToHex(b.slice(off, off + 4), " "), category: "gps" });
      off += 4;

      const lat = Number((readI32BE(b, off) / 10_000_000).toFixed(7));
      fields.push({ key: "r0_lat", label: "Latitude", value: lat, unit: "°", start: off, end: off + 4, raw: bytesToHex(b.slice(off, off + 4), " "), category: "gps" });
      off += 4;

      const alt = Number((readU16BE(b, off) / 10).toFixed(1));
      fields.push({ key: "r0_alt", label: "Altitude", value: alt, unit: "m", start: off, end: off + 2, raw: bytesToHex(b.slice(off, off + 2), " "), category: "gps" });
      off += 2;

      const angle = Number((readU16BE(b, off) / 100).toFixed(2));
      fields.push({ key: "r0_angle", label: "Angle / Course", value: angle, unit: "°", start: off, end: off + 2, raw: bytesToHex(b.slice(off, off + 2), " "), category: "gps" });
      off += 2;

      const sats = b[off];
      fields.push({ key: "r0_sats", label: "Satellites", value: sats, start: off, end: off + 1, raw: hex2(sats), category: "gps" });
      off += 1;

      const speed = readU16BE(b, off);
      fields.push({ key: "r0_speed", label: "Speed", value: speed, unit: "km/h", start: off, end: off + 2, raw: bytesToHex(b.slice(off, off + 2), " "), category: "gps" });
      off += 2;

      const hdop = Number((b[off] / 10).toFixed(1));
      fields.push({ key: "r0_hdop", label: "HDOP", value: hdop, start: off, end: off + 1, raw: hex2(b[off]), category: "gps" });
      off += 1;

      const idSize = isExt ? 2 : 1;
      if (off + idSize <= crcOff) {
        const eventId = idSize === 2 ? readU16BE(b, off) : b[off];
        fields.push({ key: "r0_event", label: "Event IO ID", value: eventId, start: off, end: off + idSize, raw: bytesToHex(b.slice(off, off + idSize), " "), category: "io" });
        off += idSize;
      }

      if (off < crcOff) {
        fields.push({ key: "r0_io", label: "IO Elements / Remaining Records", value: bytesToHex(b.slice(off, crcOff), " "), start: off, end: crcOff, raw: bytesToHex(b.slice(off, crcOff), " "), category: "io" });
      }
      location = { lat, lon, speedKmh: speed, course: angle, altitudeM: alt, satellites: sats, timestamp: tsIso, valid: sats > 0 };
    }
  } else if (cmd === 0x06 && crcOff > 3) {
    fields.push({ key: "id", label: "Device ID", value: bytesToAscii(b, 3, crcOff), start: 3, end: crcOff, raw: bytesToHex(b.slice(3, crcOff), " "), category: "identity" });
  } else if (crcOff > 3) {
    fields.push({ key: "payload", label: "Payload", value: bytesToHex(b.slice(3, crcOff), " "), start: 3, end: crcOff, raw: bytesToHex(b.slice(3, crcOff), " "), category: "payload" });
  }

  fields.push({ key: "crc", label: "CRC-16/KERMIT", value: `0x${hex4(crcActual)}`, start: crcOff, end: b.length, raw: bytesToHex(b.slice(crcOff, b.length), " "), category: "checksum", note: valid ? "Valid" : `Expected 0x${hex4(crcExpected)}` });

  const ackHex = [0x01, 0x44, 0x0f].includes(cmd) ? buildRuptelaAck() : undefined;

  return {
    ok: true,
    packet: {
      protocol: "ruptela",
      protocolName: "Ruptela (FM-Pro / Eco)",
      mode: "hex",
      packetType: cmdName,
      variant: cmd === 0x44 ? "Extended Records (0x44)" : cmd === 0x01 ? "Standard Records (0x01)" : `CMD 0x${hex2(cmd)}`,
      summary: `${cmdName}${recordCount ? ` (${recordCount} rec)` : ""}${location ? ` · ${location.lat}, ${location.lon}` : ""}`,
      rawBytes: Array.from(b),
      rawText: bytesToHex(b, " "),
      checksum: { algorithm: "CRC-16/KERMIT", expected: `0x${hex4(crcExpected)}`, actual: `0x${hex4(crcActual)}`, valid, rangeStart: 2, rangeEnd: crcOff },
      expectedAck: ackHex ? { hex: ackHex, description: "6-byte Ruptela server ACK (0x64 0x01 + CRC-16/KERMIT)." } : undefined,
      location,
      fields,
      warnings,
    },
  };
}
