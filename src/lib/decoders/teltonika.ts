import {
  bytesToAscii,
  bytesToHex,
  crc16IBM,
  hex2,
  hex8,
  hexToBytes,
  readI16BE,
  readI32BE,
  readU16BE,
  readU32BE,
  readU64BE,
} from "../bytes";
import type { DecodedField, DecodeOutcome, LocationPoint } from "../types";

const IO_PARAMS: Record<number, { name: string; scale?: number; unit?: string }> = {
  1: { name: "DIN 1" },
  2: { name: "DIN 2" },
  3: { name: "DIN 3" },
  4: { name: "DIN 4" },
  9: { name: "Analog Input 1", scale: 0.001, unit: "V" },
  10: { name: "Analog Input 2", scale: 0.001, unit: "V" },
  11: { name: "ICCID" },
  12: { name: "Fuel Used", scale: 0.001, unit: "L" },
  16: { name: "Total Odometer", unit: "m" },
  17: { name: "Axis X", unit: "mG" },
  18: { name: "Axis Y", unit: "mG" },
  19: { name: "Axis Z", unit: "mG" },
  21: { name: "GSM Signal (RSSI)" },
  25: { name: "BLE Temp 1", scale: 0.01, unit: "°C" },
  26: { name: "BLE Temp 2", scale: 0.01, unit: "°C" },
  27: { name: "BLE Temp 3", scale: 0.01, unit: "°C" },
  28: { name: "BLE Temp 4", scale: 0.01, unit: "°C" },
  31: { name: "Engine Load", unit: "%" },
  32: { name: "Coolant Temp", unit: "°C" },
  36: { name: "RPM" },
  66: { name: "External Voltage", scale: 0.001, unit: "V" },
  67: { name: "Battery Voltage", scale: 0.001, unit: "V" },
  68: { name: "Battery Current", scale: 0.001, unit: "A" },
  69: { name: "GNSS Status" },
  72: { name: "Dallas Temp 1", scale: 0.1, unit: "°C" },
  73: { name: "Dallas Temp 2", scale: 0.1, unit: "°C" },
  74: { name: "Dallas Temp 3", scale: 0.1, unit: "°C" },
  75: { name: "Dallas Temp 4", scale: 0.1, unit: "°C" },
  80: { name: "Data Mode" },
  84: { name: "Fuel Level", scale: 0.1, unit: "L" },
  89: { name: "OBD Fuel Level", unit: "%" },
  113: { name: "Battery Level", unit: "%" },
  179: { name: "DOUT 1" },
  180: { name: "DOUT 2" },
  181: { name: "PDOP", scale: 0.1 },
  182: { name: "HDOP", scale: 0.1 },
  199: { name: "Trip Odometer", unit: "m" },
  200: { name: "Sleep Mode" },
  205: { name: "Cell ID (2G)" },
  206: { name: "LAC" },
  236: { name: "Alarm" },
  239: { name: "Ignition" },
  240: { name: "Movement" },
  241: { name: "Active GSM Operator" },
  246: { name: "Tow Alarm" },
  247: { name: "Crash / Accident" },
  249: { name: "Jamming Alarm" },
  251: { name: "Idling" },
  252: { name: "Power Cut Alarm" },
  253: { name: "Green Driving Type" },
  254: { name: "Green Driving Value" },
  263: { name: "Bluetooth Status" },
  636: { name: "Cell ID (4G)" },
};

const CODEC_NAMES: Record<number, string> = {
  0x08: "Codec 8",
  0x8e: "Codec 8 Extended",
  0x10: "Codec 16",
  0x0c: "Codec 12 (GPRS Command)",
  0x0d: "Codec 13",
  0x0e: "Codec 14",
};

function readIntBytes(b: Uint8Array, off: number, size: number): string | number {
  if (size === 1) return b[off];
  if (size === 2) return readU16BE(b, off);
  if (size === 4) return readU32BE(b, off);
  if (size === 8) return readU64BE(b, off).toString();
  return bytesToHex(b.slice(off, off + size), " ");
}

