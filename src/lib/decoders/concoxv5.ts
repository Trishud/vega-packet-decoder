import {
  bytesToAscii,
  bytesToHex,
  crc16ITU,
  decodeBinaryTimestamp,
  hex2,
  hex4,
  hexToBytes,
  readU16BE,
  readU32BE,
} from "../bytes";
import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

const V5_PROTOS: Record<number, string> = {
  0x01: "login_v5",
  0x13: "heartbeat",
  0x15: "command_reply",
  0x21: "command_reply_ext",
  0x22: "gps_lbs_v5",
  0x26: "alarm_lbs",
  0x27: "alarm_ext",
  0x80: "server_command",
  0x8a: "time_sync",
  0x94: "info_transfer",
  0xa0: "gps_lbs_4g",
  0xa1: "lbs_4g_multi",
  0xa4: "alarm_4g",
};

const INFO_SUBTYPES: Record<number, string> = {
  0x00: "External Power Voltage",
  0x04: "Terminal Status Sync",
  0x05: "Door / IO Status",
  0x09: "Self-Test / Diagnostic",
  0x0a: "SIM ICCID / IMSI",
};

function buildV5Ack(proto: number, serial: number): string {
  const body = new Uint8Array([0x05, proto & 0xff, (serial >> 8) & 0xff, serial & 0xff]);
  const crc = crc16ITU(body);
  return bytesToHex([0x78, 0x78, ...body, (crc >> 8) & 0xff, crc & 0xff, 0x0d, 0x0a], " ");
}

