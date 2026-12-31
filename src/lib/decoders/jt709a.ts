import {
  bytesToHex,
  escapeJT808,
  hex2,
  hex4,
  hexToBytes,
  readBcdString,
  readU16BE,
  unescapeJT808,
  xorChecksum,
} from "../bytes";
import type { DecodedField, DecodeOutcome } from "../types";

const MSG_NAMES: Record<number, string> = {
  0x0001: "terminal_general_resp",
  0x0002: "heartbeat",
  0x0100: "register",
  0x0102: "auth",
  0x0200: "location_report",
  0x8001: "platform_general_resp",
  0x8100: "register_resp",
};

function buildGeneralAck(devIdBytes: Uint8Array, seq: number, msgId: number): string {
  const inner = new Uint8Array(17);
  inner[0] = 0x80;
  inner[1] = 0x01;
  inner[2] = 0x00;
  inner[3] = 0x05;
  inner.set(devIdBytes.slice(0, 6), 4);
  inner[10] = (seq >> 8) & 0xff;
  inner[11] = seq & 0xff;
  // Body: ackSeq(2), ackMsgId(2), result(1=0 ok)
  inner[12] = (seq >> 8) & 0xff;
  inner[13] = seq & 0xff;
  inner[14] = (msgId >> 8) & 0xff;
  inner[15] = msgId & 0xff;
  inner[16] = 0x00;
  const chk = xorChecksum(inner);
  const full = new Uint8Array([...inner, chk]);
  const esc = escapeJT808(full).bytes;
  return bytesToHex([0x7e, ...esc, 0x7e], " ");
}

export function decodeJt709a(rawInput: string): DecodeOutcome {
  let raw: Uint8Array;
  try {
    raw = hexToBytes(rawInput);
  } catch (e) {
    return { ok: false, protocol: "jt709a", error: (e as Error).message };
  }
  if (raw.length < 14 || raw[0] !== 0x7e || raw[raw.length - 1] !== 0x7e) {
    return { ok: false, protocol: "jt709a", error: "JT709A binary frames must be delimited by 0x7E ... 0x7E." };
  }

  const innerRaw = raw.slice(1, raw.length - 1);
  const { bytes: frame, replacements } = unescapeJT808(innerRaw);
  if (frame.length < 13) {
    return { ok: false, protocol: "jt709a", error: `Unescaped frame too short (${frame.length} bytes, minimum 13).` };
  }

  const chkExpected = xorChecksum(frame, 0, frame.length - 1);
  const chkActual = frame[frame.length - 1];
  const valid = chkExpected === chkActual;

  const msgId = readU16BE(frame, 0);
  const bodyProps = readU16BE(frame, 2);
  const bodyLen = bodyProps & 0x03ff;
  const devId = readBcdString(frame, 4, 6);
  const seq = readU16BE(frame, 10);
  const msgName = MSG_NAMES[msgId] ?? `0x${hex4(msgId)}`;
  const warnings: string[] = [];
  if (replacements > 0) {
    warnings.push(`Unescaped ${replacements} byte sequence(s) (0x7D 0x01/0x02). Offsets below refer to the unescaped inner frame.`);
  }
  if (!valid) {
    warnings.push(`XOR BCC mismatch: got 0x${hex2(chkActual)}, expected 0x${hex2(chkExpected)}.`);
  }

  const fields: DecodedField[] = [
    { key: "msgId", label: "Message ID", value: `0x${hex4(msgId)} (${msgName})`, start: 0, end: 2, raw: bytesToHex(frame.slice(0, 2), " "), category: "header" },
    { key: "bodyProps", label: "Body Properties", value: `0x${hex4(bodyProps)}`, start: 2, end: 4, raw: bytesToHex(frame.slice(2, 4), " "), category: "header", note: `len=${bodyLen} bytes` },
    { key: "devId", label: "Device ID (BCD)", value: devId, start: 4, end: 10, raw: bytesToHex(frame.slice(4, 10), " "), category: "identity" },
    { key: "seq", label: "Sequence Number", value: seq, start: 10, end: 12, raw: bytesToHex(frame.slice(10, 12), " "), category: "header" },
  ];

  const bodyEnd = frame.length - 1;
  if (bodyEnd > 12) {
    fields.push({ key: "body", label: "Message Body", value: bytesToHex(frame.slice(12, bodyEnd), " "), start: 12, end: bodyEnd, raw: bytesToHex(frame.slice(12, bodyEnd), " "), category: "payload" });
  }
  fields.push({ key: "xor", label: "XOR BCC Checksum", value: `0x${hex2(chkActual)}`, start: bodyEnd, end: frame.length, raw: hex2(chkActual), category: "checksum", note: valid ? "Valid" : `Expected 0x${hex2(chkExpected)}` });

  const ackHex = buildGeneralAck(frame.slice(4, 10), seq, msgId);

  return {
    ok: true,
    packet: {
      protocol: "jt709a",
      protocolName: "Jointech JT709A E-Lock (JT808)",
      mode: "hex",
      packetType: msgName,
      variant: "JT808-framed (0x7E..0x7E)",
      summary: `${msgName} · ID ${devId} · seq #${seq}`,
      imei: devId,
      rawBytes: Array.from(frame),
      rawText: bytesToHex(frame, " "),
      checksum: {
        algorithm: "XOR BCC (unescaped frame)",
        expected: `0x${hex2(chkExpected)}`,
        actual: `0x${hex2(chkActual)}`,
        valid,
        rangeStart: 0,
        rangeEnd: bodyEnd,
      },
      expectedAck: {
        hex: ackHex,
        description: `Escaped JT808 platform general response (0x8001) acknowledging 0x${hex4(msgId)}, seq #${seq}.`,
      },
      fields,
      warnings,
    },
  };
}
