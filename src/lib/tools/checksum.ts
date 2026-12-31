import {
  asciiToBytes,
  bytesToHex,
  computeAis140Xor,
  crc16IBM,
  crc16ITU,
  crc16Kermit,
  crc16Modbus,
  crc16XModem,
  escapeJT808,
  hex2,
  hex4,
  hex8,
  hexToBytes,
  jbdChecksum16,
  readU16BE,
  readU16LE,
  sum8,
  unescapeJT808,
  xorChecksum,
} from "../bytes";

export type ChecksumAlgoId =
  | "crc16_itu"
  | "crc16_ibm"
  | "crc16_kermit"
  | "crc16_modbus"
  | "crc16_xmodem"
  | "xor_bcc"
  | "nmea_xor"
  | "sum8"
  | "jbd16";

export interface ChecksumRow {
  id: ChecksumAlgoId;
  name: string;
  usedBy: string;
  value: string;
  note: string;
}

export interface ToolMeta {
  slug: string;
  name: string;
  shortName: string;
  tagline: string;
  seoTitle: string;
  seoDescription: string;
}

export const MINI_TOOLS: ToolMeta[] = [
  {
    slug: "checksum",
    name: "CRC & Checksum Calculator",
    shortName: "Checksums",
    tagline: "Compute CRC-ITU (GT06), CRC-16/IBM (Teltonika), Modbus CRC-16, XOR BCC (JT808), NMEA/AIS-140 XOR & Daly/JBD sums.",
    seoTitle: "GPS & BMS CRC Checksum Calculator — CRC-ITU, Teltonika CRC-16, XOR & Modbus",
    seoDescription: "Free browser-local CRC-ITU, CRC-16/IBM, CRC-16/Modbus, JT808 XOR BCC, AIS-140 NMEA XOR, and Daly/JBD BMS checksum calculator.",
  },
  {
    slug: "ack-builder",
    name: "Server ACK Frame Builder",
    shortName: "ACK Builder",
    tagline: "Generate exact hex acknowledgment replies for GT06, Teltonika, JT808/JT709A & Wialon IPS TCP servers.",
    seoTitle: "GPS Server ACK Builder Online — GT06, Teltonika, JT808 & Wialon IPS",
    seoDescription: "Build copy-paste TCP server ACK frames with valid checksums for GT06, Teltonika Codec 8, JT808/JT709A (0x8001), and Wialon IPS.",
  },
  {
    slug: "hex-inspector",
    name: "Hex / ASCII / BCD / Bitmask Inspector",
    shortName: "Hex Inspector",
    tagline: "Inspect raw bytes as ASCII, signed/unsigned ints (BE/LE), floats, BCD timestamps, and interactive bit flags.",
    seoTitle: "Hex, BCD Timestamp & Bitmask Inspector Online — IoT & Telematics Tool",
    seoDescription: "Convert raw hex bytes to ASCII, int8/16/32, float32, BCD timestamps, and toggle 8/16/32-bit alarm or BMS flags locally in your browser.",
  },
  {
    slug: "frame-splitter",
    name: "TCP Stream Frame Splitter",
    shortName: "Frame Splitter",
    tagline: "Split concatenated tcpdump / Wireshark / Traccar hex logs into individual frames with protocol badges & CRC check.",
    seoTitle: "GPS TCP Hex Log Frame Splitter Online — Split GT06, Teltonika & JT808 Dumps",
    seoDescription: "Paste concatenated GPS tracker hex streams to split into GT06, Teltonika, JT701, JT709A, Daly, and JBD frames with CRC status.",
  },
  {
    slug: "coords",
    name: "GPS Coordinate & Distance Converter",
    shortName: "Coords & Dist",
    tagline: "Convert Decimal Degrees ↔ NMEA DDM ↔ DMS ↔ GT06 (×1.8M) ↔ Teltonika (×10M) + Haversine distance & bearing.",
    seoTitle: "GPS Coordinate Format Converter — DD, NMEA DDM, DMS, GT06 & Teltonika",
    seoDescription: "Convert coordinates between Decimal Degrees, NMEA DDMM.MMMM, DMS, GT06 int32, and Teltonika int32 formats, plus Haversine distance.",
  },
  {
    slug: "jt808-escape",
    name: "JT808 0x7E / 0x7D Escaper",
    shortName: "JT808 Escape",
    tagline: "Escape or unescape JT808 / JT709A byte sequences (0x7D 0x01 ↔ 0x7D, 0x7D 0x02 ↔ 0x7E) and verify XOR BCC.",
    seoTitle: "JT808 0x7E / 0x7D Byte Escaper & Unescaper Online",
    seoDescription: "Escape and unescape JT/T 808 and JT709A 0x7E/0x7D byte stuffing sequences locally in your browser with replacement diff table and XOR BCC validation.",
  },
  {
    slug: "command-builder",
    name: "Downlink Command Builder",
    shortName: "Cmd Builder",
    tagline: "Build copy-paste TCP server commands with valid CRCs for GT06/Concox (0x80), Teltonika Codec 12 & JT808 (0x8300).",
    seoTitle: "GPS Downlink Command Builder — GT06 0x80, Teltonika Codec 12 & JT808 0x8300",
    seoDescription: "Generate valid hex server commands for GT06 relay cut/status, Teltonika Codec 12 GPRS commands, and JT808 0x8300 text messages locally in your browser.",
  },
  {
    slug: "diff",
    name: "Packet Diff / Compare",
    shortName: "Diff",
    tagline: "Compare two hex or ASCII packets byte-by-byte, bit-by-bit, and field-by-field to spot IO flags and firmware deltas.",
    seoTitle: "GPS Packet Diff Tool Online — Compare Hex Frames & Decoded Fields",
    seoDescription: "Compare two GT06, Teltonika, AIS-140, JT808, or BMS packets side-by-side in your browser with byte-level, bit-level, and field-level deltas.",
  },
  {
    slug: "log-analyzer",
    name: "Bulk Log Analyzer & Route Replay",
    shortName: "Log Analyzer",
    tagline: "Parse .log/.txt Traccar or tcpdump dumps off the main thread in a Web Worker with CRC stats, anomaly checks, CSV/JSON export & map replay.",
    seoTitle: "GPS Bulk Log Analyzer & Route Replay — Offline Web Worker Tool",
    seoDescription: "Drag-and-drop multi-protocol GPS logs to decode thousands of frames in a browser Web Worker with CRC stats, GPS jump detection, CSV export, and Leaflet route replay.",
  },
  {
    slug: "encoder",
    name: "Packet Encoder / Builder",
    shortName: "Encoder",
    tagline: "Generate valid GT06, AIS-140, JT808, Teltonika Codec 8 & Daly BMS frames from editable fields for staging replay & QA.",
    seoTitle: "GPS & BMS Packet Encoder — Build Valid GT06, AIS-140 & JT808 Frames",
    seoDescription: "Build valid hex and ASCII test packets for GT06, AIS-140, JT808, Teltonika Codec 8, and Daly Smart BMS with exact checksums in your browser.",
  },
  {
    slug: "bench",
    name: "Live Bench (Web Serial / WS)",
    shortName: "Bench",
    tagline: "Stream and decode live frames from USB-UART Daly/JBD BMS packs, GPS trackers, local WebSockets, or demo stream.",
    seoTitle: "Live GPS & EV BMS Web Serial Decoder — Real-Time Bench Console",
    seoDescription: "Connect directly to USB-UART Daly/JBD EV BMS or GPS trackers via Web Serial API or local WebSocket to decode live frames in Chrome.",
  },
  {
    slug: "forensics",
    name: "Hex Forensics & CRC Finder",
    shortName: "Forensics",
    tagline: "Paste 2+ unknown hex frames to highlight static headers, +1 counters, changing fields, candidate timestamps/coords, and brute-force CRCs.",
    seoTitle: "Hex Packet Reverse-Engineering & CRC Brute-Force Tool Online",
    seoDescription: "Reverse-engineer unknown GPS and IoT hex protocols locally in your browser: static vs rolling bytes, CRC-16/XOR finder, and timestamp/coordinate scan.",
  },
  {
    slug: "bms-visualizer",
    name: "EV BMS Cell-Delta & Pack Visualizer",
    shortName: "BMS Visualizer",
    tagline: "Visualize Daly UART, JBD v1.2, and CAN 2.0B lithium battery packs with cell min/max/ΔmV bars, MOSFET status, temps & fault flags.",
    seoTitle: "EV BMS Cell-Delta Visualizer Online — Daly, JBD & CAN Battery Inspector",
    seoDescription: "Inspect Daly 0xA5 and JBD 0xDD lithium BMS hex frames with cell voltage delta bar charts, charge/discharge MOS badges, temperatures, and fault bits.",
  },
];

