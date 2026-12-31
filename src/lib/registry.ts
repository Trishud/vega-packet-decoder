import { cleanHex, isLikelyHex } from "./bytes";
import { decodeAis140 } from "./decoders/ais140";
import { decodeBms } from "./decoders/bms";
import { decodeGt06 } from "./decoders/gt06";
import { decodeJt701 } from "./decoders/jt701";
import { decodeJt709a } from "./decoders/jt709a";
import { decodeTeltonika } from "./decoders/teltonika";
import type { DecodeOutcome, ProtocolId, ProtocolMeta, SamplePacket } from "./types";

export const PROTOCOLS: ProtocolMeta[] = [
  {
    id: "ais140",
    slug: "ais-140-parser",
    name: "AIS-140 (India VLTD)",
    shortName: "AIS-140",
    mode: "ascii",
    defaultPorts: "TCP 5179",
    tagline: "Parse $LGN, $NMP, $NRM, $PVT, $HLP, $EPB, $EMR & $ALT packets with NMEA XOR checksum validation.",
    seoTitle: "AIS-140 Packet Parser Online — Free VLTD Frame & Checksum Decoder",
    seoDescription: "Decode Indian AIS-140 VLTD ASCII frames ($LGN, $PVT, $NMP, $HLP, $EPB) locally in your browser with field spans, GPS map coordinates, and XOR checksum validation.",
    frameFormat: "$HEADER,VENDOR,FW,TYPE,...,*XX",
    checksumAlgo: "NMEA XOR (*XX)",
    funnelTarget: {
      label: "VegaGPS AIS-140",
      url: "https://vegagps.com",
      pitch: "Need dual-IP AIS-140 ingestion, state backend forwarding, and VAHAN heartbeat monitoring?",
    },
  },
  {
    id: "gt06",
    slug: "gt06-decoder",
    name: "GT06 (Concox / Jimi)",
    shortName: "GT06",
    mode: "hex",
    defaultPorts: "TCP 5023",
    tagline: "Decode 0x7878 / 0x7979 login, heartbeat, GPS/LBS, alarm & time-sync frames with CRC-ITU and ACK builder.",
    seoTitle: "GT06 Hex Decoder Online — Concox / Jimi CRC-ITU & ACK Builder",
    seoDescription: "Decode GT06 GPS tracker hex packets (0x01, 0x12, 0x13, 0x16, 0x22, 0x26, 0x8A, 0x94) in your browser with interactive byte highlighting, CRC-ITU check, and server ACK generator.",
    frameFormat: "78 78 [LEN] [PROTO] [DATA...] [SERIAL 2B] [CRC-ITU 2B] 0D 0A",
    checksumAlgo: "CRC-ITU (CRC-16/X-25)",
    funnelTarget: {
      label: "TeleBridge API",
      url: "https://telebridge.trishud.com",
      pitch: "Streaming GT06 fleets to multiple platforms? Forward and normalize packets with TeleBridge.",
    },
  },
  {
    id: "teltonika",
    slug: "teltonika-codec-8-decoder",
    name: "Teltonika (FMB / FMC)",
    shortName: "Teltonika",
    mode: "hex",
    defaultPorts: "TCP 5027 / 5006",
    tagline: "Decode IMEI handshakes, Codec 8, Codec 8 Extended, Codec 16 & Codec 12 with IO names and 4-byte ACK.",
    seoTitle: "Teltonika Codec 8 / 8E Decoder Online — AVL Parser & ACK Builder",
    seoDescription: "Parse Teltonika FMB/FMC Codec 8, Codec 8 Extended, and Codec 12 hex packets locally in your browser with CRC-16/IBM verification, IO parameter labels, and ACK bytes.",
    frameFormat: "00000000 [LEN 4B] [CODEC] [CNT1] [AVL...] [CNT2] [CRC-16/IBM 4B]",
    checksumAlgo: "CRC-16/IBM",
    funnelTarget: {
      label: "VegaGPS Platform",
      url: "https://vegagps.com",
      pitch: "Running Teltonika cold-chain, fuel, or BLE fleets? Inspect live sensors on VegaGPS.",
    },
  },
  {
    id: "bms",
    slug: "bms-frame-decoder",
    name: "EV BMS (Daly / JBD / CAN)",
    shortName: "EV BMS",
    mode: "hex",
    defaultPorts: "UART / CAN 500 kbps",
    tagline: "Decode Daly 0xA5, JBD/Xiaoxiang 0xDD..0x77, and Jiabaida CAN 2.0B frames with cell voltage delta.",
    seoTitle: "EV BMS Packet Decoder Online — Daly, JBD v1.2 & CAN Frame Parser",
    seoDescription: "Decode Daly UART (0xA5), JBD/Xiaoxiang (0xDD..0x77), and CAN 2.0B (0x100-0x110) lithium battery BMS frames in your browser with checksum validation and cell voltages.",
    frameFormat: "A5 [ADDR] [CMD] 08 [8B] [SUM]  |  DD [CMD] [ST] [LEN] [DATA] [CHK 2B] 77",
    checksumAlgo: "8-bit Sum / JBD 16b / Modbus CRC-16",
    funnelTarget: {
      label: "VoltGrid BMS",
      url: "https://battery.vegagps.com",
      pitch: "Tracking EV battery packs, swap history, cell delta alerts, and SoH at scale? Try VoltGrid BMS.",
    },
  },
  {
    id: "jt701",
    slug: "jt701-decoder",
    name: "Jointech JT701 E-Lock",
    shortName: "JT701",
    mode: "both",
    defaultPorts: "TCP 5014",
    tagline: "Decode JT701 / JT700 cargo e-lock binary ($..)) with 0x3D unescaping and ASCII (..) frames.",
    seoTitle: "JT701 Hex Decoder Online — Jointech E-Lock Packet Parser",
    seoDescription: "Decode Jointech JT701 and JT700 GPS e-lock binary ($..)) and ASCII (..) packets privately in your browser.",
    frameFormat: "24 [ID 5B BCD] [TYPE] [VER] [LEN 2B] [DATA...] 29",
    checksumAlgo: "None (0x3D byte escaping)",
    funnelTarget: {
      label: "VegaGPS Cargo E-Locks",
      url: "https://vegagps.com",
      pitch: "Need tamper, rope-cut, and geofence unlock dashboards for JT701/JT709A locks?",
    },
  },
  {
    id: "jt709a",
    slug: "jt709a-decoder",
    name: "Jointech JT709A (JT808)",
    shortName: "JT709A",
    mode: "hex",
    defaultPorts: "TCP 5169",
    tagline: "Decode 0x7E-delimited JT709A / JT808 frames with 0x7D unescaping, XOR BCC check & 0x8001 ACK.",
    seoTitle: "JT709A / JT808 Packet Decoder Online — 0x7E Frame & ACK Builder",
    seoDescription: "Unescape and decode JT709A / JT808 0x7E frames locally in your browser with XOR BCC validation and 0x8001 ACK generation.",
    frameFormat: "7E [MSGID 2B] [PROPS 2B] [ID 6B BCD] [SEQ 2B] [BODY...] [XOR] 7E",
    checksumAlgo: "XOR BCC (unescaped)",
    funnelTarget: {
      label: "TeleBridge API",
      url: "https://telebridge.trishud.com",
      pitch: "Connect JT808 / JT709A e-lock streams to any downstream webhook or ERP with TeleBridge.",
    },
  },
];

