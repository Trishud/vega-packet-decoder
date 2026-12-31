<div align="center">

<img src="./public/favicon.svg" alt="Vega Packet Decoder logo" width="64" height="64" />

# Vega Packet Decoder

**100% browser-local GPS, AIS-140, Cargo E-Lock & EV BMS packet debugger — plus a standalone CLI.**

*Paste raw hex or ASCII frames. Highlight exact byte spans. Verify checksums. Generate server ACKs. Nothing ever leaves your machine.*

[![Live App](https://img.shields.io/badge/Live-decoder.vegagps.com-002467?style=flat-square&logo=cloudflare&logoColor=white)](https://decoder.vegagps.com)
[![npm](https://img.shields.io/npm/v/vega-packet-decoder?style=flat-square&color=009bfe&logo=npm&logoColor=white)](https://www.npmjs.com/package/vega-packet-decoder)
[![License: MIT](https://img.shields.io/badge/License-MIT-059669?style=flat-square)](./LICENSE)
[![Protocols](https://img.shields.io/badge/Protocols-19-0284c7?style=flat-square)](#supported-protocols-19)
[![Mini-Tools](https://img.shields.io/badge/Mini--Tools-13-475569?style=flat-square)](#telematics-mini-tools-13)
[![Privacy](https://img.shields.io/badge/Privacy-100%25%20Browser--Local-059669?style=flat-square)](#privacy-first-by-design)

[**Open Web App**](https://decoder.vegagps.com) · [**npm CLI**](https://www.npmjs.com/package/vega-packet-decoder) · [**Report a Packet / Request Protocol**](https://github.com/Trishud/vega-packet-decoder/issues) · [**Trishud Org**](https://github.com/Trishud)

<br />

<img src="./public/og.png" alt="Vega Packet Decoder preview banner" width="100%" />

</div>

---

## Why Vega Packet Decoder?

- **Zero Server Uploads:** Every decoder runs pure TypeScript in your browser (or locally in Node). IMEIs, coordinates, and binary logs never hit a backend.
- **Interactive Byte-Span Map:** Click any decoded field (`Latitude`, `IO Event`, `CRC`, `Cell #4`) to highlight the exact bytes or ASCII characters in the raw frame — and vice versa.
- **Share Links & Offline QR Codes:** Deep links store payloads strictly inside the URL fragment (`#proto=gt06&p=...`), so even CDN/server logs never see your packets. QR codes generate 100% offline.
- **Browser + Terminal Parity:** The exact same decoder engine powers both [decoder.vegagps.com](https://decoder.vegagps.com) and the `vega-decode` CLI on npm.
- **Embeddable Anywhere:** Append `?embed=1` to any URL (or click **Embed**) to drop a clean, header-free widget into docs, wikis, or forum threads.

---

## Quick Start (CLI)

Run directly with zero install via `npx`:

```bash
npx -y -p vega-packet-decoder vega-decode "78780d0103551721017896990f45f68d0d0a"
```

```text
GT06 (Concox / Jimi) · login (Type A (0x7878))
IMEI/ID:  355172101789699
Checksum: VALID (CRC-ITU (CRC-16/X-25): got 0xF68D, exp 0xF68D)
ACK:      78 78 05 01 0F 45 5E 34 0D 0A

Fields:
  Start Bits               0x7878  (Type A (1-byte length))
  Packet Length            13 bytes
  Protocol ID              0x01 (login)
  Terminal ID (IMEI)       355172101789699
  Serial Number            3909
  CRC-ITU                  0xF68D  (Valid)
  Stop Bits                0x0D0A
```

Install globally or pipe JSON in CI / SSH sessions:

```bash
npm i -g vega-packet-decoder
echo '78780a13440604000204279e800d0a' | vega-decode --json
vega-decode --proto ais140 '$LGN,DEMO,0000,860000000000001,2.1.7,AIS140,19.0286255,N,72.8880692,E*02'
```

> **Note:** npm currently hosts `0.1.0` (16 protocols). Building from `main` includes the latest 3 additions (`queclink`, `tk103`, `meitrack`) ahead of `0.2.0`.

---

## Supported Protocols (19)

| Protocol | Mode | Typical Ports | Checksum | Highlights |
| :--- | :---: | :---: | :--- | :--- |
| [**AIS-140 (India VLTD)**](https://decoder.vegagps.com/ais-140-parser/) | ASCII | TCP 5179 | NMEA XOR (`*XX`) | `$LGN`, `$NMP`, `$NRM`, `$PVT`, `$HLP`, `$EPB`, `$EMR`, `$ALT` |
| [**GT06 (Concox / Jimi)**](https://decoder.vegagps.com/gt06-decoder/) | Hex | TCP 5023 | CRC-ITU (`X-25`) | `0x7878` / `0x7979` login, heartbeat, GPS/LBS, alarm, time sync + ACK |
| [**Concox V5 (4G Extended)**](https://decoder.vegagps.com/concox-v5-decoder/) | Hex | TCP 5023 | CRC-ITU (`X-25`) | `0xA0`, `0xA1`, `0xA4`, `0x94`, `0x15`/`0x21`, 4-byte LAC/CellID |
| [**Jimi / Tracksolid**](https://decoder.vegagps.com/jimi-decoder/) | Hex | TCP 5023 / 5060 | CRC-ITU (`X-25`) | VL/LL/JC `0x01`, `0x22`, `0x27`, `0x2C` (LBS + WiFi APs), `0x70` |
| [**Teltonika (FMB / FMC)**](https://decoder.vegagps.com/teltonika-codec-8-decoder/) | Hex | TCP 5027 / 5006 | CRC-16/IBM | IMEI handshake, Codec 8, 8E, 16, 12 + IO labels & 4-byte ACK |
| [**Ruptela (FM-Pro / Eco)**](https://decoder.vegagps.com/ruptela-decoder/) | Hex | TCP 5046 | CRC-16/KERMIT | Standard (`0x01`) & Extended (`0x44`) AVL records + 6-byte ACK |
| [**Wialon IPS (v1.1 / v2.0)**](https://decoder.vegagps.com/wialon-ips-decoder/) | ASCII | TCP 20332 | CRC-16/IBM (opt.) | `#L#`, `#D#`, `#SD#`, `#P#`, `#B#`, `#M#` + `#AL#`/`#AD#` ACKs |
| [**JT/T 808 (2013 / 2019)**](https://decoder.vegagps.com/jt808-decoder/) | Hex | TCP 5150 / 8080 | XOR BCC | `0x7E` framing, `0x7D` unescape, `0x0100`/`0x0102`/`0x0200` + TLVs |
| [**EV BMS (Daly / JBD / CAN)**](https://decoder.vegagps.com/bms-frame-decoder/) | Hex | UART / CAN 500k | Sum8 / JBD16 / Modbus | Daly `0xA5`, JBD v1.2 `0xDD..0x77`, CAN 2.0B (`0x100–0x110`) + cell chart |
| [**Jointech JT701 E-Lock**](https://decoder.vegagps.com/jt701-decoder/) | Both | TCP 5014 | `0x3D` escaping | Binary (`$..)`) & ASCII (`(..)`) cargo e-lock frames |
| [**Jointech JT709A**](https://decoder.vegagps.com/jt709a-decoder/) | Hex | TCP 5169 | XOR BCC | `0x7E..0x7E` e-lock frames + `0x8001` ACK builder |
| [**Elitech RCW-800**](https://decoder.vegagps.com/elitech-decoder/) | Hex | TCP 5580 | CRLF ACK | 45-byte `0x55` cold-chain logger (signed °C, % RH, UTC time) |
| [**Eview (EV-07B / EV-05)**](https://decoder.vegagps.com/eview-decoder/) | Hex | TCP 6060 / 5187 | CRC-16/XMODEM (LE) | `0xAB` TLV wearable frames (SOS/fall, HR/SpO2, GPS) + `0x7F` ACK |
| [**Kingwo (MT / LT `*HQ`)**](https://decoder.vegagps.com/kingwo-decoder/) | ASCII | TCP 9881 | Delimiter `#` | Standard comma (`V1–V6`) & compact `&A/&B/&V/&R` + `Y`-ACK |
| [**Topin / 365GPS**](https://decoder.vegagps.com/topin-decoder/) | Hex | TCP 5199 | None (CRC-free) | G10/ZX302 `0x7878` login, GPS (`0x10`/`0x11`), `0x13`, WiFi/LBS |
| [**Vega Mobile (VMOB)**](https://decoder.vegagps.com/vmob-decoder/) | ASCII | TCP 5001 | JSON line framing | `VM<json>\n` (`L`, `P`, `H`, `A`, accelerometer `|g|`) |
| [**Queclink (@Track)**](https://decoder.vegagps.com/queclink-decoder/) | ASCII | TCP 5004 | `+SACK` count echo | `+RESP`/`+BUFF`/`+ACK` (`GTFRI`, `GTERI`, `GTIGN`, `GTALM`) |
| [**Coban / TK103**](https://decoder.vegagps.com/tk103-decoder/) | ASCII | TCP 5001 / 5002 | Delimiter `;` | `##,imei:...` login, heartbeat, tracker/alarms + `LOAD`/`ON` ACKs |
| [**Meitrack (MVT / T-Series)**](https://decoder.vegagps.com/meitrack-decoder/) | ASCII | TCP 5020 | Sum8 (`*XX`) | `$$<flag><len>` `AAA` reports, GPS, HDOP, GSM, mileage |

---

## Telematics Mini-Tools (13)

| Tool | What it does |
| :--- | :--- |
| [**Checksum Calculator + Fix**](https://decoder.vegagps.com/tools/checksum/) | CRC-ITU, CRC-16/IBM, KERMIT, Modbus, XMODEM, XOR BCC, NMEA XOR, Daly Sum8, JBD16 + **1-click Fix Checksum** |
| [**Server ACK Builder**](https://decoder.vegagps.com/tools/ack-builder/) | Copy-paste TCP server ACK frames for GT06, Teltonika, JT808/JT709A & Wialon IPS |
| [**Hex / BCD / Bitmask Inspector**](https://decoder.vegagps.com/tools/hex-inspector/) | ASCII, `int8/16/32` (BE/LE), `float32`, BCD/binary timestamps & clickable bit flags |
| [**TCP Frame Splitter**](https://decoder.vegagps.com/tools/frame-splitter/) | Splits concatenated `tcpdump` / Wireshark / Traccar hex streams with CRC badges |
| [**Coords & Haversine**](https://decoder.vegagps.com/tools/coords/) | DD ↔ DDM ↔ DMS ↔ GT06 (`×1.8M`) ↔ Teltonika (`×10M`) + distance & bearing |
| [**JT808 `0x7E`/`0x7D` Escaper**](https://decoder.vegagps.com/tools/jt808-escape/) | Escape/unescape JT808 & JT709A byte stuffing with diff table & XOR BCC check |
| [**Downlink Command Builder**](https://decoder.vegagps.com/tools/command-builder/) | GT06/Concox `0x80`, Teltonika Codec 12, JT808 `0x8300` & AIS-140 ASCII commands |
| [**Packet Diff / Compare**](https://decoder.vegagps.com/tools/diff/) | Byte-by-byte, bit-by-bit (`XOR` mask), and field-by-field diff (`#a=`/`#b=` links) |
| [**Bulk Log Analyzer & Map**](https://decoder.vegagps.com/tools/log-analyzer/) | Off-thread Web Worker `.log`/`.txt` parser with CRC stats, anomaly flags, CSV/JSON & Leaflet replay |
| [**Packet Encoder / Builder**](https://decoder.vegagps.com/tools/encoder/) | Build valid GT06, AIS-140, JT808, Teltonika Codec 8 & Daly BMS frames for QA replay |
| [**Live Bench (Web Serial / WS)**](https://decoder.vegagps.com/tools/bench/) | Real-time USB-UART Daly/JBD BMS + GPS decoder, local WebSocket & demo stream |
| [**Hex Forensics & CRC Finder**](https://decoder.vegagps.com/tools/forensics/) | Multi-frame static/counter/changing heatmap, CRC brute-forcer & timestamp/coord scan |
| [**EV BMS Visualizer**](https://decoder.vegagps.com/tools/bms-visualizer/) | Dedicated pack V/A/SoC cards, cell min/max/ΔmV bars, MOS badges, temps & fault bits |

---

## Embeddable Widget

Drop any decoded packet straight into documentation, GitHub issues, Notion, or Traccar forum threads with `?embed=1`:

```html
<iframe
  src="https://decoder.vegagps.com/?embed=1#proto=gt06&p=78780d0103551721017896990f45f68d0d0a"
  width="100%"
  height="560"
  style="border:1px solid #e2e8f0;border-radius:12px;"
  loading="lazy"
></iframe>
```

---

## Privacy-First by Design

- **No backend, no telemetry on payloads:** Static Astro 7 + React 19 site served over Cloudflare Pages (`decoder.vegagps.com`, secondary mirror `decoder.trishud.com`).
- **Hash-only sharing:** Payloads live exclusively in the URL `#fragment`, which browsers never transmit in HTTP requests.
- **Offline-ready PWA:** Works offline after first visit with local `localStorage` history/pinned favorites and client-side QR generation.

---

## Local Development

```bash
git clone https://github.com/Trishud/vega-packet-decoder.git
cd vega-packet-decoder
npm install

npm run dev        # Local Astro dev server
npm test           # Vitest suite (decoders + mini-tools + sample auto-detection)
npm run typecheck  # astro check (0 errors)
npm run build      # Static production build → dist/
npm run build:cli  # Standalone CLI bundle → dist-cli/vega-decode.mjs
```

### Architecture
```text
src/
├── cli/vega-decode.ts       # Standalone Node CLI (args, stdin, --proto, --json)
├── components/              # React workbench, ByteMapPanel, mini-tools, RouteReplayMap
├── layouts/Layout.astro     # SEO meta, JSON-LD, View Transitions, ?embed=1 mode
├── lib/
│   ├── bytes.ts             # Binary readers, BCD, escaping & CRC algorithms
│   ├── registry.ts          # Auto-detector + 19-protocol catalog
│   ├── samples.ts           # Sanitized ground-truth test vectors
│   ├── decoders/            # 1 pure-TS byte-span module per protocol (≤ 360 LOC)
│   └── tools/               # Checksum/Fix, ACK, diff, encoder, forensics, logAnalyzer
└── pages/                   # Static SEO routes + sitemap.xml, robots.txt, llms.txt
```

---

## Related Platforms

- [**VegaGPS**](https://vegagps.com) — Enterprise fleet tracking, AIS-140, fuel forensics, cold-chain HACCP & white-label reseller suite
- [**TeleBridge API**](https://telebridge.trishud.com) — Headless GPS & 3PL webhook normalization API
- [**VegaGeo API**](https://geocode.vegagps.com) — High-throughput reverse geocoding API
- [**VoltGrid BMS**](https://battery.vegagps.com) — EV battery telemetry, cell-delta alerts & BaaS IoT platform

---

## Contributing & Contact

PRs with new protocol decoders or sanitized hex fixtures (please strip real IMEIs and credentials) are very welcome!

**License:** [MIT](./LICENSE) © 2026 **Trishud Enterprises**  
**Contact:** Indu Mahto — [`admin@trishud.com`](mailto:admin@trishud.com) · [trishud.com](https://trishud.com) · [github.com/Trishud](https://github.com/Trishud)
