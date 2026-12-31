import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

function parseDdm(val: string, hemi: string): number | null {
  const n = Number.parseFloat(val);
  if (!Number.isFinite(n)) return null;
  const deg = Math.floor(n / 100);
  const min = n - deg * 100;
  let dd = deg + min / 60;
  if (hemi === "S" || hemi === "W") dd = -dd;
  return Number(dd.toFixed(6));
}

function parseTkTime(s: string): string | undefined {
  if (!/^\d{12}$/.test(s)) return undefined;
  return `20${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4, 6)}T${s.slice(6, 8)}:${s.slice(8, 10)}:${s.slice(10, 12)}Z`;
}

export function decodeTk103(rawInput: string): DecodeOutcome {
  const s = rawInput.trim().replace(/\r?\n/g, "");
  if (!s.endsWith(";")) {
    return { ok: false, protocol: "tk103", error: "Coban / TK103 ASCII frames must end with a semicolon (;)." };
  }

  const body = s.slice(0, -1);
  const parts = body.split(",");
  const fields: DecodedField[] = [];
  let imei: string | undefined;
  let location: LocationPoint | undefined;
  const warnings: string[] = [];

  // Login frame: ##,imei:<15d>,A;
  if (parts[0] === "##" && parts[1]?.startsWith("imei:")) {
    imei = parts[1].slice(5);
    fields.push({ key: "hdr", label: "Login Prefix", value: "##", start: 0, end: 2, raw: "##", category: "framing" });
    fields.push({ key: "imei", label: "IMEI", value: imei, start: 3, end: 3 + parts[1].length, raw: parts[1], category: "identity" });
    if (parts[2]) fields.push({ key: "flag", label: "Status", value: parts[2], start: s.lastIndexOf(parts[2]), end: s.lastIndexOf(parts[2]) + parts[2].length, raw: parts[2], category: "status" });
    return {
      ok: true,
      packet: {
        protocol: "tk103",
        protocolName: "Coban / TK103",
        mode: "ascii",
        packetType: "login",
        variant: "GPS103 / TK103 Login",
        summary: `login · IMEI ${imei}`,
        imei,
        rawText: s,
        expectedAck: { ascii: "LOAD", description: "Coban/TK103 server replies with LOAD on login (##,imei:...,A;)." },
        fields,
        warnings,
      },
    };
  }

  // Heartbeat: 15-digit IMEI only
  if (/^\d{15}$/.test(body)) {
    return {
      ok: true,
      packet: {
        protocol: "tk103",
        protocolName: "Coban / TK103",
        mode: "ascii",
        packetType: "heartbeat",
        variant: "IMEI Keepalive",
        summary: `heartbeat · IMEI ${body}`,
        imei: body,
        rawText: s,
        expectedAck: { ascii: "ON", description: "Coban/TK103 server replies with ON to keepalive heartbeats." },
        fields: [{ key: "imei", label: "IMEI", value: body, start: 0, end: body.length, raw: body, category: "identity" }],
        warnings,
      },
    };
  }

  if (!parts[0].startsWith("imei:")) {
    return { ok: false, protocol: "tk103", error: 'TK103 frames must start with "imei:", "##,imei:", or a 15-digit IMEI.' };
  }

  imei = parts[0].slice(5);
  const event = parts[1] ?? "tracker";
  fields.push({ key: "imei", label: "IMEI", value: imei, start: 0, end: parts[0].length, raw: parts[0], category: "identity" });
  const evStart = s.indexOf(event, parts[0].length);
  fields.push({ key: "event", label: "Event / Alarm", value: event, start: Math.max(0, evStart), end: Math.max(0, evStart) + event.length, raw: event, category: "status" });

  // Locate F / L validity marker followed by HHMMSS,A|V,DDMM.MMMM,N|S,DDDMM.MMMM,E|W,speed,course
  const fixIdx = parts.findIndex((p, i) => i >= 3 && (p === "F" || p === "L"));
  const tsRaw = parts[2] ?? "";
  const ts = parseTkTime(tsRaw);
  if (tsRaw) {
    const tStart = s.indexOf(tsRaw, evStart);
    fields.push({ key: "ts", label: "UTC Timestamp", value: ts ?? tsRaw, start: Math.max(0, tStart), end: Math.max(0, tStart) + tsRaw.length, raw: tsRaw, category: "time" });
  }

  if (fixIdx >= 3 && parts.length >= fixIdx + 8) {
    const gpsTimeRaw = parts[fixIdx + 1];
    const validChar = parts[fixIdx + 2];
    const lat = parseDdm(parts[fixIdx + 3], parts[fixIdx + 4]);
    const lon = parseDdm(parts[fixIdx + 5], parts[fixIdx + 6]);
    const speedKn = parts[fixIdx + 7] !== undefined ? Number.parseFloat(parts[fixIdx + 7]) : NaN;
    const speedKmh = Number.isFinite(speedKn) ? Number((speedKn * 1.852).toFixed(1)) : undefined;
    const course = parts[fixIdx + 8] !== undefined ? Number.parseFloat(parts[fixIdx + 8]) : undefined;
    const valid = parts[fixIdx] === "F" && (validChar === "A" || lat !== null);
    const segStart = s.indexOf(parts[fixIdx], 0);
    fields.push({ key: "fix", label: "GPS Fix", value: `${parts[fixIdx]} / ${validChar} (${valid ? "Valid" : "Void"})`, start: Math.max(0, segStart), end: Math.max(0, segStart) + 1, raw: `${parts[fixIdx]},${gpsTimeRaw},${validChar}`, category: "gps" });
    if (lat !== null && lon !== null) {
      const cRaw = `${parts[fixIdx + 3]},${parts[fixIdx + 4]},${parts[fixIdx + 5]},${parts[fixIdx + 6]}`;
      const cStart = s.indexOf(parts[fixIdx + 3], 0);
      fields.push({ key: "coords", label: "Coordinates", value: `${lat}, ${lon}`, start: Math.max(0, cStart), end: Math.max(0, cStart) + cRaw.length, raw: cRaw, category: "gps" });
      location = { lat, lon, speedKmh, course: Number.isFinite(course) ? course : undefined, timestamp: ts, valid };
    }
    if (speedKmh !== undefined) {
      fields.push({ key: "speed", label: "Speed", value: speedKmh, unit: "km/h", start: Math.max(0, s.indexOf(parts[fixIdx + 7], 0)), end: Math.max(0, s.indexOf(parts[fixIdx + 7], 0)) + parts[fixIdx + 7].length, raw: parts[fixIdx + 7], category: "gps", note: `${parts[fixIdx + 7]} kn × 1.852` });
    }
    if (course !== undefined && Number.isFinite(course)) {
      fields.push({ key: "course", label: "Course", value: course, unit: "°", start: Math.max(0, s.indexOf(parts[fixIdx + 8], 0)), end: Math.max(0, s.indexOf(parts[fixIdx + 8], 0)) + parts[fixIdx + 8].length, raw: parts[fixIdx + 8], category: "gps" });
    }
  } else {
    warnings.push("Could not find standard F/L GPS coordinate block in TK103 frame.");
  }

  return {
    ok: true,
    packet: {
      protocol: "tk103",
      protocolName: "Coban / TK103",
      mode: "ascii",
      packetType: event === "tracker" ? "location" : event.replace(/\s+/g, "_"),
      variant: "GPS103 / TK103 ASCII",
      summary: `${event}${imei ? ` · ${imei}` : ""}${location ? ` · ${location.lat}, ${location.lon}` : ""}`,
      imei,
      rawText: s,
      location,
      fields,
      warnings,
    },
  };
}
