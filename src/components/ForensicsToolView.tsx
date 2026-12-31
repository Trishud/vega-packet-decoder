import { useDeferredValue, useMemo, useState } from "react";
import { analyzeForensics } from "../lib/tools/forensics";

const GT06_HB_SAMPLES = [
  "78780a13440604000204279e800d0a",
  "78780a13460503000204286d6d0d0a",
].join("\n");

const UNKNOWN_BINARY_SAMPLES = [
  "AA5501100026081510203001020304D1",
  "AA5501100126081510203501020504D3",
  "AA5501100226081510204001020704A7",
].join("\n");

export function ForensicsToolView() {
  const [raw, setRaw] = useState(GT06_HB_SAMPLES);
  const deferred = useDeferredValue(raw);
  const res = useMemo(() => analyzeForensics(deferred), [deferred]);

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="panel-title">Reverse-Engineering & CRC Brute-Forcer</span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="chip" onClick={() => setRaw(GT06_HB_SAMPLES)}>GT06 HB Samples</button>
          <button type="button" className="chip" onClick={() => setRaw(UNKNOWN_BINARY_SAMPLES)}>Rolling Counter Sample</button>
        </div>
      </div>

      <div className="panel-body">
        <textarea
          className="input-mono"
          aria-label="Multiple hex frames, one per line"
          placeholder="Paste 2 to 20 hex frames from the same device (one per line)..."
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
        />

        {!res.ok ? (
          <div className="alert-box alert-err">{res.error}</div>
        ) : (
          <>
            <div className="stat-strip" style={{ marginTop: 12 }}>
              <div className="stat-card">
                <div className="stat-label">Samples</div>
                <div className="stat-val">{res.sampleCount}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Length Range</div>
                <div className="stat-val">{res.minLen === res.maxLen ? `${res.minLen} B` : `${res.minLen}–${res.maxLen} B`}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Static / Changing</div>
                <div className="stat-val">
                  {res.columns.filter((c) => c.kind === "static").length} /{" "}
                  {res.columns.filter((c) => c.kind === "changing" || c.kind === "counter").length}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">CRC Matches</div>
                <div className="stat-val" style={{ color: res.checksumHits.length > 0 ? "var(--ok)" : "var(--ink-muted)" }}>
                  {res.checksumHits.length}
                </div>
              </div>
            </div>

            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-primary)", marginBottom: 6 }}>
              Byte Stability Map{" "}
              <span style={{ fontWeight: 500, color: "var(--ink-muted)" }}>
                (Gray = static header/trailer · Blue = +1 counter · Amber = changing data)
              </span>
            </div>
            <div className="bytemap" style={{ marginBottom: 14 }} aria-label="Byte stability heatmap">
              {res.columns.map((c) => {
                const bg =
                  c.kind === "static"
                    ? "#e2e8f0"
                    : c.kind === "counter"
                      ? "#bfdbfe"
                      : c.kind === "variable_len"
                        ? "#f3e8ff"
                        : "#fef08a";
                return (
                  <span
                    key={c.index}
                    className="byte-cell"
                    style={{ background: bg, cursor: "default", fontWeight: c.kind === "static" ? 400 : 700 }}
                    title={`Offset ${c.index} (${c.kind}): ${c.values.join(" → ")}`}
                  >
                    {c.sampleHex}
                  </span>
                );
              })}
            </div>

            <h3 className="section-h2" style={{ marginTop: 8 }}>Auto-Detected Checksum Rules (100% Match)</h3>
            {res.checksumHits.length === 0 ? (
              <div className="alert-box alert-warn" style={{ marginTop: 0 }}>
                No standard checksum matched all {res.sampleCount} samples across candidate header/trailer offsets.
              </div>
            ) : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Matching checksum rules">
                <table>
                  <thead>
                    <tr>
                      <th>Algorithm</th>
                      <th>Endian</th>
                      <th>Computed Range</th>
                      <th>Trailer Offset</th>
                      <th>Confidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.checksumHits.map((h, i) => (
                      <tr key={i} style={{ cursor: "default" }}>
                        <th scope="row" style={{ color: "var(--ink-primary)", fontWeight: 600 }}>{h.algorithm}</th>
                        <td className="mono">{h.endian}</td>
                        <td className="mono">[{h.rangeStart} .. len-{h.rangeEndFromTail}]</td>
                        <td className="mono">len-{h.trailerOffsetFromTail}</td>
                        <td><span className="badge badge-ok">{h.matches}/{h.total}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {res.fieldHints.length > 0 && (
              <>
                <h3 className="section-h2">Candidate Timestamp & Coordinate Offsets</h3>
                <div className="table-wrapper" tabIndex={0} role="region" aria-label="Candidate field hints">
                  <table>
                    <thead>
                      <tr>
                        <th>Offset</th>
                        <th>Length</th>
                        <th>Guess</th>
                        <th>Sample 1 Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {res.fieldHints.map((fh, i) => (
                        <tr key={i} style={{ cursor: "default" }}>
                          <td className="mono">{fh.offset}</td>
                          <td className="mono">{fh.length}B</td>
                          <td><span className="badge badge-info">{fh.kind}</span></td>
                          <td className="mono val-cell">{fh.sampleValue}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
