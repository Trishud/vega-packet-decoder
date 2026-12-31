import { memo, useMemo } from "react";
import type { DecodedField, DecodedPacket } from "../lib/types";
import { CopyButton } from "./CopyButton";

interface Props {
  packet: DecodedPacket;
  activeField: DecodedField | undefined;
  activeFieldKey: string | null;
  onSelectField: (key: string) => void;
}

export const ByteMapPanel = memo(function ByteMapPanel({
  packet,
  activeField,
  activeFieldKey,
  onSelectField,
}: Props) {
  // Precompute byte -> field owner once per decoded packet (O(1) lookup per cell)
  const byteOwners = useMemo(() => {
    if (packet.mode !== "hex" || !packet.rawBytes) return null;
    const owners: Array<{ cat: string; key: string } | null> = new Array(packet.rawBytes.length).fill(null);
    for (let i = 0; i < packet.fields.length; i++) {
      const f = packet.fields[i];
      const s = Math.max(0, f.start);
      const e = Math.min(owners.length, f.end);
      for (let idx = s; idx < e; idx++) {
        owners[idx] = { cat: f.category, key: f.key };
      }
    }
    return owners;
  }, [packet]);

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="panel-title">
          {packet.mode === "hex"
            ? `Interactive Byte Map (${packet.rawBytes?.length ?? 0} bytes)`
            : `Interactive Token Map (${packet.rawText.length} chars)`}
        </span>
        {activeField && (
          <span className="badge badge-info">
            {activeField.label}: {activeField.start}..{activeField.end}
          </span>
        )}
      </div>
      <div className="panel-body">
        {packet.mode === "hex" && packet.rawBytes && byteOwners ? (
          <div className="bytemap" role="list" aria-label="Hex bytes">
            {packet.rawBytes.map((byte, idx) => {
              const hit = byteOwners[idx];
              const isHi = activeField ? idx >= activeField.start && idx < activeField.end : false;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`byte-cell ${hit ? `cat-${hit.cat}` : ""} ${isHi ? "highlighted" : ""}`}
                  title={`Byte ${idx} (0x${idx.toString(16).toUpperCase()})`}
                  onClick={() => hit && onSelectField(hit.key)}
                >
                  {byte.toString(16).toUpperCase().padStart(2, "0")}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="ascii-map">
            {packet.fields.map((f, i) => (
              <span key={f.key}>
                {i > 0 && f.start > packet.fields[i - 1].end
                  ? packet.rawText.slice(packet.fields[i - 1].end, f.start)
                  : ""}
                <button
                  type="button"
                  className={`ascii-span ${activeFieldKey === f.key ? "highlighted" : ""}`}
                  onClick={() => onSelectField(f.key)}
                  title={`${f.label}: ${f.value}`}
                >
                  {packet.rawText.slice(f.start, f.end)}
                </button>
              </span>
            ))}
          </div>
        )}

        {packet.expectedAck && (
          <div style={{ marginTop: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-primary)", marginBottom: 4 }}>
              Expected Server ACK
            </div>
            <div className="code-box">
              <span>{packet.expectedAck.hex ?? packet.expectedAck.ascii}</span>
              <CopyButton
                value={packet.expectedAck.hex ?? packet.expectedAck.ascii ?? ""}
                label="Copy ACK"
                ariaLabel="Copy expected server ACK"
              />
            </div>
            <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginTop: 4 }}>
              {packet.expectedAck.description}
            </div>
          </div>
        )}
      </div>
    </section>
  );
});
