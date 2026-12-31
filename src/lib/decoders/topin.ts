import { bytesToAscii, bytesToHex, hex2, hexToBytes, readU16BE, readU32BE } from "../bytes";
import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

const MSG_NAMES: Record<number, string> = {
  0x01: "login",
  0x08: "gps_compact",
  0x09: "gps_compact_offline",
  0x10: "gps",
  0x11: "gps_offline",
  0x13: "status_heartbeat",
  0x14: "sleep",
  0x15: "factory_reset",
  0x17: "wifi_offline",
  0x18: "lbs_wifi",
  0x19: "lbs_wifi_offline",
  0x1a: "lbs_wifi_v2",
  0x30: "time_update",
  0x57: "sync_settings",
  0x58: "whitelist_sync",
  0x69: "wifi",
  0x80: "command_ack",
  0x94: "vibration_alarm",
  0x99: "sos_alarm",
  0xb3: "iccid",
};

function decodeTopinTime(b: Uint8Array, off: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const yy = Math.min(50, Math.max(20, b[off]));
  const mm = Math.min(12, Math.max(1, b[off + 1]));
  const dd = Math.min(31, Math.max(1, b[off + 2]));
  const hh = Math.min(23, b[off + 3]);
  const mi = Math.min(59, b[off + 4]);
  const ss = Math.min(59, b[off + 5]);
  return `20${pad(yy)}-${pad(mm)}-${pad(dd)}T${pad(hh)}:${pad(mi)}:${pad(ss)}Z`;
}

function decodeTopinAlarm(mask: number): string[] {
  const out: string[] = [];
  if (mask & 0x01) out.push("vibration");
  if (mask & 0x02) out.push("overspeed");
  if (mask & 0x10) out.push("low_battery");
  return out;
}

function buildTopinAck(msgType: number, content: number[]): string {
  const len = 1 + content.length;
  return bytesToHex([0x78, 0x78, len, msgType, ...content, 0x0d, 0x0a], " ");
}

