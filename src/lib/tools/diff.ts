import { hex2, hexToBytes, isLikelyHex } from "../bytes";
import { decodePacket } from "../registry";
import type { DecodedField, DecodedPacket } from "../types";

export interface ByteDiffCell {
  index: number;
  aHex: string | null;
  bHex: string | null;
  aVal: number | null;
  bVal: number | null;
  xorMask: number;
  flippedBits: number[];
  status: "same" | "changed" | "added" | "removed";
  fieldLabel?: string;
}

export interface FieldDiffRow {
  key: string;
  label: string;
  valueA: string;
  valueB: string;
  status: "same" | "changed" | "added" | "removed";
}

export interface PacketDiffResult {
  ok: true;
  mode: "hex" | "ascii";
  packetA: DecodedPacket | null;
  packetB: DecodedPacket | null;
  byteDiffs: ByteDiffCell[];
  fieldDiffs: FieldDiffRow[];
  changedByteCount: number;
  changedFieldCount: number;
}

function fieldValueText(f: DecodedField | undefined): string {
  if (!f) return "—";
  return `${String(f.value)}${f.unit ? ` ${f.unit}` : ""}`;
}

export function diffPackets(rawA: string, rawB: string): PacketDiffResult | { ok: false; error: string } {
  const aTrim = rawA.trim();
  const bTrim = rawB.trim();
  if (!aTrim || !bTrim) {
    return { ok: false, error: "Paste both Packet A and Packet B to compare." };
  }

  const decA = decodePacket(aTrim);
  const decB = decodePacket(bTrim);
  const packetA = decA.ok ? decA.packet : null;
  const packetB = decB.ok ? decB.packet : null;

  const isHex =
    (packetA?.mode === "hex" && packetB?.mode === "hex") ||
    (!packetA && !packetB && isLikelyHex(aTrim) && isLikelyHex(bTrim));

  const byteDiffs: ByteDiffCell[] = [];
  let changedByteCount = 0;

  if (isHex) {
    let bytesA: Uint8Array;
    let bytesB: Uint8Array;
    try {
      bytesA = packetA?.rawBytes ? Uint8Array.from(packetA.rawBytes) : hexToBytes(aTrim);
      bytesB = packetB?.rawBytes ? Uint8Array.from(packetB.rawBytes) : hexToBytes(bTrim);
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }

    const fieldAt = (p: DecodedPacket | null, idx: number): string | undefined => {
      if (!p) return undefined;
      for (let i = p.fields.length - 1; i >= 0; i--) {
        const f = p.fields[i];
        if (idx >= f.start && idx < f.end) return f.label;
      }
      return undefined;
    };

    const maxLen = Math.max(bytesA.length, bytesB.length);
    for (let i = 0; i < maxLen; i++) {
      const a = i < bytesA.length ? bytesA[i] : null;
      const b = i < bytesB.length ? bytesB[i] : null;
      let status: ByteDiffCell["status"] = "same";
      if (a === null) status = "added";
      else if (b === null) status = "removed";
      else if (a !== b) status = "changed";
      const xorMask = a !== null && b !== null ? a ^ b : 0;
      const flippedBits: number[] = [];
      if (xorMask !== 0) {
        for (let bit = 7; bit >= 0; bit--) {
          if ((xorMask & (1 << bit)) !== 0) flippedBits.push(bit);
        }
      }
      if (status !== "same") changedByteCount++;
      byteDiffs.push({
        index: i,
        aHex: a === null ? null : hex2(a),
        bHex: b === null ? null : hex2(b),
        aVal: a,
        bVal: b,
        xorMask,
        flippedBits,
        status,
        fieldLabel: fieldAt(packetA, i) ?? fieldAt(packetB, i),
      });
    }
  }

  const fieldDiffs: FieldDiffRow[] = [];
  let changedFieldCount = 0;

  if (packetA || packetB) {
    const mapA = new Map((packetA?.fields ?? []).map((f) => [f.key, f]));
    const mapB = new Map((packetB?.fields ?? []).map((f) => [f.key, f]));
    const keys = Array.from(new Set([...mapA.keys(), ...mapB.keys()]));
    for (const key of keys) {
      const fa = mapA.get(key);
      const fb = mapB.get(key);
      const va = fieldValueText(fa);
      const vb = fieldValueText(fb);
      let status: FieldDiffRow["status"] = "same";
      if (!fa) status = "added";
      else if (!fb) status = "removed";
      else if (va !== vb) status = "changed";
      if (status !== "same") changedFieldCount++;
      fieldDiffs.push({
        key,
        label: fa?.label ?? fb?.label ?? key,
        valueA: va,
        valueB: vb,
        status,
      });
    }
  }

  return {
    ok: true,
    mode: isHex ? "hex" : "ascii",
    packetA,
    packetB,
    byteDiffs,
    fieldDiffs,
    changedByteCount,
    changedFieldCount,
  };
}
