# Worklog — vega-packet-decoder

## Parked TODOs
- Post ready-to-use Show HN / `r/embedded` / `r/IoT` launch announcements once approved.

## 2026-12-31 — Phase 9: GitHub Topics, Embed Mode (`?embed=1`) & 3 Global GPS Decoders (19 Total)
- **GitHub Topics:** Added 12 discovery topics (`ais-140`, `bms`, `can-bus`, `cli`, `gps`, `gt06`, `hex-decoder`, `iot`, `jt808`, `telematics`, `teltonika`, `typescript`) on `Trishud/vega-packet-decoder`.
- **Embeddable Widget (`?embed=1`):** Added pre-paint & View-Transition-safe `html.is-embed` mode (`Layout.astro`, `global.css`) hiding header/footer/marketing grids + minimal `Open in Vega Packet Decoder →` badge, plus **Embed** iframe snippet copy button in `DecoderWorkbench.tsx`.
- **3 New Pure-TS Decoders (19 total):** Added `queclink` (`+RESP`/`+BUFF`/`+ACK` + `+SACK`), `tk103` (Coban GPS103/TK103 ASCII + `LOAD`/`ON` ACK), and `meitrack` (`$$<flag><len>` `AAA` reports + `*XX` 8-bit sum checksum) with sanitized fixtures, auto-detection, `llms.txt`, and Vitest tests.

## 2026-12-31 — Add CLI & npm Package Section on Website
- **What:** Added `CLI & npm Package` section on `/` (`src/pages/index.astro`) with copyable `npx` and global `npm i -g` commands plus npm, repo, and `github.com/Trishud` org profile chips; added `@Trishud`, `npm CLI`, and `GitHub` footer links (`Layout.astro`); updated `llms.txt.ts` & `llms-full.txt.ts`.

## 2026-12-31 — npm Publish (`vega-packet-decoder@0.1.0`), Cross-Links & AI Crawler Verification
- **npm Published:** Logged into `trishud` npm account with 2FA, normalized `bin.vega-decode` (`npm pkg fix`), packed lean `41.8 kB` tarball (`LICENSE`, `README.md`, `dist-cli/vega-decode.mjs`, `package.json`), and published **`vega-packet-decoder@0.1.0`** publicly (`https://www.npmjs.com/package/vega-packet-decoder`).
- **Cross-Links Live:** Added `decoder.vegagps.com` to `trishud.com` (`trishud-website` `d9dbf26`, Footer + Brand JSON-LD) and `vegagps.com` (`vega-platform` `development` `7354809ea`, Footer + `llms.txt`, synced to `vega-prod`).
- **AI Crawler Check:** Confirmed Cloudflare `bot_management` on `trishud.com` has `ai_bots_protection: "disabled"` and HTTP `200` for `Googlebot`, `GPTBot`, `ClaudeBot`, and `PerplexityBot` across both `trishud.com` and `decoder.vegagps.com`.

