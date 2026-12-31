import { useMemo, useState } from "react";
import {
  buildAis140Command,
  buildGt06Command,
  buildJt808TextCommand,
  buildTeltonikaCodec12,
  COMMAND_PRESETS,
  type CommandProtocol,
} from "../lib/tools/commandBuilder";
import { runJt808Escape } from "../lib/tools/jt808Escape";
import { CopyButton } from "./CopyButton";

export function Jt808EscapeTool() {
  const [mode, setMode] = useState<"unescape" | "escape">("unescape");
  const [wrap, setWrap] = useState(true);
  const [raw, setRaw] = useState("7E 00 02 00 00 01 23 45 67 89 01 00 7D 02 F4 7E");

  const res = useMemo(() => runJt808Escape(raw, mode, wrap), [raw, mode, wrap]);

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="panel-title">JT808 / JT709A 0x7E & 0x7D Escaper</span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className={`chip ${mode === "unescape" ? "active" : ""}`}
            onClick={() => setMode("unescape")}
          >
            Unescape (7D 02 → 7E)
          </button>
          <button
            type="button"
            className={`chip ${mode === "escape" ? "active" : ""}`}
            onClick={() => setMode("escape")}
          >
            Escape (7E → 7D 02)
          </button>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--ink-secondary)" }}>
            <input type="checkbox" checked={wrap} onChange={(e) => setWrap(e.target.checked)} />
            Wrap 7E
          </label>
        </div>
      </div>
      <div className="panel-body">
        <textarea
          className="input-mono"
          aria-label="JT808 hex frame"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
        />
        {!res.ok ? (
          <div className="alert-box alert-err">{res.error}</div>
        ) : (
          <>
            <div className="code-box" style={{ marginTop: 12 }}>
              <span>{res.outputHex}</span>
              <CopyButton value={res.outputHex} label="Copy Hex" />
            </div>
            <div className="stat-strip" style={{ marginTop: 12 }}>
              <div className="stat-card">
                <div className="stat-label">Length Change</div>
                <div className="stat-val">{res.inputBytes}B → {res.outputBytes}B</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Replacements</div>
                <div className="stat-val">{res.replacements.length}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Computed XOR BCC</div>
                <div className="stat-val">
                  {res.bccHex}{" "}
                  {res.bccValid !== undefined && (
                    <span className={`badge ${res.bccValid ? "badge-ok" : "badge-err"}`}>
                      {res.bccValid ? "MATCH" : "MISMATCH"}
                    </span>
                  )}
                </div>
              </div>
            </div>
            {res.replacements.length > 0 && (
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Escaped byte replacements">
                <table>
                  <thead>
                    <tr>
                      <th>Inner Offset</th>
                      <th>Original</th>
                      <th>Replaced With</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.replacements.map((r, i) => (
                      <tr key={i}>
                        <td className="mono">{r.offset}</td>
                        <td className="mono val-cell">{r.from}</td>
                        <td className="mono">{r.to}</td>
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

export function CommandBuilderTool() {
  const [proto, setProto] = useState<CommandProtocol>("gt06");
  const [cmdText, setCmdText] = useState("STATUS#");
  const [serial, setSerial] = useState(1);
  const [flagHex, setFlagHex] = useState("00000001");
  const [devId, setDevId] = useState("012345678901");
  const [hostPort, setHostPort] = useState("example.com:5179");

  const built = useMemo(() => {
    const clean = cmdText || "";
    if (proto === "gt06") return buildGt06Command(clean, serial, flagHex);
    if (proto === "teltonika") return buildTeltonikaCodec12(clean);
    if (proto === "ais140") return buildAis140Command(clean, hostPort);
    return buildJt808TextCommand(devId, clean, serial);
  }, [proto, cmdText, serial, flagHex, devId, hostPort]);

  const switchProto = (next: CommandProtocol) => {
    setProto(next);
    setCmdText(COMMAND_PRESETS[next][0].cmd);
  };

  return (
    <section className="panel">
      <div className="tablist" role="tablist" aria-label="Downlink command protocol tabs">
        {(["gt06", "teltonika", "jt808", "ais140"] as const).map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={proto === p}
            onClick={() => switchProto(p)}
          >
            {p === "gt06" ? "GT06 / Concox (0x80)" : p === "teltonika" ? "Teltonika (Codec 12)" : p === "ais140" ? "AIS-140 (ASCII)" : "JT808 (0x8300 Text)"}
          </button>
        ))}
      </div>
      <div className="panel-body">
        <div className="chip-row" style={{ marginTop: 0, marginBottom: 12 }} aria-label="Command presets">
          <span style={{ fontSize: 11.5, color: "var(--ink-muted)", alignSelf: "center", fontWeight: 600 }}>Presets:</span>
          {COMMAND_PRESETS[proto].map((p) => (
            <button
              key={p.cmd}
              type="button"
              className={`chip ${cmdText === p.cmd ? "active" : ""}`}
              onClick={() => setCmdText(p.cmd)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="row-form">
          <label style={{ flex: 2, minWidth: 220 }}>
            Command Text (ASCII)
            <input
              className="field-input mono"
              value={cmdText}
              onChange={(e) => setCmdText(e.target.value)}
            />
          </label>
          {proto === "gt06" && (
            <>
              <label>
                Server Flag (4B hex)
                <input className="field-input mono" value={flagHex} onChange={(e) => setFlagHex(e.target.value)} />
              </label>
              <label>
                Serial (0–65535)
                <input className="field-input mono" type="number" min={0} max={65535} value={serial} onChange={(e) => setSerial(Number(e.target.value) || 0)} />
              </label>
            </>
          )}
          {proto === "ais140" && (
            <label style={{ flex: 1, minWidth: 180 }}>
              Your Server Host:Port
              <input className="field-input mono" value={hostPort} onChange={(e) => setHostPort(e.target.value)} placeholder="example.com:5179" />
            </label>
          )}
          {proto === "jt808" && (
            <>
              <label>
                Device ID (12 BCD digits)
                <input className="field-input mono" value={devId} onChange={(e) => setDevId(e.target.value)} />
              </label>
              <label>
                Serial (0–65535)
                <input className="field-input mono" type="number" min={0} max={65535} value={serial} onChange={(e) => setSerial(Number(e.target.value) || 0)} />
              </label>
            </>
          )}
        </div>

        <div className="code-box">
          <span>{built.hex}</span>
          <CopyButton value={built.hex} label="Copy Frame" />
        </div>
        <div style={{ marginTop: 8, fontSize: 12, color: "var(--ink-muted)" }}>
          {built.note} ({built.byteLength} bytes total)
        </div>
      </div>
    </section>
  );
}
