import {
  bytesToHex,
  crc16ITU,
  decodeBinaryTimestamp,
  hex2,
  hex4,
  hexToBytes,
  readBcdString,
  readU16BE,
  readU32BE,
} from "../bytes";
import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

const PROTO_NAMES: Record<number, string> = {
  0x01: "login",
  0x12: "location",
  0x13: "heartbeat",
  0x15: "command_reply",
  0x16: "alarm",
  0x1a: "address_query",
  0x21: "command_reply_ext",
  0x22: "gps_lbs_2",
  0x26: "gps_lbs_status_2",
  0x28: "lbs_multi_1",
  0x2c: "lbs_wifi",
  0x80: "server_command",
  0x8a: "time_sync",
  0x94: "iccid_info",
  0xe1: "periph_status",
};

const BASIC_ALARMS = ["normal", "shock", "power_cut", "low_battery", "sos"];

function buildAck(proto: number, serial: number): string {
  const body = new Uint8Array([0x05, proto & 0xff, (serial >> 8) & 0xff, serial & 0xff]);
  const crc = crc16ITU(body);
  return bytesToHex([0x78, 0x78, ...body, (crc >> 8) & 0xff, crc & 0xff, 0x0d, 0x0a], " ");
}

function buildTimeSyncAck(serial: number): string {
  const now = new Date();
  const body = new Uint8Array([
    0x0b,
    0x8a,
    now.getUTCFullYear() - 2000,
    now.getUTCMonth() + 1,
    now.getUTCDate(),
    now.getUTCHours(),
    now.getUTCMinutes(),
    now.getUTCSeconds(),
    (serial >> 8) & 0xff,
    serial & 0xff,
  ]);
  const crc = crc16ITU(body);
  return bytesToHex([0x78, 0x78, ...body, (crc >> 8) & 0xff, crc & 0xff, 0x0d, 0x0a], " ");
}

function parseGpsBlock(
  b: Uint8Array,
  off: number,
  fields: DecodedField[],
): { location?: LocationPoint; nextOff: number } {
  if (off + 18 > b.length) return { nextOff: off };
  const ts = decodeBinaryTimestamp(b, off);
  fields.push({
    key: "timestamp",
    label: "Date/Time (UTC)",
    value: ts ?? "Invalid",
    start: off,
    end: off + 6,
    raw: bytesToHex(b.slice(off, off + 6), " "),
    category: "time",
  });
  const qty = b[off + 6];
  const sats = qty & 0x0f;
  fields.push({
    key: "satellites",
    label: "GPS Info / Satellites",
    value: sats,
    start: off + 6,
    end: off + 7,
    raw: hex2(qty),
    category: "gps",
    note: `GPS len=${(qty >> 4) & 0x0f}, sats=${sats}`,
  });

  const latRaw = readU32BE(b, off + 7);
  const lonRaw = readU32BE(b, off + 11);
  const speed = b[off + 15];
  const courseStatus = readU16BE(b, off + 16);

  const gpsPositioned = (courseStatus & 0x1000) !== 0;
  const isWest = (courseStatus & 0x0800) !== 0;
  const isNorth = (courseStatus & 0x0400) !== 0;
  const course = courseStatus & 0x03ff;

  let lat = Number((latRaw / 1800000).toFixed(6));
  let lon = Number((lonRaw / 1800000).toFixed(6));
  if (!isNorth) lat = -lat;
  if (isWest) lon = -lon;

  fields.push({
    key: "latitude",
    label: "Latitude",
    value: lat,
    unit: "°",
    start: off + 7,
    end: off + 11,
    raw: bytesToHex(b.slice(off + 7, off + 11), " "),
    category: "gps",
    note: `${latRaw} / 1,800,000 (${isNorth ? "N" : "S"})`,
  });
  fields.push({
    key: "longitude",
    label: "Longitude",
    value: lon,
    unit: "°",
    start: off + 11,
    end: off + 15,
    raw: bytesToHex(b.slice(off + 11, off + 15), " "),
    category: "gps",
    note: `${lonRaw} / 1,800,000 (${isWest ? "W" : "E"})`,
  });
  fields.push({
    key: "speed",
    label: "Speed",
    value: speed,
    unit: "km/h",
    start: off + 15,
    end: off + 16,
    raw: hex2(speed),
    category: "gps",
  });
  fields.push({
    key: "courseStatus",
    label: "Course & Status",
    value: `${course}°`,
    start: off + 16,
    end: off + 18,
    raw: bytesToHex(b.slice(off + 16, off + 18), " "),
    category: "gps",
    note: `Fixed=${gpsPositioned ? "yes" : "no"}, ${isNorth ? "N" : "S"}/${isWest ? "W" : "E"}`,
  });

  return {
    location: {
      lat,
      lon,
      speedKmh: speed,
      course,
      satellites: sats,
      timestamp: ts ?? undefined,
      valid: gpsPositioned,
    },
    nextOff: off + 18,
  };
}