## 2026-12-31 — Phase 8: Original Roadmap 100% Complete (16 Protocols, BMS Visualizer, Fix Checksum, AIS-140 Cmd)
- **5 New Pure-TS Decoders (16 total):** Ported `elitech` (45B RCW-800 cold-chain logger), `eview` (`0xAB` TLV personal alarm + `crc16XModem` & `0x7F` ACK), `kingwo` (`*HQ` standard comma & compact `&A` ASCII), `topin` (`0x7878` CRC-free G10/ZX302/WiFi-LBS), and `vmob` (`VM<json>\n`) with byte/char-span highlighting, LE binary readers in `bytes.ts`, smart GT06 vs Topin auto-detection in `registry.ts`, sanitized `samples.ts` vectors, `splitter.ts` support (`elitech`/`eview`), and updated `llms.txt` / `llms-full.txt`.
- **BMS Visualizer (`/tools/bms-visualizer/`):** Added `src/components/BmsVisualizerView.tsx` reusing `BmsCellPanel` with Daly/JBD samples, pack voltage/current/SoC cards, MOS badges, temp probes, fault bit breakdown, and VoltGrid BMS funnel.
- **1-Click "Fix Checksum":** Added `fixChecksumFrame()` in `src/lib/tools/checksum.ts` (AIS-140/NMEA, GT06/Concox/Jimi, Teltonika, Ruptela, JT808/JT709A, Eview, Daly, JBD) plus `CRC-16/XMODEM` table row and **Fix Checksum** button in `ToolViews.tsx`.
- **AIS-140 Command Builder:** Added `buildAis140Command()` (user-supplied host:port only, zero hardcoded IPs) tab to `commandBuilder.ts` & `Phase2ToolViews.tsx`.
- **Verification:** `npm test` (20/20), `npm run typecheck` (0 errors, 0 warnings, 1 pre-existing hint), `npm run build` (31 pages), `npm run build:cli` (`168.6 KB`), hygiene grep clean, all modules `≤ 389 LOC`.

## 2026-12-31 — Primary Canonical Domain: `decoder.vegagps.com`
- **What:** Attached proxied CNAME + Cloudflare Pages custom domain `decoder.vegagps.com` (TLS active alongside `decoder.trishud.com`), updated canonical, `astro.config.mjs` `site`, `sitemap.xml`, `robots.txt`, `llms.txt`, `llms-full.txt`, `og.png`, README, and GitHub homepage to `https://decoder.vegagps.com`. Both domains stay live HTTP `200` with canonical pointing to `decoder.vegagps.com`.

## 2026-12-31 — Phase 7: Offline QR Share, Pinned Favorites & Standalone `vega-decode` CLI
- **Offline QR Share:** Added `src/components/QrShareButton.tsx` (uses `qrcode` locally via dynamic import inside a native `<dialog>` — zero external QR API leaks) wired into `DecoderWorkbench.tsx`.
- **Pinned Favorites:** Upgraded `src/components/RecentHistory.tsx` so installers can pin/unpin favorite packets in `localStorage`; clearing unpinned history preserves pinned favorites.
- **Standalone CLI (`vega-decode`):** Added `src/cli/vega-decode.ts` + `scripts/build-cli.mjs` (Vite SSR/ESM bundle → executable `dist-cli/vega-decode.mjs`), wired to `bin.vega-decode` and `npm run build:cli` supporting args, stdin pipe, `--proto`, and `--json`.
- **Verification:** `npm test` (18/18), `npm run typecheck` (0 errors, 0 warnings), `npm run build` (25 pages), `npm run build:cli` + live CLI decode check, live QR dialog check on `decoder.trishud.com`.

## 2026-12-31 — Scrollbar Layout Shift Fix
- **Fix:** Added `html { scrollbar-gutter: stable; }` in `src/styles/global.css` so switching between tall pages (`/` = 1890px) and viewport-height pages (`/tools/bench/` = 768px) no longer shifts centered layout right when the vertical scrollbar disappears.

## 2026-12-31 — Desktop & Mobile QA Sweep (Nav Selection, Mobile Header, Tab Isolation, SW Cache)
- **Root Causes Fixed:**
  1. **Active nav highlight missing on all subpages:** `navLinks` in `Layout.astro` omitted trailing slashes while `[slug].astro`/`[tool].astro` passed trailing-slash `currentPath` — normalized both and updated `navLinks` hrefs to trailing slashes (eliminates 308 redirects on click too). Added `scrollActiveNav()` on `astro:page-load`.
  2. **Mobile `390×844` header clipped nav bar down to ~50px:** Stacked `.header-inner` cleanly on `≤ 900px` into two compact rows (brand row + full-width scrollable nav bar).
  3. **Copy button wrapping on mobile:** Added `white-space: nowrap; flex-shrink: 0;` to `.copy-wrap` / `.copy-btn`.
  4. **Cross-tab history mixing:** Scoped `RecentHistory` to `filterProtocol` on dedicated protocol pages (`/gt06-decoder/` only shows recent GT06 frames, `/` shows all).
  5. **Stale Service Worker HTML mixing:** Bumped `public/sw.js` cache to `vega-decoder-v2` and set `cache: "no-cache"` for network-first HTML fetches.
