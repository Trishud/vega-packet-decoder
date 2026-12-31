import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

function parseQueclinkTime(s: string): string | undefined {
  if (!/^\d{14}$/.test(s)) return undefined;
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}Z`;
}

export function decodeQueclink(rawInput: string): DecodeOutcome {
  const s = rawInput.trim().replace(/\r?\n/g, "");
  const m = /^\+(RESP|BUFF|ACK):(GT[A-Z0-9]{3}),(.*)$/.exec(s);
  if (!m) {
    return { ok: false, protocol: "queclink", error: "Queclink frames must start with +RESP:GTxxx, +BUFF:GTxxx, or +ACK:GTxxx." };
  }

  const kind = m[1];
  const msgCode = m[2];
  const parts = s.replace(/\$$/, "").split(",");
  const fields: DecodedField[] = [];
  let cursor = 0;

  const pushAt = (idx: number, key: string, label: string, category: DecodedField["category"], unit?: string, note?: string) => {
    const raw = parts[idx] ?? "";
    const start = s.indexOf(raw, cursor);
    const actualStart = start >= 0 ? start : cursor;
    const end = actualStart + raw.length;
    cursor = end + 1;
    fields.push({ key, label, value: raw || "—", unit, start: actualStart, end, raw, category, note });
  };

  pushAt(0, "header", "Message Header", "header", undefined, `${kind} · ${msgCode}`);
  if (parts.length > 1) pushAt(1, "protoVer", "Protocol Version", "header");
  const imei = parts[2] && /^\d{14,16}$/.test(parts[2]) ? parts[2] : undefined;
  if (parts.length > 2) pushAt(2, "imei", "IMEI / Device ID", "identity");
  if (parts.length > 3) pushAt(3, "deviceName", "Device Name", "identity");

  let location: LocationPoint | undefined;
  const warnings: string[] = [];

  if (kind === "ACK") {
    const sent = parts[parts.length - 2];
    const count = parts[parts.length - 1];
    if (sent) fields.push({ key: "sendTime", label: "Send Time (UTC)", value: parseQueclinkTime(sent) ?? sent, start: s.lastIndexOf(sent), end: s.lastIndexOf(sent) + sent.length, raw: sent, category: "time" });
    if (count) fields.push({ key: "count", label: "Count Number", value: count, start: s.lastIndexOf(count), end: s.lastIndexOf(count) + count.length, raw: count, category: "header" });
  } else if (["GTFRI", "GTERI", "GTSTT", "GTIGN", "GTIGF", "GTALM", "GTSOS", "GTPNA", "GTPFA"].includes(msgCode) && parts.length >= 14) {
    // Standard Queclink GTFRI/GTERI layout: ..., [reportId], [reportType], [num], [hdop], [speed], [azimuth], [alt], [lon], [lat], [gpsTime], ...
    const gpsIdx = parts.findIndex((p, i) => i >= 6 && /^\d{14}$/.test(p));
    if (gpsIdx >= 11) {
      const hdop = parts[gpsIdx - 6];
      const speed = Number.parseFloat(parts[gpsIdx - 5]);
      const course = Number.parseFloat(parts[gpsIdx - 4]);
      const alt = Number.parseFloat(parts[gpsIdx - 3]);
      const lon = Number.parseFloat(parts[gpsIdx - 2]);
      const lat = Number.parseFloat(parts[gpsIdx - 1]);
      const ts = parseQueclinkTime(parts[gpsIdx]);

      const addSpan = (idx: number, key: string, label: string, val: string | number, cat: DecodedField["category"], unit?: string) => {
        const raw = parts[idx];
        const st = s.indexOf(raw, 0);
        fields.push({ key, label, value: val, unit, start: Math.max(0, st), end: Math.max(0, st) + raw.length, raw, category: cat });
      };
      if (hdop !== undefined && hdop !== "") addSpan(gpsIdx - 6, "hdop", "GPS Accuracy / HDOP", hdop, "gps");
      if (Number.isFinite(speed)) addSpan(gpsIdx - 5, "speed", "Speed", speed, "gps", "km/h");
      if (Number.isFinite(course)) addSpan(gpsIdx - 4, "course", "Azimuth / Heading", course, "gps", "°");
      if (Number.isFinite(alt)) addSpan(gpsIdx - 3, "alt", "Altitude", alt, "gps", "m");
      if (Number.isFinite(lon)) addSpan(gpsIdx - 2, "lon", "Longitude", lon, "gps", "°");
      if (Number.isFinite(lat)) addSpan(gpsIdx - 1, "lat", "Latitude", lat, "gps", "°");
      if (ts) addSpan(gpsIdx, "gpsTime", "GPS UTC Time", ts, "time");

      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        location = { lat, lon, speedKmh: Number.isFinite(speed) ? speed : undefined, course: Number.isFinite(course) ? course : undefined, altitudeM: Number.isFinite(alt) ? alt : undefined, timestamp: ts, valid: lat !== 0 || lon !== 0 };
      }
      // MCC / MNC / LAC / CellID often follow GPS time directly
      if (parts[gpsIdx + 1] && /^\d{3}$/.test(parts[gpsIdx + 1])) {
        const mcc = parts[gpsIdx + 1];
        const mnc = parts[gpsIdx + 2] ?? "";
        const lac = parts[gpsIdx + 3] ?? "";
        const cid = parts[gpsIdx + 4] ?? "";
        fields.push({ key: "lbs", label: "Cell Tower (MCC/MNC/LAC/CID)", value: `${mcc}/${mnc}/${lac}/${cid}`, start: s.indexOf(mcc, 0), end: s.indexOf(mcc, 0) + `${mcc},${mnc},${lac},${cid}`.length, raw: `${mcc},${mnc},${lac},${cid}`, category: "io" });
      }
    } else {
      warnings.push("Could not locate 14-digit UTC GPS timestamp inside report fields.");
    }

    const count = parts[parts.length - 1];
    if (/^[0-9A-Fa-f]{4}$/.test(count)) {
      const st = s.lastIndexOf(count);
      fields.push({ key: "count", label: "Count Number", value: count, start: st, end: st + count.length, raw: count, category: "header" });
    }
  } else {
    fields.push({ key: "payload", label: "Fields Payload", value: parts.slice(4).join(","), start: Math.min(cursor, s.length), end: s.length, raw: s.slice(Math.min(cursor, s.length)), category: "payload" });
  }

  const lastCount = /^[0-9A-Fa-f]{4}$/.test(parts[parts.length - 1]) ? parts[parts.length - 1].toUpperCase() : "0001";
  const sack = `+SACK:${msgCode},${parts[1] ?? "000000"},${lastCount}$`;

  return {
    ok: true,
    packet: {
      protocol: "queclink",
      protocolName: "Queclink (@Track)",
      mode: "ascii",
      packetType: `${kind.toLowerCase()}_${msgCode.toLowerCase()}`,
      variant: `GL/GV Series (${msgCode})`,
      summary: `${msgCode}${imei ? ` · ${imei}` : ""}${location ? ` · ${location.lat}, ${location.lon}` : ""}`,
      imei,
      rawText: s,
      expectedAck: { ascii: sack, description: "Queclink +SACK acknowledgment matching the 4-hex count number." },
      location,
      fields,
      warnings,
    },
  };
}