export function computeAllChecksums(input: string, mode: "hex" | "ascii"): { ok: true; byteCount: number; rows: ChecksumRow[] } | { ok: false; error: string } {
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, error: "Enter hex bytes or ASCII text." };

  let bytes: Uint8Array;
  if (mode === "ascii") {
    const start = trimmed.startsWith("$") ? 1 : 0;
    const star = trimmed.lastIndexOf("*");
    const end = star > start ? star : trimmed.length;
    bytes = asciiToBytes(trimmed.slice(start, end));
  } else {
    try {
      bytes = hexToBytes(trimmed);
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }

  const itu = crc16ITU(bytes);
  const ibm = crc16IBM(bytes);
  const kermit = crc16Kermit(bytes);
  const modbus = crc16Modbus(bytes);
  const xmodem = crc16XModem(bytes);
  const xor = xorChecksum(bytes);
  const s8 = sum8(bytes);
  const jbd = jbdChecksum16(bytes);

  return {
    ok: true,
    byteCount: bytes.length,
    rows: [
      { id: "crc16_itu", name: "CRC-ITU (X.25)", usedBy: "GT06, Concox V5, Jimi", value: `0x${hex4(itu)}`, note: "Pass bytes from length through serial (exclude 7878/7979 & 0D0A)." },
      { id: "crc16_ibm", name: "CRC-16 / IBM", usedBy: "Teltonika Codec 8/8E/12, Wialon IPS", value: `0x${hex4(ibm)}`, note: "Padded to 4 bytes BE; pass data field starting at Codec ID." },
      { id: "crc16_kermit", name: "CRC-16 / KERMIT", usedBy: "Ruptela FM-Pro / Eco", value: `0x${hex4(kermit)}`, note: "Reflected poly 0x8408, init 0x0000; pass CMD + payload." },
      { id: "crc16_modbus", name: "CRC-16 / Modbus", usedBy: "JBD CAN 2.0B, RS-485", value: `0x${hex4(modbus)}`, note: "Poly 0xA001, init 0xFFFF. Little-endian variant: 0x" + hex2(modbus & 0xff) + hex2(modbus >> 8) },
      { id: "crc16_xmodem", name: "CRC-16 / XMODEM", usedBy: "Eview EV-07B / EV-05", value: `0x${hex4(xmodem)}`, note: "Poly 0x1021, init 0x0000. Stored little-endian in Eview headers." },
      { id: "xor_bcc", name: "XOR BCC (8-bit)", usedBy: "JT808, JT709A, NMEA/AIS-140", value: `0x${hex2(xor)}`, note: mode === "ascii" ? `AIS-140 / NMEA suffix: *${hex2(xor)}` : "Computed over unescaped inner frame." },
      { id: "sum8", name: "8-bit Additive Sum", usedBy: "Daly Smart BMS (0xA5)", value: `0x${hex2(s8)}`, note: "Sum of bytes 0..11 mod 256." },
      { id: "jbd16", name: "JBD 16-bit Two's Comp", usedBy: "JBD / Xiaoxiang UART", value: `0x${hex4(jbd)}`, note: "(0x10000 - sum) over STATUS + LEN + payload." },
    ],
  };
}

