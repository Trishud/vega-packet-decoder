import {
  bytesToAscii,
  bytesToHex,
  decodeBcdTimestamp,
  escapeJT808,
  hex2,
  hex4,
  hexToBytes,
  readBcdString,
  readU16BE,
  readU32BE,
  unescapeJT808,
  xorChecksum,
} from "../bytes";
import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

const JT808_MSG_NAMES: Record<number, string> = {
  0x0001: "terminal_general_resp",
  0x0002: "heartbeat",
  0x0003: "logout",
  0x0100: "register",
  0x0102: "auth",
  0x0104: "query_params_resp",
  0x0200: "location_report",
  0x0704: "location_batch",
  0x0900: "transparent_uplink",
  0x8001: "platform_general_resp",
  0x8100: "register_resp",
  0x8103: "set_terminal_params",
  0x8104: "query_terminal_params",
  0x8300: "text_info_dispatch",
  0x8900: "transparent_downlink",
};

const EXTRA_LABELS: Record<number, string> = {
  0x01: "Mileage",
  0x02: "Fuel Level",
  0x03: "Tachograph Speed",
  0x04: "Manual Alarm ID",
  0x11: "Overspeed Info",
  0x14: "Video Alarm",
  0x25: "Extended Vehicle Signal",
  0x2a: "IO Status",
  0x2b: "Analog Input",
  0x30: "GSM Signal Strength",
  0x31: "GNSS Satellites",
  0xe1: "Vendor Extension 0xE1",
};

function buildGeneralAck(devIdBytes: Uint8Array, seq: number, msgId: number, version2019: boolean): string {
  const headerLen = version2019 ? 17 : 12;
  const inner = new Uint8Array(headerLen + 5);
  inner[0] = 0x80;
  inner[1] = 0x01;
  const props = version2019 ? 0x4005 : 0x0005;
  inner[2] = (props >> 8) & 0xff;
  inner[3] = props & 0xff;
  if (version2019) {
    inner[4] = 0x01;
    inner.set(devIdBytes.slice(0, 10), 5);
    inner[15] = (seq >> 8) & 0xff;
    inner[16] = seq & 0xff;
  } else {
    inner.set(devIdBytes.slice(0, 6), 4);
    inner[10] = (seq >> 8) & 0xff;
    inner[11] = seq & 0xff;
  }
  inner[headerLen] = (seq >> 8) & 0xff;
  inner[headerLen + 1] = seq & 0xff;
  inner[headerLen + 2] = (msgId >> 8) & 0xff;
  inner[headerLen + 3] = msgId & 0xff;
  inner[headerLen + 4] = 0x00;
  const chk = xorChecksum(inner);
  const esc = escapeJT808(new Uint8Array([...inner, chk])).bytes;
  return bytesToHex([0x7e, ...esc, 0x7e], " ");
}

function parseExtras(frame: Uint8Array, start: number, end: number, fields: DecodedField[]): { sats?: number } {
  let off = start;
  let sats: number | undefined;
  let idx = 0;
  while (off + 2 <= end && idx < 32) {
    const id = frame[off];
    const len = frame[off + 1];
    if (off + 2 + len > end) break;
    const valBytes = frame.slice(off + 2, off + 2 + len);
    let val: string | number = bytesToHex(valBytes, " ");
    let unit: string | undefined;
    if (id === 0x01 && len === 4) {
      val = Number((readU32BE(valBytes, 0) / 10).toFixed(1));
      unit = "km";
    } else if (id === 0x02 && len === 2) {
      val = Number((readU16BE(valBytes, 0) / 10).toFixed(1));
      unit = "L";
    } else if (id === 0x03 && len === 2) {
      val = Number((readU16BE(valBytes, 0) / 10).toFixed(1));
      unit = "km/h";
    } else if (id === 0x30 && len === 1) {
      val = valBytes[0];
      unit = "CSQ";
    } else if (id === 0x31 && len === 1) {
      val = valBytes[0];
      sats = valBytes[0];
    }
    fields.push({
      key: `ext_${hex2(id)}_${off}`,
      label: EXTRA_LABELS[id] ?? `Extra 0x${hex2(id)}`,
      value: val,
      unit,
      start: off,
      end: off + 2 + len,
      raw: bytesToHex(frame.slice(off, off + 2 + len), " "),
      category: "io",
    });
    off += 2 + len;
    idx++;
  }
  return { sats };
}

