import { asciiToBytes, crc16IBM, hex4 } from "../bytes";
import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

function parseDdm(val: string, hemi: string): number | null {
  if (!val || val === "NA") return null;
  const num = Number.parseFloat(val);
  if (!Number.isFinite(num)) return null;
  const deg = Math.floor(num / 100);
  const min = num - deg * 100;
  let dd = deg + min / 60;
  if (hemi === "S" || hemi === "W") dd = -dd;
  return Number(dd.toFixed(6));
}

function parseWialonDateTime(d: string, t: string): string | undefined {
  if (!d || !t || d === "NA" || t === "NA" || d.length < 6 || t.length < 6) return undefined;
  return `20${d.slice(4, 6)}-${d.slice(2, 4)}-${d.slice(0, 2)}T${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)}Z`;
}

export function decodeWialonIps(rawInput: string): DecodeOutcome {
  const cleaned = rawInput.replace(/\\r\\n/g, "").replace(/\r?\n/g, "").trim();
  const match = /^#([A-Z]{1,3})#(.*)$/.exec(cleaned);
  if (!match) {
    return { ok: false, protocol: "wialonips", error: "Wialon IPS packets must start with #<TYPE># (e.g. #L#, #D#, #SD#, #P#)." };
  }

  const typeCode = match[1];
  const body = match[2];
  const bodyStart = typeCode.length + 2;
  const parts = body.split(";");
  const fields: DecodedField[] = [
    { key: "type", label: "Packet Type", value: `#${typeCode}#`, start: 0, end: bodyStart, raw: `#${typeCode}#`, category: "header" },
  ];
  const warnings: string[] = [];

  // Optional v2.0 trailing CRC-16/IBM after final ';'
  let checksum: { algorithm: string; expected: string; actual: string; valid: boolean; rangeStart: number; rangeEnd: number } | undefined;
  let imei: string | undefined;
  let location: LocationPoint | undefined;
  let packetType = typeCode;
  let ackAscii: string | undefined;

  if (["D", "SD", "L", "M"].includes(typeCode) && parts.length >= 2) {
    const last = parts[parts.length - 1];
    if (/^[0-9a-fA-F]{4}$/.test(last) && parts.length > 2) {
      const semiIdx = cleaned.lastIndexOf(";");
      const payloadForCrc = asciiToBytes(cleaned.slice(bodyStart, semiIdx + 1));
      const expected = hex4(crc16IBM(payloadForCrc));
      const actual = last.toUpperCase();
      checksum = {
        algorithm: "CRC-16/IBM (Wialon IPS v2.0)",
        expected: `0x${expected}`,
        actual: `0x${actual}`,
        valid: expected === actual,
        rangeStart: bodyStart,
        rangeEnd: semiIdx + 1,
      };
      if (!checksum.valid) {
        warnings.push(`CRC-16/IBM mismatch: got 0x${actual}, expected 0x${expected}.`);
      }
    }
  }

  const pushPart = (key: string, label: string, val: string | number, idx: number, cursor: number, category: DecodedField["category"], unit?: string, note?: string) => {
    const rawSeg = parts[idx] ?? "";
    fields.push({ key, label, value: val, unit, start: cursor, end: cursor + rawSeg.length, raw: rawSeg, category, note });
  };

  let cursor = bodyStart;
  if (typeCode === "L") {
    packetType = "login";
    ackAscii = "#AL#1\\r\\n";
    if (parts.length >= 2 && parts[0].includes(".")) {
      pushPart("ver", "Protocol Version", parts[0], 0, cursor, "header");
      cursor += parts[0].length + 1;
      imei = parts[1];
      pushPart("imei", "IMEI / ID", parts[1], 1, cursor, "identity");
      cursor += parts[1].length + 1;
      if (parts[2] !== undefined) {
        pushPart("pwd", "Password", parts[2], 2, cursor, "identity");
      }
    } else {
      imei = parts[0];
      pushPart("imei", "IMEI / ID", parts[0], 0, cursor, "identity");
      cursor += parts[0].length + 1;
      if (parts[1] !== undefined) {
        pushPart("pwd", "Password", parts[1], 1, cursor, "identity");
      }
    }
  } else if (typeCode === "P") {
    packetType = "ping";
    ackAscii = "#AP#\\r\\n";
  } else if (typeCode === "D" || typeCode === "SD") {
    packetType = typeCode === "D" ? "data" : "short_data";
    ackAscii = typeCode === "D" ? "#AD#1\\r\\n" : "#ASD#1\\r\\n";
    const labels: Array<[string, string, DecodedField["category"], string?]> = [
      ["date", "Date (DDMMYY)", "time"],
      ["time", "Time (HHMMSS)", "time"],
      ["lat1", "Lat (DDMM.MMMM)", "gps"],
      ["lat2", "Lat Hemisphere", "gps"],
      ["lon1", "Lon (DDDMM.MMMM)", "gps"],
      ["lon2", "Lon Hemisphere", "gps"],
      ["speed", "Speed", "gps", "km/h"],
      ["course", "Course", "gps", "°"],
      ["height", "Altitude", "gps", "m"],
      ["sats", "Satellites", "gps"],
    ];
    for (let i = 0; i < Math.min(labels.length, parts.length); i++) {
      const [k, l, cat, u] = labels[i];
      pushPart(k, l, parts[i], i, cursor, cat, u);
      cursor += parts[i].length + 1;
    }
    const lat = parts.length >= 4 ? parseDdm(parts[2], parts[3]) : null;
    const lon = parts.length >= 6 ? parseDdm(parts[4], parts[5]) : null;
    if (lat !== null && lon !== null) {
      location = {
        lat,
        lon,
        speedKmh: parts[6] && parts[6] !== "NA" ? Number(parts[6]) : undefined,
        course: parts[7] && parts[7] !== "NA" ? Number(parts[7]) : undefined,
        altitudeM: parts[8] && parts[8] !== "NA" ? Number(parts[8]) : undefined,
        satellites: parts[9] && parts[9] !== "NA" ? Number(parts[9]) : undefined,
        timestamp: parseWialonDateTime(parts[0], parts[1]),
        valid: true,
      };
    }
    if (typeCode === "D") {
      const extraLabels: Array<[string, string, DecodedField["category"]]> = [
        ["hdop", "HDOP", "gps"],
        ["inputs", "Digital Inputs", "io"],
        ["outputs", "Digital Outputs", "io"],
        ["adc", "Analog Inputs", "io"],
        ["ibutton", "iButton / Driver", "identity"],
        ["params", "Parameters (k:t:v)", "payload"],
      ];
      for (let j = 0; j < extraLabels.length && 10 + j < parts.length; j++) {
        const idx = 10 + j;
        if (checksum && idx === parts.length - 1) break;
        const [k, l, cat] = extraLabels[j];
        pushPart(k, l, parts[idx], idx, cursor, cat);
        cursor += parts[idx].length + 1;
      }
    }
    if (checksum) {
      const lastIdx = parts.length - 1;
      pushPart("crc", "CRC-16/IBM", checksum.actual, lastIdx, cleaned.lastIndexOf(";") + 1, "checksum", undefined, checksum.valid ? "Valid" : `Expected ${checksum.expected}`);
    }
  } else {
    pushPart("body", "Payload", body, 0, cursor, "payload");
  }

  return {
    ok: true,
    packet: {
      protocol: "wialonips",
      protocolName: "Wialon IPS",
      mode: "ascii",
      packetType,
      variant: checksum ? "Wialon IPS v2.0 (CRC)" : "Wialon IPS v1.1",
      summary: `${packetType}${imei ? ` · ID ${imei}` : ""}${location ? ` · ${location.lat}, ${location.lon}` : ""}`,
      imei,
      rawText: cleaned,
      checksum,
      expectedAck: ackAscii ? { ascii: ackAscii, description: `Standard Wialon IPS server acknowledgment for #${typeCode}#.` } : undefined,
      location,
      fields,
      warnings,
    },
  };
}
