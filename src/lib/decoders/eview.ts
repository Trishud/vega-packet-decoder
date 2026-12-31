import {
  bytesToAscii,
  bytesToHex,
  crc16XModem,
  hex2,
  hex4,
  hexToBytes,
  readI16LE,
  readI32LE,
  readU16LE,
  readU32LE,
} from "../bytes";
import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

const MSG_TYPES: Record<number, string> = {
  0x01: "data",
  0x02: "configuration",
  0x03: "services",
  0x04: "system_control",
  0x7e: "firmware",
  0x7f: "response",
};

function decodeAlarmBits(bits: number): string[] {
  const names: string[] = [];
  if (bits & (1 << 0)) names.push("low_battery");
  if (bits & (1 << 1)) names.push("overspeed");
  if (bits & (1 << 2)) names.push("fall_down");
  if (bits & (1 << 8)) names.push("power_cut");
  if (bits & (1 << 10)) names.push("vibration");
  if (bits & (1 << 12)) names.push("sos");
  return names;
}

function buildEviewAck(seq: number): string {
  const content = new Uint8Array([0x7f, 0x01, 0x00]);
  const crc = crc16XModem(content);
  const frame = new Uint8Array([
    0xab, 0x00, 0x03, 0x00,
    crc & 0xff, (crc >> 8) & 0xff,
    seq & 0xff, (seq >> 8) & 0xff,
    ...content,
  ]);
  return bytesToHex(frame, " ");
}