export interface FixedChecksumResult {
  fixed: string;
  algorithm: string;
  oldChecksum: string;
  newChecksum: string;
  changed: boolean;
}

export function fixChecksumFrame(input: string, mode: "hex" | "ascii"): { ok: true; result: FixedChecksumResult } | { ok: false; error: string } {
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, error: "Enter a framed packet to repair its checksum." };

  if (mode === "ascii") {
    const { expectedHex, bodyEnd, actualHex } = computeAis140Xor(trimmed);
    const fixed = trimmed.includes("*") ? `${trimmed.slice(0, bodyEnd)}*${expectedHex}` : `${trimmed}*${expectedHex}`;
    return {
      ok: true,
      result: {
        fixed,
        algorithm: "NMEA / AIS-140 XOR (*XX)",
        oldChecksum: actualHex ? `*${actualHex}` : "missing",
        newChecksum: `*${expectedHex}`,
        changed: fixed !== trimmed,
      },
    };
  }

  let b: Uint8Array;
  try {
    b = hexToBytes(trimmed);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const out = new Uint8Array(b);

  // GT06 / Concox / Jimi (7878/7979 .. 0D0A)
  if ((b[0] === 0x78 && b[1] === 0x78 || b[0] === 0x79 && b[1] === 0x79) && b.length >= 10 && b[b.length - 2] === 0x0d && b[b.length - 1] === 0x0a) {
    const crcOff = b.length - 4;
    const oldVal = readU16BE(b, crcOff);
    const newVal = crc16ITU(b, 2, crcOff);
    out[crcOff] = (newVal >> 8) & 0xff;
    out[crcOff + 1] = newVal & 0xff;
    return {
      ok: true,
      result: { fixed: bytesToHex(out, " "), algorithm: "CRC-ITU (GT06/Concox/Jimi)", oldChecksum: `0x${hex4(oldVal)}`, newChecksum: `0x${hex4(newVal)}`, changed: oldVal !== newVal },
    };
  }
  // Teltonika data frame (00000000 .. CRC-16/IBM 4B)
  if (b.length >= 14 && b[0] === 0 && b[1] === 0 && b[2] === 0 && b[3] === 0) {
    const crcOff = b.length - 4;
    const oldVal = ((b[crcOff] << 24) | (b[crcOff + 1] << 16) | (b[crcOff + 2] << 8) | b[crcOff + 3]) >>> 0;
    const newVal = crc16IBM(b, 8, crcOff);
    out[crcOff] = 0; out[crcOff + 1] = 0; out[crcOff + 2] = (newVal >> 8) & 0xff; out[crcOff + 3] = newVal & 0xff;
    return {
      ok: true,
      result: { fixed: bytesToHex(out, " "), algorithm: "CRC-16/IBM (Teltonika)", oldChecksum: `0x${hex8(oldVal)}`, newChecksum: `0x${hex8(newVal)}`, changed: oldVal !== newVal },
    };
  }
  // JT808 / JT709A (7E .. 7E)
  if (b.length >= 5 && b[0] === 0x7e && b[b.length - 1] === 0x7e) {
    const { bytes: inner } = unescapeJT808(b.slice(1, b.length - 1));
    if (inner.length < 2) return { ok: false, error: "JT808 frame body is too short." };
    const oldVal = inner[inner.length - 1];
    const newVal = xorChecksum(inner, 0, inner.length - 1);
    const repairedInner = new Uint8Array(inner);
    repairedInner[repairedInner.length - 1] = newVal;
    const escaped = escapeJT808(repairedInner).bytes;
    return {
      ok: true,
      result: { fixed: bytesToHex([0x7e, ...escaped, 0x7e], " "), algorithm: "XOR BCC (JT808/JT709A)", oldChecksum: `0x${hex2(oldVal)}`, newChecksum: `0x${hex2(newVal)}`, changed: oldVal !== newVal },
    };
  }
  // Eview (AB ..)
  if (b.length >= 9 && b[0] === 0xab) {
    const contentLen = readU16LE(b, 2);
    if (b.length < 8 + contentLen) return { ok: false, error: "Truncated Eview frame." };
    const oldVal = readU16LE(b, 4);
    const newVal = crc16XModem(b, 8, 8 + contentLen);
    out[4] = newVal & 0xff;
    out[5] = (newVal >> 8) & 0xff;
    return {
      ok: true,
      result: { fixed: bytesToHex(out, " "), algorithm: "CRC-16/XMODEM (Eview)", oldChecksum: `0x${hex4(oldVal)}`, newChecksum: `0x${hex4(newVal)}`, changed: oldVal !== newVal },
    };
  }
  // Daly BMS (A5 .. 13B)
  if (b.length === 13 && b[0] === 0xa5 && b[3] === 0x08) {
    const oldVal = b[12];
    const newVal = sum8(b, 0, 12);
    out[12] = newVal;
    return {
      ok: true,
      result: { fixed: bytesToHex(out, " "), algorithm: "8-bit Sum (Daly BMS)", oldChecksum: `0x${hex2(oldVal)}`, newChecksum: `0x${hex2(newVal)}`, changed: oldVal !== newVal },
    };
  }
  // JBD BMS (DD .. 77)
  if (b.length >= 7 && b[0] === 0xdd && b[b.length - 1] === 0x77) {
    const crcOff = b.length - 3;
    const oldVal = readU16BE(b, crcOff);
    const newVal = jbdChecksum16(b, 2, crcOff);
    out[crcOff] = (newVal >> 8) & 0xff;
    out[crcOff + 1] = newVal & 0xff;
    return {
      ok: true,
      result: { fixed: bytesToHex(out, " "), algorithm: "JBD 16-bit Sum", oldChecksum: `0x${hex4(oldVal)}`, newChecksum: `0x${hex4(newVal)}`, changed: oldVal !== newVal },
    };
  }
  // Ruptela ([len 2B] [cmd] .. [crc 2B])
  if (b.length >= 6 && readU16BE(b, 0) === b.length - 4) {
    const crcOff = b.length - 2;
    const oldVal = readU16BE(b, crcOff);
    const newVal = crc16Kermit(b, 2, crcOff);
    out[crcOff] = (newVal >> 8) & 0xff;
    out[crcOff + 1] = newVal & 0xff;
    return {
      ok: true,
      result: { fixed: bytesToHex(out, " "), algorithm: "CRC-16/KERMIT (Ruptela)", oldChecksum: `0x${hex4(oldVal)}`, newChecksum: `0x${hex4(newVal)}`, changed: oldVal !== newVal },
    };
  }

  return { ok: false, error: "Could not auto-detect framing to repair checksum (supported: AIS-140, GT06, Teltonika, Ruptela, JT808/JT709A, Eview, Daly, JBD)." };
}
