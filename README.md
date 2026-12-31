# Trishud Packet Decoder (`decoder.trishud.com`)

100% browser-local GPS, AIS-140, Cargo E-Lock, and EV BMS packet debugger + telematics utility suite built by **Trishud Enterprises**.

Nothing pasted into this app is ever uploaded to a server. Shareable links store payloads exclusively in the URL hash (`#proto=...&p=...`).

## Supported Protocols (Phase 1)
- **AIS-140 (India VLTD)** — `$LGN`, `$NMP`, `$NRM`, `$PVT`, `$HLP`, `$EPB`, `$EMR`, `$ALT` + NMEA XOR checksum
- **GT06 (Concox / Jimi)** — `0x7878` / `0x7979` login, heartbeat, GPS/LBS, alarm, time sync + CRC-ITU & ACK builder
- **Teltonika (FMB / FMC)** — IMEI handshake, Codec 8, Codec 8 Extended, Codec 16, Codec 12 + CRC-16/IBM & 4-byte ACK
- **EV BMS (Daly / JBD / CAN)** — Daly UART (`0xA5`), JBD/Xiaoxiang v1.2 (`0xDD..0x77`), Jiabaida CAN 2.0B (`0x100–0x110`) with cell-delta bar chart
- **Jointech JT701 E-Lock** — Binary (`$..)`, `0x3D` unescaping) & ASCII (`(..)`)
- **Jointech JT709A E-Lock (JT808)** — `0x7E..0x7E` with `0x7D` unescaping, XOR BCC & `0x8001` ACK builder

## Mini-Tools
- `/tools/checksum` — CRC-ITU, CRC-16/IBM, CRC-16/Modbus, XOR BCC, NMEA/AIS-140 XOR, Daly 8-bit sum, JBD 16-bit checksum
- `/tools/ack-builder` — Server ACK generator for GT06, Teltonika, JT808/JT709A, and Wialon IPS
- `/tools/hex-inspector` — ASCII, int8/16/32 (BE/LE), float32, BCD/binary timestamps, and interactive bit flags
- `/tools/frame-splitter` — Splits concatenated `tcpdump` / Wireshark / Traccar hex streams with CRC checks
- `/tools/coords` — DD ↔ DDM ↔ DMS ↔ GT06/Teltonika scaled `int32` + Haversine distance & bearing

## Commands
```bash
npm install
npm test
npm run typecheck
npm run build
npm run deploy   # Cloudflare Pages (manual local deploy, no GitHub Actions)
```

## Contact
**Trishud Enterprises** — Indu Mahto (`admin@trishud.com`) · [trishud.com](https://trishud.com)
