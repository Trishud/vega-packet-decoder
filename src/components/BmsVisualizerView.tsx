import { useMemo, useState } from "react";
import { decodeBms } from "../lib/decoders/bms";
import { BmsCellPanel } from "./PacketSummaryPanels";
import { CopyButton } from "./CopyButton";

const BMS_SAMPLES = [
  {
    label: "JBD 4S Cells",
    hex: "DD0400080D160D190D150D1AFF6677",
    note: "JBD v1.2 0x04 cell voltages (3349–3354 mV)",
  },
  {
    label: "Daly 0x90 SoC",
    hex: "A50190080214021475940352C8",
    note: "Daly UART 53.2V pack, +10.0A charge, 85.0% SoC",
  },
  {
    label: "Daly 0x91 Min/Max",
    hex: "A50191080CF8030CB6070000A8",
    note: "Daly UART cell max 3320 mV (#3) vs min 3254 mV (#7)",
  },
  {
    label: "Daly 0x92 Temps",
    hex: "A50192084601420200000000C8",
    note: "Daly UART temps max 30°C / min 26°C",
  },
  {
    label: "Daly 0x93 MOS",
    hex: "A5019308010101000000EA6096",
    note: "Daly UART charge/discharge MOS ON, 60,000 mAh remaining",
  },
];

const JBD_PROTECTIONS = [
  "Cell Overvoltage",
  "Cell Undervoltage",
  "Pack Overvoltage",
  "Pack Undervoltage",
  "Charge Over-Temp",
  "Charge Under-Temp",
  "Discharge Over-Temp",
  "Discharge Under-Temp",
  "Charge Over-Current",
  "Discharge Over-Current",
  "Short Circuit",
  "Front-End IC Error",
  "MOS Software Lock",
];

function computeDalyFixed(hex: string): string {
  const clean = hex.replace(/\s+/g, "").toUpperCase();
  if (clean.length !== 26) return clean;
  let sum = 0;
  for (let i = 0; i < 24; i += 2) sum = (sum + parseInt(clean.slice(i, i + 2), 16)) & 0xff;
  return clean.slice(0, 24) + sum.toString(16).toUpperCase().padStart(2, "0");
}