export function decodeConcoxV5(rawInput: string): DecodeOutcome {
  let b: Uint8Array;
  try {
    b = hexToBytes(rawInput);
  } catch (e) {
    return { ok: false, protocol: "concoxv5", error: (e as Error).message };
  }
  if (b.length < 10) {
    return { ok: false, protocol: "concoxv5", error: `Concox V5 frame too short (${b.length} bytes).` };
  }
  const start = readU16BE(b, 0);
  if (start !== 0x7878 && start !== 0x7979) {
    return { ok: false, protocol: "concoxv5", error: `Invalid start bits 0x${hex4(start)} (expected 7878 or 7979).`, offset: 0 };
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
  const packetType = V5_PROTOS[proto] ?? `0x${hex2(proto)}`;
  const warnings: string[] = [];

  if (!crcValid) {
    warnings.push(`CRC-ITU mismatch: got 0x${hex4(crcActual)}, expected 0x${hex4(crcExpected)}.`);
  }

  const fields: DecodedField[] = [
    { key: "start", label: "Start Bits", value: `0x${hex4(start)}`, start: 0, end: 2, raw: bytesToHex(b.slice(0, 2), " "), category: "framing", note: isTypeB ? "Extended 0x7979 (2B length)" : "Standard 0x7878" },
    { key: "length", label: "Length", value: length, unit: "bytes", start: lenOff, end: lenOff + lenSize, raw: bytesToHex(b.slice(lenOff, lenOff + lenSize), " "), category: "header" },
    { key: "protocol", label: "Protocol ID", value: `0x${hex2(proto)} (${packetType})`, start: protoOff, end: protoOff + 1, raw: hex2(proto), category: "header" },
  ];

  const dataStart = protoOff + 1;
  let location: LocationPoint | undefined;

  if ((proto === 0xa0 || proto === 0xa4 || proto === 0x22) && serialOff >= dataStart + 18) {
    const ts = decodeBinaryTimestamp(b, dataStart);
    const qty = b[dataStart + 6];
    const sats = qty & 0x0f;
    const latRaw = readU32BE(b, dataStart + 7);
    const lonRaw = readU32BE(b, dataStart + 11);
    const speed = b[dataStart + 15];
    const cs = readU16BE(b, dataStart + 16);
    const fixed = (cs & 0x1000) !== 0;
    const isWest = (cs & 0x0800) !== 0;
    const isNorth = (cs & 0x0400) !== 0;
    const course = cs & 0x03ff;
    let lat = Number((latRaw / 1_800_000).toFixed(6));
    let lon = Number((lonRaw / 1_800_000).toFixed(6));
    if (!isNorth) lat = -lat;
    if (isWest) lon = -lon;

    fields.push({ key: "timestamp", label: "Date/Time (UTC)", value: ts ?? "Invalid", start: dataStart, end: dataStart + 6, raw: bytesToHex(b.slice(dataStart, dataStart + 6), " "), category: "time" });
    fields.push({ key: "satellites", label: "Satellites", value: sats, start: dataStart + 6, end: dataStart + 7, raw: hex2(qty), category: "gps" });
    fields.push({ key: "latitude", label: "Latitude", value: lat, unit: "°", start: dataStart + 7, end: dataStart + 11, raw: bytesToHex(b.slice(dataStart + 7, dataStart + 11), " "), category: "gps" });
    fields.push({ key: "longitude", label: "Longitude", value: lon, unit: "°", start: dataStart + 11, end: dataStart + 15, raw: bytesToHex(b.slice(dataStart + 11, dataStart + 15), " "), category: "gps" });
    fields.push({ key: "speed", label: "Speed", value: speed, unit: "km/h", start: dataStart + 15, end: dataStart + 16, raw: hex2(speed), category: "gps" });
    fields.push({ key: "courseStatus", label: "Course & Status", value: `${course}°`, start: dataStart + 16, end: dataStart + 18, raw: bytesToHex(b.slice(dataStart + 16, dataStart + 18), " "), category: "gps", note: `Fix=${fixed ? "yes" : "no"}` });

    let p = dataStart + 18;
    // 4G frames (0xA0 / 0xA4): MCC(2) + MNC(1 or 2) + LAC(4) + CellID(4 or 8)
    if ((proto === 0xa0 || proto === 0xa4) && p + 12 <= serialOff) {
      const mcc = readU16BE(b, p);
      const hasLongMnc = (mcc & 0x8000) !== 0;
      const mncLen = hasLongMnc ? 2 : 1;
      const mnc = mncLen === 2 ? readU16BE(b, p + 2) : b[p + 2];
      const lacOff = p + 2 + mncLen;
      const lac = readU32BE(b, lacOff);
      const cid = readU32BE(b, lacOff + 4);
      fields.push({ key: "mcc", label: "MCC (4G)", value: mcc & 0x7fff, start: p, end: p + 2, raw: bytesToHex(b.slice(p, p + 2), " "), category: "io", note: hasLongMnc ? "2-byte MNC flag set" : "1-byte MNC" });
      fields.push({ key: "mnc", label: "MNC (4G)", value: mnc, start: p + 2, end: lacOff, raw: bytesToHex(b.slice(p + 2, lacOff), " "), category: "io" });
      fields.push({ key: "lac", label: "LAC / TAC (4G)", value: lac, start: lacOff, end: lacOff + 4, raw: bytesToHex(b.slice(lacOff, lacOff + 4), " "), category: "io" });
      fields.push({ key: "cellId", label: "Cell ID (4G)", value: cid, start: lacOff + 4, end: lacOff + 8, raw: bytesToHex(b.slice(lacOff + 4, lacOff + 8), " "), category: "io" });
      p = lacOff + 8;
    }
    if (p < serialOff) {
      fields.push({ key: "extTail", label: "ACC / Status / Mileage", value: bytesToHex(b.slice(p, serialOff), " "), start: p, end: serialOff, raw: bytesToHex(b.slice(p, serialOff), " "), category: "status" });
    }
    location = { lat, lon, speedKmh: speed, course, satellites: sats, timestamp: ts ?? undefined, valid: fixed };
  } else if (proto === 0x94 && serialOff > dataStart) {
    const sub = b[dataStart];
    fields.push({ key: "subProto", label: "Info Sub-Type", value: `0x${hex2(sub)}`, start: dataStart, end: dataStart + 1, raw: hex2(sub), category: "header", note: INFO_SUBTYPES[sub] ?? "Vendor info" });
    if (sub === 0x00 && serialOff >= dataStart + 3) {
      const mv = readU16BE(b, dataStart + 1);
      fields.push({ key: "extVolt", label: "External Voltage", value: Number((mv / 100).toFixed(2)), unit: "V", start: dataStart + 1, end: dataStart + 3, raw: bytesToHex(b.slice(dataStart + 1, dataStart + 3), " "), category: "battery" });
    } else if (serialOff > dataStart + 1) {
      fields.push({ key: "infoData", label: "Info Payload", value: bytesToHex(b.slice(dataStart + 1, serialOff), " "), start: dataStart + 1, end: serialOff, raw: bytesToHex(b.slice(dataStart + 1, serialOff), " "), category: "payload" });
    }
  } else if ((proto === 0x15 || proto === 0x21) && serialOff > dataStart + 5) {
    const cmdLen = b[dataStart];
    const flagEnd = Math.min(serialOff, dataStart + 5);
    fields.push({ key: "cmdLen", label: "Reply Length", value: cmdLen, start: dataStart, end: dataStart + 1, raw: hex2(cmdLen), category: "header" });
    fields.push({ key: "serverFlag", label: "Server Flag Bit", value: bytesToHex(b.slice(dataStart + 1, flagEnd), " "), start: dataStart + 1, end: flagEnd, raw: bytesToHex(b.slice(dataStart + 1, flagEnd), " "), category: "header" });
    if (serialOff > flagEnd) {
      fields.push({ key: "replyText", label: "Device Reply (ASCII)", value: bytesToAscii(b, flagEnd, serialOff), start: flagEnd, end: serialOff, raw: bytesToHex(b.slice(flagEnd, serialOff), " "), category: "payload" });
    }
  } else if (serialOff > dataStart) {
    fields.push({ key: "payload", label: "Payload", value: bytesToHex(b.slice(dataStart, serialOff), " "), start: dataStart, end: serialOff, raw: bytesToHex(b.slice(dataStart, serialOff), " "), category: "payload" });
  }

  fields.push({ key: "serial", label: "Serial Number", value: serial, start: serialOff, end: crcOff, raw: bytesToHex(b.slice(serialOff, crcOff), " "), category: "header" });
  fields.push({ key: "crc", label: "CRC-ITU", value: `0x${hex4(crcActual)}`, start: crcOff, end: crcOff + 2, raw: bytesToHex(b.slice(crcOff, crcOff + 2), " "), category: "checksum", note: crcValid ? "Valid" : `Expected 0x${hex4(crcExpected)}` });
  if (b.length >= crcOff + 4) {
    fields.push({ key: "stop", label: "Stop Bits", value: `0x${hex4(readU16BE(b, crcOff + 2))}`, start: crcOff + 2, end: crcOff + 4, raw: bytesToHex(b.slice(crcOff + 2, crcOff + 4), " "), category: "framing" });
  }

  const ackHex = [0x01, 0x13, 0x22, 0xa0, 0xa4].includes(proto) ? buildV5Ack(proto, serial) : undefined;

  return {
    ok: true,
    packet: {
      protocol: "concoxv5",
      protocolName: "Concox V5 (4G Extended)",
      mode: "hex",
      packetType,
      variant: isTypeB ? "Type B (0x7979)" : "Type A (0x7878)",
      summary: `${packetType}${location ? ` · ${location.lat}, ${location.lon}` : ""} · seq #${serial}`,
      rawBytes: Array.from(b),
      rawText: bytesToHex(b, " "),
      checksum: { algorithm: "CRC-ITU (CRC-16/X-25)", expected: `0x${hex4(crcExpected)}`, actual: `0x${hex4(crcActual)}`, valid: crcValid, rangeStart: lenOff, rangeEnd: crcOff },
      expectedAck: ackHex ? { hex: ackHex, description: `10-byte GT06/V5 ACK for protocol 0x${hex2(proto)}, seq #${serial}.` } : undefined,
      location,
      fields,
      warnings,
    },
  };
}
