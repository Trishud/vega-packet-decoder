import {
  bytesToAscii,
  bytesToHex,
  crc16Modbus,
  hex2,
  hex4,
  hexToBytes,
  jbdChecksum16,
  readI16BE,
  readU16BE,
  readU32BE,
  sum8,
} from "../bytes";
import type { BmsCellData, DecodedField, DecodeOutcome } from "../types";

function decodeDaly(b: Uint8Array): DecodeOutcome {
  if (b.length !== 13 || b[0] !== 0xa5 || b[3] !== 0x08) {
    return { ok: false, protocol: "bms", error: `Daly frame must be 13 bytes starting with A5 and len 08 (got ${b.length} bytes).` };
  }
  const expected = sum8(b, 0, 12);
  const actual = b[12];
  const valid = expected === actual;
  const cmd = b[2];
  const fields: DecodedField[] = [
    { key: "start", label: "Start Byte", value: "0xA5", start: 0, end: 1, raw: "A5", category: "framing" },
    { key: "addr", label: "Address", value: `0x${hex2(b[1])}`, start: 1, end: 2, raw: hex2(b[1]), category: "header" },
    { key: "cmd", label: "Command ID", value: `0x${hex2(cmd)}`, start: 2, end: 3, raw: hex2(cmd), category: "header" },
    { key: "len", label: "Data Length", value: 8, unit: "bytes", start: 3, end: 4, raw: "08", category: "header" },
  ];
  const bms: BmsCellData = { cellsMv: [], tempsC: [] };
  let packetType = `daly_0x${hex2(cmd)}`;

  if (cmd === 0x90) {
    packetType = "daly_pack_soc";
    bms.packVoltageV = Number((readU16BE(b, 4) * 0.1).toFixed(2));
    bms.currentA = Number(((readU16BE(b, 8) - 30000) * 0.1).toFixed(2));
    bms.socPct = Number((readU16BE(b, 10) * 0.1).toFixed(1));
    fields.push({ key: "packV", label: "Pack Voltage", value: bms.packVoltageV, unit: "V", start: 4, end: 6, raw: bytesToHex(b.slice(4, 6), " "), category: "battery" });
    fields.push({ key: "acqV", label: "Acquisition Voltage", value: Number((readU16BE(b, 6) * 0.1).toFixed(2)), unit: "V", start: 6, end: 8, raw: bytesToHex(b.slice(6, 8), " "), category: "battery" });
    fields.push({ key: "current", label: "Current", value: bms.currentA, unit: "A", start: 8, end: 10, raw: bytesToHex(b.slice(8, 10), " "), category: "battery", note: "Offset -30000, ×0.1A" });
    fields.push({ key: "soc", label: "State of Charge", value: bms.socPct, unit: "%", start: 10, end: 12, raw: bytesToHex(b.slice(10, 12), " "), category: "battery" });
  } else if (cmd === 0x91) {
    packetType = "daly_cell_minmax";
    bms.cellMaxMv = readU16BE(b, 4);
    bms.cellMinMv = readU16BE(b, 7);
    bms.cellDiffMv = bms.cellMaxMv - bms.cellMinMv;
    fields.push({ key: "maxCell", label: "Max Cell Voltage", value: bms.cellMaxMv, unit: "mV", start: 4, end: 6, raw: bytesToHex(b.slice(4, 6), " "), category: "battery" });
    fields.push({ key: "maxIdx", label: "Max Cell #", value: b[6], start: 6, end: 7, raw: hex2(b[6]), category: "battery" });
    fields.push({ key: "minCell", label: "Min Cell Voltage", value: bms.cellMinMv, unit: "mV", start: 7, end: 9, raw: bytesToHex(b.slice(7, 9), " "), category: "battery" });
    fields.push({ key: "minIdx", label: "Min Cell #", value: b[9], start: 9, end: 10, raw: hex2(b[9]), category: "battery" });
  } else if (cmd === 0x92) {
    packetType = "daly_temps";
    const tMax = b[4] - 40;
    const tMin = b[6] - 40;
    bms.tempsC = [tMax, tMin];
    fields.push({ key: "tMax", label: "Max Temp", value: tMax, unit: "°C", start: 4, end: 5, raw: hex2(b[4]), category: "battery", note: "Raw - 40" });
    fields.push({ key: "tMaxIdx", label: "Max Temp Sensor #", value: b[5], start: 5, end: 6, raw: hex2(b[5]), category: "battery" });
    fields.push({ key: "tMin", label: "Min Temp", value: tMin, unit: "°C", start: 6, end: 7, raw: hex2(b[6]), category: "battery", note: "Raw - 40" });
    fields.push({ key: "tMinIdx", label: "Min Temp Sensor #", value: b[7], start: 7, end: 8, raw: hex2(b[7]), category: "battery" });
  } else if (cmd === 0x93) {
    packetType = "daly_mos_status";
    bms.chgMos = b[5] !== 0;
    bms.dsgMos = b[6] !== 0;
    fields.push({ key: "state", label: "Pack State", value: b[4] === 1 ? "Charging" : b[4] === 2 ? "Discharging" : "Stationary", start: 4, end: 5, raw: hex2(b[4]), category: "status" });
    fields.push({ key: "chgMos", label: "Charge MOS", value: bms.chgMos, start: 5, end: 6, raw: hex2(b[5]), category: "status" });
    fields.push({ key: "dsgMos", label: "Discharge MOS", value: bms.dsgMos, start: 6, end: 7, raw: hex2(b[6]), category: "status" });
    fields.push({ key: "remMah", label: "Remaining Capacity", value: readU32BE(b, 8), unit: "mAh", start: 8, end: 12, raw: bytesToHex(b.slice(8, 12), " "), category: "battery" });
  } else if (cmd === 0x98) {
    packetType = "daly_faults";
    bms.protectionBits = readU32BE(b, 4);
    fields.push({ key: "faults", label: "Protection Fault Bits", value: `0x${bms.protectionBits.toString(16).toUpperCase().padStart(8, "0")}`, start: 4, end: 8, raw: bytesToHex(b.slice(4, 8), " "), category: "status" });
  } else {
    fields.push({ key: "data", label: "Payload", value: bytesToHex(b.slice(4, 12), " "), start: 4, end: 12, raw: bytesToHex(b.slice(4, 12), " "), category: "payload" });
  }

  fields.push({ key: "checksum", label: "8-bit Sum Checksum", value: `0x${hex2(actual)}`, start: 12, end: 13, raw: hex2(actual), category: "checksum", note: valid ? "Valid" : `Expected 0x${hex2(expected)}` });

  return {
    ok: true,
    packet: {
      protocol: "bms",
      protocolName: "EV BMS (Daly / JBD / CAN)",
      mode: "hex",
      packetType,
      variant: "Daly UART (0xA5)",
      summary: `Daly 0x${hex2(cmd)}${bms.packVoltageV !== undefined ? ` · ${bms.packVoltageV}V · SoC ${bms.socPct}%` : bms.cellDiffMv !== undefined ? ` · Δ${bms.cellDiffMv} mV` : ""}`,
      rawBytes: Array.from(b),
      rawText: bytesToHex(b, " "),
      checksum: { algorithm: "8-bit Additive Sum", expected: `0x${hex2(expected)}`, actual: `0x${hex2(actual)}`, valid, rangeStart: 0, rangeEnd: 12 },
      bms,
      fields,
      warnings: valid ? [] : [`Checksum mismatch: got 0x${hex2(actual)}, expected 0x${hex2(expected)}.`],
    },
  };
}

