import { bytesToHex, crc16ITU, escapeJT808, hexToBytes, xorChecksum } from "../bytes";

export function buildGt06Ack(protoHex: string, serialNum: number): string {
  const proto = Number.parseInt(protoHex.replace(/^0x/i, ""), 16) & 0xff;
  const serial = Math.max(0, Math.min(0xffff, Math.floor(serialNum)));
  const body = new Uint8Array([0x05, proto, (serial >> 8) & 0xff, serial & 0xff]);
  const crc = crc16ITU(body);
  return bytesToHex([0x78, 0x78, ...body, (crc >> 8) & 0xff, crc & 0xff, 0x0d, 0x0a], " ");
}

export function buildTeltonikaAck(mode: "imei_accept" | "imei_reject" | "records", recordCount = 1): string {
  if (mode === "imei_accept") return "01";
  if (mode === "imei_reject") return "00";
  const n = Math.max(0, Math.floor(recordCount)) >>> 0;
  return bytesToHex([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff], " ");
}

export function buildJt808Ack(deviceIdDigits: string, ackSeq: number, ackMsgIdHex: string, resultCode = 0): string {
  const padded = deviceIdDigits.replace(/\D/g, "").padStart(12, "0").slice(-12);
  const devId = hexToBytes(padded);
  const msgId = Number.parseInt(ackMsgIdHex.replace(/^0x/i, ""), 16) & 0xffff;
  const seq = Math.max(0, Math.min(0xffff, Math.floor(ackSeq)));

  const inner = new Uint8Array(17);
  inner[0] = 0x80;
  inner[1] = 0x01;
  inner[2] = 0x00;
  inner[3] = 0x05;
  inner.set(devId, 4);
  inner[10] = (seq >> 8) & 0xff;
  inner[11] = seq & 0xff;
  inner[12] = (seq >> 8) & 0xff;
  inner[13] = seq & 0xff;
  inner[14] = (msgId >> 8) & 0xff;
  inner[15] = msgId & 0xff;
  inner[16] = resultCode & 0xff;

  const chk = xorChecksum(inner);
  const escaped = escapeJT808(new Uint8Array([...inner, chk])).bytes;
  return bytesToHex([0x7e, ...escaped, 0x7e], " ");
}

export function buildWialonAck(type: "login" | "data" | "ping" | "short_data"): string {
  switch (type) {
    case "login":
      return "#AL#1\\r\\n";
    case "data":
      return "#AD#1\\r\\n";
    case "short_data":
      return "#ASD#1\\r\\n";
    case "ping":
      return "#AP#\\r\\n";
  }
}