- **Verification:** `npm test` (18/18), `npm run typecheck` (0 errors, 0 warnings), `npm run build` (25 pages), live sequential click & mobile `390×844` screenshot re-audit.

## 2026-12-31 — Footer Spacing Fix & Phase 6: Hex Forensics Mode
- **CSS Fix:** Fixed `main` vs `.container` cascade override in `src/styles/global.css` (`main.container { padding-block: 20px 44px; }` + `.site-footer { margin-top: 8px; padding: 20px 0; }`) so bottom card grids and panels have generous breathing room above the footer across every page.
- **Hex Forensics (`/tools/forensics`):** Added pure-TS `src/lib/tools/forensics.ts` + `ForensicsToolView.tsx` analyzing 2+ unknown hex frames for static headers, `+1` rolling counters, changing payload bytes, 100%-match CRC/checksum brute-forcing (CRC-ITU/IBM/KERMIT/Modbus, XOR BCC, 8-bit sum, JBD 16-bit), and plausible BCD/binary timestamps & scaled coordinates.
- **Verification:** `npm test` (18/18), `npm run typecheck` (0 errors, 0 warnings), `npm run build` (25 pages + robots/sitemap/llms).

## 2026-12-31 — Phase 5: Packet Encoder & Live Web Serial Bench Mode
- **Packet Encoder (`/tools/encoder`):** Added pure-TS `src/lib/tools/encoder.ts` + `EncoderToolView.tsx` generating valid GT06 (`0x22`), AIS-140 (`$PVT`), JT808 (`0x0200`), Teltonika (Codec 8), and Daly BMS (`0x90`) test frames with exact checksums, location presets, copy button, and one-click "Verify in Decoder" link.
- **Live Bench Mode (`/tools/bench`):** Added `BenchToolView.tsx` supporting Web Serial API (USB-UART Daly/JBD BMS + GPS with baud selector and TX poll buttons), local WebSocket bridges, demo stream mode, and live BMS cell bar chart reusing `BmsCellPanel`.
- **Verification:** `npm test` (17/17, including round-trip encode→decode checks across all 5 protocols), `npm run typecheck` (0 errors, 0 warnings), `npm run build` (24 pages + robots/sitemap/llms).

## 2026-12-31 — Phase 4: Bit-Level Diff, Web Worker Log Analyzer & Route Replay Map
- **Bit-Level Diff & Send-to-Diff:** Upgraded `src/lib/tools/diff.ts` + `DiffToolView.tsx` with `xorMask`/`flippedBits` binary register diff table and `#a=`/`#b=` hash hydration; added **Diff** action button in `DecoderWorkbench.tsx`.
- **Bulk Log Analyzer (`/tools/log-analyzer`):** Added pure-TS `src/lib/tools/logAnalyzer.ts`, module Web Worker `src/lib/workers/logWorker.ts`, and `LogAnalyzerView.tsx` supporting drag-and-drop `.log`/`.txt`/`.csv` uploads, multi-protocol extraction (Traccar/tcpdump prefixed lines + concatenated hex), CRC stats, GPS zero-coord & speed-jump anomalies, filters, pagination, and CSV/JSON export.
- **Route Replay Map:** Added dynamic-imported Leaflet `RouteReplayMap.tsx` (OSM tiles, polyline route, anomaly markers, play/pause/reset, `1×`/`2×`/`4×` speed & scrubber) inside `/tools/log-analyzer`.
- **Verification:** `npm test` (16/16), `npm run typecheck` (0 errors, 0 warnings), `npm run build` (22 pages + sitemap/llms).