function decodeJbd(b: Uint8Array): DecodeOutcome {
  if (b.length < 7 || b[0] !== 0xdd || b[b.length - 1] !== 0x77) {
    return { ok: false, protocol: "bms", error: "JBD frame must start with 0xDD and end with 0x77." };
  }
  const cmd = b[1];
  const status = b[2];
  const len = b[3];
  const crcOff = 4 + len;
  if (b.length !== crcOff + 3) {
    return { ok: false, protocol: "bms", error: `JBD length mismatch: declared ${len} data bytes (${crcOff + 3} total), got ${b.length}.` };
  }
  const expected = jbdChecksum16(b, 2, crcOff);
  const actual = readU16BE(b, crcOff);
  const valid = expected === actual;
  const bms: BmsCellData = { cellsMv: [], tempsC: [] };
  const fields: DecodedField[] = [
    { key: "start", label: "Start Byte", value: "0xDD", start: 0, end: 1, raw: "DD", category: "framing" },
    { key: "cmd", label: "Command", value: `0x${hex2(cmd)}`, start: 1, end: 2, raw: hex2(cmd), category: "header" },
    { key: "status", label: "Status", value: status === 0 ? "OK (0x00)" : `0x${hex2(status)}`, start: 2, end: 3, raw: hex2(status), category: "status" },
    { key: "len", label: "Payload Length", value: len, unit: "bytes", start: 3, end: 4, raw: hex2(len), category: "header" },
  ];
  let packetType = `jbd_0x${hex2(cmd)}`;

  if (cmd === 0x03 && len >= 23) {
    packetType = "jbd_basic_info";
    bms.packVoltageV = Number((readU16BE(b, 4) * 0.01).toFixed(2));
    bms.currentA = Number((readI16BE(b, 6) * 0.01).toFixed(2));
    const remAh = Number((readU16BE(b, 8) * 0.01).toFixed(2));
    const nomAh = Number((readU16BE(b, 10) * 0.01).toFixed(2));
    const cycles = readU16BE(b, 12);
    const balLow = readU16BE(b, 16);
    const balHigh = readU16BE(b, 18);
    bms.balanceBits = balLow | (balHigh << 16);
    bms.protectionBits = readU16BE(b, 20);
    bms.socPct = b[23];
    const fet = b[24];
    bms.chgMos = (fet & 0x01) !== 0;
    bms.dsgMos = (fet & 0x02) !== 0;
    fields.push({ key: "packV", label: "Pack Voltage", value: bms.packVoltageV, unit: "V", start: 4, end: 6, raw: bytesToHex(b.slice(4, 6), " "), category: "battery" });
    fields.push({ key: "current", label: "Current", value: bms.currentA, unit: "A", start: 6, end: 8, raw: bytesToHex(b.slice(6, 8), " "), category: "battery" });
    fields.push({ key: "remAh", label: "Remaining Capacity", value: remAh, unit: "Ah", start: 8, end: 10, raw: bytesToHex(b.slice(8, 10), " "), category: "battery" });
    fields.push({ key: "nomAh", label: "Nominal Capacity", value: nomAh, unit: "Ah", start: 10, end: 12, raw: bytesToHex(b.slice(10, 12), " "), category: "battery" });
    fields.push({ key: "cycles", label: "Cycle Count", value: cycles, start: 12, end: 14, raw: bytesToHex(b.slice(12, 14), " "), category: "battery" });
    fields.push({ key: "balance", label: "Balance Bits", value: `0x${bms.balanceBits.toString(16).toUpperCase().padStart(8, "0")}`, start: 16, end: 20, raw: bytesToHex(b.slice(16, 20), " "), category: "status" });
    fields.push({ key: "protect", label: "Protection Bits", value: `0x${hex4(bms.protectionBits)}`, start: 20, end: 22, raw: bytesToHex(b.slice(20, 22), " "), category: "status" });
    fields.push({ key: "soc", label: "SoC", value: bms.socPct, unit: "%", start: 23, end: 24, raw: hex2(b[23]), category: "battery" });
    fields.push({ key: "fet", label: "MOSFET State", value: `CHG=${bms.chgMos ? "ON" : "OFF"}, DSG=${bms.dsgMos ? "ON" : "OFF"}`, start: 24, end: 25, raw: hex2(fet), category: "status" });
    const ntcCount = b[26] ?? 0;
    for (let i = 0; i < ntcCount && 27 + i * 2 + 2 <= crcOff; i++) {
      const tC = Number(((readU16BE(b, 27 + i * 2) - 2731) / 10).toFixed(1));
      bms.tempsC.push(tC);
      fields.push({ key: `ntc_${i + 1}`, label: `Temp Sensor #${i + 1}`, value: tC, unit: "°C", start: 27 + i * 2, end: 29 + i * 2, raw: bytesToHex(b.slice(27 + i * 2, 29 + i * 2), " "), category: "battery" });
    }
  } else if (cmd === 0x04 && len >= 2 && len % 2 === 0) {
    packetType = "jbd_cell_voltages";
    const count = len / 2;
    for (let i = 0; i < count; i++) {
      const mv = readU16BE(b, 4 + i * 2);
      bms.cellsMv.push(mv);
      fields.push({ key: `cell_${i + 1}`, label: `Cell #${i + 1}`, value: mv, unit: "mV", start: 4 + i * 2, end: 6 + i * 2, raw: bytesToHex(b.slice(4 + i * 2, 6 + i * 2), " "), category: "battery" });
    }
    bms.cellMinMv = Math.min(...bms.cellsMv);
    bms.cellMaxMv = Math.max(...bms.cellsMv);
    bms.cellDiffMv = bms.cellMaxMv - bms.cellMinMv;
  } else if (cmd === 0x05 && len > 0) {
    packetType = "jbd_hw_version";
    fields.push({ key: "hw", label: "Hardware Version", value: bytesToAscii(b, 4, crcOff), start: 4, end: crcOff, raw: bytesToHex(b.slice(4, crcOff), " "), category: "payload" });
  } else if (len > 0) {
    fields.push({ key: "payload", label: "Payload", value: bytesToHex(b.slice(4, crcOff), " "), start: 4, end: crcOff, raw: bytesToHex(b.slice(4, crcOff), " "), category: "payload" });
  }

  fields.push({ key: "checksum", label: "Checksum (2's comp 16b)", value: `0x${hex4(actual)}`, start: crcOff, end: crcOff + 2, raw: bytesToHex(b.slice(crcOff, crcOff + 2), " "), category: "checksum", note: valid ? "Valid" : `Expected 0x${hex4(expected)}` });
  fields.push({ key: "end", label: "End Byte", value: "0x77", start: crcOff + 2, end: crcOff + 3, raw: "77", category: "framing" });

  return {
    ok: true,
    packet: {
      protocol: "bms",
      protocolName: "EV BMS (Daly / JBD / CAN)",
      mode: "hex",
      packetType,
      variant: "JBD / Xiaoxiang v1.2 (0xDD..0x77)",
      summary: `JBD 0x${hex2(cmd)}${bms.packVoltageV !== undefined ? ` · ${bms.packVoltageV}V · SoC ${bms.socPct}%` : bms.cellsMv.length ? ` · ${bms.cellsMv.length} cells · Δ${bms.cellDiffMv} mV` : ""}`,
      rawBytes: Array.from(b),
      rawText: bytesToHex(b, " "),
      checksum: { algorithm: "JBD 16-bit Two's Complement", expected: `0x${hex4(expected)}`, actual: `0x${hex4(actual)}`, valid, rangeStart: 2, rangeEnd: crcOff },
      bms,
      fields,
      warnings: valid ? [] : [`Checksum mismatch: got 0x${hex4(actual)}, expected 0x${hex4(expected)}.`],
    },
  };
}

