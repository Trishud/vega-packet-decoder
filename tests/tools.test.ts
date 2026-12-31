import { describe, expect, it } from "vitest";
import { buildGt06Ack, buildJt808Ack, buildTeltonikaAck, buildWialonAck } from "../src/lib/tools/ack";
import { computeAllChecksums } from "../src/lib/tools/checksum";
import { convertCoords, haversineKmAndBearing } from "../src/lib/tools/coords";
import { inspectHexBytes } from "../src/lib/tools/inspector";
import { splitTcpHexStream } from "../src/lib/tools/splitter";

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
});
