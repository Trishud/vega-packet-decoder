import { cleanHex } from "../bytes";
import { decodePacket } from "../registry";
import type { ProtocolId } from "../types";
import { haversineKmAndBearing } from "./coords";
import { splitTcpHexStream } from "./splitter";

export interface LogRecord {
  index: number;
  lineNo: number;
  protocol: ProtocolId | "unknown";
  packetType: string;
  imei?: string;
  checksumValid?: boolean;
  lat?: number;
  lon?: number;
  speedKmh?: number;
  timestamp?: string;
  anomaly?: string;
  summary: string;
  raw: string;
}

export interface LogStats {
  total: number;
  crcValid: number;
  crcInvalid: number;
  crcNone: number;
  gpsPoints: number;
  zeroCoords: number;
  jumpWarnings: number;
  imeis: string[];
  byProtocol: Array<{ protocol: string; count: number }>;
}

export interface LogAnalysisResult {
  records: LogRecord[];
  stats: LogStats;
  elapsedMs: number;
  truncated: boolean;
}

const MAX_RECORDS = 5000;

function extractCandidates(line: string): Array<{ raw: string; isHexStream?: boolean }> {
  const trimmed = line.trim();
  if (!trimmed) return [];

  // AIS-140 ASCII ($...*XX)
  const ais = trimmed.match(/\$[A-Z0-9,.\-_/:; ]+\*[0-9A-Fa-f]{2}/);
  if (ais) return [{ raw: ais[0] }];

  // Wialon IPS (#TYPE#...)
  const wialon = trimmed.match(/#[A-Z]{1,3}#[^\r\n]+/);
  if (wialon) return [{ raw: wialon[0] }];

  // JT701 ASCII ((...))
  const jtAscii = trimmed.match(/\([A-Za-z0-9,.\-_: ]+\)/);
  if (jtAscii && jtAscii[0].includes(",")) return [{ raw: jtAscii[0] }];

  // CAN frame (ID#HEX)
  const can = trimmed.match(/\b([0-9A-Fa-f]{1,8}#[0-9A-Fa-f]{4,})\b/);
  if (can) return [{ raw: can[1] }];

  // Find longest hex-like token on the line (supports Traccar/tcpdump prefixed lines)
  const cleanedDirect = cleanHex(trimmed);
  if (cleanedDirect.length >= 12 && cleanedDirect.length % 2 === 0 && /^[0-9A-Fa-f]+$/.test(cleanedDirect)) {
    return [{ raw: cleanedDirect, isHexStream: true }];
  }

  const hexMatches = trimmed.match(/(?:[0-9A-Fa-f]{2}[\s:-]?){6,}/g);
  if (hexMatches && hexMatches.length > 0) {
    const longest = hexMatches.reduce((a, b) => (b.length > a.length ? b : a));
    const ch = cleanHex(longest);
    if (ch.length >= 12 && ch.length % 2 === 0) {
      return [{ raw: ch, isHexStream: true }];
    }
  }
  return [];
}

export function analyzeLogText(text: string): LogAnalysisResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const lines = text.split(/\r?\n/);
  const records: LogRecord[] = [];
  const protoCounts = new Map<string, number>();
  const imeiSet = new Set<string>();
  const lastPointByKey = new Map<string, { lat: number; lon: number; tsMs?: number }>();

  let crcValid = 0;
  let crcInvalid = 0;
  let crcNone = 0;
  let gpsPoints = 0;
  let zeroCoords = 0;
  let jumpWarnings = 0;
  let truncated = false;

  const pushDecoded = (raw: string, lineNo: number, hint?: ProtocolId) => {
    if (records.length >= MAX_RECORDS) {
      truncated = true;
      return;
    }
    const dec = hint ? decodePacket(raw, hint) : decodePacket(raw);
    if (!dec.ok) return;
    const p = dec.packet;
    const rec: LogRecord = {
      index: records.length + 1,
      lineNo,
      protocol: p.protocol,
      packetType: p.packetType,
      imei: p.imei,
      checksumValid: p.checksum?.valid,
      lat: p.location?.lat,
      lon: p.location?.lon,
      speedKmh: p.location?.speedKmh,
      timestamp: p.location?.timestamp,
      summary: p.summary,
      raw,
    };

    if (p.imei) imeiSet.add(p.imei);
    protoCounts.set(p.protocol, (protoCounts.get(p.protocol) ?? 0) + 1);

    if (p.checksum?.valid === true) crcValid++;
    else if (p.checksum?.valid === false) crcInvalid++;
    else crcNone++;

    if (p.location && Number.isFinite(p.location.lat) && Number.isFinite(p.location.lon)) {
      if (Math.abs(p.location.lat) < 0.0001 && Math.abs(p.location.lon) < 0.0001) {
        zeroCoords++;
        rec.anomaly = "Zero coordinate (0, 0)";
      } else {
        gpsPoints++;
        const key = p.imei ?? p.protocol;
        const tsMs = p.location.timestamp ? Date.parse(p.location.timestamp) : undefined;
        const prev = lastPointByKey.get(key);
        if (prev && tsMs && prev.tsMs && tsMs > prev.tsMs) {
          const dtHours = (tsMs - prev.tsMs) / 3_600_000;
          const distKm = haversineKmAndBearing(prev.lat, prev.lon, p.location.lat, p.location.lon).distanceKm;
          if (dtHours > 0 && distKm > 0.5 && distKm / dtHours > 180) {
            jumpWarnings++;
            rec.anomaly = `GPS jump (${Math.round(distKm / dtHours)} km/h implied)`;
          }
        }
        lastPointByKey.set(key, { lat: p.location.lat, lon: p.location.lon, tsMs: Number.isFinite(tsMs) ? tsMs : undefined });
      }
    }

    records.push(rec);
  };

  for (let i = 0; i < lines.length; i++) {
    if (records.length >= MAX_RECORDS) {
      truncated = true;
      break;
    }
    const cands = extractCandidates(lines[i]);
    for (const c of cands) {
      if (c.isHexStream) {
        const split = splitTcpHexStream(c.raw);
        if (split.ok && split.frames.length > 0) {
          for (const f of split.frames) {
            pushDecoded(f.hex.replace(/\s+/g, ""), i + 1, f.protocol === "unknown" ? undefined : f.protocol);
          }
          continue;
        }
      }
      pushDecoded(c.raw, i + 1);
    }
  }

  const byProtocol = Array.from(protoCounts.entries())
    .map(([protocol, count]) => ({ protocol, count }))
    .sort((a, b) => b.count - a.count);

  const elapsedMs = Math.round(((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0) * 10) / 10;

  return {
    records,
    stats: {
      total: records.length,
      crcValid,
      crcInvalid,
      crcNone,
      gpsPoints,
      zeroCoords,
      jumpWarnings,
      imeis: Array.from(imeiSet).sort(),
      byProtocol,
    },
    elapsedMs,
    truncated,
  };
}

export function recordsToCsv(records: LogRecord[]): string {
  const esc = (v: string | number | boolean | undefined) => {
    const s = v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = "index,line,protocol,packet_type,imei,crc_valid,lat,lon,speed_kmh,timestamp,anomaly,raw";
  const rows = records.map((r) =>
    [r.index, r.lineNo, r.protocol, r.packetType, r.imei, r.checksumValid, r.lat, r.lon, r.speedKmh, r.timestamp, r.anomaly, r.raw]
      .map(esc)
      .join(","),
  );
  return [header, ...rows].join("\n");
}
