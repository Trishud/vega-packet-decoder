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

const JIMI_PROTOS: Record<number, string> = {
  0x01: "login",
  0x13: "heartbeat",
  0x22: "gps_location",
  0x27: "alarm_jimi",
  0x2c: "lbs_wifi",
  0x32: "gps_lbs_ext",
  0x33: "alarm_ext",
  0x70: "battery_report",
  0x8a: "time_sync",
  0x94: "iccid_info",
  0xf1: "wifi_positioning",
};

function buildJimiAck(proto: number, serial: number): string {
  const body = new Uint8Array([0x05, proto & 0xff, (serial >> 8) & 0xff, serial & 0xff]);
  const crc = crc16ITU(body);
  return bytesToHex([0x78, 0x78, ...body, (crc >> 8) & 0xff, crc & 0xff, 0x0d, 0x0a], " ");
}

export function decodeJimi(rawInput: string): DecodeOutcome {
  let b: Uint8Array;
  try {
    b = hexToBytes(rawInput);
  } catch (e) {
    return { ok: false, protocol: "jimi", error: (e as Error).message };
  }
  if (b.length < 10) {
    return { ok: false, protocol: "jimi", error: `Jimi frame too short (${b.length} bytes).` };
  }
  const start = readU16BE(b, 0);
  if (start !== 0x7878 && start !== 0x7979) {
    return { ok: false, protocol: "jimi", error: `Invalid Jimi start bits 0x${hex4(start)} (expected 7878 or 7979).`, offset: 0 };
  }

  const isTypeB = start === 0x7979;
  const lenOff = 2;
  const lenSize = isTypeB ? 2 : 1;
  const length = isTypeB ? readU16BE(b, lenOff) : b[lenOff];
  const protoOff = lenOff + lenSize;
  const proto = b[protoOff];
  const crcOff = Math.max(protoOff + 1, Math.min(b.length - 4, protoOff + length - 2));
  const crcActual = crcOff + 2 <= b.length ? readU16BE(b, crcOff) : 0;
  const crcExpected = crc16ITU(b, lenOff, crcOff);
  const crcValid = crcOff + 2 <= b.length && crcActual === crcExpected;
  const serialOff = crcOff - 2;
  const serial = serialOff >= protoOff + 1 ? readU16BE(b, serialOff) : 0;
  const packetType = JIMI_PROTOS[proto] ?? `0x${hex2(proto)}`;
  const warnings: string[] = [];

  if (!crcValid) {
    warnings.push(`CRC-ITU mismatch: got 0x${hex4(crcActual)}, expected 0x${hex4(crcExpected)}.`);
  }

  const fields: DecodedField[] = [
    { key: "start", label: "Start Bits", value: `0x${hex4(start)}`, start: 0, end: 2, raw: bytesToHex(b.slice(0, 2), " "), category: "framing" },
    { key: "length", label: "Length", value: length, unit: "bytes", start: lenOff, end: lenOff + lenSize, raw: bytesToHex(b.slice(lenOff, lenOff + lenSize), " "), category: "header" },
    { key: "protocol", label: "Protocol ID", value: `0x${hex2(proto)} (${packetType})`, start: protoOff, end: protoOff + 1, raw: hex2(proto), category: "header" },
  ];

  const dataStart = protoOff + 1;
  let imei: string | undefined;
  let location: LocationPoint | undefined;

  if (proto === 0x01 && serialOff >= dataStart + 8) {
    const rawImei = readBcdString(b, dataStart, 8);
    imei = rawImei.startsWith("0") ? rawImei.slice(1) : rawImei;
    fields.push({ key: "imei", label: "IMEI", value: imei, start: dataStart, end: dataStart + 8, raw: bytesToHex(b.slice(dataStart, dataStart + 8), " "), category: "identity" });
    if (serialOff >= dataStart + 10) {
      fields.push({ key: "modelCode", label: "Model / Type ID", value: `0x${hex4(readU16BE(b, dataStart + 8))}`, start: dataStart + 8, end: dataStart + 10, raw: bytesToHex(b.slice(dataStart + 8, dataStart + 10), " "), category: "identity" });
    }
  } else if (proto === 0x2c && serialOff >= dataStart + 10) {
    // Jimi LBS + WiFi Positioning
    const ts = decodeBinaryTimestamp(b, dataStart);
    fields.push({ key: "timestamp", label: "Date/Time (UTC)", value: ts ?? "Invalid", start: dataStart, end: dataStart + 6, raw: bytesToHex(b.slice(dataStart, dataStart + 6), " "), category: "time" });
    const mcc = readU16BE(b, dataStart + 6);
    const mnc = b[dataStart + 8];
    const lbsCount = b[dataStart + 9];
    fields.push({ key: "mcc", label: "MCC", value: mcc, start: dataStart + 6, end: dataStart + 8, raw: bytesToHex(b.slice(dataStart + 6, dataStart + 8), " "), category: "io" });
    fields.push({ key: "mnc", label: "MNC", value: mnc, start: dataStart + 8, end: dataStart + 9, raw: hex2(mnc), category: "io" });
    fields.push({ key: "lbsCount", label: "Cell Towers", value: lbsCount, start: dataStart + 9, end: dataStart + 10, raw: hex2(lbsCount), category: "io" });
    let p = dataStart + 10;
    for (let i = 0; i < Math.min(lbsCount, 8) && p + 6 <= serialOff; i++) {
      const lac = readU16BE(b, p);
      const cid = (b[p + 2] << 16) | (b[p + 3] << 8) | b[p + 4];
      const rssi = b[p + 5];
      fields.push({ key: `cell_${i}`, label: `Cell #${i + 1}`, value: `LAC ${lac} / CID ${cid} / RSSI -${rssi} dBm`, start: p, end: p + 6, raw: bytesToHex(b.slice(p, p + 6), " "), category: "io" });
      p += 6;
    }
    if (p < serialOff) {
      const wifiCount = b[p];
      fields.push({ key: "wifiCount", label: "WiFi APs", value: wifiCount, start: p, end: p + 1, raw: hex2(wifiCount), category: "io" });
      p += 1;
      for (let i = 0; i < Math.min(wifiCount, 8) && p + 7 <= serialOff; i++) {
        const mac = bytesToHex(b.slice(p, p + 6), ":");
        const rssi = b[p + 6];
        fields.push({ key: `wifi_${i}`, label: `WiFi #${i + 1}`, value: `${mac} (-${rssi} dBm)`, start: p, end: p + 7, raw: bytesToHex(b.slice(p, p + 7), " "), category: "io" });
        p += 7;
      }
    }
    if (p < serialOff) {
      fields.push({ key: "tail", label: "Remaining Payload", value: bytesToHex(b.slice(p, serialOff), " "), start: p, end: serialOff, raw: bytesToHex(b.slice(p, serialOff), " "), category: "payload" });
    }
  } else if ((proto === 0x22 || proto === 0x32 || proto === 0x27) && serialOff >= dataStart + 18) {
    const ts = decodeBinaryTimestamp(b, dataStart);
    const sats = b[dataStart + 6] & 0x0f;
    const latRaw = readU32BE(b, dataStart + 7);
    const lonRaw = readU32BE(b, dataStart + 11);
    const speed = b[dataStart + 15];
    const cs = readU16BE(b, dataStart + 16);
    const fixed = (cs & 0x1000) !== 0;
    let lat = Number((latRaw / 1_800_000).toFixed(6));
    let lon = Number((lonRaw / 1_800_000).toFixed(6));
    if ((cs & 0x0400) === 0) lat = -lat;
    if ((cs & 0x0800) !== 0) lon = -lon;
    fields.push({ key: "timestamp", label: "Date/Time (UTC)", value: ts ?? "Invalid", start: dataStart, end: dataStart + 6, raw: bytesToHex(b.slice(dataStart, dataStart + 6), " "), category: "time" });
    fields.push({ key: "satellites", label: "Satellites", value: sats, start: dataStart + 6, end: dataStart + 7, raw: hex2(b[dataStart + 6]), category: "gps" });
    fields.push({ key: "latitude", label: "Latitude", value: lat, unit: "°", start: dataStart + 7, end: dataStart + 11, raw: bytesToHex(b.slice(dataStart + 7, dataStart + 11), " "), category: "gps" });
    fields.push({ key: "longitude", label: "Longitude", value: lon, unit: "°", start: dataStart + 11, end: dataStart + 15, raw: bytesToHex(b.slice(dataStart + 11, dataStart + 15), " "), category: "gps" });
    fields.push({ key: "speed", label: "Speed", value: speed, unit: "km/h", start: dataStart + 15, end: dataStart + 16, raw: hex2(speed), category: "gps" });
    fields.push({ key: "courseStatus", label: "Course & Status", value: `${cs & 0x03ff}°`, start: dataStart + 16, end: dataStart + 18, raw: bytesToHex(b.slice(dataStart + 16, dataStart + 18), " "), category: "gps", note: `Fix=${fixed ? "yes" : "no"}` });
    if (serialOff > dataStart + 18) {
      fields.push({ key: "ext", label: "LBS / Alarm / Battery", value: bytesToHex(b.slice(dataStart + 18, serialOff), " "), start: dataStart + 18, end: serialOff, raw: bytesToHex(b.slice(dataStart + 18, serialOff), " "), category: "io" });
    }
    location = { lat, lon, speedKmh: speed, course: cs & 0x03ff, satellites: sats, timestamp: ts ?? undefined, valid: fixed };
  } else if (proto === 0x70 && serialOff >= dataStart + 2) {
    const pct = b[dataStart];
    const volt = b[dataStart + 1];
    fields.push({ key: "battPct", label: "Battery Percent", value: pct, unit: "%", start: dataStart, end: dataStart + 1, raw: hex2(pct), category: "battery" });
    fields.push({ key: "battVolt", label: "Voltage Raw", value: Number((volt / 10).toFixed(1)), unit: "V", start: dataStart + 1, end: dataStart + 2, raw: hex2(volt), category: "battery" });
  } else if (serialOff > dataStart) {
    fields.push({ key: "payload", label: "Payload", value: bytesToHex(b.slice(dataStart, serialOff), " "), start: dataStart, end: serialOff, raw: bytesToHex(b.slice(dataStart, serialOff), " "), category: "payload" });
  }

  fields.push({ key: "serial", label: "Serial Number", value: serial, start: serialOff, end: crcOff, raw: bytesToHex(b.slice(serialOff, crcOff), " "), category: "header" });
  fields.push({ key: "crc", label: "CRC-ITU", value: `0x${hex4(crcActual)}`, start: crcOff, end: crcOff + 2, raw: bytesToHex(b.slice(crcOff, crcOff + 2), " "), category: "checksum", note: crcValid ? "Valid" : `Expected 0x${hex4(crcExpected)}` });
  if (b.length >= crcOff + 4) {
    fields.push({ key: "stop", label: "Stop Bits", value: `0x${hex4(readU16BE(b, crcOff + 2))}`, start: crcOff + 2, end: crcOff + 4, raw: bytesToHex(b.slice(crcOff + 2, crcOff + 4), " "), category: "framing" });
  }

  const ackHex = [0x01, 0x13, 0x22, 0x27, 0x2c, 0x32, 0x70].includes(proto) ? buildJimiAck(proto, serial) : undefined;

  return {
    ok: true,
    packet: {
      protocol: "jimi",
      protocolName: "Jimi / Tracksolid (VL / LL / JC)",
      mode: "hex",
      packetType,
      variant: isTypeB ? "Type B (0x7979)" : "Type A (0x7878)",
      summary: `${packetType}${imei ? ` · IMEI ${imei}` : ""}${location ? ` · ${location.lat}, ${location.lon}` : ""} · seq #${serial}`,
      imei,
      rawBytes: Array.from(b),
      rawText: bytesToHex(b, " "),
      checksum: { algorithm: "CRC-ITU (CRC-16/X-25)", expected: `0x${hex4(crcExpected)}`, actual: `0x${hex4(crcActual)}`, valid: crcValid, rangeStart: lenOff, rangeEnd: crcOff },
      expectedAck: ackHex ? { hex: ackHex, description: `10-byte Jimi/Tracksolid ACK for protocol 0x${hex2(proto)}, seq #${serial}.` } : undefined,
      location,
      fields,
      warnings,
    },
  };
}