export function decodeTeltonika(rawInput: string): DecodeOutcome {
  let b: Uint8Array;
  try {
    b = hexToBytes(rawInput);
  } catch (e) {
    return { ok: false, protocol: "teltonika", error: (e as Error).message };
  }
  if (b.length < 2) {
    return { ok: false, protocol: "teltonika", error: "Teltonika packet too short." };
  }

  const firstTwo = readU16BE(b, 0);

  // IMEI Handshake: [2B len][ASCII IMEI]
  if (firstTwo > 0 && firstTwo < 20 && b.length === 2 + firstTwo) {
    const imei = bytesToAscii(b, 2, 2 + firstTwo);
    return {
      ok: true,
      packet: {
        protocol: "teltonika",
        protocolName: "Teltonika (FMB/FMC)",
        mode: "hex",
        packetType: "login_imei",
        summary: `IMEI Handshake · ${imei}`,
        imei,
        rawBytes: Array.from(b),
        rawText: bytesToHex(b, " "),
        expectedAck: {
          hex: "01",
          description: "Reply single byte 0x01 to accept IMEI (or 0x00 to reject).",
        },
        fields: [
          { key: "imeiLen", label: "IMEI Length", value: firstTwo, unit: "bytes", start: 0, end: 2, raw: bytesToHex(b.slice(0, 2), " "), category: "header" },
          { key: "imei", label: "IMEI (ASCII)", value: imei, start: 2, end: b.length, raw: bytesToHex(b.slice(2), " "), category: "identity" },
        ],
        warnings: /^\d{14,17}$/.test(imei) ? [] : ["IMEI is not purely 14-17 ASCII digits."],
      },
    };
  }

  if (b.length < 12 || readU32BE(b, 0) !== 0) {
    return { ok: false, protocol: "teltonika", error: "Expected 4-byte 0x00000000 preamble or 2-byte IMEI handshake.", offset: 0 };
  }

  const dataLen = readU32BE(b, 4);
  const crcOff = 8 + dataLen;
  const warnings: string[] = [];
  if (b.length < crcOff + 4) {
    warnings.push(`Truncated frame: header declares ${dataLen} data bytes (${crcOff + 4} total), got ${b.length}.`);
  }
  const safeCrcOff = Math.min(crcOff, Math.max(8, b.length - 4));
  const crcExpected = crc16IBM(b, 8, safeCrcOff);
  const crcActual = safeCrcOff + 4 <= b.length ? readU32BE(b, safeCrcOff) : 0;
  const crcValid = b.length >= crcOff + 4 && crcActual === crcExpected;
  if (!crcValid) {
    warnings.push(`CRC-16/IBM mismatch: got 0x${hex8(crcActual)}, expected 0x${hex8(crcExpected)}.`);
  }

  const codecId = b[8];
  const codecName = CODEC_NAMES[codecId] ?? `Codec 0x${hex2(codecId)}`;
  const count1 = b[9];

  const fields: DecodedField[] = [
    { key: "preamble", label: "Preamble", value: "0x00000000", start: 0, end: 4, raw: bytesToHex(b.slice(0, 4), " "), category: "framing" },
    { key: "dataLen", label: "Data Field Length", value: dataLen, unit: "bytes", start: 4, end: 8, raw: bytesToHex(b.slice(4, 8), " "), category: "header" },
    { key: "codecId", label: "Codec ID", value: `0x${hex2(codecId)} (${codecName})`, start: 8, end: 9, raw: hex2(codecId), category: "header" },
    { key: "count1", label: "Record Count 1", value: count1, start: 9, end: 10, raw: hex2(count1), category: "header" },
  ];

  let location: LocationPoint | undefined;
  let ackHex: string | undefined;

  if (codecId === 0x0c && b.length >= 16) {
    // Codec 12 command / response
    const msgType = b[10];
    const cmdLen = readU32BE(b, 11);
    const contentEnd = Math.min(15 + cmdLen, safeCrcOff);
    const content = bytesToAscii(b, 15, contentEnd);
    fields.push({ key: "cmdType", label: "Type", value: msgType === 5 ? "Command (0x05)" : msgType === 6 ? "Response (0x06)" : `0x${hex2(msgType)}`, start: 10, end: 11, raw: hex2(msgType), category: "header" });
    fields.push({ key: "cmdLen", label: "Content Length", value: cmdLen, unit: "bytes", start: 11, end: 15, raw: bytesToHex(b.slice(11, 15), " "), category: "header" });
    fields.push({ key: "cmdText", label: "ASCII Payload", value: content, start: 15, end: contentEnd, raw: bytesToHex(b.slice(15, contentEnd), " "), category: "payload" });
  } else if ((codecId === 0x08 || codecId === 0x8e || codecId === 0x10) && count1 >= 1) {
    const isExt = codecId === 0x8e;
    const idSize = isExt || codecId === 0x10 ? 2 : 1;
    let p = 10;
    const limit = Math.min(count1, 10);

    for (let r = 0; r < limit && p + 24 <= safeCrcOff; r++) {
      const prefix = count1 > 1 ? `R${r + 1} ` : "";
      const tsMs = readU64BE(b, p);
      let tsIso = "Invalid";
      try {
        tsIso = new Date(Number(tsMs)).toISOString();
      } catch {
        // leave Invalid for out-of-range test values
      }
      fields.push({ key: `r${r}_ts`, label: `${prefix}Timestamp`, value: tsIso, start: p, end: p + 8, raw: bytesToHex(b.slice(p, p + 8), " "), category: "time" });
      p += 8;

      const prio = b[p];
      fields.push({ key: `r${r}_prio`, label: `${prefix}Priority`, value: prio, start: p, end: p + 1, raw: hex2(prio), category: "status", note: prio === 0 ? "Low" : prio === 1 ? "High" : "Panic" });
      p += 1;

      const lon = Number((readI32BE(b, p) / 1e7).toFixed(6));
      fields.push({ key: `r${r}_lon`, label: `${prefix}Longitude`, value: lon, unit: "°", start: p, end: p + 4, raw: bytesToHex(b.slice(p, p + 4), " "), category: "gps" });
      p += 4;

      const lat = Number((readI32BE(b, p) / 1e7).toFixed(6));
      fields.push({ key: `r${r}_lat`, label: `${prefix}Latitude`, value: lat, unit: "°", start: p, end: p + 4, raw: bytesToHex(b.slice(p, p + 4), " "), category: "gps" });
      p += 4;

      const alt = readI16BE(b, p);
      fields.push({ key: `r${r}_alt`, label: `${prefix}Altitude`, value: alt, unit: "m", start: p, end: p + 2, raw: bytesToHex(b.slice(p, p + 2), " "), category: "gps" });
      p += 2;

      const angle = readU16BE(b, p);
      fields.push({ key: `r${r}_angle`, label: `${prefix}Angle`, value: angle, unit: "°", start: p, end: p + 2, raw: bytesToHex(b.slice(p, p + 2), " "), category: "gps" });
      p += 2;

      const sats = b[p];
      fields.push({ key: `r${r}_sats`, label: `${prefix}Satellites`, value: sats, start: p, end: p + 1, raw: hex2(sats), category: "gps" });
      p += 1;

      const speed = readU16BE(b, p);
      fields.push({ key: `r${r}_speed`, label: `${prefix}Speed`, value: speed, unit: "km/h", start: p, end: p + 2, raw: bytesToHex(b.slice(p, p + 2), " "), category: "gps" });
      p += 2;

      if (r === 0) {
        location = { lat, lon, speedKmh: speed, course: angle, altitudeM: alt, satellites: sats, timestamp: tsIso !== "Invalid" ? tsIso : undefined, valid: sats > 0 };
      }

      if (p + idSize * 2 > safeCrcOff) break;
      const eventId = idSize === 2 ? readU16BE(b, p) : b[p];
      fields.push({ key: `r${r}_eventId`, label: `${prefix}Event IO ID`, value: eventId, start: p, end: p + idSize, raw: bytesToHex(b.slice(p, p + idSize), " "), category: "io" });
      p += idSize;
      if (codecId === 0x10) p += 1; // generation type byte
      const totalIo = idSize === 2 ? readU16BE(b, p) : b[p];
      p += idSize;

      // Parse 1B, 2B, 4B, 8B IO groups
      for (const size of [1, 2, 4, 8]) {
        if (p + idSize > safeCrcOff) break;
        const cnt = idSize === 2 ? readU16BE(b, p) : b[p];
        p += idSize;
        for (let k = 0; k < cnt && p + idSize + size <= safeCrcOff; k++) {
          const ioId = idSize === 2 ? readU16BE(b, p) : b[p];
          const valRaw = readIntBytes(b, p + idSize, size);
          const def = IO_PARAMS[ioId];
          const displayVal =
            def?.scale && typeof valRaw === "number" ? Number((valRaw * def.scale).toFixed(3)) : valRaw;
          fields.push({
            key: `r${r}_io_${ioId}_${k}`,
            label: `${prefix}IO ${ioId}${def ? ` (${def.name})` : ""}`,
            value: displayVal,
            unit: def?.unit,
            start: p,
            end: p + idSize + size,
            raw: bytesToHex(b.slice(p, p + idSize + size), " "),
            category: "io",
            note: def?.scale ? `raw=${valRaw}` : undefined,
          });
          p += idSize + size;
        }
      }
      // Codec 8E variable-length IO (NX)
      if (isExt && p + 2 <= safeCrcOff) {
        const nx = readU16BE(b, p);
        p += 2;
        for (let k = 0; k < nx && p + 4 <= safeCrcOff; k++) {
          const ioId = readU16BE(b, p);
          const len = readU16BE(b, p + 2);
          const endVal = Math.min(p + 4 + len, safeCrcOff);
          fields.push({
            key: `r${r}_iox_${ioId}_${k}`,
            label: `${prefix}IO ${ioId} (var ${len}B)`,
            value: bytesToHex(b.slice(p + 4, endVal), " "),
            start: p,
            end: endVal,
            raw: bytesToHex(b.slice(p, endVal), " "),
            category: "io",
          });
          p = endVal;
        }
      }
      if (totalIo > 0 && count1 > 10 && r === limit - 1) {
        warnings.push(`Showing first ${limit} of ${count1} AVL records for readability.`);
      }
    }

    ackHex = bytesToHex([(count1 >>> 24) & 0xff, (count1 >>> 16) & 0xff, (count1 >>> 8) & 0xff, count1 & 0xff], " ");
  }

  const count2Off = safeCrcOff - 1;
  if (count2Off >= 10) {
    fields.push({ key: "count2", label: "Record Count 2", value: b[count2Off], start: count2Off, end: safeCrcOff, raw: hex2(b[count2Off]), category: "header" });
  }
  fields.push({
    key: "crc",
    label: "CRC-16/IBM",
    value: `0x${hex8(crcActual)}`,
    start: safeCrcOff,
    end: Math.min(safeCrcOff + 4, b.length),
    raw: bytesToHex(b.slice(safeCrcOff, safeCrcOff + 4), " "),
    category: "checksum",
    note: crcValid ? "Valid" : `Expected 0x${hex8(crcExpected)}`,
  });

  return {
    ok: true,
    packet: {
      protocol: "teltonika",
      protocolName: "Teltonika (FMB/FMC)",
      mode: "hex",
      packetType: codecName.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
      summary: `${codecName} · ${count1} record${count1 === 1 ? "" : "s"}${location ? ` · ${location.lat}, ${location.lon}` : ""}`,
      variant: codecName,
      rawBytes: Array.from(b),
      rawText: bytesToHex(b, " "),
      checksum: {
        algorithm: "CRC-16/IBM (4-byte padded)",
        expected: `0x${hex8(crcExpected)}`,
        actual: `0x${hex8(crcActual)}`,
        valid: crcValid,
        rangeStart: 8,
        rangeEnd: safeCrcOff,
      },
      expectedAck: ackHex
        ? { hex: ackHex, description: `4-byte big-endian accepted record count (${count1}).` }
        : undefined,
      location,
      fields,
      warnings,
    },
  };
}
