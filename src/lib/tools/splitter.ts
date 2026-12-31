import { bytesToHex, crc16Kermit, hexToBytes, readU16BE, readU32BE } from "../bytes";
import { decodePacket } from "../registry";
import type { ProtocolId } from "../types";

export interface SplitFrame {
  index: number;
  protocol: ProtocolId | "unknown";
  hex: string;
  byteLength: number;
  packetType: string;
  checksumValid?: boolean;
  summary: string;
}

/**
 * Splits a concatenated TCP hex stream into individual framed packets across
 * GT06, Teltonika, Daly BMS, JBD BMS, JT709A (0x7E), and JT701 (0x24..0x29).
 */
export function splitTcpHexStream(rawInput: string): { ok: true; frames: SplitFrame[]; leftoverHex: string } | { ok: false; error: string } {
  let b: Uint8Array;
  try {
    b = hexToBytes(rawInput);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (b.length === 0) return { ok: false, error: "Paste a concatenated hex stream." };

  const frames: SplitFrame[] = [];
  let i = 0;

  while (i < b.length && frames.length < 200) {
    let end = -1;
    let hint: ProtocolId | "unknown" = "unknown";

    // GT06 Type A (7878)
    if (i + 3 < b.length && b[i] === 0x78 && b[i + 1] === 0x78) {
      const len = b[i + 2];
      const total = len + 5;
      if (len >= 5 && i + total <= b.length) {
        end = i + total;
        hint = "gt06";
      }
    }
    // GT06 Type B (7979)
    else if (i + 4 < b.length && b[i] === 0x79 && b[i + 1] === 0x79) {
      const len = readU16BE(b, i + 2);
      const total = len + 6;
      if (len >= 5 && i + total <= b.length) {
        end = i + total;
        hint = "gt06";
      }
    }
    // Teltonika data frame (00000000)
    else if (i + 12 <= b.length && readU32BE(b, i) === 0) {
      const dataLen = readU32BE(b, i + 4);
      const total = 12 + dataLen;
      if (dataLen >= 1 && dataLen <= 65535 && i + total <= b.length) {
        end = i + total;
        hint = "teltonika";
      }
    }
    // Daly BMS (A5 .. 13 bytes)
    else if (b[i] === 0xa5 && i + 13 <= b.length && b[i + 3] === 0x08) {
      end = i + 13;
      hint = "bms";
    }
    // JBD BMS (DD .. 77)
    else if (b[i] === 0xdd && i + 7 <= b.length) {
      const len = b[i + 3];
      const total = 4 + len + 3;
      if (i + total <= b.length && b[i + total - 1] === 0x77) {
        end = i + total;
        hint = "bms";
      }
    }
    // JT709A / JT808 (7E .. 7E)
    else if (b[i] === 0x7e) {
      const next = b.indexOf(0x7e, i + 1);
      if (next > i + 1) {
        end = next + 1;
        hint = "jt709a";
      }
    }
    // JT701 (24 .. 29)
    else if (b[i] === 0x24) {
      const next = b.indexOf(0x29, i + 10);
      if (next > i + 10) {
        end = next + 1;
        hint = "jt701";
      }
    }
    // Elitech RCW-800 (45B, 0x55 at +0 and +11)
    else if (b[i] === 0x55 && i + 45 <= b.length && b[i + 11] === 0x55) {
      end = i + 45;
      hint = "elitech";
    }
    // Eview (0xAB, LE content length at +2)
    else if (b[i] === 0xab && i + 9 <= b.length) {
      const cLen = b[i + 2] | (b[i + 3] << 8);
      if (cLen >= 1 && cLen <= 2048 && i + 8 + cLen <= b.length) {
        end = i + 8 + cLen;
        hint = "eview";
      }
    }
    // Ruptela ([LEN 2B][CMD][PAYLOAD][CRC-16/KERMIT 2B])
    else if (i + 6 <= b.length) {
      const rLen = readU16BE(b, i);
      const total = rLen + 4;
      if (rLen >= 2 && rLen <= 2048 && i + total <= b.length && crc16Kermit(b, i + 2, i + total - 2) === readU16BE(b, i + total - 2)) {
        end = i + total;
        hint = "ruptela";
      }
    }

    if (end === -1) {
      i++;
      continue;
    }

    const slice = b.slice(i, end);
    const hex = bytesToHex(slice, "");
    const decoded =
      hint === "unknown" || hint === "gt06" || hint === "jt709a"
        ? decodePacket(hex)
        : decodePacket(hex, hint);
    frames.push({
      index: frames.length + 1,
      protocol: decoded.ok ? decoded.packet.protocol : hint,
      hex: bytesToHex(slice, " "),
      byteLength: slice.length,
      packetType: decoded.ok ? decoded.packet.packetType : "unparsed",
      checksumValid: decoded.ok ? decoded.packet.checksum?.valid : undefined,
      summary: decoded.ok ? decoded.packet.summary : decoded.error,
    });
    i = end;
  }

  return {
    ok: true,
    frames,
    leftoverHex: i < b.length ? bytesToHex(b.slice(i), " ") : "",
  };
}
