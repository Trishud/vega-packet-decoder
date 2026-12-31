import { cleanHex, crc16ITU, crc16Kermit, isLikelyHex, readU16BE, hexToBytes } from "./bytes";
import { decodeAis140 } from "./decoders/ais140";
import { decodeBms } from "./decoders/bms";
import { decodeConcoxV5 } from "./decoders/concoxv5";
import { decodeElitech } from "./decoders/elitech";
import { decodeEview } from "./decoders/eview";
import { decodeGt06 } from "./decoders/gt06";
import { decodeJimi } from "./decoders/jimi";
import { decodeJt701 } from "./decoders/jt701";
import { decodeJt709a } from "./decoders/jt709a";
import { decodeJt808 } from "./decoders/jt808";
import { decodeKingwo } from "./decoders/kingwo";
import { decodeMeitrack } from "./decoders/meitrack";
import { decodeQueclink } from "./decoders/queclink";
import { decodeRuptela } from "./decoders/ruptela";
import { decodeTeltonika } from "./decoders/teltonika";
import { decodeTk103 } from "./decoders/tk103";
import { decodeTopin } from "./decoders/topin";
import { decodeVmob } from "./decoders/vmob";
import { decodeWialonIps } from "./decoders/wialonips";
export { SAMPLE_PACKETS } from "./samples";
import type { DecodeOutcome, ProtocolId, ProtocolMeta } from "./types";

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
  {
    id: "jt808",
    slug: "jt808-decoder",
    name: "JT/T 808 (2013 / 2019)",
    shortName: "JT808",
    mode: "hex",
    defaultPorts: "TCP 5150 / 8080",
    tagline: "Decode 0x7E..0x7E JT/T 808-2013 & 2019 registration, auth, location (0x0200), TLV extras, XOR BCC & 0x8001 ACK.",
    seoTitle: "JT808 Packet Decoder Online — JT/T 808-2013 & 2019 Frame Parser",
    seoDescription: "Unescape and decode JT/T 808 hex frames (0x0100, 0x0102, 0x0200, 0x8001, 0x8300) locally in your browser with TLV extras, GPS coordinates, and XOR BCC validation.",
    frameFormat: "7E [MSGID 2B] [PROPS 2B] [VER?] [BCD ID 6/10B] [SEQ 2B] [BODY...] [XOR] 7E",
    checksumAlgo: "XOR BCC (unescaped)",
    funnelTarget: {
      label: "TeleBridge API",
      url: "https://telebridge.trishud.com",
      pitch: "Normalize JT808-2013/2019 GPS and dashcam streams into clean JSON webhooks with TeleBridge.",
    },
  },
  {
    id: "concoxv5",
    slug: "concox-v5-decoder",
    name: "Concox V5 (4G Extended)",
    shortName: "Concox V5",
    mode: "hex",
    defaultPorts: "TCP 5023",
    tagline: "Decode 4G Concox V5 frames (0xA0, 0xA1, 0xA4, 0x94, 0x15/0x21) with 4-byte LAC/CellID and CRC-ITU.",
    seoTitle: "Concox V5 4G GPS Decoder Online — 0xA0 / 0xA4 / 0x94 Packet Parser",
    seoDescription: "Parse Concox V5 4G extended GPS/LBS hex frames (0xA0, 0xA1, 0xA4, 0x94) locally in your browser with 4G Cell ID decoding and CRC-ITU check.",
    frameFormat: "78 78 / 79 79 [LEN] [PROTO 0xA0/A4/94] [DATA...] [SERIAL 2B] [CRC-ITU 2B] 0D 0A",
    checksumAlgo: "CRC-ITU (CRC-16/X-25)",
    funnelTarget: {
      label: "VegaGPS Platform",
      url: "https://vegagps.com",
      pitch: "Deploying 4G Concox/Wanway fleets? Manage live tracking, ignition & relay alerts on VegaGPS.",
    },
  },
  {
    id: "ruptela",
    slug: "ruptela-decoder",
    name: "Ruptela (FM-Pro / Eco)",
    shortName: "Ruptela",
    mode: "hex",
    defaultPorts: "TCP 5046",
    tagline: "Decode Ruptela standard (0x01) & extended (0x44) AVL record frames with CRC-16/KERMIT and server ACK.",
    seoTitle: "Ruptela Packet Decoder Online — FM-Pro / Eco CRC-16/KERMIT Parser",
    seoDescription: "Decode Ruptela binary GPS frames (0x01, 0x44, 0x06, 0x0F) locally in your browser with CRC-16/KERMIT validation and 6-byte server ACK.",
    frameFormat: "[LEN 2B] [CMD 1B] [LEFT 1B] [CNT 1B] [RECORDS...] [CRC-16/KERMIT 2B]",
    checksumAlgo: "CRC-16/KERMIT",
    funnelTarget: {
      label: "VegaGPS Platform",
      url: "https://vegagps.com",
      pitch: "Running Ruptela Eco/Pro cold-chain or CAN fleets? Stream directly into VegaGPS.",
    },
  },
  {
    id: "wialonips",
    slug: "wialon-ips-decoder",
    name: "Wialon IPS (v1.1 / v2.0)",
    shortName: "Wialon IPS",
    mode: "ascii",
    defaultPorts: "TCP 20332",
    tagline: "Parse #L#, #D#, #SD#, #P#, #B# & #M# ASCII packets with optional v2.0 CRC-16/IBM and server ACK.",
    seoTitle: "Wialon IPS Packet Decoder Online — v1.1 & v2.0 ASCII Frame Parser",
    seoDescription: "Decode Wialon IPS #L#, #D#, #SD#, #P# packets locally in your browser with DDM coordinate conversion, CRC-16/IBM check, and #AL#/#AD# ACKs.",
    frameFormat: "#TYPE#field1;field2;...;[CRC-16/IBM]\\r\\n",
    checksumAlgo: "CRC-16/IBM (v2.0 optional)",
    funnelTarget: {
      label: "TeleBridge API",
      url: "https://telebridge.trishud.com",
      pitch: "Bridge Wialon IPS feeds into modern REST/Kafka pipelines with TeleBridge.",
    },
  },
  {
    id: "jimi",
    slug: "jimi-decoder",
    name: "Jimi / Tracksolid (VL / LL / JC)",
    shortName: "Jimi",
    mode: "hex",
    defaultPorts: "TCP 5023 / 5060",
    tagline: "Decode Jimi VL/LL/JC frames including LBS + WiFi positioning (0x2C), alarms (0x27), battery (0x70) & CRC-ITU.",
    seoTitle: "Jimi / Tracksolid Hex Decoder Online — VL103, LL01 & WiFi 0x2C Parser",
    seoDescription: "Decode Jimi IoT / Tracksolid binary hex packets (0x01, 0x22, 0x27, 0x2C WiFi/LBS, 0x70) in your browser with CRC-ITU check and ACK generator.",
    frameFormat: "78 78 / 79 79 [LEN] [PROTO] [DATA...] [SERIAL 2B] [CRC-ITU 2B] 0D 0A",
    checksumAlgo: "CRC-ITU (CRC-16/X-25)",
    funnelTarget: {
      label: "VegaGPS Platform",
      url: "https://vegagps.com",
      pitch: "Managing Jimi VL/LL asset trackers or dashcams? Monitor trips and alerts on VegaGPS.",
    },
  },
  {
    id: "elitech",
    slug: "elitech-decoder",
    name: "Elitech RCW-800 (Cold Chain)",
    shortName: "Elitech",
    mode: "hex",
    defaultPorts: "TCP 5580",
    tagline: "Decode 45-byte Elitech RCW-800 Wi-Fi coldroom logger frames with signed temperature, humidity & timestamp.",
    seoTitle: "Elitech RCW-800 Hex Decoder Online — Cold-Chain Logger Parser",
    seoDescription: "Decode 45-byte Elitech RCW-800 Wi-Fi temperature & humidity logger packets (0x55 sync) locally in your browser.",
    frameFormat: "55 [GUID 10B] 55 [META 17B] [T_FRAC] [T_INT8] [H_FRAC] [H_INT] ... [YYMMDDHHMMSS] [TAIL 4B]",
    checksumAlgo: "None (CRLF ACK)",
    funnelTarget: {
      label: "ColdChain HACCP",
      url: "https://coldchain.vegagps.com",
      pitch: "Monitoring pharma cold rooms or reefer fleets with HACCP audit reports? Explore VegaGPS Cold Chain.",
    },
  },
  {
    id: "eview",
    slug: "eview-decoder",
    name: "Eview (EV-07B / EV-05)",
    shortName: "Eview",
    mode: "hex",
    defaultPorts: "TCP 6060 / 5187",
    tagline: "Decode 0xAB TLV personal alarm & wearable frames with GPS, SOS/fall alarms, HR/SpO2, CRC-16/XMODEM & 0x7F ACK.",
    seoTitle: "Eview EV-07B / EV-05 Hex Decoder Online — TLV & CRC-16/XMODEM Parser",
    seoDescription: "Decode Eview personal alarm and smartwatch TLV packets (0xAB) locally in your browser with CRC-16/XMODEM verification and 0x7F ACK builder.",
    frameFormat: "AB [FLAGS] [LEN 2B LE] [CRC-16/XMODEM 2B LE] [SEQ 2B LE] [TYPE] [TLVs...]",
    checksumAlgo: "CRC-16/XMODEM (LE)",
    funnelTarget: {
      label: "VegaGPS Platform",
      url: "https://vegagps.com",
      pitch: "Deploying lone-worker SOS pendants or senior wearables? Track alerts live on VegaGPS.",
    },
  },
  {
    id: "kingwo",
    slug: "kingwo-decoder",
    name: "Kingwo (MT / LT *HQ)",
    shortName: "Kingwo",
    mode: "ascii",
    defaultPorts: "TCP 9881",
    tagline: "Parse *HQ ASCII standard comma (V1–V6) and compact &A/&B/&V/&R GPS frames with knots→km/h & Y-ACK builder.",
    seoTitle: "Kingwo *HQ Packet Decoder Online — MT / LT ASCII GPS Parser",
    seoDescription: "Decode Kingwo *HQ GPS tracker ASCII frames (V1, AA, ZZ, AB, compact &A tags) locally in your browser with server ACK generation.",
    frameFormat: "*HQ,<IMEI>,<CMD>,<PAYLOAD>#",
    checksumAlgo: "None (ASCII delimiter #)",
    funnelTarget: {
      label: "TeleBridge API",
      url: "https://telebridge.trishud.com",
      pitch: "Ingest Kingwo *HQ streams alongside GT06 and Teltonika into one JSON webhook with TeleBridge.",
    },
  },
  {
    id: "topin",
    slug: "topin-decoder",
    name: "Topin / 365GPS (G10 / ZX302)",
    shortName: "Topin",
    mode: "hex",
    defaultPorts: "TCP 5199",
    tagline: "Decode 0x7878 CRC-free Topin / 365GPS login, GPS (0x10/0x11), status (0x13) & WiFi/LBS frames with ACK.",
    seoTitle: "Topin / 365GPS Hex Decoder Online — G10, ZX302 & ZX303 Packet Parser",
    seoDescription: "Decode Topin / 365GPS binary frames (0x01, 0x10, 0x13, 0x17, 0x18, 0x69, 0xB3) locally in your browser with instant ACK frames.",
    frameFormat: "78 78 [LEN] [TYPE] [PAYLOAD...] 0D 0A",
    checksumAlgo: "None (no CRC)",
    funnelTarget: {
      label: "VegaGPS Platform",
      url: "https://vegagps.com",
      pitch: "Tracking Topin / 365GPS asset or pet trackers with WiFi/LBS positioning? Try VegaGPS.",
    },
  },
  {
    id: "vmob",
    slug: "vmob-decoder",
    name: "Vega Mobile (VMOB JSON)",
    shortName: "VMOB",
    mode: "ascii",
    defaultPorts: "TCP 5001",
    tagline: "Parse VM<json>\\n mobile tracker app frames for login (L), position (P), heartbeat (H) & alarm (A).",
    seoTitle: "VMOB Protocol Decoder Online — Vega Mobile JSON-over-TCP Parser",
    seoDescription: "Decode VM<json> mobile GPS tracker frames (L, P, H, A) locally in your browser with accelerometer magnitude, battery, and ACK output.",
    frameFormat: "VM{\"t\":\"P\",\"lat\":...,\"lon\":...}\\n",
    checksumAlgo: "None (JSON line framing)",
    funnelTarget: {
      label: "VegaGPS Platform",
      url: "https://vegagps.com",
      pitch: "Turn any Android or iOS handset into a fleet tracker with VegaGPS mobile tracking.",
    },
  },
  {
    id: "queclink",
    slug: "queclink-decoder",
    name: "Queclink (@Track GL / GV)",
    shortName: "Queclink",
    mode: "ascii",
    defaultPorts: "TCP 5004",
    tagline: "Parse +RESP, +BUFF & +ACK Queclink frames (GTFRI, GTERI, GTIGN, GTALM) with GPS, cell tower & +SACK builder.",
    seoTitle: "Queclink Packet Decoder Online — @Track GL200, GL300 & GV300 Parser",
    seoDescription: "Decode Queclink +RESP:GTFRI / GTERI / GTALM / GTIGN ASCII packets locally in your browser with coordinates and +SACK response generation.",
    frameFormat: "+RESP:GTFRI,<ver>,<imei>,<name>,...,<spd>,<az>,<alt>,<lon>,<lat>,<utc>,...,<cnt>$",
    checksumAlgo: "None (+SACK count echo)",
    funnelTarget: {
      label: "VegaGPS Platform",
      url: "https://vegagps.com",
      pitch: "Running Queclink GV300/GL300 fleets? Stream live ignition, geofence & driver ID telemetry to VegaGPS.",
    },
  },
  {
    id: "tk103",
    slug: "tk103-decoder",
    name: "Coban / TK103 (GPS103)",
    shortName: "TK103",
    mode: "ascii",
    defaultPorts: "TCP 5001 / 5002",
    tagline: "Decode Coban GPS103/TK103 login (##,imei:...), keepalive heartbeats & tracker/alarm ASCII packets.",
    seoTitle: "Coban TK103 / GPS103 Packet Decoder Online — Free ASCII Tracker Parser",
    seoDescription: "Decode Coban TK103 and GPS103 ASCII tracker frames (imei:...,tracker,..., help me, ## login) locally in your browser with coordinates and LOAD/ON ACKs.",
    frameFormat: "imei:<15d>,<evt>,<yymmddhhmmss>,...,F,<hhmmss>,A,<lat>,<N|S>,<lon>,<E|W>,<spd>,<crs>;",
    checksumAlgo: "None (ASCII delimiter ;)",
    funnelTarget: {
      label: "VegaGPS Platform",
      url: "https://vegagps.com",
      pitch: "Migrating Coban TK103 / GPS103 trackers off legacy servers? Connect directly to VegaGPS.",
    },
  },
  {
    id: "meitrack",
    slug: "meitrack-decoder",
    name: "Meitrack (MVT / T-Series)",
    shortName: "Meitrack",
    mode: "ascii",
    defaultPorts: "TCP 5020",
    tagline: "Parse Meitrack $$<flag><len> GPRS frames (AAA events, GPS, GSM, HDOP, mileage) with 8-bit sum checksum.",
    seoTitle: "Meitrack Packet Decoder Online — MVT340, T1, T333 & T366 Parser",
    seoDescription: "Decode Meitrack $$ GPRS ASCII packets (AAA event codes, coordinates, HDOP, mileage) locally in your browser with *XX additive checksum check.",
    frameFormat: "$$<FLAG><LEN>,<IMEI>,AAA,<EVT>,<LAT>,<LON>,<YYMMDDHHMMSS>,<A|V>,...*<SUM>",
    checksumAlgo: "8-bit Additive Sum (*XX)",
    funnelTarget: {
      label: "TeleBridge API",
      url: "https://telebridge.trishud.com",
      pitch: "Forward Meitrack MVT/T-Series telemetry into clean JSON webhooks or 3PL feeds with TeleBridge.",
    },
  },
];

