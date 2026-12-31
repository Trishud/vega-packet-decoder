import { bytesToHex, hex2, hexToBytes } from "../bytes";
import type { DecodedField, DecodeOutcome } from "../types";

export function decodeElitech(rawInput: string): DecodeOutcome {
  let b: Uint8Array;
  try {
    b = hexToBytes(rawInput);
  } catch (e) {
    return { ok: false, protocol: "elitech", error: (e as Error).message };
  }
  if (b.length !== 45) {
    return { ok: false, protocol: "elitech", error: `Elitech RCW-800 frame must be exactly 45 bytes (got ${b.length}).` };
  }
  if (b[0] !== 0x55 || b[11] !== 0x55) {
    return { ok: false, protocol: "elitech", error: "Elitech frame must have sync byte 0x55 at offsets 0 and 11." };
  }

  const guid = Array.from(b.slice(1, 11))
    .map((v) => String(v).padStart(2, "0"))
    .join("");

  const tempFrac = b[29];
  const tempInt = b[30] & 0x80 ? b[30] - 256 : b[30];
  let tempC: number | undefined;
  const warnings: string[] = [];
  if (tempFrac <= 99) {
    const raw = tempInt >= 0 ? tempInt + tempFrac / 100 : tempInt - tempFrac / 100;
    if (raw >= -80 && raw <= 120) tempC = Number(raw.toFixed(2));
  } else {
    warnings.push(`Temperature fraction byte 29 (${tempFrac}) out of range 0..99.`);
  }

  const humFrac = b[31];
  const humInt = b[32];
  let humidityPct: number | undefined;
  if (humInt <= 100 && humFrac <= 99) {
    const raw = humInt + humFrac / 100;
    if (raw >= 0 && raw <= 100) humidityPct = Number(raw.toFixed(2));
  } else {
    warnings.push(`Humidity bytes invalid (${humInt}.${String(humFrac).padStart(2, "0")}%).`);
  }

  const [yy, mm, dd, hh, mi, ss] = Array.from(b.slice(35, 41));
  const pad = (n: number) => String(n).padStart(2, "0");
  let timestamp: string | undefined;
  if (yy >= 20 && yy <= 99 && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31 && hh <= 23 && mi <= 59 && ss <= 59) {
    timestamp = `20${pad(yy)}-${pad(mm)}-${pad(dd)}T${pad(hh)}:${pad(mi)}:${pad(ss)}Z`;
  } else {
    warnings.push("Timestamp bytes (35..40) are outside valid calendar bounds.");
  }

  const fields: DecodedField[] = [
    { key: "sync0", label: "Sync Byte 0", value: "0x55", start: 0, end: 1, raw: "55", category: "framing" },
    { key: "guid", label: "Logger GUID / ID", value: guid, start: 1, end: 11, raw: bytesToHex(b.slice(1, 11), " "), category: "identity", note: "Decimal-padded bytes 1..10" },
    { key: "sync11", label: "Sync Byte 11", value: "0x55", start: 11, end: 12, raw: "55", category: "framing" },
    { key: "meta", label: "Logger Header / Status", value: bytesToHex(b.slice(12, 29), " "), start: 12, end: 29, raw: bytesToHex(b.slice(12, 29), " "), category: "header" },
    { key: "tempFrac", label: "Temp Fraction", value: tempFrac, unit: "×0.01 °C", start: 29, end: 30, raw: hex2(tempFrac), category: "io" },
    { key: "tempInt", label: "Temp Integer (signed)", value: tempInt, unit: "°C", start: 30, end: 31, raw: hex2(b[30]), category: "io", note: tempC !== undefined ? `Combined: ${tempC} °C` : undefined },
    { key: "humFrac", label: "Humidity Fraction", value: humFrac, unit: "×0.01 %", start: 31, end: 32, raw: hex2(humFrac), category: "io" },
    { key: "humInt", label: "Humidity Integer", value: humInt, unit: "%", start: 32, end: 33, raw: hex2(humInt), category: "io", note: humidityPct !== undefined ? `Combined: ${humidityPct}% RH` : undefined },
    { key: "reserved", label: "Reserved", value: bytesToHex(b.slice(33, 35), " "), start: 33, end: 35, raw: bytesToHex(b.slice(33, 35), " "), category: "payload" },
    { key: "ts", label: "Timestamp (UTC)", value: timestamp ?? "invalid", start: 35, end: 41, raw: bytesToHex(b.slice(35, 41), " "), category: "time", note: "Binary YY MM DD HH MM SS" },
    { key: "tail", label: "Trailer", value: bytesToHex(b.slice(41, 45), " "), start: 41, end: 45, raw: bytesToHex(b.slice(41, 45), " "), category: "framing" },
  ];

  const parts: string[] = ["RCW-800"];
  if (tempC !== undefined) parts.push(`${tempC}°C`);
  if (humidityPct !== undefined) parts.push(`${humidityPct}% RH`);
  if (timestamp) parts.push(timestamp);

  return {
    ok: true,
    packet: {
      protocol: "elitech",
      protocolName: "Elitech RCW-800",
      mode: "hex",
      packetType: "telemetry",
      variant: "45-byte Cold-Chain Frame",
      summary: parts.join(" · "),
      imei: guid,
      rawBytes: Array.from(b),
      rawText: bytesToHex(b, " "),
      expectedAck: { ascii: "\\r\\n", description: "Elitech RCW-800 servers reply with CRLF (0D 0A)." },
      fields,
      warnings,
    },
  };
}
