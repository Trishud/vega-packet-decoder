import { asciiToBytes, hex2, sum8 } from "../bytes";
import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

const MEITRACK_EVENTS: Record<string, string> = {
  "1": "sos_pressed",
  "17": "low_battery",
  "18": "low_ext_power",
  "19": "speeding",
  "20": "enter_geofence",
  "21": "exit_geofence",
  "22": "ext_power_on",
  "23": "ext_power_off",
  "34": "gps_signal_lost",
  "35": "location_report",
  "37": "alarm_button",
  "42": "moving",
  "43": "stopped",
};

function parseMeitrackTime(s: string): string | undefined {
  if (!/^\d{12}$/.test(s)) return undefined;
  return `20${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4, 6)}T${s.slice(6, 8)}:${s.slice(8, 10)}:${s.slice(10, 12)}Z`;
}

export function decodeMeitrack(rawInput: string): DecodeOutcome {
  const s = rawInput.trim().replace(/\r?\n/g, "");
  if (!s.startsWith("$$")) {
    return { ok: false, protocol: "meitrack", error: "Meitrack frames must start with $$." };
  }

  const starIdx = s.lastIndexOf("*");
  const bodyForSum = starIdx > 0 ? s.slice(0, starIdx + 1) : s;
  const expectedSum = hex2(sum8(asciiToBytes(bodyForSum)));
  const actualSum = starIdx > 0 && starIdx + 3 <= s.length ? s.slice(starIdx + 1, starIdx + 3).toUpperCase() : "";
  const hasChk = starIdx > 0 && actualSum.length === 2;
  const valid = hasChk ? expectedSum === actualSum : false;
  const warnings: string[] = [];
  if (!hasChk) warnings.push("Missing trailing *XX checksum.");
  else if (!valid) warnings.push(`8-bit additive checksum mismatch: got *${actualSum}, expected *${expectedSum}.`);

  const inner = starIdx > 0 ? s.slice(0, starIdx) : s;
  const parts = inner.split(",");
  if (parts.length < 4) {
    return { ok: false, protocol: "meitrack", error: "Meitrack frame has fewer than 4 comma-separated fields." };
  }

  const fields: DecodedField[] = [];
  const pushSpan = (idx: number, key: string, label: string, val: string | number, cat: DecodedField["category"], unit?: string, note?: string) => {
    const raw = parts[idx] ?? "";
    const st = s.indexOf(raw, 0);
    fields.push({ key, label, value: val, unit, start: Math.max(0, st), end: Math.max(0, st) + raw.length, raw, category: cat, note });
  };

  const flagChar = s[2] ?? "";
  const declaredLen = parts[0].slice(3);
  fields.push({ key: "prefix", label: "Header ($$ + Flag + Len)", value: `${parts[0]} (flag=${flagChar}, len=${declaredLen})`, start: 0, end: parts[0].length, raw: parts[0], category: "header" });

  const imei = parts[1];
  const cmd = parts[2];
  pushSpan(1, "imei", "IMEI / ID", imei, "identity");
  pushSpan(2, "cmd", "Command", cmd, "header");

  let location: LocationPoint | undefined;
  let packetType = cmd.toLowerCase();

  if (cmd === "AAA" && parts.length >= 13) {
    const evCode = parts[3];
    const evName = MEITRACK_EVENTS[evCode] ?? `event_${evCode}`;
    packetType = evName;
    pushSpan(3, "event", "Event Code", `${evCode} (${evName})`, "status");

    const lat = Number.parseFloat(parts[4]);
    const lon = Number.parseFloat(parts[5]);
    const ts = parseMeitrackTime(parts[6]);
    const fix = parts[7];
    const sats = Number.parseInt(parts[8], 10);
    const gsm = Number.parseInt(parts[9], 10);
    const speed = Number.parseFloat(parts[10]);
    const course = Number.parseFloat(parts[11]);
    const hdop = Number.parseFloat(parts[12]);

    if (Number.isFinite(lat)) pushSpan(4, "lat", "Latitude", lat, "gps", "°");
    if (Number.isFinite(lon)) pushSpan(5, "lon", "Longitude", lon, "gps", "°");
    if (ts) pushSpan(6, "ts", "UTC Timestamp", ts, "time");
    pushSpan(7, "fix", "GPS Fix", fix === "A" ? "Valid (A)" : `Void (${fix})`, "gps");
    if (Number.isFinite(sats)) pushSpan(8, "sats", "Satellites", sats, "gps");
    if (Number.isFinite(gsm)) pushSpan(9, "gsm", "GSM Signal", gsm, "status");
    if (Number.isFinite(speed)) pushSpan(10, "speed", "Speed", speed, "gps", "km/h");
    if (Number.isFinite(course)) pushSpan(11, "course", "Direction", course, "gps", "°");
    if (Number.isFinite(hdop)) pushSpan(12, "hdop", "HDOP", hdop, "gps");
    if (parts[13] !== undefined && parts[13] !== "") pushSpan(13, "alt", "Altitude", Number.parseFloat(parts[13]), "gps", "m");
    if (parts[14] !== undefined && parts[14] !== "") pushSpan(14, "mileage", "Mileage", Number.parseInt(parts[14], 10), "io", "m");

    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      location = {
        lat,
        lon,
        speedKmh: Number.isFinite(speed) ? speed : undefined,
        course: Number.isFinite(course) ? course : undefined,
        altitudeM: parts[13] ? Number.parseFloat(parts[13]) : undefined,
        satellites: Number.isFinite(sats) ? sats : undefined,
        timestamp: ts,
        valid: fix === "A",
      };
    }
  } else {
    fields.push({ key: "body", label: "Command Payload", value: parts.slice(3).join(","), start: Math.min(inner.length, s.indexOf(cmd, 0) + cmd.length + 1), end: inner.length, raw: parts.slice(3).join(","), category: "payload" });
  }

  if (hasChk) {
    fields.push({ key: "checksum", label: "8-bit Sum Checksum", value: `*${actualSum}`, start: starIdx, end: starIdx + 3, raw: s.slice(starIdx, starIdx + 3), category: "checksum", note: valid ? "Valid" : `Expected *${expectedSum}` });
  }

  return {
    ok: true,
    packet: {
      protocol: "meitrack",
      protocolName: "Meitrack (MVT / T-Series)",
      mode: "ascii",
      packetType,
      variant: `GPRS ${cmd}`,
      summary: `${packetType}${imei ? ` · ${imei}` : ""}${location ? ` · ${location.lat}, ${location.lon}` : ""}`,
      imei,
      rawText: s,
      checksum: hasChk
        ? { algorithm: "8-bit Additive Sum (*XX)", expected: `*${expectedSum}`, actual: `*${actualSum}`, valid, rangeStart: 0, rangeEnd: starIdx + 1 }
        : undefined,
      location,
      fields,
      warnings,
    },
  };
}
