import { computeAis140Xor } from "../bytes";
import type { DecodedField, DecodeOutcome, FieldCategory } from "../types";

interface TokenSpan {
  index: number;
  text: string;
  start: number;
  end: number;
}

const PACKET_TYPE_LABELS: Record<string, string> = {
  NR: "Normal",
  EA: "Emergency Alert",
  TA: "Tamper Alert",
  HP: "Health / Panic",
  IN: "Ignition On",
  IF: "Ignition Off",
  BD: "Battery Disconnect",
  BR: "Battery Reconnect",
  BL: "Low Battery",
  HB: "Harsh Braking",
  HA: "Harsh Acceleration",
  RT: "Rash Turning",
  OS: "Overspeed",
  GF: "Geofence",
};

function tokenizeWithSpans(body: string, baseOffset: number): TokenSpan[] {
  const tokens: TokenSpan[] = [];
  let cursor = 0;
  const parts = body.split(",");
  for (let i = 0; i < parts.length; i++) {
    const text = parts[i];
    tokens.push({ index: i, text, start: baseOffset + cursor, end: baseOffset + cursor + text.length });
    cursor += text.length + 1;
  }
  return tokens;
}

function field(
  key: string,
  label: string,
  value: string | number | boolean,
  tok: TokenSpan,
  category: FieldCategory,
  unit?: string,
  note?: string,
): DecodedField {
  return { key, label, value, start: tok.start, end: tok.end, raw: tok.text, category, unit, note };
}

function parseDdmOrDd(raw: string, hemi: string): number | null {
  const v = Number.parseFloat(raw);
  if (!Number.isFinite(v)) return null;
  let deg = v;
  // AIS-140 normally sends DD.DDDDDD, some firmwares send DDMM.MMMM
  if (Math.abs(v) > 180) {
    const d = Math.floor(v / 100);
    const m = v - d * 100;
    deg = d + m / 60;
  }
  const h = hemi.trim().toUpperCase();
  if (h === "S" || h === "W") deg = -deg;
  return Number(deg.toFixed(6));
}

