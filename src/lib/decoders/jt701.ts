import {
  bytesToAscii,
  bytesToHex,
  decodeBcdTimestamp,
  hex2,
  hexToBytes,
  readBcdString,
  readU16BE,
  unescapeJT701,
} from "../bytes";
import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

export function decodeJt701(rawInput: string): DecodeOutcome {
  const trimmed = rawInput.trim();

  // ASCII frame: (deviceId,cmd,...)
  if (trimmed.startsWith("(") && trimmed.endsWith(")")) {
    const body = trimmed.slice(1, -1);
    const parts = body.split(",");
    const fields: DecodedField[] = [
      { key: "start", label: "Start", value: "(", start: 0, end: 1, raw: "(", category: "framing" },
    ];
    let cursor = 1;
    for (let i = 0; i < parts.length; i++) {
      fields.push({
        key: `p_${i}`,
        label: i === 0 ? "Device ID" : i === 1 ? "Command / Msg ID" : `Field ${i}`,
        value: parts[i],
        start: cursor,
        end: cursor + parts[i].length,
        raw: parts[i],
        category: i === 0 ? "identity" : i === 1 ? "header" : "payload",
      });
      cursor += parts[i].length + 1;
    }
    fields.push({ key: "end", label: "End", value: ")", start: trimmed.length - 1, end: trimmed.length, raw: ")", category: "framing" });
    return {
      ok: true,
      packet: {
        protocol: "jt701",
        protocolName: "Jointech JT701 E-Lock",
        mode: "ascii",
        packetType: parts[1] ?? "ascii_frame",
        summary: `ASCII · ID ${parts[0] ?? "?"} · ${parts[1] ?? ""}`,
        imei: parts[0],
        variant: "ASCII (...)",
        rawText: trimmed,
        fields,
        warnings: [],
        expectedAck: { ascii: `(P01,${parts[0] ?? "ID"})`, description: "ASCII JT701 messages typically reply with a matching header/command ACK if requested." },
      },
    };
  }

  let rawBytes: Uint8Array;
  try {
    rawBytes = hexToBytes(trimmed);
  } catch (e) {
    return { ok: false, protocol: "jt701", error: (e as Error).message };
  }
  if (rawBytes.length < 11 || rawBytes[0] !== 0x24) {
    return { ok: false, protocol: "jt701", error: "JT701 binary frame must start with 0x24 ('$') or ASCII with '('." };
  }
  // Unescape inner frame if needed
  const hasEnd = rawBytes[rawBytes.length - 1] === 0x29;
  const b = unescapeJT701(rawBytes);

  // Device ID (5 BCD bytes), Data Type (1B), Proto Ver (1B), Payload Len (2B)
  const devId = readBcdString(b, 1, 5);
  const dataType = b[6];
  const protoVer = b[7];
  const payloadLen = b.length >= 10 ? readU16BE(b, 8) : 0;

  // Handle ASCII wrapped inside binary frame
  if (rawBytes[0] === 0x24 && rawBytes[1] === 0x28) {
    const txt = bytesToAscii(rawBytes);
    return decodeJt701(txt.slice(1));
  }

  const fields: DecodedField[] = [
    { key: "head", label: "Header ('$ ')", value: "0x24", start: 0, end: 1, raw: "24", category: "framing" },
    { key: "devId", label: "Device ID (BCD)", value: devId, start: 1, end: 6, raw: bytesToHex(b.slice(1, 6), " "), category: "identity" },
    { key: "dataType", label: "Data Type", value: dataType === 1 ? "Location (1)" : dataType === 2 ? "Alarm (2)" : dataType === 3 ? "History (3)" : String(dataType), start: 6, end: 7, raw: hex2(dataType), category: "header" },
    { key: "ver", label: "Protocol Version", value: `0x${hex2(protoVer)}`, start: 7, end: 8, raw: hex2(protoVer), category: "header" },
    { key: "len", label: "Data Length", value: payloadLen, unit: "bytes", start: 8, end: 10, raw: bytesToHex(b.slice(8, 10), " "), category: "header" },
  ];

  let location: LocationPoint | undefined;
  const p = 10;
  if (b.length >= p + 22) {
    const ts = decodeBcdTimestamp(b, p);
    fields.push({ key: "ts", label: "Timestamp (UTC)", value: ts ?? "Invalid", start: p, end: p + 6, raw: bytesToHex(b.slice(p, p + 6), " "), category: "time" });
    const latStr = readBcdString(b, p + 6, 4);
    const lonStr = readBcdString(b, p + 10, 5);
    const flags = b[p + 14];
    const latDeg = Number.parseInt(latStr.slice(0, 2), 10) + Number.parseFloat(`${latStr.slice(2, 4)}.${latStr.slice(4)}`) / 60;
    const lonDeg = Number.parseInt(lonStr.slice(0, 3), 10) + Number.parseFloat(`${lonStr.slice(3, 5)}.${lonStr.slice(5, 9)}`) / 60;
    const lat = Number.isFinite(latDeg) ? Number(((flags & 0x04) === 0 ? -latDeg : latDeg).toFixed(6)) : undefined;
    const lon = Number.isFinite(lonDeg) ? Number(((flags & 0x08) === 0 ? -lonDeg : lonDeg).toFixed(6)) : undefined;
    if (lat !== undefined && lon !== undefined) {
      fields.push({ key: "lat", label: "Latitude (BCD DDM)", value: lat, unit: "°", start: p + 6, end: p + 10, raw: bytesToHex(b.slice(p + 6, p + 10), " "), category: "gps" });
      fields.push({ key: "lon", label: "Longitude (BCD DDM)", value: lon, unit: "°", start: p + 10, end: p + 15, raw: bytesToHex(b.slice(p + 10, p + 15), " "), category: "gps" });
      location = { lat, lon, timestamp: ts ?? undefined, valid: (flags & 0x01) !== 0 };
    }
    if (b.length >= p + 17) {
      fields.push({ key: "speed", label: "Speed", value: b[p + 15], unit: "km/h", start: p + 15, end: p + 16, raw: hex2(b[p + 15]), category: "gps" });
      fields.push({ key: "course", label: "Direction", value: b[p + 16] * 2, unit: "°", start: p + 16, end: p + 17, raw: hex2(b[p + 16]), category: "gps" });
      if (location) {
        location.speedKmh = b[p + 15];
        location.course = b[p + 16] * 2;
      }
    }
    if (b.length >= p + 22) {
      fields.push({ key: "status", label: "Lock / Seal Status", value: bytesToHex(b.slice(p + 17, p + 22), " "), start: p + 17, end: p + 22, raw: bytesToHex(b.slice(p + 17, p + 22), " "), category: "status" });
    }
  } else if (b.length > 10) {
    const endIdx = hasEnd ? b.length - 1 : b.length;
    fields.push({ key: "payload", label: "Payload", value: bytesToHex(b.slice(10, endIdx), " "), start: 10, end: endIdx, raw: bytesToHex(b.slice(10, endIdx), " "), category: "payload" });
  }

  if (hasEnd) {
    fields.push({ key: "end", label: "End (')')", value: "0x29", start: b.length - 1, end: b.length, raw: "29", category: "framing" });
  }

  return {
    ok: true,
    packet: {
      protocol: "jt701",
      protocolName: "Jointech JT701 E-Lock",
      mode: "hex",
      packetType: dataType === 2 ? "alarm" : "location",
      variant: "Binary (0x24..0x29)",
      summary: `JT701 · ID ${devId} · type=${dataType}${location ? ` · ${location.lat}, ${location.lon}` : ""}`,
      imei: devId,
      rawBytes: Array.from(b),
      rawText: bytesToHex(b, " "),
      location,
      fields,
      warnings: hasEnd ? [] : ["Missing trailing 0x29 (')') end marker."],
    },
  };
}
