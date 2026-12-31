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

  it("decodes Phase 2 protocols (JT808, Concox V5, Ruptela, Wialon IPS, Jimi)", () => {
    const jt808 = decodePacket("7E020000280138001234560005000000000000000301B49D33049A1DBD00D8021C00B426081510203001040000303930011C31010C147E");
    expect(jt808.ok).toBe(true);
    if (jt808.ok) {
      expect(jt808.packet.protocol).toBe("jt808");
      expect(jt808.packet.checksum?.valid).toBe(true);
      expect(jt808.packet.location?.lat).toBeCloseTo(28.613939, 5);
      expect(jt808.packet.location?.satellites).toBe(12);
      expect(jt808.packet.expectedAck?.hex?.startsWith("7E 80 01")).toBe(true);
    }

    const v5 = decodePacket("787825A01A080F061E2DCB026BF9EB097AFCA32D145F01941F0000107B00FEA7120100000007B3E40D0A");
    expect(v5.ok).toBe(true);
    if (v5.ok) {
      expect(v5.packet.protocol).toBe("concoxv5");
      expect(v5.packet.checksum?.valid).toBe(true);
      expect(v5.packet.location?.lat).toBeCloseTo(22.572646, 4);
      expect(v5.packet.fields.some((f) => f.key === "cellId")).toBe(true);
    }

    const rup = decodePacket("001E0100016A80076800002B7036740B5EC7C4008C69780D003E09050000000037DE");
    expect(rup.ok).toBe(true);
    if (rup.ok) {
      expect(rup.packet.protocol).toBe("ruptela");
      expect(rup.packet.checksum?.valid).toBe(true);
      expect(rup.packet.location?.lat).toBeCloseTo(19.07609, 5);
      expect(rup.packet.expectedAck?.hex).toBeDefined();
    }

    const wialon = decodePacket("#D#150826;063045;2234.3588;N;08821.8337;E;48;120;14;11;0.9;1;0;12.4;;temp:2:26.5;0715");
    expect(wialon.ok).toBe(true);
    if (wialon.ok) {
      expect(wialon.packet.protocol).toBe("wialonips");
      expect(wialon.packet.checksum?.valid).toBe(true);
      expect(wialon.packet.location?.lat).toBeCloseTo(22.572647, 4);
      expect(wialon.packet.expectedAck?.ascii).toContain("#AD#1");
    }

    const jimi = decodePacket("78782A2C1A080F070F0A01942D02107B01234548107C0123495102AABBCC11223340DDEEFF4455664B00034EA60D0A");
    expect(jimi.ok).toBe(true);
    if (jimi.ok) {
      expect(jimi.packet.protocol).toBe("jimi");
      expect(jimi.packet.checksum?.valid).toBe(true);
      expect(jimi.packet.fields.filter((f) => f.key.startsWith("wifi_")).length).toBe(2);
    }
  });

  it("decodes Phase 3 protocols: elitech, eview, kingwo, topin, vmob", () => {
    const elitech = decodePacket("55000000000000ffffffff55001d68001a0000001d680000000f001602501603300000150a1a0b310c4816eb45");
    expect(elitech.ok).toBe(true);
    if (elitech.ok) {
      expect(elitech.packet.protocol).toBe("elitech");
      expect(elitech.packet.summary).toContain("22.8°C");
      expect(elitech.packet.summary).toContain("48.03% RH");
    }

    const eview = decodePacket("AB102E0036D02A00011001383630303030303030303030303031162030CC5F0D5002FB432D00AF0020000000000000000B041455D00F");
    expect(eview.ok).toBe(true);
    if (eview.ok) {
      expect(eview.packet.protocol).toBe("eview");
      expect(eview.packet.checksum?.valid).toBe(true);
      expect(eview.packet.imei).toBe("860000000000001");
      expect(eview.packet.location?.lat).toBeCloseTo(22.4382, 4);
      expect(eview.packet.location?.satellites).toBe(11);
      expect(eview.packet.expectedAck?.hex).toBeDefined();
    }

    const kingwo = decodePacket("*HQ,860000000000001,V1,123045,A,2627.3392,N,08501.1931,E,10.5,180,150826#");
    expect(kingwo.ok).toBe(true);
    if (kingwo.ok) {
      expect(kingwo.packet.protocol).toBe("kingwo");
      expect(kingwo.packet.imei).toBe("860000000000001");
      expect(kingwo.packet.location?.lat).toBeCloseTo(26.455653, 4);
      expect(kingwo.packet.expectedAck?.ascii).toBe("*HQ,860000000000001,YV1#");
    }

    const kingwoCompact = decodePacket("*HQ860000000000001,BA&A1324062627339208501193160016060826&B0000000000&R2621&V0251#");
    expect(kingwoCompact.ok).toBe(true);
    if (kingwoCompact.ok) {
      expect(kingwoCompact.packet.protocol).toBe("kingwo");
      expect(kingwoCompact.packet.location?.lat).toBeCloseTo(26.455653, 4);
      expect(kingwoCompact.packet.location?.satellites).toBe(21);
    }

    const topin = decodePacket("787817101A080F0A1E2DCA020BF0C207D1A367107824000000000D0A");
    expect(topin.ok).toBe(true);
    if (topin.ok) {
      expect(topin.packet.protocol).toBe("topin");
      expect(topin.packet.location?.lat).toBeCloseTo(19.07609, 4);
      expect(topin.packet.location?.speedKmh).toBe(36);
      expect(topin.packet.expectedAck?.hex).toBeDefined();
    }

    const vmob = decodePacket('VM{"t":"P","lat":28.614,"lon":77.2091,"spd":32.5,"hdg":120,"bat":88}');
    expect(vmob.ok).toBe(true);
    if (vmob.ok) {
      expect(vmob.packet.protocol).toBe("vmob");
      expect(vmob.packet.location?.lat).toBeCloseTo(28.614, 4);
      expect(vmob.packet.location?.speedKmh).toBe(32.5);
    }
  });

  it("decodes global expansion protocols: queclink, tk103, meitrack", () => {
    const qc = decodePacket("+RESP:GTFRI,060100,860000000000001,GV300,0,10,1,1,42.5,180,215.0,77.209021,28.613939,20260815102030,0404,0010,107B,FEA7,00,12345.6,12:34:56,100,20260815102031,0042$");
    expect(qc.ok).toBe(true);
    if (qc.ok) {
      expect(qc.packet.protocol).toBe("queclink");
      expect(qc.packet.location?.lat).toBeCloseTo(28.613939, 5);
      expect(qc.packet.expectedAck?.ascii).toBe("+SACK:GTFRI,060100,0042$");
    }

    const tk = decodePacket("imei:860000000000001,tracker,260815102030,,F,102030.000,A,2836.8363,N,07712.5413,E,18.5,120;");
    expect(tk.ok).toBe(true);
    if (tk.ok) {
      expect(tk.packet.protocol).toBe("tk103");
      expect(tk.packet.imei).toBe("860000000000001");
      expect(tk.packet.location?.lat).toBeCloseTo(28.613938, 4);
    }

    const tkLogin = decodePacket("##,imei:860000000000001,A;");
    expect(tkLogin.ok && tkLogin.packet.protocol === "tk103" && tkLogin.packet.expectedAck?.ascii === "LOAD").toBe(true);

    const mt = decodePacket("$$A86,860000000000001,AAA,35,28.613939,77.209021,260815102030,A,11,24,48,180,0.9,215,123456*02");
    expect(mt.ok).toBe(true);
    if (mt.ok) {
      expect(mt.packet.protocol).toBe("meitrack");
      expect(mt.packet.checksum?.valid).toBe(true);
      expect(mt.packet.location?.satellites).toBe(11);
    }
  });

  it("ensures all bundled SAMPLE_PACKETS auto-detect and decode cleanly", () => {
    for (const s of SAMPLE_PACKETS) {
      const res = decodePacket(s.input, s.protocol);
      expect(res.ok, `${s.id} failed to decode`).toBe(true);
      if (res.ok && res.packet.checksum) {
        expect(res.packet.checksum.valid, `${s.id} has invalid checksum: got ${res.packet.checksum.actual} want ${res.packet.checksum.expected}`).toBe(true);
      }
      const auto = decodePacket(s.input, "auto");
      expect(auto.ok, `${s.id} failed auto-detect`).toBe(true);
      if (auto.ok) {
        expect(auto.packet.protocol, `${s.id} auto-detected wrong protocol`).toBe(s.protocol);
      }
    }
  });
});