function formatAisDateTime(dateStr: string, timeStr: string): string | undefined {
  if (/^\d{8}$/.test(dateStr) && /^\d{6}$/.test(timeStr)) {
    const dd = dateStr.slice(0, 2);
    const mm = dateStr.slice(2, 4);
    const yyyy = dateStr.slice(4, 8);
    const hh = timeStr.slice(0, 2);
    const mi = timeStr.slice(2, 4);
    const ss = timeStr.slice(4, 6);
    return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}Z`;
  }
  return undefined;
}

export function decodeAis140(rawInput: string): DecodeOutcome {
  const raw = rawInput.trim().replace(/\r?\n/g, "");
  if (!raw.startsWith("$")) {
    return { ok: false, protocol: "ais140", error: "AIS-140 frames must start with '$'.", offset: 0 };
  }

  const { expectedHex, bodyStart, bodyEnd, actualHex } = computeAis140Xor(raw);
  const starIdx = raw.lastIndexOf("*");
  const body = raw.slice(bodyStart, bodyEnd);
  const tokens = tokenizeWithSpans(body, bodyStart);
  const header = (tokens[0]?.text ?? "").toUpperCase();
  const warnings: string[] = [];

  const checksum = actualHex
    ? {
        algorithm: "NMEA XOR (between '$' and '*')",
        expected: expectedHex,
        actual: actualHex,
        valid: /^[0-9A-F]{2}$/.test(actualHex) && actualHex === expectedHex,
        rangeStart: bodyStart,
        rangeEnd: bodyEnd,
      }
    : undefined;

  if (checksum && !checksum.valid) {
    warnings.push(`Checksum mismatch: got *${actualHex}, expected *${expectedHex}.`);
  }

  const fields: DecodedField[] = [
    { key: "start", label: "Frame Start", value: "$", start: 0, end: 1, raw: "$", category: "framing" },
    field("header", "Header", header, tokens[0], "header"),
  ];

  let packetType = header || "UNKNOWN";
  let imei: string | undefined;
  let lat: number | undefined;
  let lon: number | undefined;
  let speedKmh: number | undefined;
  let course: number | undefined;
  let altitudeM: number | undefined;
  let satellites: number | undefined;
  let timestamp: string | undefined;
  let gpsValid: boolean | undefined;

  if (header === "LGN" && tokens.length >= 4) {
    packetType = "login";
    fields.push(field("vendorId", "Vendor ID", tokens[1].text, tokens[1], "identity"));
    if (tokens[2]) fields.push(field("vehicleReg", "Vehicle Reg / ID", tokens[2].text, tokens[2], "identity"));
    if (tokens[3]) {
      imei = tokens[3].text;
      fields.push(field("imei", "IMEI", imei, tokens[3], "identity"));
    }
    if (tokens[4]) fields.push(field("firmware", "Firmware Version", tokens[4].text, tokens[4], "header"));
    if (tokens[5]) fields.push(field("protocol", "Protocol Tag", tokens[5].text, tokens[5], "header"));
    if (tokens.length >= 10) {
      const la = parseDdmOrDd(tokens[6].text, tokens[7].text);
      const lo = parseDdmOrDd(tokens[8].text, tokens[9].text);
      if (la !== null && lo !== null) {
        lat = la;
        lon = lo;
        fields.push(field("lat", "Latitude", la, tokens[6], "gps", "°", tokens[7].text));
        fields.push(field("latDir", "N/S Hemisphere", tokens[7].text, tokens[7], "gps"));
        fields.push(field("lon", "Longitude", lo, tokens[8], "gps", "°", tokens[9].text));
        fields.push(field("lonDir", "E/W Hemisphere", tokens[9].text, tokens[9], "gps"));
      }
    }
  } else if ((header === "PVT" || header === "NMP" || header === "NRM" || header === "ALT") && tokens.length >= 17) {
    const alertCode = tokens[3].text.toUpperCase();
    packetType = header === "ALT" ? `alert_${alertCode.toLowerCase()}` : `location_${alertCode.toLowerCase()}`;
    fields.push(field("vendorId", "Vendor ID", tokens[1].text, tokens[1], "identity"));
    fields.push(field("firmware", "Firmware", tokens[2].text, tokens[2], "header"));
    fields.push(
      field("packetType", "Packet Type", tokens[3].text, tokens[3], "header", undefined, PACKET_TYPE_LABELS[alertCode]),
    );
    fields.push(field("alertId", "Alert ID", tokens[4].text, tokens[4], "status"));
    fields.push(
      field("status", "Live / History", tokens[5].text, tokens[5], "status", undefined, tokens[5].text === "L" ? "Live" : "History"),
    );
    imei = tokens[6].text;
    fields.push(field("imei", "IMEI", imei, tokens[6], "identity"));
    fields.push(field("vehicleReg", "Vehicle Reg", tokens[7].text, tokens[7], "identity"));
    gpsValid = tokens[8].text === "1";
    fields.push(field("gpsFix", "GPS Fix", gpsValid ? "Valid (1)" : "Invalid (0)", tokens[8], "gps"));
    timestamp = formatAisDateTime(tokens[9].text, tokens[10].text);
    fields.push(field("date", "Date (DDMMYYYY)", tokens[9].text, tokens[9], "time"));
    fields.push(field("time", "Time (HHMMSS UTC)", tokens[10].text, tokens[10], "time", undefined, timestamp));
    const la = parseDdmOrDd(tokens[11].text, tokens[12].text);
    const lo = parseDdmOrDd(tokens[13].text, tokens[14].text);
    if (la !== null) {
      lat = la;
      fields.push(field("lat", "Latitude", la, tokens[11], "gps", "°", tokens[12].text));
      fields.push(field("latDir", "N/S", tokens[12].text, tokens[12], "gps"));
    }
    if (lo !== null) {
      lon = lo;
      fields.push(field("lon", "Longitude", lo, tokens[13], "gps", "°", tokens[14].text));
      fields.push(field("lonDir", "E/W", tokens[14].text, tokens[14], "gps"));
    }
    const spd = Number.parseFloat(tokens[15].text);
    if (Number.isFinite(spd)) {
      speedKmh = spd;
      fields.push(field("speed", "Speed", spd, tokens[15], "gps", "km/h"));
    }
    const hdg = Number.parseFloat(tokens[16].text);
    if (Number.isFinite(hdg)) {
      course = hdg;
      fields.push(field("heading", "Heading", hdg, tokens[16], "gps", "°"));
    }
    if (tokens[17]) {
      const s = Number.parseInt(tokens[17].text, 10);
      if (Number.isFinite(s)) satellites = s;
      fields.push(field("satellites", "Satellites", tokens[17].text, tokens[17], "gps"));
    }
    if (tokens[18]) {
      const a = Number.parseFloat(tokens[18].text);
      if (Number.isFinite(a)) altitudeM = a;
      fields.push(field("altitude", "Altitude", tokens[18].text, tokens[18], "gps", "m"));
    }
    if (tokens[19]) fields.push(field("pdop", "PDOP", tokens[19].text, tokens[19], "gps"));
    if (tokens[20]) fields.push(field("hdop", "HDOP", tokens[20].text, tokens[20], "gps"));
    if (tokens[21]) fields.push(field("operator", "Network Operator", tokens[21].text, tokens[21], "status"));
    if (tokens[22]) fields.push(field("ignition", "Ignition", tokens[22].text === "1", tokens[22], "status"));
    if (tokens[23]) fields.push(field("mainPower", "Main Power", tokens[23].text === "1", tokens[23], "battery"));
    if (tokens[24]) fields.push(field("mainVoltage", "Main Input Voltage", tokens[24].text, tokens[24], "battery", "V"));
    if (tokens[25]) fields.push(field("intBattery", "Internal Battery", tokens[25].text, tokens[25], "battery", "V"));
    if (tokens[26]) fields.push(field("emergency", "Emergency / SOS", tokens[26].text === "1", tokens[26], "status"));
    if (tokens[27]) fields.push(field("tamper", "Tamper Status", tokens[27].text, tokens[27], "status", undefined, tokens[27].text === "O" ? "Open" : "Closed"));
    if (tokens[28]) fields.push(field("gsmSignal", "GSM Signal", tokens[28].text, tokens[28], "status"));
    if (tokens[29]) fields.push(field("mcc", "MCC", tokens[29].text, tokens[29], "io"));
    if (tokens[30]) fields.push(field("mnc", "MNC", tokens[30].text, tokens[30], "io"));
    if (tokens[31]) fields.push(field("lac", "LAC (Hex)", tokens[31].text, tokens[31], "io"));
    if (tokens[32]) fields.push(field("cellId", "Cell ID (Hex)", tokens[32].text, tokens[32], "io"));
  } else if ((header === "EPB" || header === "EMR") && tokens.length >= 10) {
    packetType = "emergency_panic";
    fields.push(field("msgType", "Message Type", tokens[1].text, tokens[1], "header"));
    imei = tokens[2].text;
    fields.push(field("imei", "IMEI", imei, tokens[2], "identity"));
    fields.push(field("packetStatus", "Packet Status", tokens[3].text, tokens[3], "status"));
    if (/^\d{14}$/.test(tokens[4].text)) {
      timestamp = formatAisDateTime(tokens[4].text.slice(0, 8), tokens[4].text.slice(8, 14));
    }
    fields.push(field("datetime", "Timestamp", tokens[4].text, tokens[4], "time", undefined, timestamp));
    gpsValid = tokens[5].text.toUpperCase() === "A";
    fields.push(field("fix", "GPS Validity", gpsValid ? "Valid (A)" : tokens[5].text, tokens[5], "gps"));
    const la = parseDdmOrDd(tokens[6].text, tokens[7].text);
    const lo = parseDdmOrDd(tokens[8].text, tokens[9].text);
    if (la !== null && lo !== null) {
      lat = la;
      lon = lo;
      fields.push(field("lat", "Latitude", la, tokens[6], "gps", "°", tokens[7].text));
      fields.push(field("lon", "Longitude", lo, tokens[8], "gps", "°", tokens[9].text));
    }
    if (tokens[10]) {
      const a = Number.parseFloat(tokens[10].text);
      if (Number.isFinite(a)) altitudeM = a;
      fields.push(field("altitude", "Altitude", tokens[10].text, tokens[10], "gps", "m"));
    }
    if (tokens[11]) {
      const s = Number.parseFloat(tokens[11].text);
      if (Number.isFinite(s)) speedKmh = s;
      fields.push(field("speed", "Speed", tokens[11].text, tokens[11], "gps", "km/h"));
    }
  } else if (header === "HLP" && tokens.length >= 3) {
    packetType = "health";
    fields.push(field("vendorId", "Vendor ID", tokens[1].text, tokens[1], "identity"));
    if (tokens[2]) fields.push(field("firmware", "Firmware", tokens[2].text, tokens[2], "header"));
    if (tokens[3]) {
      imei = tokens[3].text;
      fields.push(field("imei", "IMEI", imei, tokens[3], "identity"));
    }
    for (let i = 4; i < tokens.length; i++) {
      fields.push(field(`field_${i}`, `Field ${i}`, tokens[i].text, tokens[i], "payload"));
    }
  } else {
    // Neutral fallback label (no internal vendor acronyms)
    if (raw.startsWith("$,")) packetType = "ais140_diag";
    for (let i = 1; i < tokens.length; i++) {
      fields.push(field(`field_${i}`, `Field ${i}`, tokens[i].text, tokens[i], "payload"));
    }
  }

  if (starIdx >= 0 && actualHex) {
    fields.push({
      key: "checksum",
      label: "XOR Checksum",
      value: `*${actualHex}`,
      start: starIdx,
      end: Math.min(starIdx + 3, raw.length),
      raw: raw.slice(starIdx, starIdx + 3),
      category: "checksum",
      note: checksum?.valid ? "Valid" : `Expected *${expectedHex}`,
    });
  } else {
    warnings.push("No *XX checksum suffix present.");
  }

  const location =
    lat !== undefined && lon !== undefined
      ? { lat, lon, speedKmh, course, altitudeM, satellites, timestamp, valid: gpsValid }
      : undefined;

  return {
    ok: true,
    packet: {
      protocol: "ais140",
      protocolName: "AIS-140 (India VLTD)",
      mode: "ascii",
      packetType,
      summary: `${header || "AIS-140"}${imei ? ` · IMEI ${imei}` : ""}${lat !== undefined ? ` · ${lat}, ${lon}` : ""}`,
      imei,
      rawText: raw,
      checksum,
      location,
      fields,
      warnings,
      expectedAck: {
        ascii: header === "LGN" ? `$LGN,${imei ?? "IMEI"},ACK*` : "$ACK*",
        description: "AIS-140 responses vary by state backend/OEM; verify whether your server sends plain ASCII ACK or skips reply for PVT packets.",
      },
    },
  };
}