function decodeCanFrame(rawInput: string): DecodeOutcome {
  const parts = rawInput.trim().split("#");
  if (parts.length !== 2) return { ok: false, protocol: "bms", error: "CAN format must be ID#HEXDATA (e.g. 100#1388FF9C0BB8...). " };
  const id = Number.parseInt(parts[0].replace(/^0x/i, ""), 16);
  let b: Uint8Array;
  try {
    b = hexToBytes(parts[1]);
  } catch (e) {
    return { ok: false, protocol: "bms", error: (e as Error).message };
  }
  if (b.length < 4) return { ok: false, protocol: "bms", error: "CAN payload must be at least 4 bytes including 2-byte Modbus CRC." };
  const expected = crc16Modbus(b, 0, b.length - 2);
  const actual = readU16BE(b, b.length - 2);
  const valid = expected === actual;
  const bms: BmsCellData = { cellsMv: [], tempsC: [] };
  const fields: DecodedField[] = [];

  if (id === 0x100 && b.length === 8) {
    bms.packVoltageV = Number((readU16BE(b, 0) * 0.01).toFixed(2));
    bms.currentA = Number((readI16BE(b, 2) * 0.01).toFixed(2));
    fields.push({ key: "packV", label: "Pack Voltage", value: bms.packVoltageV, unit: "V", start: 0, end: 2, raw: bytesToHex(b.slice(0, 2), " "), category: "battery" });
    fields.push({ key: "current", label: "Current", value: bms.currentA, unit: "A", start: 2, end: 4, raw: bytesToHex(b.slice(2, 4), " "), category: "battery" });
    fields.push({ key: "remMah", label: "Remaining Capacity", value: readU16BE(b, 4) * 10, unit: "mAh", start: 4, end: 6, raw: bytesToHex(b.slice(4, 6), " "), category: "battery" });
  } else if (id === 0x101 && b.length === 8) {
    bms.socPct = readU16BE(b, 4);
    fields.push({ key: "fullMah", label: "Full Capacity", value: readU16BE(b, 0) * 10, unit: "mAh", start: 0, end: 2, raw: bytesToHex(b.slice(0, 2), " "), category: "battery" });
    fields.push({ key: "cycles", label: "Cycles", value: readU16BE(b, 2), start: 2, end: 4, raw: bytesToHex(b.slice(2, 4), " "), category: "battery" });
    fields.push({ key: "soc", label: "SoC", value: bms.socPct, unit: "%", start: 4, end: 6, raw: bytesToHex(b.slice(4, 6), " "), category: "battery" });
  } else if (id >= 0x107 && id <= 0x110 && b.length === 8) {
    const base = (id - 0x107) * 3;
    for (let i = 0; i < 3; i++) {
      const mv = readU16BE(b, i * 2);
      bms.cellsMv.push(mv);
      fields.push({ key: `cell_${base + i + 1}`, label: `Cell #${base + i + 1}`, value: mv, unit: "mV", start: i * 2, end: i * 2 + 2, raw: bytesToHex(b.slice(i * 2, i * 2 + 2), " "), category: "battery" });
    }
    bms.cellMinMv = Math.min(...bms.cellsMv);
    bms.cellMaxMv = Math.max(...bms.cellsMv);
    bms.cellDiffMv = bms.cellMaxMv - bms.cellMinMv;
  } else {
    fields.push({ key: "payload", label: "Data", value: bytesToHex(b.slice(0, b.length - 2), " "), start: 0, end: b.length - 2, raw: bytesToHex(b.slice(0, b.length - 2), " "), category: "payload" });
  }
  fields.push({ key: "crc", label: "CRC-16/Modbus", value: `0x${hex4(actual)}`, start: b.length - 2, end: b.length, raw: bytesToHex(b.slice(b.length - 2), " "), category: "checksum", note: valid ? "Valid" : `Expected 0x${hex4(expected)}` });

  return {
    ok: true,
    packet: {
      protocol: "bms",
      protocolName: "EV BMS (Daly / JBD / CAN)",
      mode: "hex",
      packetType: `can_0x${id.toString(16).toUpperCase()}`,
      variant: `JBD CAN 2.0B (0x${id.toString(16).toUpperCase()})`,
      summary: `CAN 0x${id.toString(16).toUpperCase()}${bms.packVoltageV !== undefined ? ` · ${bms.packVoltageV}V` : bms.cellsMv.length ? ` · Cells Δ${bms.cellDiffMv} mV` : ""}`,
      rawBytes: Array.from(b),
      rawText: bytesToHex(b, " "),
      checksum: { algorithm: "CRC-16/Modbus", expected: `0x${hex4(expected)}`, actual: `0x${hex4(actual)}`, valid, rangeStart: 0, rangeEnd: b.length - 2 },
      bms,
      fields,
      warnings: valid ? [] : [`CAN CRC mismatch: got 0x${hex4(actual)}, expected 0x${hex4(expected)}.`],
    },
  };
}

export function decodeBms(rawInput: string): DecodeOutcome {
  const trimmed = rawInput.trim();
  if (trimmed.includes("#")) return decodeCanFrame(trimmed);
  let b: Uint8Array;
  try {
    b = hexToBytes(trimmed);
  } catch (e) {
    return { ok: false, protocol: "bms", error: (e as Error).message };
  }
  if (b[0] === 0xa5) return decodeDaly(b);
  if (b[0] === 0xdd) return decodeJbd(b);
  return { ok: false, protocol: "bms", error: "Unrecognized BMS frame. Paste Daly (0xA5...), JBD (0xDD...0x77), or CAN (ID#HEXDATA)." };
}
