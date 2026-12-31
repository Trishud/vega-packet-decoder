import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { diffPackets } from "../lib/tools/diff";

export function DiffToolView() {
  const [pktA, setPktA] = useState("78780a13440604000204279e800d0a");
  const [pktB, setPktB] = useState("78780a1346050300020428a3d80d0a");
  const [onlyChanges, setOnlyChanges] = useState(false);

  // Hydrate #a=...&b=... when launched via "Send to Diff"
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hp = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const ha = hp.get("a");
    const hb = hp.get("b");
    if (ha) setPktA(ha);
    if (hb) setPktB(hb);
  }, []);

  const defA = useDeferredValue(pktA);
  const defB = useDeferredValue(pktB);
  const res = useMemo(() => diffPackets(defA, defB), [defA, defB]);

  const changedBytes = useMemo(
    () => (res.ok ? res.byteDiffs.filter((c) => c.status === "changed" && c.flippedBits.length > 0) : []),
    [res],
  );

  const visibleFields = useMemo(() => {
    if (!res.ok) return [];
    return onlyChanges ? res.fieldDiffs.filter((f) => f.status !== "same") : res.fieldDiffs;
  }, [res, onlyChanges]);

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="panel-title">Packet Diff / Compare</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--ink-secondary)" }}>
            <input type="checkbox" checked={onlyChanges} onChange={(e) => setOnlyChanges(e.target.checked)} />
            Changed fields only
          </label>
          <button
            type="button"
            className="chip"
            onClick={() => {
              setPktA("78780a13440604000204279e800d0a");
              setPktB("78780a1346050300020428a3d80d0a");
            }}
          >
            GT06 HB Sample
          </button>
          <button
            type="button"
            className="chip"
            onClick={() => {
              setPktA(
                "$LGN,DEMO,0000,860000000000001,2.1.7,AIS140,19.0286255,N,72.8880692,E*02",
              );
              setPktB(
                "$LGN,DEMO,0000,860000000000001,2.2.0,AIS140,19.0760900,N,72.8774260,E*00",
              );
            }}
          >
            AIS-140 Sample
          </button>
        </div>
      </div>

      <div className="panel-body">
        <div className="workbench-grid">
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, fontWeight: 700, color: "var(--ink-primary)" }}>
            Packet A (Baseline)
            <textarea
              className="input-mono"
              aria-label="Packet A"
              value={pktA}
              onChange={(e) => setPktA(e.target.value)}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, fontWeight: 700, color: "var(--ink-primary)" }}>
            Packet B (Compare)
            <textarea
              className="input-mono"
              aria-label="Packet B"
              value={pktB}
              onChange={(e) => setPktB(e.target.value)}
            />
          </label>
        </div>

        {!res.ok ? (
          <div className="alert-box alert-err">{res.error}</div>
        ) : (
          <>
            <div className="stat-strip" style={{ marginTop: 12 }}>
              <div className="stat-card">
                <div className="stat-label">Detected A / B</div>
                <div className="stat-val" style={{ fontSize: 12.5 }}>
                  {res.packetA?.protocol ?? "raw"} / {res.packetB?.protocol ?? "raw"}
                </div>
              </div>
              {res.mode === "hex" && (
                <div className="stat-card">
                  <div className="stat-label">Byte Deltas</div>
                  <div className="stat-val">{res.changedByteCount} / {res.byteDiffs.length}</div>
                </div>
              )}
              <div className="stat-card">
                <div className="stat-label">Field Deltas</div>
                <div className="stat-val">{res.changedFieldCount} / {res.fieldDiffs.length}</div>
              </div>
            </div>

            {res.mode === "hex" && res.byteDiffs.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-primary)", marginBottom: 5 }}>
                  Byte-Level Comparison (A → B)
                </div>
                <div className="bytemap" aria-label="Hex byte differences">
                  {res.byteDiffs.map((c) => {
                    const bg =
                      c.status === "changed"
                        ? "#fef08a"
                        : c.status === "added"
                          ? "#bbf7d0"
                          : c.status === "removed"
                            ? "#fecaca"
                            : "#f1f5f9";
                    return (
                      <span
                        key={c.index}
                        className="byte-cell"
                        style={{ background: bg, cursor: "default", fontWeight: c.status === "same" ? 400 : 700 }}
                        title={`Offset ${c.index}${c.fieldLabel ? ` (${c.fieldLabel})` : ""}: ${c.aHex ?? "∅"} → ${c.bHex ?? "∅"}`}
                      >
                        {c.status === "same" ? c.aHex : `${c.aHex ?? "∅"}→${c.bHex ?? "∅"}`}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {res.mode === "hex" && changedBytes.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-primary)", marginBottom: 5 }}>
                  Bit-Level Diff (Flipped Bits per Changed Byte)
                </div>
                <div className="table-wrapper" tabIndex={0} role="region" aria-label="Bit-level byte differences">
                  <table>
                    <thead>
                      <tr>
                        <th>Offset</th>
                        <th>Field</th>
                        <th>A (Binary)</th>
                        <th>B (Binary)</th>
                        <th>XOR / Flipped</th>
                      </tr>
                    </thead>
                    <tbody>
                      {changedBytes.slice(0, 32).map((c) => (
                        <tr key={c.index} style={{ cursor: "default" }}>
                          <td className="mono">{c.index}</td>
                          <td style={{ fontSize: 12 }}>{c.fieldLabel ?? "—"}</td>
                          <td className="mono">{(c.aVal ?? 0).toString(2).padStart(8, "0")} <span style={{ color: "var(--ink-muted)" }}>(0x{c.aHex})</span></td>
                          <td className="mono val-cell">{(c.bVal ?? 0).toString(2).padStart(8, "0")} <span style={{ color: "var(--ink-muted)" }}>(0x{c.bHex})</span></td>
                          <td className="mono">
                            {c.flippedBits.map((bit) => (
                              <span key={bit} className="badge badge-warn" style={{ marginRight: 3 }}>b{bit}</span>
                            ))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {visibleFields.length > 0 && (
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Decoded field differences">
                <table>
                  <thead>
                    <tr>
                      <th>Field</th>
                      <th>Status</th>
                      <th>Packet A</th>
                      <th>Packet B</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleFields.map((f) => (
                      <tr
                        key={f.key}
                        style={{
                          background:
                            f.status === "changed"
                              ? "#fffbeb"
                              : f.status === "added"
                                ? "#ecfdf5"
                                : f.status === "removed"
                                  ? "#fef2f2"
                                  : undefined,
                          cursor: "default",
                        }}
                      >
                        <th scope="row" style={{ color: "var(--ink-primary)", fontWeight: 600 }}>{f.label}</th>
                        <td>
                          <span
                            className={`badge ${
                              f.status === "same"
                                ? "badge-info"
                                : f.status === "changed"
                                  ? "badge-warn"
                                  : f.status === "added"
                                    ? "badge-ok"
                                    : "badge-err"
                            }`}
                          >
                            {f.status}
                          </span>
                        </td>
                        <td className="mono" style={{ maxWidth: 260, overflowWrap: "anywhere" }}>{f.valueA}</td>
                        <td className="mono val-cell" style={{ maxWidth: 260, overflowWrap: "anywhere" }}>{f.valueB}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