export function decodeEview(rawInput: string): DecodeOutcome {
  let b: Uint8Array;
  try {
    b = hexToBytes(rawInput);
  } catch (e) {
    return { ok: false, protocol: "eview", error: (e as Error).message };
  }
  if (b.length < 9 || b[0] !== 0xab) {
    return { ok: false, protocol: "eview", error: `Eview frame must start with 0xAB and be at least 9 bytes (got ${b.length}).` };
  }

  const flags = b[1];
  const contentLen = readU16LE(b, 2);
  const crcActual = readU16LE(b, 4);
  const seq = readU16LE(b, 6);
  const warnings: string[] = [];

  if (b.length < 8 + contentLen) {
    return { ok: false, protocol: "eview", error: `Truncated Eview frame: declared content ${contentLen} bytes (${8 + contentLen} total), got ${b.length}.` };
  }
  if (b.length > 8 + contentLen) {
    warnings.push(`Trailing ${b.length - (8 + contentLen)} extra byte(s) after declared content length.`);
  }

  const crcEnd = 8 + contentLen;
  const crcExpected = crc16XModem(b, 8, crcEnd);
  const valid = crcActual === crcExpected;
  if (!valid) {
    warnings.push(`CRC-16/XMODEM mismatch: got 0x${hex4(crcActual)}, expected 0x${hex4(crcExpected)}.`);
  }

  const msgType = b[8];
  const msgName = MSG_TYPES[msgType] ?? `0x${hex2(msgType)}`;

  const fields: DecodedField[] = [
    { key: "start", label: "Start Byte", value: "0xAB", start: 0, end: 1, raw: "AB", category: "framing" },
    { key: "flags", label: "Flags", value: `0x${hex2(flags)}`, start: 1, end: 2, raw: hex2(flags), category: "header" },
    { key: "length", label: "Content Length (LE)", value: contentLen, unit: "bytes", start: 2, end: 4, raw: bytesToHex(b.slice(2, 4), " "), category: "header" },
    { key: "crc", label: "CRC-16/XMODEM (LE)", value: `0x${hex4(crcActual)}`, start: 4, end: 6, raw: bytesToHex(b.slice(4, 6), " "), category: "checksum", note: valid ? "Valid" : `Expected 0x${hex4(crcExpected)}` },
    { key: "seq", label: "Sequence Index (LE)", value: seq, start: 6, end: 8, raw: bytesToHex(b.slice(6, 8), " "), category: "header" },
    { key: "msgType", label: "Message Type", value: `0x${hex2(msgType)} (${msgName})`, start: 8, end: 9, raw: hex2(msgType), category: "header" },
  ];

  let imei: string | undefined;
  let location: LocationPoint | undefined;
  let packetType = msgName;
  let summaryParts: string[] = [];

  if (msgType === 0x7f && contentLen >= 3) {
    fields.push({ key: "respStatus", label: "Response Code", value: b[10], start: 10, end: 11, raw: hex2(b[10]), category: "status" });
    packetType = "command_reply";
    summaryParts.push(`reply code ${b[10]}`);
  } else {
    let off = 9;
    let tlvIdx = 0;
    while (off < crcEnd) {
      const tlvLen = b[off];
      const tlvStart = off;
      off++;
      if (tlvLen < 1 || off + tlvLen > crcEnd) {
        warnings.push(`Truncated TLV entry at offset ${tlvStart} (len=${tlvLen}).`);
        break;
      }
      const key = b[off];
      const valOff = off + 1;
      const valLen = tlvLen - 1;
      const tlvEnd = off + tlvLen;
      off = tlvEnd;
      tlvIdx++;

      if (key === 0x01 && valLen >= 15) {
        imei = bytesToAscii(b, valOff, valOff + 15).replace(/\./g, "").trim();
        fields.push({ key: `tlv_${tlvIdx}_imei`, label: "IMEI (0x01)", value: imei, start: tlvStart, end: tlvEnd, raw: bytesToHex(b.slice(tlvStart, tlvEnd), " "), category: "identity" });
      } else if (key === 0x02 && valLen >= 4) {
        const bits = readU32LE(b, valOff);
        const alarms = decodeAlarmBits(bits);
        packetType = "alarm";
        const label = alarms.length > 0 ? alarms.join(", ") : `0x${bits.toString(16).toUpperCase()}`;
        fields.push({ key: `tlv_${tlvIdx}_alarm`, label: "Alarm Bits (0x02)", value: label, start: tlvStart, end: tlvEnd, raw: bytesToHex(b.slice(tlvStart, tlvEnd), " "), category: "status", note: `Mask 0x${bits.toString(16).toUpperCase().padStart(8, "0")}` });
        summaryParts.push(`alarm:${label}`);
        if (valLen >= 8) {
          const ep = readU32LE(b, valOff + 4);
          if (ep > 1_000_000_000) {
            fields.push({ key: `tlv_${tlvIdx}_alarm_ts`, label: "Alarm Time (UTC)", value: new Date(ep * 1000).toISOString(), start: valOff + 4, end: valOff + 8, raw: bytesToHex(b.slice(valOff + 4, valOff + 8), " "), category: "time" });
          }
        }
      } else if (key === 0x14 && valLen >= 1) {
        const pct = b[valOff];
        const mv = valLen >= 3 ? readU16LE(b, valOff + 1) : undefined;
        fields.push({ key: `tlv_${tlvIdx}_bat`, label: "Battery (0x14)", value: mv ? `${pct}% (${(mv / 1000).toFixed(3)} V)` : `${pct}%`, start: tlvStart, end: tlvEnd, raw: bytesToHex(b.slice(tlvStart, tlvEnd), " "), category: "battery" });
        summaryParts.push(`bat ${pct}%`);
      } else if ((key === 0x20 || key === 0x27) && valLen >= 14) {
        const lat = Number((readI32LE(b, valOff) / 1e7).toFixed(7));
        const lon = Number((readI32LE(b, valOff + 4) / 1e7).toFixed(7));
        const spd = readU16LE(b, valOff + 8);
        const course = readU16LE(b, valOff + 10);
        const alt = readI16LE(b, valOff + 12);
        const sats = valLen >= 21 ? b[valOff + 20] : undefined;
        const fixValid = Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0);
        if (packetType !== "alarm") packetType = "location";
        location = { lat, lon, speedKmh: spd, course, altitudeM: alt, satellites: sats, valid: fixValid };
        fields.push({ key: `tlv_${tlvIdx}_lat`, label: "Latitude", value: lat, unit: "°", start: valOff, end: valOff + 4, raw: bytesToHex(b.slice(valOff, valOff + 4), " "), category: "gps" });
        fields.push({ key: `tlv_${tlvIdx}_lon`, label: "Longitude", value: lon, unit: "°", start: valOff + 4, end: valOff + 8, raw: bytesToHex(b.slice(valOff + 4, valOff + 8), " "), category: "gps" });
        fields.push({ key: `tlv_${tlvIdx}_spd`, label: "Speed / Course / Alt", value: `${spd} km/h · ${course}° · ${alt} m`, start: valOff + 8, end: valOff + 14, raw: bytesToHex(b.slice(valOff + 8, valOff + 14), " "), category: "gps" });
        if (sats !== undefined) {
          fields.push({ key: `tlv_${tlvIdx}_sat`, label: "Satellites", value: sats, start: valOff + 20, end: valOff + 21, raw: hex2(sats), category: "gps" });
        }
        summaryParts.unshift(`${lat}, ${lon}`);
      } else if (key === 0x24 && valLen >= 8) {
        const epoch = readU32LE(b, valOff);
        const st = readU32LE(b, valOff + 4);
        const charging = (st & (1 << 4)) !== 0;
        const rssi = (st >> 19) & 0x1f;
        const bat = (st >> 24) & 0xff;
        const tsIso = epoch > 1_000_000_000 ? new Date(epoch * 1000).toISOString() : undefined;
        fields.push({ key: `tlv_${tlvIdx}_st`, label: "Status (0x24)", value: `chg=${charging} · rssi=${rssi} · bat=${bat}%`, start: tlvStart, end: tlvEnd, raw: bytesToHex(b.slice(tlvStart, tlvEnd), " "), category: "status", note: tsIso });
        if (tsIso && location) location.timestamp = tsIso;
      } else if (key === 0x30 && valLen >= 8) {
        const steps = readU32LE(b, valOff + 4);
        fields.push({ key: `tlv_${tlvIdx}_steps`, label: "Step Count (0x30)", value: steps, start: tlvStart, end: tlvEnd, raw: bytesToHex(b.slice(tlvStart, tlvEnd), " "), category: "io" });
      } else if (key === 0x40 && valLen >= 5) {
        fields.push({ key: `tlv_${tlvIdx}_hr`, label: "Heart Rate (0x40)", value: b[valOff + 4], unit: "bpm", start: tlvStart, end: tlvEnd, raw: bytesToHex(b.slice(tlvStart, tlvEnd), " "), category: "io" });
      } else if (key === 0x41 && valLen >= 5) {
        fields.push({ key: `tlv_${tlvIdx}_spo2`, label: "SpO2 (0x41)", value: b[valOff + 4], unit: "%", start: tlvStart, end: tlvEnd, raw: bytesToHex(b.slice(tlvStart, tlvEnd), " "), category: "io" });
      } else {
        fields.push({ key: `tlv_${tlvIdx}_${hex2(key)}`, label: `TLV 0x${hex2(key)}`, value: bytesToHex(b.slice(valOff, tlvEnd), " "), start: tlvStart, end: tlvEnd, raw: bytesToHex(b.slice(tlvStart, tlvEnd), " "), category: "payload" });
      }
    }
  }

  return {
    ok: true,
    packet: {
      protocol: "eview",
      protocolName: "Eview Personal Alarm",
      mode: "hex",
      packetType,
      variant: "EV-07B / EV-05 TLV",
      summary: `${packetType}${imei ? ` · ${imei}` : ""}${summaryParts.length ? ` · ${summaryParts.join(" · ")}` : ""}`,
      imei,
      rawBytes: Array.from(b),
      rawText: bytesToHex(b, " "),
      checksum: { algorithm: "CRC-16/XMODEM (LE)", expected: `0x${hex4(crcExpected)}`, actual: `0x${hex4(crcActual)}`, valid, rangeStart: 8, rangeEnd: crcEnd },
      expectedAck: msgType !== 0x7f ? { hex: buildEviewAck(seq), description: "Eview 0x7F success response ACK matching sequence index." } : undefined,
      location,
      fields,
      warnings,
    },
  };
}