export function decodeTopin(rawInput: string): DecodeOutcome {
  let b: Uint8Array;
  try {
    b = hexToBytes(rawInput);
  } catch (e) {
    return { ok: false, protocol: "topin", error: (e as Error).message };
  }
  if (b.length < 6 || b[0] !== 0x78 || b[1] !== 0x78) {
    return { ok: false, protocol: "topin", error: "Topin / 365GPS frames must start with 78 78 and be at least 6 bytes." };
  }
  if (b[b.length - 2] !== 0x0d || b[b.length - 1] !== 0x0a) {
    return { ok: false, protocol: "topin", error: "Topin frame must end with 0D 0A." };
  }

  const lenByte = b[2];
  const msgType = b[3];
  const msgName = MSG_NAMES[msgType] ?? `0x${hex2(msgType)}`;
  const payloadEnd = b.length - 2;
  const warnings: string[] = [];
  if (lenByte + 5 !== b.length) {
    warnings.push(`Declared length is ${lenByte} bytes (${lenByte + 5} total), got ${b.length} (note: some Topin WiFi frames overflow 1 byte).`);
  }

  const fields: DecodedField[] = [
    { key: "start", label: "Start Bytes", value: "0x7878", start: 0, end: 2, raw: "78 78", category: "framing" },
    { key: "len", label: "Length Byte", value: lenByte, unit: "bytes", start: 2, end: 3, raw: hex2(lenByte), category: "header" },
    { key: "type", label: "Message Type", value: `0x${hex2(msgType)} (${msgName})`, start: 3, end: 4, raw: hex2(msgType), category: "header" },
  ];

  let imei: string | undefined;
  let location: LocationPoint | undefined;
  let ackHex: string | undefined;
  let summaryParts: string[] = [];

  if (msgType === 0x01 && payloadEnd >= 12) {
    const rawHex = bytesToHex(b.slice(4, 12), "");
    imei = rawHex.length >= 16 ? rawHex.slice(1) : rawHex;
    fields.push({ key: "imei", label: "IMEI (BCD)", value: imei, start: 4, end: 12, raw: bytesToHex(b.slice(4, 12), " "), category: "identity" });
    ackHex = buildTopinAck(0x01, [0x01]);
    summaryParts.push(`IMEI ${imei}`);
  } else if (msgType === 0xb3 && payloadEnd > 4) {
    const iccid = bytesToAscii(b, 4, payloadEnd).trim();
    fields.push({ key: "iccid", label: "ICCID", value: iccid, start: 4, end: payloadEnd, raw: bytesToHex(b.slice(4, payloadEnd), " "), category: "identity" });
    summaryParts.push(`ICCID ${iccid}`);
  } else if ((msgType === 0x10 || msgType === 0x11) && payloadEnd >= 19) {
    const ts = decodeTopinTime(b, 4);
    const sats = b[10] & 0x0f;
    let lat = readU32BE(b, 11) / 1_800_000;
    let lon = readU32BE(b, 15) / 1_800_000;
    let course = 0;
    let positioned = msgType === 0x10;
    let speed = 0;
    fields.push({ key: "ts", label: "Timestamp (UTC)", value: ts, start: 4, end: 10, raw: bytesToHex(b.slice(4, 10), " "), category: "time" });
    fields.push({ key: "sats", label: "Satellites", value: sats, start: 10, end: 11, raw: hex2(b[10]), category: "gps" });
    if (payloadEnd >= 21) {
      const cs = readU16BE(b, 19);
      course = cs & 0x03ff;
      positioned = ((cs >> 12) & 1) === 1;
      if ((cs >> 14) & 1) lat = -lat;
      if ((cs >> 13) & 1) lon = -lon;
      fields.push({ key: "courseStatus", label: "Course & Status", value: `${course}° · fix=${positioned}`, start: 19, end: 21, raw: bytesToHex(b.slice(19, 21), " "), category: "gps" });
      if (payloadEnd >= 22) {
        speed = b[21];
        fields.push({ key: "speed", label: "Speed", value: speed, unit: "km/h", start: 21, end: 22, raw: hex2(speed), category: "gps" });
      }
    }
    lat = Number(lat.toFixed(6));
    lon = Number(lon.toFixed(6));
    fields.push({ key: "lat", label: "Latitude", value: lat, unit: "°", start: 11, end: 15, raw: bytesToHex(b.slice(11, 15), " "), category: "gps" });
    fields.push({ key: "lon", label: "Longitude", value: lon, unit: "°", start: 15, end: 19, raw: bytesToHex(b.slice(15, 19), " "), category: "gps" });
    if (payloadEnd >= 25) {
      const alarms = decodeTopinAlarm(b[24]);
      fields.push({ key: "alarm", label: "Alarm Mask", value: alarms.length ? alarms.join(", ") : `0x${hex2(b[24])}`, start: 24, end: 25, raw: hex2(b[24]), category: "status" });
    }
    location = { lat, lon, speedKmh: speed, course, satellites: sats, timestamp: ts, valid: positioned };
    ackHex = buildTopinAck(msgType, Array.from(b.slice(4, 10)));
    summaryParts.push(`${lat}, ${lon}`, `${speed} km/h`);
  } else if (msgType === 0x13 && payloadEnd >= 5) {
    const bat = b[4];
    const fw = payloadEnd >= 6 ? b[5] : undefined;
    const gsm = payloadEnd >= 9 ? b[8] : undefined;
    const chg = payloadEnd >= 13 ? b[12] > 0 : undefined;
    fields.push({ key: "bat", label: "Battery Level", value: bat, unit: "%", start: 4, end: 5, raw: hex2(bat), category: "battery" });
    if (fw !== undefined) fields.push({ key: "fw", label: "Firmware", value: fw, start: 5, end: 6, raw: hex2(fw), category: "header" });
    if (gsm !== undefined) fields.push({ key: "gsm", label: "GSM Signal", value: gsm, start: 8, end: 9, raw: hex2(gsm), category: "status" });
    if (chg !== undefined) fields.push({ key: "chg", label: "Charging", value: chg, start: 12, end: 13, raw: hex2(b[12]), category: "battery" });
    ackHex = buildTopinAck(0x13, Array.from(b.slice(4, payloadEnd)));
    summaryParts.push(`bat ${bat}%`);
  } else if ([0x17, 0x18, 0x19, 0x1a, 0x69].includes(msgType) && payloadEnd >= 11) {
    const ts = decodeTopinTime(b, 4);
    fields.push({ key: "ts", label: "Timestamp (UTC)", value: ts, start: 4, end: 10, raw: bytesToHex(b.slice(4, 10), " "), category: "time" });
    let off = 10;
    let wifiCount = 0;
    while (off + 7 <= payloadEnd) {
      const mac = Array.from(b.slice(off, off + 6)).map((x) => hex2(x).toLowerCase()).join(":");
      const rssi = b[off + 6];
      wifiCount++;
      fields.push({ key: `wifi_${wifiCount}`, label: `WiFi AP #${wifiCount}`, value: `${mac} (RSSI ${rssi})`, start: off, end: off + 7, raw: bytesToHex(b.slice(off, off + 7), " "), category: "io" });
      off += 7;
    }
    if (off + 6 <= payloadEnd) {
      const cellCnt = b[off];
      const mcc = readU16BE(b, off + 1);
      const mnc = b[off + 3];
      fields.push({ key: "lbs", label: "LBS Header", value: `cells=${cellCnt} MCC=${mcc} MNC=${mnc}`, start: off, end: off + 4, raw: bytesToHex(b.slice(off, off + 4), " "), category: "io" });
    }
    ackHex = buildTopinAck(msgType, Array.from(b.slice(4, 10)));
    summaryParts.push(`${wifiCount} WiFi APs`);
  } else if (payloadEnd > 4) {
    fields.push({ key: "payload", label: "Payload", value: bytesToHex(b.slice(4, payloadEnd), " "), start: 4, end: payloadEnd, raw: bytesToHex(b.slice(4, payloadEnd), " "), category: "payload" });
  }

  fields.push({ key: "end", label: "Stop Bytes", value: "0x0D0A", start: b.length - 2, end: b.length, raw: "0D 0A", category: "framing" });

  return {
    ok: true,
    packet: {
      protocol: "topin",
      protocolName: "Topin / 365GPS",
      mode: "hex",
      packetType: msgName,
      variant: "G10 / ZX302 / ZX303 (no CRC)",
      summary: `${msgName}${summaryParts.length ? ` · ${summaryParts.join(" · ")}` : ""}`,
      imei,
      rawBytes: Array.from(b),
      rawText: bytesToHex(b, " "),
      expectedAck: ackHex ? { hex: ackHex, description: "Topin 0x7878 ACK frame (no CRC)." } : undefined,
      location,
      fields,
      warnings,
    },
  };
}