export const PROTOCOL_BY_ID: Record<ProtocolId, ProtocolMeta> = Object.fromEntries(
  PROTOCOLS.map((p) => [p.id, p]),
) as Record<ProtocolId, ProtocolMeta>;

export const SAMPLE_PACKETS: SamplePacket[] = [
  {
    id: "ais140-pvt",
    label: "AIS-140 PVT",
    protocol: "ais140",
    input: "$PVT,DEMO,V1.1.1,NR,01,L,860000000000001,0000,1,15082026,055043,22.817493,N,88.246110,E,42.5,142.42,14,3.6,1.3,0.6,AIRTEL,1,1,12.5,3.9,0,C,24,404,31,107B,FEA7,0,0,0,0,0000,00,12345,0,0,0,0,0,0,0,0,0*3B",
    description: "Sample Indian AIS-140 normal location packet (Kolkata area)",
  },
  {
    id: "ais140-lgn",
    label: "AIS-140 Login",
    protocol: "ais140",
    input: "$LGN,DEMO,0000,860000000000001,2.1.7,AIS140,19.0286255,N,72.8880692,E*02",
    description: "Sample AIS-140 login frame (Mumbai coordinates)",
  },
  {
    id: "gt06-login",
    label: "GT06 Login",
    protocol: "gt06",
    input: "78780d0103551721017896990f45f68d0d0a",
    description: "Standard 0x7878 Type A login packet (0x01) with valid CRC-ITU",
  },
  {
    id: "gt06-loc",
    label: "GT06 Location",
    protocol: "gt06",
    input: "787826221a080f053228cf025903b00964b04a2e1541019533536700a79c0100000013544007b317b60d0a",
    description: "GT06 GPS/LBS2 packet (0x22) with coordinates, speed & MCC/MNC",
  },
  {
    id: "gt06-hb",
    label: "GT06 Heartbeat",
    protocol: "gt06",
    input: "78780a13440604000204279e800d0a",
    description: "GT06 status heartbeat (0x13) with battery & GSM signal",
  },
  {
    id: "telto-imei",
    label: "Teltonika IMEI",
    protocol: "teltonika",
    input: "000f333536333037303432343431303133",
    description: "Teltonika 15-digit ASCII IMEI TCP handshake",
  },
  {
    id: "telto-c8",
    label: "Teltonika Codec 8",
    protocol: "teltonika",
    input: "000000000000003608010000016b40d8ea30010000000000000000000000000000000105021503010101425e0f01f10000601a014e0000000000000000010000c7cf",
    description: "Teltonika Codec 8 AVL record with IO parameters & CRC-16/IBM",
  },
  {
    id: "bms-daly-soc",
    label: "Daly BMS SoC",
    protocol: "bms",
    input: "A50190080214021475940352C8",
    description: "Daly 0x90 pack voltage (53.2V), current (+10.0A), SoC (85.0%)",
  },
  {
    id: "bms-jbd-cells",
    label: "JBD Cell Voltages",
    protocol: "bms",
    input: "DD0400080D160D190D150D1AFF6677",
    description: "JBD v1.2 0x04 frame with 4 lithium cell voltages (mV)",
  },
  {
    id: "jt701-ascii",
    label: "JT701 ASCII",
    protocol: "jt701",
    input: "(8010101998,P01,V1)",
    description: "Jointech JT701 ASCII device handshake message",
  },
  {
    id: "jt709a-hb",
    label: "JT709A Heartbeat",
    protocol: "jt709a",
    input: "7E00020000012345678901007D02F47E",
    description: "JT709A / JT808 heartbeat with 0x7D02 escaped sequence",
  },
];