export function decodeGt06(rawInput: string): DecodeOutcome {
  let b: Uint8Array;
  try {
    b = hexToBytes(rawInput);
  } catch (e) {
    return { ok: false, protocol: "gt06", error: (e as Error).message };
  }
  if (b.length < 10) {
    return { ok: false, protocol: "gt06", error: `GT06 frame too short (${b.length} bytes, minimum 10).` };
  }
  const start = readU16BE(b, 0);
  if (start !== 0x7878 && start !== 0x7979) {
    return { ok: false, protocol: "gt06", error: `Invalid start bits 0x${hex4(start)} (expected 7878 or 7979).`, offset: 0 };
  }

  const isTypeB = start === 0x7979;
  const lenOff = 2;
  const lenSize = isTypeB ? 2 : 1;
  const length = isTypeB ? readU16BE(b, lenOff) : b[lenOff];
  const protoOff = lenOff + lenSize;
  const proto = b[protoOff];
  const expectedTotal = protoOff + length + 2; // + 2 stop bytes
  const warnings: string[] = [];

  if (b.length < expectedTotal) {
    warnings.push(`Frame appears truncated: have ${b.length} bytes, length header expects ${expectedTotal}.`);
  }

  const crcOff = Math.max(protoOff + 1, Math.min(b.length - 4, protoOff + length - 2));
  const crcActual = crcOff + 2 <= b.length ? readU16BE(b, crcOff) : 0;
  const crcExpected = crc16ITU(b, lenOff, crcOff);
  const crcValid = crcOff + 2 <= b.length && crcActual === crcExpected;
  if (!crcValid) {
    warnings.push(`CRC-ITU mismatch: got 0x${hex4(crcActual)}, expected 0x${hex4(crcExpected)}.`);
  }

  const serialOff = crcOff - 2;
  const serial = serialOff >= protoOff + 1 ? readU16BE(b, serialOff) : 0;
  const packetType = PROTO_NAMES[proto] ?? `0x${hex2(proto)}`;

  const fields: DecodedField[] = [
    { key: "start", label: "Start Bits", value: `0x${hex4(start)}`, start: 0, end: 2, raw: bytesToHex(b.slice(0, 2), " "), category: "framing", note: isTypeB ? "Type B (2-byte length)" : "Type A (1-byte length)" },
    { key: "length", label: "Packet Length", value: length, unit: "bytes", start: lenOff, end: lenOff + lenSize, raw: bytesToHex(b.slice(lenOff, lenOff + lenSize), " "), category: "header" },
    { key: "protocol", label: "Protocol ID", value: `0x${hex2(proto)} (${packetType})`, start: protoOff, end: protoOff + 1, raw: hex2(proto), category: "header" },
  ];

  let imei: string | undefined;
  let location: LocationPoint | undefined;
  const dataStart = protoOff + 1;

  if (proto === 0x01 && serialOff >= dataStart + 8) {
    const rawImei = readBcdString(b, dataStart, 8);
    imei = rawImei.startsWith("0") ? rawImei.slice(1) : rawImei;
    fields.push({ key: "imei", label: "Terminal ID (IMEI)", value: imei, start: dataStart, end: dataStart + 8, raw: bytesToHex(b.slice(dataStart, dataStart + 8), " "), category: "identity" });
  } else if (proto === 0x13 && serialOff >= dataStart + 5) {
    const ti = b[dataStart];
    const batt = b[dataStart + 1];
    const gsm = b[dataStart + 2];
    const alarmIdx = (ti >> 3) & 0x07;
    fields.push({
      key: "terminalInfo",
      label: "Terminal Info",
      value: `0b${ti.toString(2).padStart(8, "0")}`,
      start: dataStart,
      end: dataStart + 1,
      raw: hex2(ti),
      category: "status",
      note: `ACC=${ti & 0x02 ? "ON" : "OFF"}, Charge=${ti & 0x04 ? "ON" : "OFF"}, Relay=${ti & 0x80 ? "CUT" : "OK"}, Alarm=${BASIC_ALARMS[alarmIdx] ?? alarmIdx}`,
    });
    fields.push({ key: "voltageLevel", label: "Battery Level", value: `${batt}/6`, start: dataStart + 1, end: dataStart + 2, raw: hex2(batt), category: "battery" });
    fields.push({ key: "gsmSignal", label: "GSM Signal", value: `${gsm}/4`, start: dataStart + 2, end: dataStart + 3, raw: hex2(gsm), category: "status" });
    fields.push({ key: "alarmLang", label: "Alarm / Language", value: bytesToHex(b.slice(dataStart + 3, dataStart + 5), " "), start: dataStart + 3, end: dataStart + 5, raw: bytesToHex(b.slice(dataStart + 3, dataStart + 5), " "), category: "status" });
  } else if ([0x12, 0x22, 0x26, 0x16].includes(proto) && serialOff >= dataStart + 18) {
    const res = parseGpsBlock(b, dataStart, fields);
    location = res.location;
    let p = res.nextOff;
    if (p + 8 <= serialOff) {
      fields.push({ key: "mcc", label: "MCC", value: readU16BE(b, p), start: p, end: p + 2, raw: bytesToHex(b.slice(p, p + 2), " "), category: "io" });
      fields.push({ key: "mnc", label: "MNC", value: b[p + 2], start: p + 2, end: p + 3, raw: hex2(b[p + 2]), category: "io" });
      fields.push({ key: "lac", label: "LAC", value: readU16BE(b, p + 3), start: p + 3, end: p + 5, raw: bytesToHex(b.slice(p + 3, p + 5), " "), category: "io" });
      const cid = (b[p + 5] << 16) | (b[p + 6] << 8) | b[p + 7];
      fields.push({ key: "cellId", label: "Cell ID", value: cid, start: p + 5, end: p + 8, raw: bytesToHex(b.slice(p + 5, p + 8), " "), category: "io" });
      p += 8;
    }
    if (p < serialOff) {
      fields.push({ key: "extra", label: "Status / Extension Bytes", value: bytesToHex(b.slice(p, serialOff), " "), start: p, end: serialOff, raw: bytesToHex(b.slice(p, serialOff), " "), category: "io" });
    }
  } else if (proto === 0x94 && serialOff > dataStart) {
    fields.push({ key: "infoSubType", label: "Sub-Protocol", value: `0x${hex2(b[dataStart])}`, start: dataStart, end: dataStart + 1, raw: hex2(b[dataStart]), category: "header" });
    if (serialOff > dataStart + 1) {
      fields.push({ key: "infoPayload", label: "Information Payload", value: bytesToHex(b.slice(dataStart + 1, serialOff), " "), start: dataStart + 1, end: serialOff, raw: bytesToHex(b.slice(dataStart + 1, serialOff), " "), category: "payload" });
    }
  } else if (serialOff > dataStart) {
    fields.push({ key: "payload", label: "Payload", value: bytesToHex(b.slice(dataStart, serialOff), " "), start: dataStart, end: serialOff, raw: bytesToHex(b.slice(dataStart, serialOff), " "), category: "payload" });
  }

  fields.push({ key: "serial", label: "Serial Number", value: serial, start: serialOff, end: crcOff, raw: bytesToHex(b.slice(serialOff, crcOff), " "), category: "header" });
  fields.push({
    key: "crc",
    label: "CRC-ITU",
    value: `0x${hex4(crcActual)}`,
    start: crcOff,
    end: crcOff + 2,
    raw: bytesToHex(b.slice(crcOff, crcOff + 2), " "),
    category: "checksum",
    note: crcValid ? "Valid" : `Expected 0x${hex4(crcExpected)}`,
  });
  if (b.length >= crcOff + 4) {
    fields.push({ key: "stop", label: "Stop Bits", value: `0x${hex4(readU16BE(b, crcOff + 2))}`, start: crcOff + 2, end: crcOff + 4, raw: bytesToHex(b.slice(crcOff + 2, crcOff + 4), " "), category: "framing" });
  }

  const ackHex = proto === 0x8a ? buildTimeSyncAck(serial) : [0x01, 0x13, 0x22, 0x26, 0x16, 0xe1].includes(proto) ? buildAck(proto, serial) : undefined;

  return {
    ok: true,
    packet: {
      protocol: "gt06",
      protocolName: "GT06 (Concox / Jimi)",
      mode: "hex",
      packetType,
      summary: `${packetType}${imei ? ` · IMEI ${imei}` : ""}${location ? ` · ${location.lat}, ${location.lon}` : ""} · seq #${serial}`,
      imei,
      variant: isTypeB ? "Type B (0x7979)" : "Type A (0x7878)",
      rawBytes: Array.from(b),
      rawText: bytesToHex(b, " "),
      checksum: {
        algorithm: "CRC-ITU (CRC-16/X-25)",
        expected: `0x${hex4(crcExpected)}`,
        actual: `0x${hex4(crcActual)}`,
        valid: crcValid,
        rangeStart: lenOff,
        rangeEnd: crcOff,
      },
      expectedAck: ackHex
        ? { hex: ackHex, description: proto === 0x8a ? "UTC time synchronization response (0x8A)." : `Standard 10-byte Type A ACK for protocol 0x${hex2(proto)}, serial ${serial}.` }
        : undefined,
      location,
      fields,
      warnings,
    },
  };
}
