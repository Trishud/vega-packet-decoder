import { asciiToBytes, bytesToHex, crc16IBM, crc16ITU, escapeJT808, hexToBytes, xorChecksum } from "../bytes";

export type CommandProtocol = "gt06" | "teltonika" | "jt808" | "ais140";

export interface BuiltCommand {
  hex: string;
  byteLength: number;
  note: string;
}

export const COMMAND_PRESETS: Record<CommandProtocol, Array<{ label: string; cmd: string }>> = {
  gt06: [
    { label: "Relay Cut", cmd: "RELAY,1#" },
    { label: "Relay Restore", cmd: "RELAY,0#" },
    { label: "Status", cmd: "STATUS#" },
    { label: "Parameters", cmd: "PARAM#" },
    { label: "Version", cmd: "VERSION#" },
    { label: "Reboot", cmd: "RESET#" },
  ],
  teltonika: [
    { label: "getinfo", cmd: "getinfo" },
    { label: "getgps", cmd: "getgps" },
    { label: "getver", cmd: "getver" },
    { label: "DO1 ON", cmd: "setdigout 1" },
    { label: "DO1 OFF", cmd: "setdigout 0" },
    { label: "Reboot", cmd: "cpureset" },
  ],
  jt808: [
    { label: "Ping Test", cmd: "PING" },
    { label: "Check Status", cmd: "STATUS CHECK" },
    { label: "Return to Depot", cmd: "RETURN TO DEPOT" },
  ],
  ais140: [
    { label: "Get Config", cmd: "GET,CFG" },
    { label: "Set IP/Port", cmd: "SET,IP,YOUR_HOST:5179" },
    { label: "Set Interval (10s)", cmd: "SET,URT,10" },
    { label: "Clear Buffer", cmd: "CLR,BUF" },
    { label: "Reboot", cmd: "RST" },
  ],
};

export function buildGt06Command(commandText: string, serialNum = 1, serverFlagHex = "00000001"): BuiltCommand {
  const cmdBytes = asciiToBytes(commandText);
  const flagRaw = serverFlagHex.replace(/[^0-9a-fA-F]/g, "").padStart(8, "0").slice(-8);
  const flag = hexToBytes(flagRaw);
  const serial = Math.max(0, Math.min(0xffff, Math.floor(serialNum)));
  const infoLen = 4 + cmdBytes.length; // serverFlag(4) + ASCII cmd
  const pktLen = 1 + 1 + infoLen + 2 + 2; // proto + infoLen + info + serial + crc
  const body = new Uint8Array([
    pktLen & 0xff,
    0x80,
    infoLen & 0xff,
    ...flag,
    ...cmdBytes,
    (serial >> 8) & 0xff,
    serial & 0xff,
  ]);
  const crc = crc16ITU(body);
  const frame = new Uint8Array([0x78, 0x78, ...body, (crc >> 8) & 0xff, crc & 0xff, 0x0d, 0x0a]);
  return {
    hex: bytesToHex(frame, " "),
    byteLength: frame.length,
    note: `GT06/Concox 0x80 server command ("${commandText}") with CRC-ITU.`,
  };
}

export function buildTeltonikaCodec12(commandText: string): BuiltCommand {
  const cmdBytes = asciiToBytes(commandText);
  const len = cmdBytes.length;
  // Data field: Codec(1=0x0C) + Qty1(1=0x01) + Type(1=0x05) + CmdLen(4) + Cmd + Qty2(1=0x01)
  const data = new Uint8Array(8 + len);
  data[0] = 0x0c;
  data[1] = 0x01;
  data[2] = 0x05;
  data[3] = (len >>> 24) & 0xff;
  data[4] = (len >>> 16) & 0xff;
  data[5] = (len >>> 8) & 0xff;
  data[6] = len & 0xff;
  data.set(cmdBytes, 7);
  data[7 + len] = 0x01;

  const dataLen = data.length;
  const crc = crc16IBM(data);
  const frame = new Uint8Array([
    0x00, 0x00, 0x00, 0x00,
    (dataLen >>> 24) & 0xff, (dataLen >>> 16) & 0xff, (dataLen >>> 8) & 0xff, dataLen & 0xff,
    ...data,
    0x00, 0x00, (crc >> 8) & 0xff, crc & 0xff,
  ]);
  return {
    hex: bytesToHex(frame, " "),
    byteLength: frame.length,
    note: `Teltonika Codec 12 command ("${commandText}") with CRC-16/IBM.`,
  };
}

export function buildJt808TextCommand(deviceIdDigits: string, text: string, serialNum = 1, textFlag = 0x08): BuiltCommand {
  const padded = deviceIdDigits.replace(/\D/g, "").padStart(12, "0").slice(-12);
  const devId = hexToBytes(padded);
  const txtBytes = asciiToBytes(text);
  const bodyLen = 1 + txtBytes.length;
  const serial = Math.max(0, Math.min(0xffff, Math.floor(serialNum)));
  const inner = new Uint8Array(12 + bodyLen);
  inner[0] = 0x83;
  inner[1] = 0x00;
  inner[2] = (bodyLen >> 8) & 0xff;
  inner[3] = bodyLen & 0xff;
  inner.set(devId, 4);
  inner[10] = (serial >> 8) & 0xff;
  inner[11] = serial & 0xff;
  inner[12] = textFlag & 0xff;
  inner.set(txtBytes, 13);

  const chk = xorChecksum(inner);
  const escaped = escapeJT808(new Uint8Array([...inner, chk])).bytes;
  const frame = new Uint8Array([0x7e, ...escaped, 0x7e]);
  return {
    hex: bytesToHex(frame, " "),
    byteLength: frame.length,
    note: `JT808 0x8300 text dispatch ("${text}") with 0x7D escaping & XOR BCC.`,
  };
}

export function buildAis140Command(commandBody: string, deviceHostPort = "example.com:5179"): BuiltCommand {
  const cleanBody = commandBody.replace(/YOUR_HOST:\d+/i, deviceHostPort.trim() || "example.com:5179").replace(/^\$|\*[0-9A-Fa-f]{2}$/g, "");
  const payload = `CMD,${cleanBody}`;
  const chk = xorChecksum(asciiToBytes(payload)).toString(16).toUpperCase().padStart(2, "0");
  const frame = `$${payload}*${chk}`;
  return {
    hex: frame,
    byteLength: frame.length,
    note: `AIS-140 ASCII downlink command with NMEA XOR checksum (*${chk}). Replace host/port with your own server.`,
  };
}