export function detectProtocol(rawInput: string): ProtocolId | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("$")) return "ais140";
  if (trimmed.startsWith("(") && trimmed.endsWith(")")) return "jt701";
  if (/^[0-9a-fA-F]{1,8}#[0-9a-fA-F\s]+$/.test(trimmed)) return "bms";

  if (!isLikelyHex(trimmed)) return null;
  const h = cleanHex(trimmed).toUpperCase();

  if (h.startsWith("7878") || h.startsWith("7979")) return "gt06";
  if (h.startsWith("00000000")) return "teltonika";
  if (/^000[A-F]/.test(h) && h.length === 4 + parseInt(h.slice(0, 4), 16) * 2) return "teltonika";
  if (h.startsWith("A5") && h.length === 26 && h.slice(6, 8) === "08") return "bms";
  if (h.startsWith("DD") && h.endsWith("77")) return "bms";
  if (h.startsWith("7E") && h.endsWith("7E")) return "jt709a";
  if (h.startsWith("24") && h.endsWith("29")) return "jt701";

  return null;
}

export function decodePacket(rawInput: string, forcedProtocol?: ProtocolId | "auto"): DecodeOutcome {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: "Paste a hex frame or ASCII packet to decode." };
  }
  const proto = forcedProtocol && forcedProtocol !== "auto" ? forcedProtocol : detectProtocol(trimmed);
  if (!proto) {
    return {
      ok: false,
      error: "Could not auto-detect protocol. Select one manually above or check for truncated hex / missing framing bytes.",
    };
  }
  switch (proto) {
    case "ais140":
      return decodeAis140(trimmed);
    case "gt06":
      return decodeGt06(trimmed);
    case "teltonika":
      return decodeTeltonika(trimmed);
    case "bms":
      return decodeBms(trimmed);
    case "jt701":
      return decodeJt701(trimmed);
    case "jt709a":
      return decodeJt709a(trimmed);
  }
}
