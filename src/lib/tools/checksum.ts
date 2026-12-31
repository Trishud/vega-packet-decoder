import {
  asciiToBytes,
  crc16IBM,
  crc16ITU,
  crc16Kermit,
  crc16Modbus,
  hex2,
  hex4,
  hexToBytes,
  jbdChecksum16,
  sum8,
  xorChecksum,
} from "../bytes";

export type ChecksumAlgoId =
  | "crc16_itu"
  | "crc16_ibm"
  | "crc16_kermit"
  | "crc16_modbus"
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
      { id: "xor_bcc", name: "XOR BCC (8-bit)", usedBy: "JT808, JT709A, NMEA/AIS-140", value: `0x${hex2(xor)}`, note: mode === "ascii" ? `AIS-140 / NMEA suffix: *${hex2(xor)}` : "Computed over unescaped inner frame." },
      { id: "sum8", name: "8-bit Additive Sum", usedBy: "Daly Smart BMS (0xA5)", value: `0x${hex2(s8)}`, note: "Sum of bytes 0..11 mod 256." },
      { id: "jbd16", name: "JBD 16-bit Two's Comp", usedBy: "JBD / Xiaoxiang UART", value: `0x${hex4(jbd)}`, note: "(0x10000 - sum) over CMD + LEN + payload." },
    ],
  };
}
