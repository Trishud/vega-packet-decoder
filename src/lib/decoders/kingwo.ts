import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

const LOCATION_CMDS = new Set([
  "V1", "V2", "V3", "V4", "V5", "V6", "V8", "V19", "VI1", "VP1", "BA", "AA", "YAA", "AD1",
]);

function parseKingwoCoord(raw: string, isLon: boolean): number | null {
  if (!raw) return null;
  if (raw.includes(".")) {
    const dot = raw.indexOf(".");
    const degLen = Math.max(0, dot - 2);
    const deg = Number.parseInt(raw.slice(0, degLen), 10);
    const min = Number.parseFloat(raw.slice(degLen));
    if (!Number.isFinite(deg) || !Number.isFinite(min)) return null;
    return deg + min / 60;
  }
  const degLen = isLon ? 3 : 2;
  if (raw.length <= degLen + 2) return null;
  const deg = Number.parseInt(raw.slice(0, degLen), 10);
  const minRaw = raw.slice(degLen);
  const min = Number.parseFloat(`${minRaw.slice(0, 2)}.${minRaw.slice(2)}`);
  if (!Number.isFinite(deg) || !Number.isFinite(min)) return null;
  return deg + min / 60;
}

function parseKingwoTime(dateStr: string, timeStr: string): string | undefined {
  if (timeStr.length < 6) return undefined;
  const hh = timeStr.slice(0, 2);
  const mi = timeStr.slice(2, 4);
  const ss = timeStr.slice(4, 6);
  if (dateStr.length >= 6) {
    const dd = dateStr.slice(0, 2);
    const mm = dateStr.slice(2, 4);
    const yy = dateStr.slice(4, 6);
    return `20${yy}-${mm}-${dd}T${hh}:${mi}:${ss}Z`;
  }
  return `${hh}:${mi}:${ss}Z`;
}