## 2026-12-31 — SEO & AI-Agent Readiness Fixes
- **What:** Added real `src/pages/404.astro` (eliminating soft-404 HTTP 200 fallbacks), generated `1200×630` `public/og.png` + `og:image` + `twitter:card="summary_large_image"`, added `/llms.txt` (`src/pages/llms.txt.ts`) and `/llms-full.txt` (`src/pages/llms-full.txt.ts`) + `<link rel="alternate" type="text/plain">`, fixed `<link rel="canonical">` trailing-slash alignment to match `sitemap.xml`, and tightened page `<title>` & homepage meta description lengths (`≤ 65 ch` / `≤ 155 ch`).
- **Verification:** `npm test` (15/15), `npm run typecheck` (0 errors, 0 warnings), `npm run build` (21 pages + robots/sitemap/llms), live SEO & agent re-audit on `decoder.trishud.com`.

## 2026-12-31 — Phase 3: SEO, Packet Diff, PWA Offline Mode & Local History
- **SEO & Discovery:** Added dynamic `sitemap.xml` (`src/pages/sitemap.xml.ts`), `robots.txt` (`src/pages/robots.txt.ts`), `SoftwareApplication` JSON-LD in `Layout.astro`, and protocol-specific `FAQPage` JSON-LD in `src/pages/[slug].astro`.
- **Packet Diff Tool (`/tools/diff`):** Added pure-TS `src/lib/tools/diff.ts` and `src/components/DiffToolView.tsx` for byte-by-byte and decoded-field-by-field comparison with changed-only filter and sample presets.
- **PWA & Local History:** Added `public/manifest.webmanifest` + `public/sw.js` (cache-first `/_astro/*`, network-first HTML with offline fallback) and `RecentHistory.tsx` (`localStorage` last 8 decoded packets, privacy-local only). Extracted `PacketSummaryPanels.tsx` so `DecoderWorkbench.tsx` is ~330 LOC (every module `≤ 398 LOC`).
- **Verification:** `npm test` (15/15), `npm run typecheck` (0 errors, 0 warnings), `npm run build` (20 pages + sitemap/robots).

## 2026-12-31 — Repo Rename & Custom Vega SVG Logo Mark
- **What:** Renamed GitHub repository `Trishud/trishud-packet-decoder` → `Trishud/vega-packet-decoder` (updated local `origin` remote and `package.json` name) and replaced the text `0x` mark with a custom Vega bracket-V SVG logo mark in `public/favicon.svg` and `Layout.astro`.
- **Verification:** `npm test` (14/14), `npm run typecheck` (0 errors, 0 warnings), `npm run build` (19 pages), live `1366×768` check & screenshot on `decoder.trishud.com`.

## 2026-12-31 — Rebrand to Vega Packet Decoder
- **What:** Updated header brand, homepage title/H1, `og:site_name`, footer attribution, SEO title suffixes (`| Vega Packet Decoder`), tool back-link chip, CSS comment, README heading, and GitHub repo description to **Vega Packet Decoder** while keeping `decoder.trishud.com`, `Trishud/trishud-packet-decoder`, and Trishud Enterprises (`Indu Mahto`, `admin@trishud.com`) unchanged.
- **Verification:** `npm test` (14/14), `npm run typecheck` (0 errors, 0 warnings), `npm run build` (19 pages), live check on `decoder.trishud.com`.

