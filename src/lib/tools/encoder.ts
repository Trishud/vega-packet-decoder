import {
  bytesToHex,
  computeAis140Xor,
  crc16IBM,
  crc16ITU,
  escapeJT808,
  hexToBytes,
  sum8,
  xorChecksum,
} from "../bytes";
import type { ProtocolId } from "../types";

export type EncoderProtocol = "gt06" | "ais140" | "jt808" | "teltonika" | "bms";

export interface EncoderInput {
  imei: string;
  lat: number;
  lon: number;
  speedKmh: number;
  course: number;
  altitudeM: number;
  satellites: number;
  ignition: boolean;
  sos: boolean;
  serial: number;
  packVoltageV: number;
  currentA: number;
  socPct: number;
}

export interface EncodedPacket {
  protocol: ProtocolId;
  output: string;
  mode: "hex" | "ascii";
  byteCount: number;
  note: string;
}

export const DEFAULT_ENCODER_INPUT: EncoderInput = {
  imei: "860000000000001",
  lat: 28.613939,
  lon: 77.209021,
  speedKmh: 48,
  course: 135,
  altitudeM: 216,
  satellites: 12,
  ignition: true,
  sos: false,
  serial: 1,
  packVoltageV: 53.2,
  currentA: 12.5,
  socPct: 84.5,
};

function u16be(n: number): number[] {
  const v = Math.max(0, Math.min(0xffff, Math.round(n)));
  return [(v >> 8) & 0xff, v & 0xff];
}

