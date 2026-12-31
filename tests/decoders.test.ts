import { describe, expect, it } from "vitest";
import { computeAis140Xor, hexToBytes, jbdChecksum16, sum8, crc16Modbus, bytesToHex } from "../src/lib/bytes";
import { decodePacket, detectProtocol, SAMPLE_PACKETS } from "../src/lib/registry";

describe("protocol auto-detection and decoders", () => {
  it("decodes GT06 login, heartbeat, and location with valid CRC-ITU", () => {
    const login = decodePacket("78780d0103551721017896990f45f68d0d0a");
    expect(login.ok).toBe(true);
    if (login.ok) {
      expect(login.packet.protocol).toBe("gt06");
      expect(login.packet.packetType).toBe("login");
      expect(login.packet.imei).toBe("355172101789699");
      expect(login.packet.checksum?.valid).toBe(true);
      expect(login.packet.expectedAck?.hex).toBeDefined();
    }

    const hb = decodePacket("78780a13440604000204279e800d0a");
    expect(hb.ok).toBe(true);
    if (hb.ok) {
      expect(hb.packet.checksum?.valid).toBe(true);
      expect(hb.packet.packetType).toBe("heartbeat");
    }

    const loc = decodePacket("787826221a080f053228cf025903b00964b04a2e1541019533536700a79c0100000013544007b317b60d0a");
    expect(loc.ok).toBe(true);
    if (loc.ok) {
      expect(loc.packet.location?.lat).toBeGreaterThan(20);
      expect(loc.packet.location?.lon).toBeGreaterThan(80);
      expect(loc.packet.checksum?.valid).toBe(true);
    }
  });

  it("decodes Teltonika IMEI handshake and Codec 8 frame", () => {
    const imei = decodePacket("000f333536333037303432343431303133");
    expect(imei.ok).toBe(true);
    if (imei.ok) {
      expect(imei.packet.protocol).toBe("teltonika");
      expect(imei.packet.imei).toBe("356307042441013");
      expect(imei.packet.expectedAck?.hex).toBe("01");
    }

    const c8 = decodePacket("000000000000003608010000016b40d8ea30010000000000000000000000000000000105021503010101425e0f01f10000601a014e0000000000000000010000c7cf");
    expect(c8.ok).toBe(true);
    if (c8.ok) {
      expect(c8.packet.protocol).toBe("teltonika");
      expect(c8.packet.checksum?.valid).toBe(true);
      expect(c8.packet.expectedAck?.hex).toBe("00 00 00 01");
    }
  });

  it("decodes AIS-140 PVT and LGN frames with exact XOR checksum", () => {
    const pvtBody = "PVT,DEMO,V1.1.1,NR,01,L,860000000000001,0000,1,15082026,055043,22.817493,N,88.246110,E,42.5,142.42,14,3.6,1.3,0.6,AIRTEL,1,1,12.5,3.9,0,C,24,404,31,107B,FEA7,0,0,0,0,0000,00,12345,0,0,0,0,0,0,0,0,0";
    const pvtChk = computeAis140Xor(`$${pvtBody}*`).expectedHex;
    const pvt = decodePacket(`$${pvtBody}*${pvtChk}`);
    expect(pvt.ok).toBe(true);
    if (pvt.ok) {
      expect(pvt.packet.checksum?.valid).toBe(true);
      expect(pvt.packet.location?.lat).toBeCloseTo(22.817493, 5);
      expect(pvt.packet.location?.lon).toBeCloseTo(88.24611, 5);
    }

    const lgnBody = "LGN,DEMO,0000,860000000000001,2.1.7,AIS140,19.0286255,N,72.8880692,E";
    const lgnChk = computeAis140Xor(`$${lgnBody}*`).expectedHex;
    const lgn = decodePacket(`$${lgnBody}*${lgnChk}`);
    expect(lgn.ok).toBe(true);
    if (lgn.ok) {
      expect(lgn.packet.checksum?.valid).toBe(true);
      expect(lgn.packet.packetType).toBe("login");
    }
  });

  it("decodes Daly 0x90, JBD 0x04, and CAN 0x100 BMS frames", () => {
    const dalyBase = hexToBytes("A50190080214021475940352");
    const daly = decodePacket(bytesToHex([...dalyBase, sum8(dalyBase)]));
    expect(daly.ok).toBe(true);
    if (daly.ok) {
      expect(daly.packet.checksum?.valid).toBe(true);
      expect(daly.packet.bms?.packVoltageV).toBeCloseTo(53.2, 1);
      expect(daly.packet.bms?.socPct).toBeCloseTo(85.0, 1);
    }

    const jbdInner = hexToBytes("DD0400080D160D190D150D1A");
    const jbdChk = jbdChecksum16(jbdInner, 2, jbdInner.length);
    const jbd = decodePacket(bytesToHex([...jbdInner, jbdChk >> 8, jbdChk & 0xff, 0x77]));
    expect(jbd.ok).toBe(true);
    if (jbd.ok) {
      expect(jbd.packet.checksum?.valid).toBe(true);
      expect(jbd.packet.bms?.cellsMv).toEqual([3350, 3353, 3349, 3354]);
      expect(jbd.packet.bms?.cellDiffMv).toBe(5);
    }

    const canPayload = hexToBytes("1388FF9C0BB8");
    const canCrc = crc16Modbus(canPayload);
    const can = decodePacket(`100#${bytesToHex([...canPayload, canCrc >> 8, canCrc & 0xff])}`);
    expect(can.ok).toBe(true);
    if (can.ok) {
      expect(can.packet.checksum?.valid).toBe(true);
      expect(can.packet.bms?.packVoltageV).toBeCloseTo(50.0, 1);
    }
  });

  it("decodes JT701 ASCII and JT709A escaped frames", () => {
    expect(detectProtocol("(8010101998,P01,V1)")).toBe("jt701");
    const jt701 = decodePacket("(8010101998,P01,V1)");
    expect(jt701.ok).toBe(true);

    const jt709a = decodePacket("7E00020000012345678901007D02F47E");
    expect(jt709a.ok).toBe(true);
    if (jt709a.ok) {
      expect(jt709a.packet.protocol).toBe("jt709a");
      expect(jt709a.packet.packetType).toBe("heartbeat");
      expect(jt709a.packet.expectedAck?.hex).toBeDefined();
    }
  });

  it("ensures all bundled SAMPLE_PACKETS decode cleanly", () => {
    for (const s of SAMPLE_PACKETS) {
      const res = decodePacket(s.input, s.protocol);
      expect(res.ok, `${s.id} failed to decode`).toBe(true);
      if (res.ok && res.packet.checksum) {
        expect(res.packet.checksum.valid, `${s.id} has invalid checksum: got ${res.packet.checksum.actual} want ${res.packet.checksum.expected}`).toBe(true);
      }
    }
  });
});