export const PROTOCOL_BY_ID: Record<ProtocolId, ProtocolMeta> = Object.fromEntries(
  PROTOCOLS.map((p) => [p.id, p]),
) as Record<ProtocolId, ProtocolMeta>;

export function detectProtocol(rawInput: string): ProtocolId | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("$")) return trimmed.startsWith("$$") ? "meitrack" : "ais140";
  if (/^\+(RESP|BUFF|ACK):GT/.test(trimmed)) return "queclink";
  if ((trimmed.startsWith("##,imei:") || trimmed.startsWith("imei:") || /^\d{15};$/.test(trimmed)) && trimmed.endsWith(";")) return "tk103";
  if (trimmed.startsWith("*HQ") && trimmed.endsWith("#")) return "kingwo";
  if (/^VM\s*\{/.test(trimmed)) return "vmob";
  if (/^#[A-Z]{1,3}#/.test(trimmed)) return "wialonips";
  if (trimmed.startsWith("(") && trimmed.endsWith(")")) return "jt701";
  if (/^[0-9a-fA-F]{1,8}#[0-9a-fA-F\s]+$/.test(trimmed)) return "bms";

  if (!isLikelyHex(trimmed)) return null;
  const h = cleanHex(trimmed).toUpperCase();

  if (h.startsWith("7878") || h.startsWith("7979")) {
    const protoByte = h.startsWith("7979") ? h.slice(8, 10) : h.slice(6, 8);
    if (["A0", "A1", "A4"].includes(protoByte)) return "concoxv5";
    if (["2C", "27", "32", "33", "70", "F1"].includes(protoByte)) return "jimi";
    if (h.startsWith("7878")) {
      if (["08", "09", "10", "11", "17", "18", "19", "1A", "30", "57", "58", "69", "99", "B3"].includes(protoByte)) {
        return "topin";
      }
      // Distinguish Topin CRC-free 0x01 / 0x13 from GT06 using CRC-ITU verification
      if (["01", "13"].includes(protoByte) && h.length >= 16) {
        try {
          const b = hexToBytes(h);
          if (b.length >= 10 && b[b.length - 2] === 0x0d && b[b.length - 1] === 0x0a) {
            const crcOff = b.length - 4;
            if (crc16ITU(b, 2, crcOff) !== readU16BE(b, crcOff) && b[2] + 5 === b.length) {
              return "topin";
            }
          }
        } catch {
          // fall through to gt06
        }
      }
    }
    return "gt06";
  }
  if (h.startsWith("55") && h.length === 90 && h.slice(22, 24) === "55") return "elitech";
  if (h.startsWith("AB") && h.length >= 18) return "eview";
  if (h.startsWith("00000000")) return "teltonika";
  if (/^000[A-F]/.test(h) && h.length === 4 + parseInt(h.slice(0, 4), 16) * 2) return "teltonika";
  if (h.startsWith("A5") && h.length === 26 && h.slice(6, 8) === "08") return "bms";
  if (h.startsWith("DD") && h.endsWith("77")) return "bms";
  if (h.startsWith("7E") && h.endsWith("7E")) {
    const msgId = h.slice(2, 6);
    if (["0100", "0102", "0200", "0704", "8001", "8100", "8103", "8300"].includes(msgId)) return "jt808";
    return "jt709a";
  }
  if (h.startsWith("24") && h.endsWith("29")) return "jt701";

  // Ruptela: [LEN 2B][CMD][PAYLOAD][CRC-16/KERMIT 2B]
  if (h.length >= 12) {
    try {
      const b = hexToBytes(h);
      if (b.length === readU16BE(b, 0) + 4 && crc16Kermit(b, 2, b.length - 2) === readU16BE(b, b.length - 2)) {
        return "ruptela";
      }
    } catch {
      // ignore invalid hex fallback
    }
  }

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
    case "concoxv5":
      return decodeConcoxV5(trimmed);
    case "jimi":
      return decodeJimi(trimmed);
    case "teltonika":
      return decodeTeltonika(trimmed);
    case "ruptela":
      return decodeRuptela(trimmed);
    case "wialonips":
      return decodeWialonIps(trimmed);
    case "jt808":
      return decodeJt808(trimmed);
    case "bms":
      return decodeBms(trimmed);
    case "jt701":
      return decodeJt701(trimmed);
    case "jt709a":
      return decodeJt709a(trimmed);
    case "elitech":
      return decodeElitech(trimmed);
    case "eview":
      return decodeEview(trimmed);
    case "kingwo":
      return decodeKingwo(trimmed);
    case "topin":
      return decodeTopin(trimmed);
    case "vmob":
      return decodeVmob(trimmed);
    case "queclink":
      return decodeQueclink(trimmed);
    case "tk103":
      return decodeTk103(trimmed);
    case "meitrack":
      return decodeMeitrack(trimmed);
  }
}