## 2026-12-31 — Tab-Switch & Main-Thread Performance Polish
- **What:** Enabled Astro `<ClientRouter />` (View Transitions) and hover prefetch (`prefetchAll: true`) in `astro.config.mjs` / `Layout.astro` so header tab navigation skips full reloads and white flashes; added `Cache-Control: public, max-age=31536000, immutable` for `/_astro/*` in `public/_headers`.
- **Main-Thread Fixes:** Wrapped `ByteMapPanel.tsx` in `React.memo` with a precomputed `byteOwners` lookup array (`O(1)` per byte instead of `O(N × F)`), memoized `onSelectField` via `useCallback`, debounced `history.replaceState` hash sync (250ms, skip no-op updates), and added `useDeferredValue` for packet decoding (`DecoderWorkbench.tsx`) and stream splitting/checksums (`ToolViews.tsx`).
- **Verification:** `npm test` (14/14), `npm run typecheck` (0 errors, 0 warnings), `npm run build` (19 pages), live check on `decoder.trishud.com`.

## 2026-12-31 — Public MIT Launch, Cloudflare Pages & Phase 2 Decoders/Tools
- **GitHub & Deploy:** Added MIT `LICENSE` (`Copyright (c) 2026 Trishud Enterprises`), redacted internal doc IP mention, reset initial commit author to `Indu Mahto <admin@trishud.com>`, created public repo `Trishud/trishud-packet-decoder` via `trishuddev`, created Cloudflare Pages project `trishud-packet-decoder`, deployed Phase 1 (`8dc1628c.trishud-packet-decoder.pages.dev`), and attached `decoder.trishud.com` CNAME + custom domain.
- **Phase 2 Decoders (5 new, 11 total):** Added pure-TS decoders for `jt808` (2013/2019 + TLV extras), `concoxv5` (4G `0xA0`/`0xA1`/`0xA4`/`0x94`), `ruptela` (`0x01`/`0x44` + `crc16Kermit`), `wialonips` (v1.1/v2.0 ASCII + CRC-16/IBM), and `jimi` (`0x2C` LBS+WiFi / `0x27` / `0x70`). Split `SAMPLE_PACKETS` into `src/lib/samples.ts` so every module stays `≤ 389 LOC`.
- **Phase 2 Mini-Tools (2 new, 7 total):** Added `jt808-escape` (`0x7E`/`0x7D` escaper/unescaper + diff table + BCC check) and `command-builder` (GT06 `0x80`, Teltonika Codec 12, JT808 `0x8300`), added CRC-16/KERMIT row to checksum calculator, and extended `frame-splitter` to split Ruptela & JT808 streams.
- **Verification:** `npm test` (14/14 passing, including all 16 bundled samples and command round-trip decode checks), `npm run typecheck` (0 errors, 0 warnings), `npm run build` (19 static pages in 345ms).

## 2026-12-31 — Phase 1 MVP Scaffold & Local Build
- **What:** Created standalone Astro 7 + React 19 + TypeScript static app (`~/Work/trishud-packet-decoder`) implementing 6 browser-local byte-span protocol decoders (`ais140`, `gt06`, `teltonika`, `bms` [Daly/JBD/CAN], `jt701`, `jt709a`), interactive hex/ASCII byte-map highlighting (`ByteMapPanel.tsx`), `#p=` hash sharing, 5 telematics mini-tools (`checksum`, `ack-builder`, `hex-inspector`, `frame-splitter`, `coords`), and 12 static SEO routes.
- **Verification:** `npm test` (10/10 passing, including checksum validation on all bundled samples), `npm run typecheck` (0 errors, 0 warnings), `npm run build` (12 static pages in ~290ms), and live `agent-browser` check at `1366×768` (`scrollWidth === innerWidth === 1366`, zero console errors, BMS cell chart + Frame Splitter verified). Fixed nav underline clipping inside `.nav-scroll` (`inset: auto 8px 0`) and split `ByteMapPanel.tsx` so every component is `≤ 389 LOC`.
- **Security/Hygiene:** Pure TS client-side parsers with zero hardcoded production IPs, neutral `ais140_diag` naming, and Trishud public identity (`Indu Mahto`, `admin@trishud.com`) applied.
- **Next:** Pending decision on GitHub visibility (Public MIT vs Private), creating `Trishud/trishud-packet-decoder` remote, and deploying to `decoder.trishud.com` via Cloudflare Pages.