export function BmsVisualizerView() {
  const [raw, setRaw] = useState(BMS_SAMPLES[0].hex);
  const res = useMemo(() => decodeBms(raw), [raw]);
  const bms = res.ok ? res.packet.bms : undefined;
  const activeProtections = useMemo(() => {
    if (!bms || bms.protectionBits === undefined) return [];
    const out: string[] = [];
    for (let i = 0; i < JBD_PROTECTIONS.length; i++) {
      if (bms.protectionBits & (1 << i)) out.push(JBD_PROTECTIONS[i]);
    }
    return out;
  }, [bms]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">EV BMS Cell-Delta & Pack Visualizer</span>
          <a
            className="btn"
            style={{ padding: "4px 10px", fontSize: 12 }}
            href={`/#proto=bms&p=${encodeURIComponent(raw.replace(/\s+/g, ""))}`}
          >
            Open in Decoder
          </a>
        </div>
        <div className="panel-body">
          <div className="chip-row" style={{ marginTop: 0, marginBottom: 10 }}>
            <span style={{ fontSize: 11.5, color: "var(--ink-muted)", alignSelf: "center", fontWeight: 600 }}>
              Samples:
            </span>
            {BMS_SAMPLES.map((s) => {
              const validHex = s.hex.startsWith("A5") ? computeDalyFixed(s.hex) : s.hex;
              return (
                <button
                  key={s.label}
                  type="button"
                  className={`chip ${raw.replace(/\s+/g, "").toUpperCase() === validHex ? "active" : ""}`}
                  onClick={() => setRaw(validHex)}
                  title={s.note}
                >
                  {s.label}
                </button>
              );
            })}
          </div>

          <textarea
            className="input-mono"
            style={{ minHeight: 62 }}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            aria-label="BMS hex or CAN frame"
            placeholder="Paste Daly 0xA5..., JBD 0xDD...0x77, or CAN ID#DATA..."
          />

          {!res.ok ? (
            <div className="alert-box alert-err">{res.error}</div>
          ) : (
            <div style={{ marginTop: 12 }}>
              <div className="stat-strip">
                <div className="stat-card">
                  <div className="stat-label">Variant</div>
                  <div className="stat-val" style={{ fontSize: 13 }}>{res.packet.variant ?? "BMS"}</div>
                </div>
                {res.packet.checksum && (
                  <div className="stat-card">
                    <div className="stat-label">Checksum</div>
                    <div className="stat-val" style={{ fontSize: 13 }}>
                      {res.packet.checksum.actual}{" "}
                      <span className={`badge ${res.packet.checksum.valid ? "badge-ok" : "badge-err"}`}>
                        {res.packet.checksum.valid ? "VALID" : "BAD"}
                      </span>
                    </div>
                  </div>
                )}
                {bms?.packVoltageV !== undefined && (
                  <div className="stat-card">
                    <div className="stat-label">Pack Voltage</div>
                    <div className="stat-val">{bms.packVoltageV} V</div>
                  </div>
                )}
                {bms?.currentA !== undefined && (
                  <div className="stat-card">
                    <div className="stat-label">Current</div>
                    <div className="stat-val">{bms.currentA > 0 ? `+${bms.currentA}` : bms.currentA} A</div>
                  </div>
                )}
                {bms?.socPct !== undefined && (
                  <div className="stat-card">
                    <div className="stat-label">State of Charge</div>
                    <div className="stat-val">{bms.socPct}%</div>
                  </div>
                )}
                {bms?.chgMos !== undefined && (
                  <div className="stat-card">
                    <div className="stat-label">MOSFETs</div>
                    <div className="stat-val" style={{ fontSize: 12, display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <span className={`badge ${bms.chgMos ? "badge-ok" : "badge-err"}`}>CHG {bms.chgMos ? "ON" : "OFF"}</span>
                      <span className={`badge ${bms.dsgMos ? "badge-ok" : "badge-err"}`}>DSG {bms.dsgMos ? "ON" : "OFF"}</span>
                    </div>
                  </div>
                )}
              </div>

              {bms && <BmsCellPanel bms={bms} />}

              {bms && bms.cellsMv.length === 0 && bms.cellDiffMv !== undefined && (
                <div className="stat-strip">
                  <div className="stat-card"><div className="stat-label">Cell Min</div><div className="stat-val">{bms.cellMinMv} mV</div></div>
                  <div className="stat-card"><div className="stat-label">Cell Max</div><div className="stat-val">{bms.cellMaxMv} mV</div></div>
                  <div className="stat-card"><div className="stat-label">Cell Δ</div><div className="stat-val">{bms.cellDiffMv} mV</div></div>
                </div>
              )}

              {bms && bms.tempsC.length > 0 && (
                <div className="stat-strip">
                  {bms.tempsC.map((t, i) => (
                    <div key={i} className="stat-card">
                      <div className="stat-label">Temp Probe #{i + 1}</div>
                      <div className="stat-val">{t} °C</div>
                    </div>
                  ))}
                </div>
              )}

              {bms?.protectionBits !== undefined && (
                <div className="alert-box alert-warn" style={{ marginTop: 10 }}>
                  <strong>Protection Flags (0x{bms.protectionBits.toString(16).toUpperCase().padStart(4, "0")}):</strong>{" "}
                  {activeProtections.length > 0 ? activeProtections.join(", ") : "No standard JBD fault bits asserted."}
                </div>
              )}

              <div className="table-wrapper" style={{ marginTop: 12 }} tabIndex={0} role="region" aria-label="Decoded BMS fields">
                <table>
                  <thead>
                    <tr><th>Field</th><th>Value</th><th>Bytes</th><th>Raw</th></tr>
                  </thead>
                  <tbody>
                    {res.packet.fields.map((f) => (
                      <tr key={f.key}>
                        <th scope="row">{f.label}</th>
                        <td className="mono val-cell">{String(f.value)}{f.unit ? ` ${f.unit}` : ""}</td>
                        <td className="mono">{f.start}–{f.end - 1}</td>
                        <td className="mono" style={{ color: "var(--ink-muted)" }}>{f.raw ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="code-box" style={{ marginTop: 12 }}>
                <span style={{ fontSize: 12 }}>Need live pack telemetry, cell-delta alerts, and SoH history across EV fleets?</span>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <CopyButton value={JSON.stringify(res.packet.fields, null, 2)} label="Copy JSON" />
                  <a className="btn btn-primary" href="https://battery.vegagps.com" target="_blank" rel="noopener noreferrer" style={{ padding: "5px 10px", fontSize: 12, whiteSpace: "nowrap" }}>
                    VoltGrid BMS
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
