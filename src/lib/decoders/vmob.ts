import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

function asNum(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

export function decodeVmob(rawInput: string): DecodeOutcome {
  const cleaned = rawInput.replace(/\r?\n/g, "");
  if (!cleaned.startsWith("VM")) {
    return { ok: false, protocol: "vmob", error: 'VMOB frames must start with "VM" followed by a JSON object.' };
  }

  const jsonPart = cleaned.slice(2);
  let msg: Record<string, unknown>;
  try {
    const parsed = JSON.parse(jsonPart);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, protocol: "vmob", error: "VMOB payload must be a JSON object." };
    }
    msg = parsed as Record<string, unknown>;
  } catch (e) {
    return { ok: false, protocol: "vmob", error: `VMOB invalid JSON: ${(e as Error).message}` };
  }

  const t = typeof msg.t === "string" ? msg.t : "";
  const typeNames: Record<string, string> = { L: "login", P: "position", H: "heartbeat", A: "alarm" };
  const packetType = typeNames[t] ?? `type_${t || "unknown"}`;
  const fields: DecodedField[] = [
    { key: "prefix", label: "Frame Prefix", value: "VM", start: 0, end: 2, raw: "VM", category: "framing" },
  ];

  const pushJsonField = (key: string, label: string, value: string | number | boolean, category: DecodedField["category"], unit?: string, note?: string) => {
    const needle = `"${key}":`;
    const idx = cleaned.indexOf(needle, 2);
    const start = idx >= 0 ? idx : 2;
    let end = cleaned.length;
    if (idx >= 0) {
      const comma = cleaned.indexOf(",", idx + needle.length);
      const brace = cleaned.indexOf("}", idx + needle.length);
      const candidates = [comma, brace].filter((n) => n > idx);
      if (candidates.length > 0) end = Math.min(...candidates);
    }
    fields.push({ key, label, value, unit, start, end, raw: cleaned.slice(start, end), category, note });
  };

  pushJsonField("t", "Message Type", `${t} (${packetType})`, "header");

  let imei: string | undefined;
  let location: LocationPoint | undefined;
  const warnings: string[] = [];

  if (t === "L") {
    imei = typeof msg.id === "string" ? msg.id : undefined;
    if (imei) pushJsonField("id", "Device ID", imei, "identity");
    else warnings.push('Login packet is missing string field "id".');
  } else if (t === "P" || t === "A") {
    const lat = asNum(msg.lat);
    const lon = asNum(msg.lon);
    const spd = asNum(msg.spd) ?? 0;
    const hdg = asNum(msg.hdg) ?? 0;
    const alt = asNum(msg.alt);
    const acc = asNum(msg.acc);
    const bat = asNum(msg.bat);
    const ts = typeof msg.ts === "string" ? msg.ts : undefined;

    if (t === "A" && typeof msg.alarm === "string") {
      pushJsonField("alarm", "Alarm Type", msg.alarm, "status");
    }
    if (lat !== undefined) pushJsonField("lat", "Latitude", lat, "gps", "°");
    if (lon !== undefined) pushJsonField("lon", "Longitude", lon, "gps", "°");
    if (msg.spd !== undefined) pushJsonField("spd", "Speed", spd, "gps", "km/h");
    if (msg.hdg !== undefined) pushJsonField("hdg", "Heading", hdg, "gps", "°");
    if (alt !== undefined) pushJsonField("alt", "Altitude", alt, "gps", "m");
    if (acc !== undefined) {
      const estSats = Math.max(0, Math.min(12, Math.round(10 - acc / 10)));
      pushJsonField("acc", "Accuracy", acc, "gps", "m", `Est. ~${estSats} sats`);
    }
    if (ts) pushJsonField("ts", "Timestamp (UTC)", ts, "time");
    if (bat !== undefined) pushJsonField("bat", "Battery", bat, "battery", "%");
    if (typeof msg.net === "string") pushJsonField("net", "Network", msg.net, "status");
    if (typeof msg.chg === "boolean") pushJsonField("chg", "Charging", msg.chg, "battery");
    if (msg.accel && typeof msg.accel === "object") {
      const a = msg.accel as Record<string, unknown>;
      const ax = asNum(a.x) ?? 0;
      const ay = asNum(a.y) ?? 0;
      const az = asNum(a.z) ?? 0;
      const mag = Number(Math.sqrt(ax * ax + ay * ay + az * az).toFixed(2));
      pushJsonField("accel", "Accelerometer", `${ax}, ${ay}, ${az} (|g|=${mag})`, "io");
    }
    if (lat !== undefined && lon !== undefined) {
      location = { lat, lon, speedKmh: spd, course: hdg, altitudeM: alt, timestamp: ts, valid: true };
    }
  } else if (t === "H") {
    const bat = asNum(msg.bat);
    const gsm = asNum(msg.gsm);
    if (bat !== undefined) pushJsonField("bat", "Battery", bat, "battery", "%");
    if (gsm !== undefined) pushJsonField("gsm", "GSM Signal", gsm, "status");
  }

  const ackAscii = t === "L" || t === "H" ? 'VM{"ok":1,"sn":1}\\n' : undefined;

  return {
    ok: true,
    packet: {
      protocol: "vmob",
      protocolName: "Vega Mobile (VMOB)",
      mode: "ascii",
      packetType,
      variant: "JSON-over-TCP",
      summary: `${packetType}${imei ? ` · ${imei}` : ""}${location ? ` · ${location.lat}, ${location.lon}` : ""}`,
      imei,
      rawText: `${cleaned}\n`,
      expectedAck: ackAscii ? { ascii: ackAscii, description: "VMOB JSON ACK frame echoing the sequence number." } : undefined,
      location,
      fields,
      warnings,
    },
  };
}