export function decodeJt808(rawInput: string): DecodeOutcome {
  let raw: Uint8Array;
  try {
    raw = hexToBytes(rawInput);
  } catch (e) {
    return { ok: false, protocol: "jt808", error: (e as Error).message };
  }
  if (raw.length < 15 || raw[0] !== 0x7e || raw[raw.length - 1] !== 0x7e) {
    return { ok: false, protocol: "jt808", error: "JT808 frames must start and end with 0x7E." };
  }

  const { bytes: frame, replacements } = unescapeJT808(raw.slice(1, raw.length - 1));
  if (frame.length < 13) {
    return { ok: false, protocol: "jt808", error: `Unescaped JT808 frame too short (${frame.length} bytes).` };
  }

  const chkExpected = xorChecksum(frame, 0, frame.length - 1);
  const chkActual = frame[frame.length - 1];
  const valid = chkExpected === chkActual;

  const msgId = readU16BE(frame, 0);
  const bodyProps = readU16BE(frame, 2);
  const bodyLen = bodyProps & 0x03ff;
  const isFragmented = (bodyProps & 0x2000) !== 0;
  const is2019 = (bodyProps & 0x4000) !== 0;
  const encType = (bodyProps >> 10) & 0x07;

  const idStart = is2019 ? 5 : 4;
  const idLen = is2019 ? 10 : 6;
  const seqStart = idStart + idLen;
  if (frame.length < seqStart + 3) {
    return { ok: false, protocol: "jt808", error: "JT808 header truncated." };
  }

  const devId = readBcdString(frame, idStart, idLen);
  const seq = readU16BE(frame, seqStart);
  const bodyStart = seqStart + 2 + (isFragmented ? 4 : 0);
  const bodyEnd = frame.length - 1;
  const msgName = JT808_MSG_NAMES[msgId] ?? `0x${hex4(msgId)}`;
  const warnings: string[] = [];

  if (replacements > 0) {
    warnings.push(`Unescaped ${replacements} sequence(s) (0x7D 0x01/0x02). Byte spans refer to the unescaped frame.`);
  }
  if (!valid) {
    warnings.push(`XOR BCC mismatch: got 0x${hex2(chkActual)}, expected 0x${hex2(chkExpected)}.`);
  }
  if (bodyEnd - bodyStart !== bodyLen) {
    warnings.push(`Declared body length is ${bodyLen} bytes, actual unescaped body is ${Math.max(0, bodyEnd - bodyStart)} bytes.`);
  }

  const fields: DecodedField[] = [
    { key: "msgId", label: "Message ID", value: `0x${hex4(msgId)} (${msgName})`, start: 0, end: 2, raw: bytesToHex(frame.slice(0, 2), " "), category: "header" },
    {
      key: "bodyProps",
      label: "Body Properties",
      value: `0x${hex4(bodyProps)}`,
      start: 2,
      end: 4,
      raw: bytesToHex(frame.slice(2, 4), " "),
      category: "header",
      note: `len=${bodyLen}, ver=${is2019 ? "2019" : "2013"}, enc=${encType}, frag=${isFragmented ? "yes" : "no"}`,
    },
  ];
  if (is2019) {
    fields.push({ key: "protoVer", label: "Protocol Version", value: frame[4], start: 4, end: 5, raw: hex2(frame[4]), category: "header" });
  }
  fields.push({ key: "devId", label: "Terminal Phone (BCD)", value: devId, start: idStart, end: idStart + idLen, raw: bytesToHex(frame.slice(idStart, idStart + idLen), " "), category: "identity" });
  fields.push({ key: "seq", label: "Message Serial", value: seq, start: seqStart, end: seqStart + 2, raw: bytesToHex(frame.slice(seqStart, seqStart + 2), " "), category: "header" });

  let location: LocationPoint | undefined;

  if (msgId === 0x0200 && bodyEnd >= bodyStart + 28) {
    const alarm = readU32BE(frame, bodyStart);
    const status = readU32BE(frame, bodyStart + 4);
    const latRaw = readU32BE(frame, bodyStart + 8);
    const lonRaw = readU32BE(frame, bodyStart + 12);
    const alt = readU16BE(frame, bodyStart + 16);
    const speed = Number((readU16BE(frame, bodyStart + 18) / 10).toFixed(1));
    const dir = readU16BE(frame, bodyStart + 20);
    const ts = decodeBcdTimestamp(frame, bodyStart + 22);

    const acc = (status & 0x01) !== 0;
    const fixed = (status & 0x02) !== 0;
    const isSouth = (status & 0x04) !== 0;
    const isWest = (status & 0x08) !== 0;
    let lat = Number((latRaw / 1_000_000).toFixed(6));
    let lon = Number((lonRaw / 1_000_000).toFixed(6));
    if (isSouth) lat = -lat;
    if (isWest) lon = -lon;

    fields.push({ key: "alarm", label: "Alarm Flags", value: `0x${alarm.toString(16).toUpperCase().padStart(8, "0")}`, start: bodyStart, end: bodyStart + 4, raw: bytesToHex(frame.slice(bodyStart, bodyStart + 4), " "), category: "status", note: alarm & 1 ? "SOS active" : alarm === 0 ? "Normal" : "Alarm bit(s) set" });
    fields.push({ key: "status", label: "Status Flags", value: `0x${status.toString(16).toUpperCase().padStart(8, "0")}`, start: bodyStart + 4, end: bodyStart + 8, raw: bytesToHex(frame.slice(bodyStart + 4, bodyStart + 8), " "), category: "status", note: `ACC=${acc ? "ON" : "OFF"}, Fix=${fixed ? "YES" : "NO"}, ${isSouth ? "S" : "N"}/${isWest ? "W" : "E"}` });
    fields.push({ key: "latitude", label: "Latitude", value: lat, unit: "°", start: bodyStart + 8, end: bodyStart + 12, raw: bytesToHex(frame.slice(bodyStart + 8, bodyStart + 12), " "), category: "gps" });
    fields.push({ key: "longitude", label: "Longitude", value: lon, unit: "°", start: bodyStart + 12, end: bodyStart + 16, raw: bytesToHex(frame.slice(bodyStart + 12, bodyStart + 16), " "), category: "gps" });
    fields.push({ key: "altitude", label: "Altitude", value: alt, unit: "m", start: bodyStart + 16, end: bodyStart + 18, raw: bytesToHex(frame.slice(bodyStart + 16, bodyStart + 18), " "), category: "gps" });
    fields.push({ key: "speed", label: "Speed", value: speed, unit: "km/h", start: bodyStart + 18, end: bodyStart + 20, raw: bytesToHex(frame.slice(bodyStart + 18, bodyStart + 20), " "), category: "gps" });
    fields.push({ key: "course", label: "Direction", value: dir, unit: "°", start: bodyStart + 20, end: bodyStart + 22, raw: bytesToHex(frame.slice(bodyStart + 20, bodyStart + 22), " "), category: "gps" });
    fields.push({ key: "timestamp", label: "BCD Time (GMT+8)", value: ts ?? "Invalid", start: bodyStart + 22, end: bodyStart + 28, raw: bytesToHex(frame.slice(bodyStart + 22, bodyStart + 28), " "), category: "time" });

    const { sats } = parseExtras(frame, bodyStart + 28, bodyEnd, fields);
    location = { lat, lon, speedKmh: speed, course: dir, altitudeM: alt, satellites: sats, timestamp: ts ?? undefined, valid: fixed };
  } else if (msgId === 0x0100 && bodyEnd >= bodyStart + 25) {
    fields.push({ key: "province", label: "Province ID", value: readU16BE(frame, bodyStart), start: bodyStart, end: bodyStart + 2, raw: bytesToHex(frame.slice(bodyStart, bodyStart + 2), " "), category: "identity" });
    fields.push({ key: "city", label: "City ID", value: readU16BE(frame, bodyStart + 2), start: bodyStart + 2, end: bodyStart + 4, raw: bytesToHex(frame.slice(bodyStart + 2, bodyStart + 4), " "), category: "identity" });
    fields.push({ key: "mfg", label: "Manufacturer ID", value: bytesToAscii(frame, bodyStart + 4, bodyStart + 9), start: bodyStart + 4, end: bodyStart + 9, raw: bytesToHex(frame.slice(bodyStart + 4, bodyStart + 9), " "), category: "identity" });
    const modelEnd = is2019 ? bodyStart + 39 : bodyStart + 29;
    const devEnd = Math.min(bodyEnd, modelEnd + 7);
    if (bodyEnd >= modelEnd) {
      fields.push({ key: "model", label: "Terminal Model", value: bytesToAscii(frame, bodyStart + 9, modelEnd).replace(/\.+$/, ""), start: bodyStart + 9, end: modelEnd, raw: bytesToHex(frame.slice(bodyStart + 9, modelEnd), " "), category: "identity" });
      fields.push({ key: "termId", label: "Terminal ID", value: bytesToAscii(frame, modelEnd, devEnd).replace(/\.+$/, ""), start: modelEnd, end: devEnd, raw: bytesToHex(frame.slice(modelEnd, devEnd), " "), category: "identity" });
      if (devEnd < bodyEnd) {
        fields.push({ key: "plateColor", label: "Plate Color", value: frame[devEnd], start: devEnd, end: devEnd + 1, raw: hex2(frame[devEnd]), category: "identity" });
      }
      if (devEnd + 1 < bodyEnd) {
        fields.push({ key: "plateNo", label: "Plate Number", value: bytesToAscii(frame, devEnd + 1, bodyEnd), start: devEnd + 1, end: bodyEnd, raw: bytesToHex(frame.slice(devEnd + 1, bodyEnd), " "), category: "identity" });
      }
    }
  } else if (msgId === 0x0102 && bodyEnd > bodyStart) {
    fields.push({ key: "authCode", label: "Auth Code", value: bytesToAscii(frame, bodyStart, bodyEnd), start: bodyStart, end: bodyEnd, raw: bytesToHex(frame.slice(bodyStart, bodyEnd), " "), category: "identity" });
  } else if (msgId === 0x8001 && bodyEnd >= bodyStart + 5) {
    fields.push({ key: "ackSeq", label: "Ack Serial", value: readU16BE(frame, bodyStart), start: bodyStart, end: bodyStart + 2, raw: bytesToHex(frame.slice(bodyStart, bodyStart + 2), " "), category: "header" });
    fields.push({ key: "ackMsgId", label: "Ack Msg ID", value: `0x${hex4(readU16BE(frame, bodyStart + 2))}`, start: bodyStart + 2, end: bodyStart + 4, raw: bytesToHex(frame.slice(bodyStart + 2, bodyStart + 4), " "), category: "header" });
    fields.push({ key: "result", label: "Result Code", value: frame[bodyStart + 4], start: bodyStart + 4, end: bodyStart + 5, raw: hex2(frame[bodyStart + 4]), category: "status", note: frame[bodyStart + 4] === 0 ? "0 = Success" : "Non-zero result" });
  } else if (msgId === 0x8300 && bodyEnd > bodyStart) {
    fields.push({ key: "textFlag", label: "Text Flag", value: `0x${hex2(frame[bodyStart])}`, start: bodyStart, end: bodyStart + 1, raw: hex2(frame[bodyStart]), category: "status" });
    if (bodyEnd > bodyStart + 1) {
      fields.push({ key: "textBody", label: "Message Text (ASCII)", value: bytesToAscii(frame, bodyStart + 1, bodyEnd), start: bodyStart + 1, end: bodyEnd, raw: bytesToHex(frame.slice(bodyStart + 1, bodyEnd), " "), category: "payload" });
    }
  } else if (bodyEnd > bodyStart) {
    fields.push({ key: "body", label: "Message Body", value: bytesToHex(frame.slice(bodyStart, bodyEnd), " "), start: bodyStart, end: bodyEnd, raw: bytesToHex(frame.slice(bodyStart, bodyEnd), " "), category: "payload" });
  }

  fields.push({ key: "xor", label: "XOR BCC Checksum", value: `0x${hex2(chkActual)}`, start: bodyEnd, end: frame.length, raw: hex2(chkActual), category: "checksum", note: valid ? "Valid" : `Expected 0x${hex2(chkExpected)}` });

  const ackHex = msgId < 0x8000 ? buildGeneralAck(frame.slice(idStart, idStart + idLen), seq, msgId, is2019) : undefined;

  return {
    ok: true,
    packet: {
      protocol: "jt808",
      protocolName: "JT/T 808",
      mode: "hex",
      packetType: msgName,
      variant: is2019 ? "JT/T 808-2019" : "JT/T 808-2013",
      summary: `${msgName} · ID ${devId}${location ? ` · ${location.lat}, ${location.lon}` : ""} · seq #${seq}`,
      imei: devId,
      rawBytes: Array.from(frame),
      rawText: bytesToHex(frame, " "),
      checksum: { algorithm: "XOR BCC (unescaped)", expected: `0x${hex2(chkExpected)}`, actual: `0x${hex2(chkActual)}`, valid, rangeStart: 0, rangeEnd: bodyEnd },
      expectedAck: ackHex ? { hex: ackHex, description: `Platform general response (0x8001) acknowledging 0x${hex4(msgId)}, seq #${seq}.` } : undefined,
      location,
      fields,
      warnings,
    },
  };
}
