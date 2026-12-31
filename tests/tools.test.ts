import { describe, expect, it } from "vitest";
import { buildGt06Ack, buildJt808Ack, buildTeltonikaAck, buildWialonAck } from "../src/lib/tools/ack";
import { computeAllChecksums, fixChecksumFrame } from "../src/lib/tools/checksum";
import { buildAis140Command, buildGt06Command, buildJt808TextCommand, buildTeltonikaCodec12 } from "../src/lib/tools/commandBuilder";
import { convertCoords, haversineKmAndBearing } from "../src/lib/tools/coords";
import { diffPackets } from "../src/lib/tools/diff";
import { DEFAULT_ENCODER_INPUT, encodePacket } from "../src/lib/tools/encoder";
import { analyzeForensics } from "../src/lib/tools/forensics";
import { analyzeLogText, recordsToCsv } from "../src/lib/tools/logAnalyzer";
import { inspectHexBytes } from "../src/lib/tools/inspector";
import { runJt808Escape } from "../src/lib/tools/jt808Escape";
import { splitTcpHexStream } from "../src/lib/tools/splitter";
import { decodePacket } from "../src/lib/registry";

describe("mini-tools", () => {
  it("computes checksums for hex and ASCII inputs", () => {
    const hexRes = computeAllChecksums("0D 01 03 55 17 21 01 78 96 99 0F 45", "hex");
    expect(hexRes.ok).toBe(true);
    if (hexRes.ok) {
      expect(hexRes.rows.find((r) => r.id === "crc16_itu")?.value).toBe("0xF68D");
    }
    const asciiRes = computeAllChecksums("$GPGGA,123519*00", "ascii");
    expect(asciiRes.ok).toBe(true);
  });

  it("builds valid GT06, Teltonika, JT808, and Wialon ACKs", () => {
    expect(buildGt06Ack("26", 0x04aa).replace(/\s+/g, "")).toBe("7878052604AA2A5B0D0A");
    expect(buildTeltonikaAck("records", 3)).toBe("00 00 00 03");
    expect(buildTeltonikaAck("imei_accept")).toBe("01");
    expect(buildJt808Ack("012345678901", 1, "0002").startsWith("7E 80 01")).toBe(true);
    expect(buildWialonAck("login")).toContain("#AL#1");
  });

  it("inspects hex bytes, timestamps, and splits TCP streams", () => {
    const insp = inspectHexBytes("26 08 15 10 20 30");
    expect(insp.ok).toBe(true);
    if (insp.ok) {
      expect(insp.data.bcdTimestamp).toBe("2026-08-15T10:20:30Z");
    }

    const split = splitTcpHexStream("78780d0103551721017896990f45f68d0d0a78780a13440604000204279e800d0a");
    expect(split.ok).toBe(true);
    if (split.ok) {
      expect(split.frames.length).toBe(2);
      expect(split.frames[0].checksumValid).toBe(true);
      expect(split.frames[1].checksumValid).toBe(true);
    }
  });

  it("converts coordinates and computes Haversine distance", () => {
    const c = convertCoords(28.613939, 77.209021);
    expect(c.dd).toBe("28.613939, 77.209021");
    expect(c.ddm).toContain("N");
    expect(c.dms).toContain("E");
    const d = haversineKmAndBearing(28.613939, 77.209021, 19.07609, 72.877426);
    expect(d.distanceKm).toBeGreaterThan(1100);
    expect(d.distanceKm).toBeLessThan(1200);
  });

  it("escapes/unescapes JT808 frames and checks BCC", () => {
    const unesc = runJt808Escape("7E 00 02 00 00 01 23 45 67 89 01 00 7D 02 F4 7E", "unescape", true);
    expect(unesc.ok).toBe(true);
    if (unesc.ok) {
      expect(unesc.replacements.length).toBe(1);
      expect(unesc.outputHex).toContain("00 7E F4");
      const esc = runJt808Escape(unesc.outputHex, "escape", true);
      expect(esc.ok).toBe(true);
      if (esc.ok) expect(esc.outputHex).toContain("00 7D 02 F4");
    }
  });

  it("builds valid downlink commands that decode back cleanly", () => {
    const gt = buildGt06Command("RELAY,1#", 7);
    const gtDec = decodePacket(gt.hex, "gt06");
    expect(gtDec.ok).toBe(true);
    if (gtDec.ok) expect(gtDec.packet.checksum?.valid).toBe(true);

    const telto = buildTeltonikaCodec12("getinfo");
    const teltoDec = decodePacket(telto.hex, "teltonika");
    expect(teltoDec.ok).toBe(true);
    if (teltoDec.ok) expect(teltoDec.packet.checksum?.valid).toBe(true);

    const jt = buildJt808TextCommand("012345678901", "PING", 3);
    const jtDec = decodePacket(jt.hex, "jt808");
    expect(jtDec.ok).toBe(true);
    if (jtDec.ok) {
      expect(jtDec.packet.checksum?.valid).toBe(true);
      expect(jtDec.packet.packetType).toBe("text_info_dispatch");
    }
  });

  it("splits mixed GT06 + Ruptela + JT808 TCP streams", () => {
    const stream =
      "78780d0103551721017896990f45f68d0d0a" +
      "001E0100016A80076800002B7036740B5EC7C4008C69780D003E09050000000037DE" +
      "7E020000280138001234560005000000000000000301B49D33049A1DBD00D8021C00B426081510203001040000303930011C31010C147E";
    const split = splitTcpHexStream(stream);
    expect(split.ok).toBe(true);
    if (split.ok) {
      expect(split.frames.map((f) => f.protocol)).toEqual(["gt06", "ruptela", "jt808"]);
      expect(split.frames.every((f) => f.checksumValid)).toBe(true);
    }
  });

  it("diffs two packets at both byte and field levels", () => {
    const res = diffPackets(
      "78780a13440604000204279e800d0a",
      "78780a13460503000204286d6d0d0a",
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.mode).toBe("hex");
      expect(res.changedByteCount).toBeGreaterThan(0);
      expect(res.fieldDiffs.some((f) => f.key === "voltageLevel" && f.status === "changed")).toBe(true);
      const changed = res.byteDiffs.filter((c) => c.status === "changed");
      expect(changed.length).toBeGreaterThan(0);
      expect(changed.every((c) => c.flippedBits.length > 0)).toBe(true);
    }
  });

  it("analyzes mixed multi-protocol logs and exports CSV", () => {
    const sample = [
      "2026-08-15 05:50:43 INFO 78780d0103551721017896990f45f68d0d0a",
      "2026-08-15 05:51:00 INFO $PVT,DEMO,V1.1.1,NR,01,L,860000000000001,0000,1,15082026,055043,22.817493,N,88.246110,E,42.5,142.42,14,3.6,1.3,0.6,AIRTEL,1,1,12.5,3.9,0,C,24,404,31,107B,FEA7,0,0,0,0,0000,00,12345,0,0,0,0,0,0,0,0,0*3B",
      "2026-08-15 05:52:00 INFO 001E0100016A80076800002B7036740B5EC7C4008C69780D003E09050000000037DE",
      "2026-08-15 05:53:00 INFO #D#150826;063045;2234.3588;N;08821.8337;E;48;120;14;11;0.9;1;0;12.4;;temp:2:26.5;0715",
    ].join("\n");
    const out = analyzeLogText(sample);
    expect(out.stats.total).toBe(4);
    expect(out.stats.crcValid).toBe(4);
    expect(out.stats.gpsPoints).toBe(3);
    const csv = recordsToCsv(out.records);
    expect(csv.split("\n").length).toBe(5);
  });

  it("round-trips all encoded packets through decodePacket with valid checksums", () => {
    for (const proto of ["gt06", "ais140", "jt808", "teltonika", "bms"] as const) {
      const enc = encodePacket(proto, DEFAULT_ENCODER_INPUT);
      const dec = decodePacket(enc.output, enc.protocol);
      expect(dec.ok, `${proto} decode failed`).toBe(true);
      if (dec.ok) {
        expect(dec.packet.checksum?.valid, `${proto} checksum invalid`).toBe(true);
        if (proto === "bms") {
          expect(dec.packet.bms?.packVoltageV).toBeCloseTo(DEFAULT_ENCODER_INPUT.packVoltageV, 1);
          expect(dec.packet.bms?.socPct).toBeCloseTo(DEFAULT_ENCODER_INPUT.socPct, 1);
        } else {
          expect(dec.packet.location?.lat).toBeCloseTo(DEFAULT_ENCODER_INPUT.lat, 4);
          expect(dec.packet.location?.lon).toBeCloseTo(DEFAULT_ENCODER_INPUT.lon, 4);
        }
      }
    }
  });

  it("identifies static/counter columns and brute-forces GT06 CRC-ITU", () => {
    const res = analyzeForensics(
      "78780a13440604000204279e800d0a\n78780a13460503000204286d6d0d0a",
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.columns[0].kind).toBe("static");
      expect(res.columns[10].kind).toBe("counter");
      expect(res.checksumHits.some((h) => h.algorithm === "CRC-ITU (X.25)" && h.rangeStart === 2 && h.trailerOffsetFromTail === 4)).toBe(true);
    }
  });

  it("repairs broken checksums across GT06, AIS-140, JT808, Eview & Daly BMS", () => {
    const gtFixed = fixChecksumFrame("78780d0103551721017896990f4500000d0a", "hex");
    expect(gtFixed.ok).toBe(true);
    if (gtFixed.ok) {
      expect(gtFixed.result.changed).toBe(true);
      expect(gtFixed.result.newChecksum).toBe("0xF68D");
    }

    const aisFixed = fixChecksumFrame("$LGN,DEMO,0000,860000000000001,2.1.7,AIS140,19.0286255,N,72.8880692,E*FF", "ascii");
    expect(aisFixed.ok).toBe(true);
    if (aisFixed.ok) {
      expect(aisFixed.result.changed).toBe(true);
      expect(aisFixed.result.newChecksum).toBe("*02");
    }

    const eviewFixed = fixChecksumFrame("AB102E0000002A00011001383630303030303030303030303031162030CC5F0D5002FB432D00AF0020000000000000000B041455D00F", "hex");
    expect(eviewFixed.ok).toBe(true);
    if (eviewFixed.ok) {
      expect(eviewFixed.result.changed).toBe(true);
      expect(eviewFixed.result.newChecksum).toBe("0xD036");
    }

    const dalyFixed = fixChecksumFrame("A5019008021402147594035200", "hex");
    expect(dalyFixed.ok).toBe(true);
    if (dalyFixed.ok) {
      expect(dalyFixed.result.changed).toBe(true);
      expect(dalyFixed.result.newChecksum).toBe("0xC8");
    }

    const aisCmd = buildAis140Command("SET,IP,YOUR_HOST:5179", "telemetry.example.org:5179");
    expect(aisCmd.hex.startsWith("$CMD,SET,IP,telemetry.example.org:5179*")).toBe(true);
    const chk = fixChecksumFrame(aisCmd.hex, "ascii");
    expect(chk.ok && !chk.result.changed).toBe(true);
  });
});
