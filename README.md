# Vega Packet Decoder (`decoder.vegagps.com`)

Also accessible at `decoder.trishud.com` (canonical: `https://decoder.vegagps.com`).

100% browser-local GPS, AIS-140, Cargo E-Lock, and EV BMS packet debugger + telematics utility suite built by **Trishud Enterprises**.

Nothing pasted into this app is ever uploaded to a server. Shareable links store payloads exclusively in the URL hash (`#proto=...&p=...`).

## Supported Protocols (19)
- **AIS-140 (India VLTD)** — `$LGN`, `$NMP`, `$NRM`, `$PVT`, `$HLP`, `$EPB`, `$EMR`, `$ALT` + NMEA XOR checksum
- **GT06 (Concox / Jimi)** — `0x7878` / `0x7979` login, heartbeat, GPS/LBS, alarm, time sync + CRC-ITU & ACK builder
- **Concox V5 (4G Extended)** — `0xA0`, `0xA1`, `0xA4`, `0x94`, `0x15`/`0x21` with 4-byte LAC/CellID & CRC-ITU
- **Jimi / Tracksolid (VL / LL / JC)** — `0x01`, `0x22`, `0x27`, `0x2C` (LBS + WiFi APs), `0x70` battery & CRC-ITU
- **Teltonika (FMB / FMC)** — IMEI handshake, Codec 8, Codec 8 Extended, Codec 16, Codec 12 + CRC-16/IBM & 4-byte ACK
- **Ruptela (FM-Pro / Eco)** — Standard (`0x01`) & Extended (`0x44`) records + CRC-16/KERMIT & 6-byte ACK
- **Wialon IPS (v1.1 / v2.0)** — `#L#`, `#D#`, `#SD#`, `#P#`, `#B#`, `#M#` ASCII + optional v2.0 CRC-16/IBM & ACK
- **JT/T 808 (2013 / 2019)** — `0x7E..0x7E` with `0x7D` unescaping, `0x0100`, `0x0102`, `0x0200` + TLV extras, `0x8001`, `0x8300`
- **EV BMS (Daly / JBD / CAN)** — Daly UART (`0xA5`), JBD/Xiaoxiang v1.2 (`0xDD..0x77`), Jiabaida CAN 2.0B (`0x100–0x110`) with cell-delta bar chart
- **Jointech JT701 E-Lock** — Binary (`$..)`, `0x3D` unescaping) & ASCII (`(..)`)
- **Jointech JT709A E-Lock (JT808)** — `0x7E..0x7E` with `0x7D` unescaping, XOR BCC & `0x8001` ACK builder
- **Elitech RCW-800 (Cold Chain)** — 45-byte `0x55` sync frame with signed temperature, humidity & timestamp
- **Eview (EV-07B / EV-05)** — `0xAB` TLV personal alarm & wearable frame (SOS/fall, HR/SpO2) + CRC-16/XMODEM & `0x7F` ACK
- **Kingwo (MT / LT `*HQ`)** — Standard comma (`V1–V6`) & compact `&A/&B/&V/&R` GPS frames + `Y`-ACK builder
- **Topin / 365GPS (G10 / ZX302)** — CRC-free `0x7878` login, GPS (`0x10`/`0x11`), status (`0x13`) & WiFi/LBS frames
- **Vega Mobile (VMOB JSON)** — `VM<json>\n` mobile tracker login (`L`), position (`P`), heartbeat (`H`) & alarm (`A`)
- **Queclink (@Track GL / GV)** — `+RESP`, `+BUFF`, `+ACK` (`GTFRI`, `GTERI`, `GTIGN`, `GTALM`) + cell tower & `+SACK` builder
- **Coban / TK103 (GPS103)** — Login (`##,imei:...`), keepalive heartbeat, tracker & alarm ASCII frames + `LOAD`/`ON` ACKs
- **Meitrack (MVT / T-Series)** — `$$<flag><len>` GPRS frames (`AAA` events, GPS, GSM, HDOP, mileage) + `*XX` additive checksum

## Mini-Tools (13)
- `/tools/checksum` — CRC-ITU, CRC-16/IBM, CRC-16/KERMIT, CRC-16/Modbus, CRC-16/XMODEM, XOR BCC, NMEA/AIS-140 XOR, Daly 8-bit sum, JBD 16-bit checksum + **1-click Fix Checksum**
- `/tools/ack-builder` — Server ACK generator for GT06, Teltonika, JT808/JT709A, and Wialon IPS
- `/tools/hex-inspector` — ASCII, int8/16/32 (BE/LE), float32, BCD/binary timestamps, and interactive bit flags
- `/tools/frame-splitter` — Splits concatenated `tcpdump` / Wireshark / Traccar hex streams (including Ruptela & JT808) with CRC checks
- `/tools/coords` — DD ↔ DDM ↔ DMS ↔ GT06/Teltonika scaled `int32` + Haversine distance & bearing
- `/tools/jt808-escape` — Interactive JT808/JT709A `0x7E` / `0x7D` byte escaper & unescaper with diff table and XOR BCC check
- `/tools/command-builder` — Downlink command builder for GT06/Concox `0x80`, Teltonika Codec 12, JT808 `0x8300`, and AIS-140 ASCII (user-supplied host/port)
- `/tools/diff` — Byte-by-byte, bit-by-bit, and field-by-field packet diff / compare tool (supports `#a=` / `#b=` links)
- `/tools/log-analyzer` — Web Worker bulk `.log`/`.txt` analyzer with CRC stats, anomaly flags, CSV/JSON export & Leaflet route replay map
- `/tools/encoder` — Reverse packet encoder / builder for GT06, AIS-140, JT808, Teltonika Codec 8 & Daly BMS frames
- `/tools/bench` — Live Web Serial (USB-UART Daly/JBD BMS + GPS), local WebSocket & demo stream bench console
- `/tools/forensics` — Multi-sample hex reverse-engineering mode (static/counter/changing map, CRC brute-forcer & timestamp/coord hints)
- `/tools/bms-visualizer` — Dedicated EV BMS cell-delta bar chart, MOS charge/discharge badges, temps & protection fault breakdown

## Commands
```bash
npm install
npm test
npm run typecheck
npm run build
npm run build:cli   # Builds standalone dist-cli/vega-decode.mjs
npm run deploy      # Cloudflare Pages (manual local deploy, no GitHub Actions)
```

## CLI (`vega-decode`)
Run directly from npm (published under `trishud`):
```bash
npx -y -p vega-packet-decoder vega-decode "78780d0103551721017896990f45f68d0d0a"
echo '78780a13440604000204279e800d0a' | npx -y -p vega-packet-decoder vega-decode --json
```
Or install globally: `npm i -g vega-packet-decoder` → `vega-decode --help`.

Or build from source:
```bash
npm run build:cli
node dist-cli/vega-decode.mjs "78780d0103551721017896990f45f68d0d0a"
```

## Contact
**Trishud Enterprises** — Indu Mahto (`admin@trishud.com`) · [trishud.com](https://trishud.com)