function u32be(n: number): number[] {
  const v = Math.round(n) >>> 0;
  return [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
}

function i32be(n: number): number[] {
  return u32be(Math.round(n) | 0);
}

function toBcdByte(dec: number): number {
  const d = Math.max(0, Math.min(99, Math.floor(dec)));
  return ((Math.floor(d / 10) & 0x0f) << 4) | (d % 10);
}

function nowUtc() {
  const d = new Date();
  return {
    yy: d.getUTCFullYear() - 2000,
    mm: d.getUTCMonth() + 1,
    dd: d.getUTCDate(),
    hh: d.getUTCHours(),
    mi: d.getUTCMinutes(),
    ss: d.getUTCSeconds(),
  };
}

export function encodePacket(proto: EncoderProtocol, inp: EncoderInput): EncodedPacket {
  const t = nowUtc();
  const pad2 = (n: number) => String(n).padStart(2, "0");

  if (proto === "gt06") {
    const isNorth = inp.lat >= 0;
    const isWest = inp.lon < 0;
    const latRaw = Math.round(Math.abs(inp.lat) * 1_800_000);
    const lonRaw = Math.round(Math.abs(inp.lon) * 1_800_000);
    const cs =
      0x1000 |
      (isWest ? 0x0800 : 0) |
      (isNorth ? 0x0400 : 0) |
      (Math.max(0, Math.min(359, Math.round(inp.course))) & 0x03ff);
    const sats = Math.max(0, Math.min(15, Math.round(inp.satellites)));
    const payload = [
      0x22,
      t.yy, t.mm, t.dd, t.hh, t.mi, t.ss,
      0xc0 | sats,
      ...u32be(latRaw),
      ...u32be(lonRaw),
      Math.max(0, Math.min(255, Math.round(inp.speedKmh))),
      ...u16be(cs),
      ...u16be(404), 31, ...u16be(0x107b), 0x01, 0x23, 0x45,
      inp.ignition ? 0x01 : 0x00, 0x00, 0x00,
      ...u16be(inp.serial),
    ];
    const body = new Uint8Array([payload.length + 2, ...payload]);
    const crc = crc16ITU(body);
    const frame = new Uint8Array([0x78, 0x78, ...body, ...u16be(crc), 0x0d, 0x0a]);
    return {
      protocol: "gt06",
      output: bytesToHex(frame, " "),
      mode: "hex",
      byteCount: frame.length,
      note: "GT06 0x22 GPS/LBS2 frame with valid CRC-ITU.",
    };
  }

  if (proto === "ais140") {
    const imei = inp.imei.replace(/\D/g, "").padStart(15, "0").slice(-15);
    const latHemi = inp.lat >= 0 ? "N" : "S";
    const lonHemi = inp.lon >= 0 ? "E" : "W";
    const msgType = inp.sos ? "EA" : "NR";
    const pktId = inp.sos ? "10" : "01";
    const dateStr = `${pad2(t.dd)}${pad2(t.mm)}20${pad2(t.yy)}`;
    const timeStr = `${pad2(t.hh)}${pad2(t.mi)}${pad2(t.ss)}`;
    const body =
      `PVT,VEGA,V1.0.0,${msgType},${pktId},L,${imei},DL01AB1234,1,${dateStr},${timeStr},` +
      `${Math.abs(inp.lat).toFixed(6)},${latHemi},${Math.abs(inp.lon).toFixed(6)},${lonHemi},` +
      `${inp.speedKmh.toFixed(1)},${inp.course.toFixed(2)},${Math.round(inp.satellites)},` +
      `${inp.altitudeM.toFixed(1)},1.2,0.7,AIRTEL,${inp.ignition ? 1 : 0},1,12.6,3.9,${inp.sos ? 1 : 0},C,24,404,31,107B,FEA7,0,0,0,0,0000,00,12345,0,0,0,0,0,0,0,0,0`;
    const chk = computeAis140Xor(`$${body}*`).expectedHex;
    const frame = `$${body}*${chk}`;
    return {
      protocol: "ais140",
      output: frame,
      mode: "ascii",
      byteCount: frame.length,
      note: `AIS-140 $PVT (${msgType}) frame with NMEA XOR *${chk}.`,
    };
  }

  if (proto === "jt808") {
    const devDigits = inp.imei.replace(/\D/g, "").padStart(12, "0").slice(-12);
    const devBytes = hexToBytes(devDigits);
    const isSouth = inp.lat < 0;
    const isWest = inp.lon < 0;
    const alarm = inp.sos ? 1 : 0;
    const status = (inp.ignition ? 1 : 0) | 2 | (isSouth ? 4 : 0) | (isWest ? 8 : 0);
    const body = [
      ...u32be(alarm),
      ...u32be(status),
      ...u32be(Math.round(Math.abs(inp.lat) * 1_000_000)),
      ...u32be(Math.round(Math.abs(inp.lon) * 1_000_000)),
      ...u16be(inp.altitudeM),
      ...u16be(inp.speedKmh * 10),
      ...u16be(inp.course),
      toBcdByte(t.yy), toBcdByte(t.mm), toBcdByte(t.dd), toBcdByte(t.hh), toBcdByte(t.mi), toBcdByte(t.ss),
      0x30, 0x01, 24,
      0x31, 0x01, Math.max(0, Math.min(255, Math.round(inp.satellites))),
    ];
    const inner = new Uint8Array([0x02, 0x00, ...u16be(body.length), ...devBytes, ...u16be(inp.serial), ...body]);
    const chk = xorChecksum(inner);
    const esc = escapeJT808(new Uint8Array([...inner, chk])).bytes;
    const frame = new Uint8Array([0x7e, ...esc, 0x7e]);
    return {
      protocol: "jt808",
      output: bytesToHex(frame, " "),
      mode: "hex",
      byteCount: frame.length,
      note: "JT/T 808-2013 0x0200 location frame with 0x7D escaping & XOR BCC.",
    };
  }

  if (proto === "teltonika") {
    const tsMs = BigInt(Date.now());
    const tsBytes: number[] = [];
    for (let i = 7; i >= 0; i--) {
      tsBytes.push(Number((tsMs >> BigInt(i * 8)) & 0xffn));
    }
    const avl = [
      0x08, 0x01,
      ...tsBytes,
      0x00, // priority
      ...i32be(inp.lon * 10_000_000),
      ...i32be(inp.lat * 10_000_000),
      ...u16be(inp.altitudeM),
      ...u16be(inp.course),
      Math.max(0, Math.min(255, Math.round(inp.satellites))),
      ...u16be(inp.speedKmh),
      0xef, // event IO id = ignition (239)
      0x02, // total IO = 2
      0x01, 0xef, inp.ignition ? 0x01 : 0x00, // 1B IO: ignition
      0x01, 0x42, ...u16be(12600), // 2B IO: external voltage 12.6V (mV)
      0x00, // 4B IO count
      0x00, // 8B IO count
      0x01, // record count 2
    ];
    const data = new Uint8Array(avl);
    const crc = crc16IBM(data);
    const frame = new Uint8Array([0, 0, 0, 0, ...u32be(data.length), ...data, 0, 0, ...u16be(crc)]);
    return {
      protocol: "teltonika",
      output: bytesToHex(frame, " "),
      mode: "hex",
      byteCount: frame.length,
      note: "Teltonika Codec 8 frame with Ignition (IO 239), Ext Voltage (IO 66) & CRC-16/IBM.",
    };
  }

  // Daly BMS 0x90 (SoC / Pack Voltage / Current)
  const vRaw = Math.max(0, Math.min(0xffff, Math.round(inp.packVoltageV * 10)));
  const iRaw = Math.max(0, Math.min(0xffff, Math.round((inp.currentA + 3000) * 10)));
  const sRaw = Math.max(0, Math.min(1000, Math.round(inp.socPct * 10)));
  const base = new Uint8Array([0xa5, 0x01, 0x90, 0x08, ...u16be(vRaw), ...u16be(vRaw), ...u16be(iRaw), ...u16be(sRaw)]);
  const chk = sum8(base);
  const frame = new Uint8Array([...base, chk]);
  return {
    protocol: "bms",
    output: bytesToHex(frame, " "),
    mode: "hex",
    byteCount: frame.length,
    note: `Daly Smart BMS 0x90 frame (${inp.packVoltageV}V, ${inp.currentA}A, ${inp.socPct}% SoC) with 8-bit sum.`,
  };
}