export function decodeKingwo(rawInput: string): DecodeOutcome {
  const s = rawInput.trim();
  if (!s.startsWith("*HQ") || !s.endsWith("#")) {
    return { ok: false, protocol: "kingwo", error: "Kingwo ASCII frames must start with *HQ and end with #." };
  }

  const content = s.slice(0, -1);
  const parts = content.split(",");
  if (parts.length < 2) {
    return { ok: false, protocol: "kingwo", error: "Kingwo frame has fewer than 2 comma-separated fields." };
  }

  const fields: DecodedField[] = [];
  let imei = "";
  let cmdSection = "";
  let cmdIdx = 2;

  if (parts[0] === "*HQ" && parts.length >= 3) {
    imei = parts[1].replace(/\D/g, "");
    cmdSection = parts[2];
    fields.push({ key: "hdr", label: "Header", value: "*HQ", start: 0, end: 3, raw: "*HQ", category: "framing" });
    const imeiStart = 4;
    fields.push({ key: "imei", label: "Device ID / IMEI", value: imei, start: imeiStart, end: imeiStart + parts[1].length, raw: parts[1], category: "identity" });
    cmdIdx = 2;
  } else {
    imei = parts[0].slice(3).replace(/\D/g, "");
    cmdSection = parts[1];
    fields.push({ key: "hdr", label: "Header", value: "*HQ", start: 0, end: 3, raw: "*HQ", category: "framing" });
    fields.push({ key: "imei", label: "Device ID / IMEI", value: imei, start: 3, end: parts[0].length, raw: parts[0].slice(3), category: "identity" });
    cmdIdx = 1;
  }

  let command = cmdSection;
  let dataPayload = "";
  const ampIdx = cmdSection.indexOf("&");
  if (ampIdx >= 0) {
    command = cmdSection.slice(0, ampIdx);
    dataPayload = cmdSection.slice(ampIdx) + (parts.length > cmdIdx + 1 ? "," + parts.slice(cmdIdx + 1).join(",") : "");
  } else if (parts.length > cmdIdx + 1) {
    dataPayload = parts.slice(cmdIdx + 1).join(",");
  }

  const cmdStart = s.indexOf(cmdSection, 3);
  fields.push({ key: "cmd", label: "Command", value: command, start: Math.max(0, cmdStart), end: Math.max(0, cmdStart) + command.length, raw: command, category: "header" });

  let packetType = command.toLowerCase();
  let location: LocationPoint | undefined;
  const warnings: string[] = [];

  if (LOCATION_CMDS.has(command)) {
    packetType = command === "AA" ? "alarm" : "location";
    if (dataPayload.includes("&")) {
      let cur = s.indexOf("&", cmdStart);
      for (const sec of dataPayload.split("&")) {
        if (!sec) continue;
        const secStart = s.indexOf(`&${sec}`, cur >= 0 ? cur : 0);
        const secEnd = secStart >= 0 ? secStart + sec.length + 1 : 0;
        if (secStart >= 0) cur = secEnd;
        const tag = sec[0];
        const val = sec.slice(1);
        if (tag === "A" && val.length >= 23 && !val.includes(",")) {
          const ts = parseKingwoTime(val.slice(28, 34), val.slice(0, 6));
          let lat = parseKingwoCoord(val.slice(6, 14), false);
          let lon = parseKingwoCoord(val.slice(14, 23), true);
          const flag = Number.parseInt(val[23] ?? "6", 16) || 6;
          if (lat !== null && ((flag >> 1) & 1) === 0) lat = -lat;
          if (lon !== null && ((flag >> 2) & 1) === 0) lon = -lon;
          const speedKn = Number.parseFloat(val.slice(24, 26)) || 0;
          const speedKmh = Number((speedKn * 1.852).toFixed(1));
          const course = (Number.parseFloat(val.slice(26, 28)) || 0) * 10;
          if (lat !== null && lon !== null) {
            location = {
              lat: Number(lat.toFixed(6)),
              lon: Number(lon.toFixed(6)),
              speedKmh,
              course,
              timestamp: ts,
              valid: (flag & 1) === 0,
            };
          }
          fields.push({ key: "sec_A", label: "Compact GPS (&A)", value: location ? `${location.lat}, ${location.lon} · ${speedKmh} km/h` : val, start: secStart, end: secEnd, raw: `&${sec}`, category: "gps", note: ts });
        } else if (tag === "B") {
          fields.push({ key: "sec_B", label: "State Code (&B)", value: val, start: secStart, end: secEnd, raw: `&${sec}`, category: "status" });
        } else if (tag === "V") {
          const mv = Number.parseInt(val, 10);
          fields.push({ key: "sec_V", label: "Battery Voltage (&V)", value: Number.isFinite(mv) ? `${(mv / 10).toFixed(1)} V` : val, start: secStart, end: secEnd, raw: `&${sec}`, category: "battery" });
        } else if (tag === "R" && val.length >= 2) {
          const rssi = Number.parseInt(val.slice(0, 2), 10);
          const sats = val.length >= 4 ? Number.parseInt(val.slice(2, 4), 10) : Number.parseInt(val.slice(2), 10) || 0;
          if (location) location.satellites = sats;
          fields.push({ key: "sec_R", label: "GSM / Satellites (&R)", value: `RSSI ${rssi} · ${sats} sats`, start: secStart, end: secEnd, raw: `&${sec}`, category: "status" });
        } else if (tag === "C") {
          fields.push({ key: "sec_C", label: "Mileage Raw (&C)", value: val, start: secStart, end: secEnd, raw: `&${sec}`, category: "io" });
        } else {
          fields.push({ key: `sec_${tag}`, label: `Section &${tag}`, value: val, start: secStart, end: secEnd, raw: `&${sec}`, category: "payload" });
        }
      }
    } else {
      const p = dataPayload.split(",");
      if (p.length >= 8) {
        const ts = parseKingwoTime(p[8] ?? "", p[0]);
        let lat = parseKingwoCoord(p[2], false);
        let lon = parseKingwoCoord(p[4], true);
        if (lat !== null && p[3] === "S") lat = -lat;
        if (lon !== null && p[5] === "W") lon = -lon;
        const speedKmh = Number(((Number.parseFloat(p[6]) || 0) * 1.852).toFixed(1));
        const course = Number.parseFloat(p[7]) || 0;
        if (lat !== null && lon !== null) {
          location = { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)), speedKmh, course, timestamp: ts, valid: p[1] === "A" };
        }
        const payStart = s.indexOf(dataPayload, cmdStart);
        fields.push({ key: "time", label: "UTC Time", value: ts ?? p[0], start: payStart, end: payStart + p[0].length, raw: p[0], category: "time" });
        fields.push({ key: "fix", label: "GPS Fix", value: p[1] === "A" ? "Valid (A)" : `Void (${p[1]})`, start: payStart + p[0].length + 1, end: payStart + p[0].length + 2, raw: p[1], category: "gps" });
        fields.push({ key: "coords", label: "Lat / Lon", value: location ? `${location.lat}, ${location.lon}` : `${p[2]}${p[3]} ${p[4]}${p[5]}`, start: payStart, end: payStart + dataPayload.length, raw: `${p[2]},${p[3]},${p[4]},${p[5]}`, category: "gps" });
        fields.push({ key: "speed", label: "Speed", value: speedKmh, unit: "km/h", start: payStart, end: payStart + dataPayload.length, raw: p[6], category: "gps", note: `${p[6]} kn × 1.852` });
        fields.push({ key: "course", label: "Course", value: course, unit: "°", start: payStart, end: payStart + dataPayload.length, raw: p[7], category: "gps" });
      } else {
        warnings.push("Expected at least 8 comma-separated GPS fields after location command.");
      }
    }
  } else if (command === "ZZ" || command === "HTBT") {
    packetType = "heartbeat";
    const bat = dataPayload.replace(/\D/g, "");
    if (bat) fields.push({ key: "bat", label: "Battery Level", value: Number(bat), unit: "%", start: cmdStart + command.length, end: s.length - 1, raw: dataPayload, category: "battery" });
  } else if (command === "AB" || command === "BC") {
    packetType = "login";
  }

  fields.push({ key: "end", label: "Terminator", value: "#", start: s.length - 1, end: s.length, raw: "#", category: "framing" });

  const ackCmd = packetType === "location" ? "V1" : packetType === "alarm" ? "AA" : packetType === "login" ? "AB" : "ZZ";
  return {
    ok: true,
    packet: {
      protocol: "kingwo",
      protocolName: "Kingwo (*HQ)",
      mode: "ascii",
      packetType,
      variant: dataPayload.includes("&") ? "Compact &Tag Frame" : "Standard Comma ASCII",
      summary: `${packetType}${imei ? ` · ${imei}` : ""}${location ? ` · ${location.lat}, ${location.lon}` : ""}`,
      imei,
      rawText: s,
      expectedAck: imei ? { ascii: `*HQ,${imei},Y${ackCmd}#`, description: `Standard Kingwo server ACK for ${command}.` } : undefined,
      location,
      fields,
      warnings,
    },
  };
}
